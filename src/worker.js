// Worker de A.S. Computadoras: sitio público + panel de administración.
//  - "/"                 página pública (se arma con el contenido guardado en KV)
//  - "/media/:id"        fotos y videos subidos desde el panel (guardados en KV)
//  - "/admin/"           panel (archivos estáticos en public/admin)
//  - "/api/..."          login y API del panel
// Todo lo demás (public/assets, public/admin, robots.txt) lo sirve Cloudflare directamente.
import template from './template.html';
import { TEXTS, ICONS, DEFAULT_SERVICES, DEFAULT_GALLERY } from './defaults.js';
import { renderPage } from './render.js';

const COOKIE = 'as_admin';
const SESSION_SECONDS = 60 * 60 * 24 * 7; // la sesión dura 7 días
const MAX_IMAGE = 6 * 1024 * 1024;
const MAX_VIDEO = 24 * 1024 * 1024; // KV admite hasta 25 MiB por archivo
const MAX_ATTEMPTS = 5; // intentos fallidos por IP cada 15 minutos
const SRC_RE = /^\/(media\/[a-f0-9]{10,40}|assets\/[\w.-]{1,80})$/;
const MEDIA_RE = /^\/media\/([a-f0-9]{10,40})$/;

const enc = new TextEncoder();

// ---------- utilidades ----------
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

