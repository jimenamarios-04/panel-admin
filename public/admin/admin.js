/* Panel de administración de A.S. Computadoras (sin librerías). */
(function () {
  'use strict';

  var MAX_VIDEO = 24 * 1024 * 1024;
  var app = document.getElementById('app');
  var schema = null; // { texts, icons }
  var state = null; // { texts, services, gallery }
  var savedJson = '';
  var tab = 'textos';
  var elStatus = null, elSave = null, elPanel = null, elToast = null;
  var uploadsList = document.createElement('ul');
  uploadsList.className = 'uploads';

  // ---------- utilidades ----------
  function h(tag, props) {
    var el = document.createElement(tag);
    var after = {};
    var p = props || {};
    Object.keys(p).forEach(function (k) {
      var v = p[k];
      if (v === false || v == null) return;
      if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') after.value = v;
      else if (k === 'html') el.innerHTML = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    if ('value' in after) el.value = after.value;
    return el;
  }
  function append(el, kid) {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) return kid.forEach(function (x) { append(el, x); });
    el.appendChild(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  var clone = function (x) { return JSON.parse(JSON.stringify(x)); };
  var uid = function () { return 'g' + Math.random().toString(36).slice(2, 10); };
  var isDirty = function () { return JSON.stringify(state) !== savedJson; };

  async function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || (opts.json ? 'POST' : 'GET'), credentials: 'same-origin', headers: {} };
    if (opts.json) { init.headers['content-type'] = 'application/json'; init.body = JSON.stringify(opts.json); }
    var r = await fetch(path, init);
    var data = null;
    try { data = await r.json(); } catch (_) {}
    if (!r.ok) {
      var err = new Error((data && data.error) || 'Error ' + r.status);
      err.status = r.status; err.data = data;
      throw err;
    }
    return data;
  }

  function toast(msg, bad) {
    if (elToast) elToast.remove();
    elToast = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status' }, msg);
    document.body.appendChild(elToast);
    setTimeout(function () { if (elToast) { elToast.remove(); elToast = null; } }, 4000);
  }
  function fail(e) {
    if (e && e.status === 401) return showLogin('Tu sesión terminó. Entra de nuevo.');
    toast(e.message || 'Ocurrió un error.', true);
  }

  var LOGO =
    '<svg width="36" height="36" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" fill="#16263D" stroke="#35507A" stroke-width="1.5"/><path d="M13.5 13.2a9.5 9.5 0 1 0 13 0M20 9.5v10" fill="none" stroke="#FF5B1F" stroke-width="2.6" stroke-linecap="round"/></svg>';

  // ---------- login ----------
  function showLogin(message, notConfigured) {
    window.onbeforeunload = null;
    var err = h('p', { class: 'error', role: 'alert' }, message || '');
    var pass = h('input', { id: 'pass', type: 'password', autocomplete: 'current-password', required: true });
    var btn = h('button', { class: 'btn primary', type: 'submit' }, 'Entrar');
    var form = h(
      'form',
      {
        class: 'login',
        onsubmit: async function (ev) {
          ev.preventDefault();
          btn.disabled = true; err.textContent = '';
          try {
            await api('/api/login', { json: { password: pass.value } });
            await loadApp();
          } catch (e) {
            if (e.status === 401) err.textContent = 'Contraseña incorrecta.' + (e.data && e.data.left != null ? ' Te quedan ' + e.data.left + ' intentos.' : '');
            else if (e.status === 429) err.textContent = 'Demasiados intentos fallidos. Espera 15 minutos e inténtalo de nuevo.';
            else if (e.status === 503) err.textContent = 'El panel todavía no tiene contraseña configurada.';
            else err.textContent = e.message;
            btn.disabled = false; pass.select();
          }
        },
      },
      h('div', { class: 'brand', html: LOGO.replace('#16263D', '#0F1B2D') }, h('span', {}, 'A.S. Computadoras')),
      h('h1', {}, 'Panel de administración'),
      notConfigured
        ? h('p', { class: 'error' }, 'Falta configurar la contraseña. En Cloudflare agrega el secreto ADMIN_PASSWORD (la guía LEEME.md explica cómo).')
        : null,
      h('div', { class: 'field' }, h('label', { for: 'pass' }, 'Contraseña'), pass),
      err,
      btn
    );
    app.replaceChildren(h('div', { class: 'login-wrap' }, form));
    pass.focus();
  }

  // ---------- panel ----------
  async function loadApp() {
    var data = await api('/api/admin/bootstrap');
    schema = { texts: data.texts, icons: data.icons };
    state = clone(data.content);
    savedJson = JSON.stringify(state);
    renderApp();
  }

  function renderApp() {
    elStatus = h('span', { class: 'status' }, 'Todo guardado');
    elSave = h('button', { class: 'btn primary', type: 'button', onclick: save, disabled: true }, 'Guardar cambios');
    var top = h(
      'header',
      { class: 'topbar' },
      h(
        'div',
        { class: 'topbar-in' },
        h('div', { class: 'brand', html: LOGO }, h('span', {}, 'Panel')),
        h('span', { class: 'spacer' }),
        elStatus,
        elSave,
        h('a', { class: 'btn ghost-light', href: '/', target: '_blank', rel: 'noopener' }, 'Ver sitio'),
        h('button', { class: 'btn ghost-light', type: 'button', onclick: logout }, 'Salir')
      )
    );
    var tabs = h('div', { class: 'tabs', role: 'tablist' });
    [['textos', 'Textos'], ['servicios', 'Servicios'], ['galeria', 'Galería de fotos y video']].forEach(function (t) {
      tabs.appendChild(
        h('button', {
          class: 'tab', type: 'button', role: 'tab', 'aria-selected': String(tab === t[0]), 'data-tab': t[0],
          onclick: function () {
            tab = t[0];
            tabs.querySelectorAll('.tab').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.tab === tab)); });
            renderTab();
          },
        }, t[1])
      );
    });
    elPanel = h('div', { class: 'cards', style: 'display:flex;flex-direction:column;gap:20px' });
    app.replaceChildren(top, h('main', { class: 'container' }, tabs, elPanel));
    renderTab();
    updateDirty();
  }

  function renderTab() {
    var scroll = window.scrollY;
    elPanel.replaceChildren();
    if (tab === 'textos') append(elPanel, renderTextos());
    else if (tab === 'servicios') append(elPanel, renderServicios());
    else append(elPanel, renderGaleria());
    window.scrollTo(0, scroll);
  }

  function updateDirty() {
    var d = isDirty();
    elStatus.textContent = d ? 'Hay cambios sin guardar' : 'Todo guardado';
    elStatus.className = 'status' + (d ? ' dirty' : '');
    elSave.disabled = !d;
    window.onbeforeunload = d ? function (e) { e.preventDefault(); e.returnValue = ''; } : null;
  }

  async function save() {
    elSave.disabled = true;
    try {
      var r = await api('/api/admin/content', { method: 'PUT', json: state });
      state = clone(r.content);
      savedJson = JSON.stringify(state);
      toast('Cambios guardados. Ya se ven en el sitio.');
      renderTab();
    } catch (e) { fail(e); }
    updateDirty();
  }

  async function logout() {
    if (isDirty() && !window.confirm('Hay cambios sin guardar. ¿Salir de todos modos?')) return;
    try { await api('/api/logout', { method: 'POST', json: {} }); } catch (_) {}
    showLogin('');
  }

  // ---------- controles reutilizables ----------
  function moveBtn(label, symbol, disabled, fn) {
    return h('button', { class: 'btn small', type: 'button', 'aria-label': label, title: label, disabled: disabled, onclick: fn }, symbol);
  }
  function deleteControl(what, onYes) {
    var box = h('span', { class: 'confirm' });
    function idle() {
      box.replaceChildren(h('button', { class: 'btn small danger', type: 'button', onclick: ask }, 'Eliminar'));
    }
    function ask() {
      box.replaceChildren(
        '¿Eliminar ' + what + '?',
        h('button', { class: 'btn small danger', type: 'button', onclick: onYes }, 'Sí'),
        h('button', { class: 'btn small', type: 'button', onclick: idle }, 'No')
      );
    }
    idle();
    return box;
  }
  function swap(arr, i, j) { var t = arr[i]; arr[i] = arr[j]; arr[j] = t; }

  // ---------- pestaña: textos ----------
  function renderTextos() {
    var groups = new Map();
    schema.texts.forEach(function (t) {
      if (!groups.has(t.group)) groups.set(t.group, []);
      groups.get(t.group).push(t);
    });
    var out = [h('p', { class: 'hint' }, 'Escribe sobre cada campo. Si quieres volver al texto original, usa "Restaurar original". Los cambios se publican al guardar.')];
    groups.forEach(function (list, group) {
      out.push(h('section', { class: 'card' }, h('h2', {}, group), h('div', { class: 'grid2' }, list.map(textField))));
    });
    return out;
  }
  function textField(t) {
    var id = 't-' + t.key;
    var has = function () { return Object.prototype.hasOwnProperty.call(state.texts, t.key); };
    var cur = has() ? state.texts[t.key] : t.value;
    var reset = h('button', {
      class: 'btn small', type: 'button', hidden: !has(),
      onclick: function () { delete state.texts[t.key]; input.value = t.value; reset.hidden = true; updateDirty(); },
    }, 'Restaurar original');
    var onin = function (e) {
      if (e.target.value === t.value) delete state.texts[t.key]; else state.texts[t.key] = e.target.value;
      reset.hidden = !has();
      updateDirty();
    };
    var input = t.multiline
      ? h('textarea', { id: id, rows: t.key === 'strip' ? 7 : 3, value: cur, oninput: onin })
      : h('input', { id: id, type: 'text', value: cur, oninput: onin });
    return h('div', { class: 'field', style: t.multiline ? 'grid-column:1 / -1' : null },
      h('label', { for: id }, t.label), input, h('div', {}, reset));
  }

  // ---------- pestaña: servicios ----------
  function renderServicios() {
    var out = [
      h('div', { class: 'toolbar' },
        h('p', {}, 'Cada servicio es una tarjeta en la sección "Servicios". Puedes cambiar el orden con las flechas.'),
        h('button', {
          class: 'btn primary', type: 'button',
          onclick: function () {
            state.services.push({ title: 'Nuevo servicio', icon: 'herramienta', style: 'list', intro: '', footnote: '', items: [] });
            updateDirty(); renderTab();
            window.scrollTo(0, document.body.scrollHeight);
          },
        }, '+ Agregar servicio')),
    ];
    if (!state.services.length) out.push(h('p', { class: 'empty' }, 'No hay servicios. Agrega el primero.'));
    state.services.forEach(function (s, i) { out.push(serviceCard(s, i)); });
    return out;
  }
  function iconSvg(key) {
    var ic = schema.icons[key] || schema.icons.reparar;
    return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FF5B1F" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ic.svg + '</svg>';
  }
  function serviceCard(s, i) {
    var n = state.services.length;
    var pre = h('div', { class: 'icon-preview', html: iconSvg(s.icon) });
    var tagsOnly = h('div', { class: 'grid2' },
      h('div', { class: 'field' }, h('label', { for: 'si' + i }, 'Texto de introducción (opcional)'),
        h('input', { id: 'si' + i, type: 'text', value: s.intro, oninput: function (e) { s.intro = e.target.value; updateDirty(); } })),
      h('div', { class: 'field' }, h('label', { for: 'sf' + i }, 'Nota final con punto verde (opcional)'),
        h('input', { id: 'sf' + i, type: 'text', value: s.footnote, oninput: function (e) { s.footnote = e.target.value; updateDirty(); } })));
    tagsOnly.hidden = s.style !== 'tags';
    var itemsHint = h('p', { class: 'hint' }, s.style === 'tags' ? 'Una etiqueta por línea.' : 'Un punto de la lista por línea.');
    var iconSel = h('select', {
      id: 'sc' + i, value: s.icon,
      onchange: function (e) { s.icon = e.target.value; pre.innerHTML = iconSvg(s.icon); updateDirty(); },
    }, Object.keys(schema.icons).map(function (k) { return h('option', { value: k }, schema.icons[k].label); }));
    var styleSel = h('select', {
      id: 'ss' + i, value: s.style,
      onchange: function (e) {
        s.style = e.target.value; tagsOnly.hidden = s.style !== 'tags';
        itemsHint.textContent = s.style === 'tags' ? 'Una etiqueta por línea.' : 'Un punto de la lista por línea.';
        updateDirty();
      },
    }, h('option', { value: 'list' }, 'Lista con viñetas'), h('option', { value: 'tags' }, 'Etiquetas'));
    return h('section', { class: 'card' },
      h('div', { class: 'row' },
        h('span', { class: 'num' }, 'Servicio ' + (i + 1)),
        h('span', { class: 'grow' }),
        moveBtn('Subir', '↑', i === 0, function () { swap(state.services, i, i - 1); updateDirty(); renderTab(); }),
        moveBtn('Bajar', '↓', i === n - 1, function () { swap(state.services, i, i + 1); updateDirty(); renderTab(); }),
        deleteControl('este servicio', function () { state.services.splice(i, 1); updateDirty(); renderTab(); })),
      h('div', { class: 'svc-head' },
        pre,
        h('div', { class: 'field' }, h('label', { for: 'st' + i }, 'Título'),
          h('input', { id: 'st' + i, type: 'text', value: s.title, oninput: function (e) { s.title = e.target.value; updateDirty(); } }))),
      h('div', { class: 'grid2' },
        h('div', { class: 'field' }, h('label', { for: 'sc' + i }, 'Icono'), iconSel),
        h('div', { class: 'field' }, h('label', { for: 'ss' + i }, 'Formato'), styleSel)),
      tagsOnly,
      h('div', { class: 'field' }, h('label', { for: 'sl' + i }, 'Contenido'),
        h('textarea', { id: 'sl' + i, rows: 7, value: s.items.join('\n'), oninput: function (e) { s.items = e.target.value.split('\n'); updateDirty(); } }),
        itemsHint));
  }

  // ---------- pestaña: galería ----------
  function renderGaleria() {
    var input = h('input', {
      type: 'file', id: 'files', multiple: true, hidden: true,
      accept: 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm',
      onchange: function (e) { addFiles(Array.from(e.target.files)); e.target.value = ''; },
    });
    var drop = h('div', { class: 'drop' },
      h('strong', {}, 'Agrega fotos o videos'),
      h('p', { class: 'hint' }, 'Fotos JPG, PNG o WebP (se reducen solas para que la página cargue rápido). Videos MP4 o WebM de hasta 24 MB.'),
      h('button', { class: 'btn primary', type: 'button', onclick: function () { input.click(); } }, 'Elegir archivos'),
      input);
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); });
    });
    drop.addEventListener('drop', function (e) { addFiles(Array.from(e.dataTransfer.files)); });

    var out = [
      h('p', { class: 'hint' }, 'Las fotos aparecen en la sección "Taller y tienda". Si quitas todas, esa sección desaparece del sitio.'),
      drop, uploadsList,
    ];
    if (!state.gallery.length) out.push(h('p', { class: 'empty' }, 'La galería está vacía.'));
    var grid = h('div', { class: 'gallery' });
    state.gallery.forEach(function (g, i) { grid.appendChild(galleryCard(g, i)); });
    out.push(grid);
    return out;
  }
  function galleryCard(g, i) {
    var n = state.gallery.length;
    var media = g.type === 'video'
      ? h('video', { src: g.src, poster: g.poster || null, controls: true, preload: 'metadata', 'aria-label': 'Vista previa del video' })
      : h('img', { src: g.src, alt: g.alt || g.caption || '', loading: 'lazy' });
    function field(label, key, ph, long) {
      var id = 'g' + i + key;
      return h('div', { class: 'field' }, h('label', { for: id }, label),
        h(long ? 'textarea' : 'input', {
          id: id, type: long ? null : 'text', rows: long ? 2 : null, value: g[key], placeholder: ph,
          oninput: function (e) { g[key] = e.target.value; updateDirty(); },
        }));
    }
    return h('section', { class: 'card' },
      h('div', { class: 'thumb' }, media),
      h('div', { class: 'row' },
        h('span', { class: 'num' }, (g.type === 'video' ? 'Video ' : 'Foto ') + (i + 1)),
        h('span', { class: 'grow' }),
        moveBtn('Mover antes', '←', i === 0, function () { swap(state.gallery, i, i - 1); updateDirty(); renderTab(); }),
        moveBtn('Mover después', '→', i === n - 1, function () { swap(state.gallery, i, i + 1); updateDirty(); renderTab(); }),
        deleteControl(g.type === 'video' ? 'este video' : 'esta foto', function () { state.gallery.splice(i, 1); updateDirty(); renderTab(); })),
      field('Etiqueta pequeña', 'label', 'Ej. Taller'),
      field('Descripción', 'caption', 'Ej. Banco de microsoldadura'),
      field('Texto alternativo (para lectores de pantalla)', 'alt', 'Describe lo que se ve', true));
  }

  // ---------- subida de archivos ----------
  function uploadRow(name) {
    var msg = h('span', {}, name + ' — preparando…');
    var bar = h('i');
    var li = h('li', {}, msg, h('span', { class: 'bar' }, bar));
    uploadsList.appendChild(li);
    return {
      set: function (t) { msg.textContent = name + ' — ' + t; },
      progress: function (p) { bar.style.width = Math.round(p * 100) + '%'; msg.textContent = name + ' — subiendo ' + Math.round(p * 100) + '%'; },
      done: function () { li.remove(); },
      fail: function (t) {
        li.replaceChildren(h('span', { class: 'fail' }, name + ' — ' + t),
          h('button', { class: 'btn small', type: 'button', onclick: function () { li.remove(); } }, 'Quitar aviso'));
      },
    };
  }
  function uploadBlob(blob, kind, row) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('POST', '/api/admin/upload');
      x.setRequestHeader('x-kind', kind);
      if (row) x.upload.onprogress = function (e) { if (e.lengthComputable) row.progress(e.loaded / e.total); };
      x.onload = function () {
        var d = {};
        try { d = JSON.parse(x.responseText); } catch (_) {}
        if (x.status === 401) { showLogin('Tu sesión terminó. Entra de nuevo.'); reject(new Error('Sesión terminada.')); }
        else if (x.status >= 200 && x.status < 300) resolve(d);
        else reject(new Error(d.error || 'No se pudo subir (' + x.status + ').'));
      };
      x.onerror = function () { reject(new Error('Error de conexión.')); };
      x.send(blob);
    });
  }
  async function shrink(file) {
    var bmp;
    try { bmp = await createImageBitmap(file); } catch (_) { throw new Error('No se pudo leer la imagen. Usa JPG, PNG o WebP.'); }
    var k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    var w = Math.round(bmp.width * k), hh = Math.round(bmp.height * k);
    var c = document.createElement('canvas');
    c.width = w; c.height = hh;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, hh);
    ctx.drawImage(bmp, 0, 0, w, hh);
    var blob = await new Promise(function (r) { c.toBlob(r, 'image/jpeg', 0.86); });
    if (!blob) throw new Error('No se pudo procesar la imagen.');
    return blob;
  }
  function videoPoster(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      var timer = setTimeout(function () { end(reject, new Error('tiempo agotado')); }, 10000);
      function end(fn, a) { clearTimeout(timer); URL.revokeObjectURL(url); fn(a); }
      v.onerror = function () { end(reject, new Error('video')); };
      v.onloadeddata = function () { v.currentTime = Math.min(0.5, (v.duration || 1) / 2); };
      v.onseeked = function () {
        var k = Math.min(1, 1200 / Math.max(v.videoWidth, v.videoHeight));
        var c = document.createElement('canvas');
        c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        c.toBlob(function (b) { b ? end(resolve, b) : end(reject, new Error('blob')); }, 'image/jpeg', 0.8);
      };
      v.src = url;
    });
  }
  async function addFiles(files) {
    for (var f of files) {
      var row = uploadRow(f.name);
      try {
        var item;
        if (f.type.indexOf('image/') === 0) {
          var blob = f.type === 'image/gif' ? f : await shrink(f);
          var r = await uploadBlob(blob, 'image', row);
          item = { type: 'image', src: r.url, poster: '' };
        } else if (f.type.indexOf('video/') === 0) {
          if (f.size > MAX_VIDEO) throw new Error('el video pesa más de 24 MB. Comprímelo antes de subirlo.');
          row.set('preparando portada…');
          var poster = '';
          try { poster = (await uploadBlob(await videoPoster(f), 'poster')).url; } catch (_) {}
          var rv = await uploadBlob(f, 'video', row);
          item = { type: 'video', src: rv.url, poster: poster };
        } else {
          throw new Error('formato no compatible.');
        }
        state.gallery.push(Object.assign({ id: uid(), label: '', caption: '', alt: '' }, item));
        row.done();
        updateDirty();
        if (tab === 'galeria' && elPanel) renderTab();
      } catch (e) {
        row.fail(e.message);
      }
    }
  }

  // ---------- inicio ----------
  (async function init() {
    try {
      var s = await api('/api/session');
      if (!s.configured) return showLogin('', true);
      if (s.authed) return await loadApp();
      showLogin('');
    } catch (e) {
      showLogin('No se pudo conectar con el servidor.');
    }
  })();
})();
