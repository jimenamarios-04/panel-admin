// Convierte el contenido guardado (textos, servicios, galería) en HTML.
import { TEXTS, ICONS } from './defaults.js';

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const HEAD_FONT = "font-family:'Bricolage Grotesque','Helvetica Neue',Arial,sans-serif";
const MONO_FONT = "font-family:'JetBrains Mono',ui-monospace,Menlo,monospace";
const ICON_ATTR =
  'width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FF5B1F" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

function renderService(s) {
  const icon = (ICONS[s.icon] || ICONS.reparar).svg;
  let body;
  if (s.style === 'tags') {
    const tags = s.items
      .map(
        (t) =>
          `<span style="padding:6px 12px;border:1.5px solid #0F1B2D;border-radius:999px;background:#EEF1F5;font-size:13.5px;font-weight:600">${esc(t)}</span>`
      )
      .join('\n');
    body =
      `<div style="padding-top:18px;border-top:1.5px dashed #B8C2D2;display:flex;flex-direction:column;gap:14px">` +
      (s.intro ? `<p style="margin:0;font-size:14.5px;line-height:1.4;color:#4A5A72">${esc(s.intro)}</p>` : '') +
      `<div style="display:flex;flex-wrap:wrap;gap:8px">${tags}</div>` +
      (s.footnote
        ? `<div style="display:flex;align-items:center;gap:8px;${MONO_FONT};font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase"><span style="width:9px;height:9px;border-radius:50%;background:#19C37D;display:inline-block"></span>${esc(s.footnote)}</div>`
        : '') +
      `</div>`;
  } else {
    body =
      `<ul style="margin:0;padding:18px 0 0 18px;border-top:1.5px dashed #B8C2D2;display:flex;flex-direction:column;gap:8px;font-size:14.5px;line-height:1.4">` +
      s.items.map((t) => `<li>${esc(t)}</li>`).join('\n') +
      `</ul>`;
  }
  return (
    `<article style="background:#fff;border:2px solid #0F1B2D;border-radius:12px;padding:24px;display:flex;flex-direction:column;gap:18px">` +
    `<div style="display:flex;align-items:center;gap:14px">` +
    `<div style="flex:none;width:44px;height:44px;border-radius:8px;background:#0F1B2D;display:flex;align-items:center;justify-content:center"><svg ${ICON_ATTR}>${icon}</svg></div>` +
    `<h3 style="margin:0;${HEAD_FONT};font-size:21px;line-height:1.15;font-weight:700;letter-spacing:-0.01em">${esc(s.title)}</h3>` +
    `</div>${body}</article>`
  );
}

function renderGalleryItem(g) {
  const media =
    g.type === 'video'
      ? `<video src="${esc(g.src)}"${g.poster ? ` poster="${esc(g.poster)}"` : ''} controls preload="metadata" playsinline aria-label="${esc(g.alt || g.caption || 'Video')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#0F1B2D"></video>`
      : `<img src="${esc(g.src)}" alt="${esc(g.alt || g.caption || '')}" loading="lazy" decoding="async" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">`;
  const cap =
    g.label || g.caption
      ? `<figcaption style="padding:14px 18px;border-top:2px solid #0F1B2D;display:flex;flex-direction:column;gap:2px">` +
        (g.label
          ? `<span style="${MONO_FONT};font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#4A5A72">${esc(g.label)}</span>`
          : '') +
        (g.caption ? `<span style="font-size:16px;font-weight:600">${esc(g.caption)}</span>` : '') +
        `</figcaption>`
      : '';
  return (
    `<figure style="margin:0;min-width:0;display:flex;flex-direction:column;background:#fff;border:2px solid #0F1B2D;border-radius:12px;overflow:hidden">` +
    `<div style="position:relative;aspect-ratio:4 / 3;background:#0F1B2D">${media}</div>${cap}</figure>`
  );
}

function renderStrip(text) {
  const items = String(text).split('\n').map((x) => x.trim()).filter(Boolean);
  return items
    .map((x) => `<span>${esc(x)}</span>`)
    .join('<span aria-hidden="true" style="color:#FF5B1F">/</span>\n');
}

function renderWarrantyBar(numberText) {
  const n = parseInt(String(numberText).trim(), 10);
  if (!(n >= 1 && n <= 24)) return '';
  const seg = '<span style="flex:1;height:12px;background:#FF5B1F;border-radius:2px"></span>';
  return (
    `<div style="display:flex;gap:6px">${seg.repeat(n)}</div>\n` +
    `<div style="display:flex;justify-content:space-between;${MONO_FONT};font-size:11px;font-weight:500;letter-spacing:.1em;text-transform:uppercase;color:#A9B6CA"><span>Mes 1</span><span>Mes ${n}</span></div>`
  );
}

export function effectiveTexts(content) {
  const out = {};
  for (const t of TEXTS) {
    const v = content.texts && content.texts[t.key];
    out[t.key] = typeof v === 'string' ? v : t.value;
  }
  return out;
}

export function renderPage(template, content) {
  const texts = effectiveTexts(content);
  const raws = {
    strip: renderStrip(texts.strip),
    services: content.services.map(renderService).join('\n\n'),
    gallery: content.gallery.map(renderGalleryItem).join('\n\n'),
    warranty_bar: renderWarrantyBar(texts.warranty_number),
  };
  let html = template;
  if (content.gallery.length === 0) {
    html = html
      .replace(/<!--GALLERY-->[\s\S]*?<!--\/GALLERY-->\n*/, '')
      .replace(/<!--TALLER_LINK-->[\s\S]*?<!--\/TALLER_LINK-->\n?/g, '');
  }
  return html.replace(/\{\{(@?)(\w+)\}\}/g, (_m, raw, key) => (raw ? raws[key] ?? '' : esc(texts[key] ?? '')));
}