function b64url(buf) {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}
async function digest(s) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)));
}
// Comparación en tiempo constante (se comparan los hashes, que siempre miden lo mismo).
async function safeEqual(a, b) {
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
function randomId() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

// ---------- sesión ----------
async function makeToken(env) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  return `${exp}.${await hmac(env.ADMIN_PASSWORD, 'sesion|' + exp)}`;
}
async function isAuthed(req, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const m = new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)').exec(req.headers.get('cookie') || '');
  if (!m) return false;
  const [exp, sig] = m[1].split('.');
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  return safeEqual(sig, await hmac(env.ADMIN_PASSWORD, 'sesion|' + exp));
}
function cookie(url, value, maxAge) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}` + (url.protocol === 'https:' ? '; Secure' : '');
}

// ---------- contenido ----------
function sanitizeContent(input) {
  const known = new Set(TEXTS.map((t) => t.key));
  const out = { texts: {}, services: [], gallery: [] };
  for (const [k, v] of Object.entries((input && input.texts) || {})) {
    if (known.has(k) && typeof v === 'string') out.texts[k] = v.slice(0, 2000);
  }
  for (const s of Array.isArray(input && input.services) ? input.services.slice(0, 40) : []) {
    out.services.push({
      title: str(s.title, 200).trim(),
      icon: ICONS[s.icon] ? s.icon : 'reparar',
      style: s.style === 'tags' ? 'tags' : 'list',
      intro: str(s.intro, 300).trim(),
      footnote: str(s.footnote, 200).trim(),
      items: (Array.isArray(s.items) ? s.items.slice(0, 80) : []).map((x) => str(x, 200).trim()).filter(Boolean),
    });
  }
  for (const g of Array.isArray(input && input.gallery) ? input.gallery.slice(0, 60) : []) {
    if (typeof g.src !== 'string' || !SRC_RE.test(g.src)) continue;
    out.gallery.push({
      id: /^[\w-]{1,40}$/.test(g.id || '') ? g.id : randomId().slice(0, 8),
      type: g.type === 'video' ? 'video' : 'image',
      src: g.src,
      poster: typeof g.poster === 'string' && SRC_RE.test(g.poster) ? g.poster : '',
      label: str(g.label, 60).trim(),
      caption: str(g.caption, 200).trim(),
      alt: str(g.alt, 300).trim(),
    });
  }
  return out;
}

async function loadContent(env) {
  const raw = await env.SITE.get('content', 'json');
  if (!raw) return { texts: {}, services: structuredClone(DEFAULT_SERVICES), gallery: structuredClone(DEFAULT_GALLERY) };
  const clean = sanitizeContent(raw);
  // Si nunca se guardó una sección, se usa la original.
  if (!Array.isArray(raw.services)) clean.services = structuredClone(DEFAULT_SERVICES);
  if (!Array.isArray(raw.gallery)) clean.gallery = structuredClone(DEFAULT_GALLERY);
  return clean;
}

function mediaIds(content) {
  const ids = new Set();
  for (const g of content.gallery) for (const u of [g.src, g.poster]) {
    const m = MEDIA_RE.exec(u || '');
    if (m) ids.add(m[1]);
  }
  return ids;
}

// Borra de KV los archivos que ya no usa ninguna foto (con más de 1 hora de subidos).
async function cleanupMedia(env, content) {
  const used = mediaIds(content);
  const limit = Date.now() - 3600 * 1000;
  let cursor;
  do {
    const page = await env.SITE.list({ prefix: 'img:', cursor });
    for (const k of page.keys) {
      if (!used.has(k.name.slice(4)) && ((k.metadata && k.metadata.t) || 0) < limit) await env.SITE.delete(k.name);
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
}

// ---------- archivos subidos ----------
function sniff(b) {
  const u = new Uint8Array(b.slice(0, 16));
  const at = (i, s) => [...s].every((c, j) => u[i + j] === c.charCodeAt(0));
  if (u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff) return 'image/jpeg';
  if (u[0] === 0x89 && at(1, 'PNG')) return 'image/png';
  if (at(0, 'GIF8')) return 'image/gif';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'image/webp';
  if (at(4, 'ftyp')) return 'video/mp4';
  if (u[0] === 0x1a && u[1] === 0x45 && u[2] === 0xdf && u[3] === 0xa3) return 'video/webm';
  return null;
}

async function upload(req, env) {
  const kind = req.headers.get('x-kind');
  if (!['image', 'video', 'poster'].includes(kind)) return json({ error: 'Tipo no válido.' }, 400);
  const max = kind === 'video' ? MAX_VIDEO : MAX_IMAGE;
  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > max + 1024) return json({ error: 'El archivo es demasiado grande.' }, 413);
  const buf = await req.arrayBuffer();
  if (buf.byteLength === 0) return json({ error: 'El archivo está vacío.' }, 400);
  if (buf.byteLength > max) return json({ error: 'El archivo es demasiado grande.' }, 413);
  const ct = sniff(buf);
  const ok = kind === 'video' ? ct && ct.startsWith('video/') : ct && ct.startsWith('image/');
  if (!ok) return json({ error: 'Formato no compatible. Usa JPG, PNG, WebP, MP4 o WebM.' }, 415);
  const id = randomId();
  await env.SITE.put('img:' + id, buf, { metadata: { t: Date.now(), ct, size: buf.byteLength } });
  return json({ id, url: '/media/' + id, contentType: ct });
}

async function serveMedia(req, env, id) {
  const { value, metadata } = await env.SITE.getWithMetadata('img:' + id, 'arrayBuffer');
  if (!value) return new Response('No encontrado', { status: 404 });
  const size = value.byteLength;
  const headers = {
    'content-type': (metadata && metadata.ct) || 'application/octet-stream',
    'cache-control': 'public, max-age=31536000, immutable',
    'accept-ranges': 'bytes',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; sandbox",
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  if (range && (range[1] || range[2])) {
    let start = range[1] === '' ? size - Number(range[2]) : Number(range[1]);
    let end = range[1] === '' || range[2] === '' ? size - 1 : Math.min(Number(range[2]), size - 1);
    start = Math.max(0, start);
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    headers['content-range'] = `bytes ${start}-${end}/${size}`;
    headers['content-length'] = String(end - start + 1);
    return new Response(req.method === 'HEAD' ? null : value.slice(start, end + 1), { status: 206, headers });
  }
  headers['content-length'] = String(size);
  return new Response(req.method === 'HEAD' ? null : value, { headers });
}

// ---------- rutas ----------
async function handleApi(req, env, ctx, url) {
  const p = url.pathname;
  const method = req.method;

  if (method !== 'GET' && method !== 'HEAD') {
    const origin = req.headers.get('origin');
    if (origin && origin !== url.origin) return json({ error: 'Origen no permitido.' }, 403);
  }

  if (p === '/api/session' && method === 'GET') {
    return json({ configured: Boolean(env.ADMIN_PASSWORD), authed: await isAuthed(req, env) });
  }

  if (p === '/api/login' && method === 'POST') {
    if (!env.ADMIN_PASSWORD) return json({ error: 'not_configured' }, 503);
    const ip = req.headers.get('cf-connecting-ip') || 'local';
    const key = 'rl:' + ip;
    const tries = parseInt((await env.SITE.get(key)) || '0', 10);
    if (tries >= MAX_ATTEMPTS) return json({ error: 'locked' }, 429);
    let body = {};
    try { body = await req.json(); } catch (_) {}
    if (typeof body.password === 'string' && (await safeEqual(body.password, env.ADMIN_PASSWORD))) {
      await env.SITE.delete(key);
      return json({ ok: true }, 200, { 'set-cookie': cookie(url, await makeToken(env), SESSION_SECONDS) });
    }
    await env.SITE.put(key, String(tries + 1), { expirationTtl: 900 });
    await new Promise((r) => setTimeout(r, 500));
    return json({ error: 'invalid', left: Math.max(0, MAX_ATTEMPTS - tries - 1) }, 401);
  }

  if (p === '/api/logout' && method === 'POST') {
    return json({ ok: true }, 200, { 'set-cookie': cookie(url, '', 0) });
  }

  if (p.startsWith('/api/admin/')) {
    if (!(await isAuthed(req, env))) return json({ error: 'unauthorized' }, 401);

    if (p === '/api/admin/bootstrap' && method === 'GET') {
      return json({ texts: TEXTS, icons: ICONS, content: await loadContent(env) });
    }
    if (p === '/api/admin/content' && method === 'PUT') {
      let body;
      try { body = await req.json(); } catch (_) { return json({ error: 'Datos no válidos.' }, 400); }
      const clean = sanitizeContent(body);
      await env.SITE.put('content', JSON.stringify(clean));
      ctx.waitUntil(cleanupMedia(env, clean).catch(() => {}));
      return json({ content: clean });
    }
    if (p === '/api/admin/upload' && method === 'POST') return upload(req, env);
  }
  return json({ error: 'No encontrado.' }, 404);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (p === '/' && (req.method === 'GET' || req.method === 'HEAD')) {
        const content = await loadContent(env).catch(() => ({
          texts: {}, services: structuredClone(DEFAULT_SERVICES), gallery: structuredClone(DEFAULT_GALLERY),
        }));
        return new Response(req.method === 'HEAD' ? null : renderPage(template, content), {
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-cache',
            'x-content-type-options': 'nosniff',
            'referrer-policy': 'strict-origin-when-cross-origin',
          },
        });
      }
      const media = MEDIA_RE.exec(p);
      if (media && (req.method === 'GET' || req.method === 'HEAD')) return await serveMedia(req, env, media[1]);
      if (p.startsWith('/api/')) return await handleApi(req, env, ctx, url);
    } catch (err) {
      console.error(err);
      return json({ error: 'Error del servidor.' }, 500);
    }
    return env.ASSETS.fetch(req);
  },
};
