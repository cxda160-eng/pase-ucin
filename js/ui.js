/* =========================================================================
   Pase UCIN — utilidades de interfaz: formularios, modales, avisos, listas
   ========================================================================= */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
function h(v) { return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
const App = { ref: todayStr() };

function toast(msg, kind = 'ok') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind; t.textContent = msg || (kind === 'err' ? 'No se pudo guardar. Revisá los campos marcados en rojo.' : '');
  $('#toasts').appendChild(t);
  const ms = kind === 'err' ? 6500 : 3200; t.onclick = () => t.remove();
  setTimeout(() => t.classList.add('out'), ms); setTimeout(() => t.remove(), ms + 500);
}

/* ------------------------------ Modales ------------------------------ */
function openModal(title, bodyHTML, { onSave, saveLabel = 'Guardar', wide = false, onOpen, onClose, cls = '' } = {}) {
  const ro = !Auth.can('edit');
  const m = document.createElement('div');
  m.className = 'modal-bg';
  m.innerHTML = `<div class="modal ${wide ? 'wide' : ''} ${cls}" role="dialog" aria-modal="true">
    <header><h3>${h(title)}</h3><button class="icon-btn" data-x aria-label="Cerrar">✕</button></header>
    <div class="modal-body">${bodyHTML}</div>
    <footer>${onSave && !ro ? `<button class="btn primary" data-save>${h(saveLabel)}</button>` : ''}<button class="btn" data-x>${onSave && !ro ? 'Cancelar' : 'Cerrar'}</button></footer></div>`;
  document.body.appendChild(m);
  const close = () => { m.remove(); if (onClose) onClose(); };
  m._close = close;
  $$('[data-x]', m).forEach(b => b.onclick = close);
  m.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  if (onSave && !ro) $('[data-save]', m).onclick = async () => {
    try { const r = await onSave(m); if (r !== false) close(); } catch (e) { console.error(e); toast(e.message || String(e), 'err'); }
  };
  const first = $('input:not([type=hidden]):not([disabled]),select,textarea', m); if (first) setTimeout(() => first.focus(), 30);
  if (onOpen) onOpen(m);
  return m;
}
function confirmBox(msg) { return Promise.resolve(window.confirm(msg)); }

/* ------------------------------ Formularios ------------------------------
   def: { k, l, t: text|num|date|time|dt|area|sel|checks|hidden, u: unidad, o: opciones, w: 2|3 (ancho), ph, req, help }
--------------------------------------------------------------------------- */
function fieldHTML(d, val, ro) {
  const id = 'f_' + d.k + '_' + Math.random().toString(36).slice(2, 7);
  const dis = ro ? 'disabled' : '';
  const empty = !has(val) || (Array.isArray(val) && !val.length);
  const cls = `fld w${d.w || 1} ${empty ? 'is-empty' : ''}`;
  const lab = `<label for="${id}">${h(d.l)}${d.req ? ' <span class="req">*</span>' : ''}${d.u ? ` <span class="unit">${h(d.u)}</span>` : ''}</label>`;
  const help = d.help ? `<small class="help">${h(d.help)}</small>` : '';
  const v = val ?? '';
  switch (d.t) {
    case 'hidden': return `<input type="hidden" name="${d.k}" value="${h(v)}">`;
    case 'area': return `<div class="${cls}">${lab}<textarea id="${id}" name="${d.k}" rows="${d.rows || 2}" ${dis} placeholder="${h(d.ph || '')}">${h(v)}</textarea>${help}</div>`;
    case 'sel': return `<div class="${cls}">${lab}<select id="${id}" name="${d.k}" ${dis}>${['', ...d.o.filter(x => x !== '')].map(o => `<option ${String(o) === String(v) ? 'selected' : ''} value="${h(o)}">${o === '' ? '—' : h(o)}</option>`).join('')}</select>${help}</div>`;
    case 'checks': return `<div class="${cls}"><span class="lbl">${h(d.l)}</span><div class="checks">${d.o.map(o => `<label class="chk"><input type="checkbox" name="${d.k}" value="${h(o)}" ${(val || []).includes(o) ? 'checked' : ''} ${dis}> ${h(o)}</label>`).join('')}</div>${help}</div>`;
    case 'num': return `<div class="${cls}">${lab}<input id="${id}" name="${d.k}" type="text" inputmode="decimal" autocomplete="off" value="${h(v)}" ${dis} placeholder="${h(d.ph || '')}">${help}</div>`;
    case 'date': return `<div class="${cls}">${lab}<input id="${id}" name="${d.k}" type="date" value="${h(v)}" ${dis}>${help}</div>`;
    case 'time': return `<div class="${cls}">${lab}<input id="${id}" name="${d.k}" type="time" value="${h(v)}" ${dis}>${help}</div>`;
    case 'dt': return `<div class="${cls}">${lab}<input id="${id}" name="${d.k}" type="datetime-local" value="${h(v)}" ${dis}>${help}</div>`;
    default: return `<div class="${cls}">${lab}<input id="${id}" name="${d.k}" type="text" autocomplete="off" value="${h(v)}" ${dis} placeholder="${h(d.ph || '')}">${help}</div>`;
  }
}
function formHTML(defs, obj = {}, ro = !Auth.can('edit')) {
  return `<div class="grid">${defs.map(d => d.sec ? `<h4 class="sec w3">${h(d.sec)}</h4>` : fieldHTML(d, obj[d.k], ro)).join('')}</div>`;
}
function markBad(el, msg) {
  el.classList.add('bad'); const f = el.closest('.fld');
  if (f && !f.querySelector('.bad-msg')) f.insertAdjacentHTML('beforeend', `<small class="bad-msg">${h(msg)}</small>`);
  el.addEventListener('input', () => { el.classList.remove('bad'); f && f.querySelector('.bad-msg') && f.querySelector('.bad-msg').remove(); }, { once: true });
  try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
}
function readForm(root, defs) {
  $$('.bad', root).forEach(x => x.classList.remove('bad')); $$('.bad-msg', root).forEach(x => x.remove());
  const out = {};
  defs.filter(d => d.k).forEach(d => {
    if (d.t === 'checks') { out[d.k] = $$(`input[name="${d.k}"]:checked`, root).map(x => x.value); return; }
    const el = $(`[name="${d.k}"]`, root); if (!el) return;
    let v = el.value.trim();
    if (d.t === 'num') {
      if (v === '') { out[d.k] = null; return; }
      const n = num(v);
      if (n === null) { markBad(el, 'Solo números (ej.: 12,5)'); throw new Error(`"${d.l}": debe ser un número. Ahora dice "${v}"`); }
      out[d.k] = n;
    } else out[d.k] = v === '' ? null : v;
  });
  defs.filter(d => d.req).forEach(d => { if (!has(out[d.k])) { const el = $(`[name="${d.k}"]`, root); if (el) markBad(el, 'Obligatorio'); throw new Error(`Falta completar: ${d.l}`); } });
  return out;
}

/* Valor calculado visible con su fórmula */
function calcHTML(label, c, unitHint = '') {
  if (!c) return `<div class="calc empty"><span>${h(label)}</span><b>—</b><small>no calculable: faltan datos de entrada${unitHint ? ' (' + h(unitHint) + ')' : ''}</small></div>`;
  return `<div class="calc"><span>${h(label)} <i class="fx" title="Valor calculado">ƒ</i></span><b>${h(c.txt)}</b><small>${h(c.f)}</small></div>`;
}

/* Líneas del pase → HTML */
function linesHTML(lines) {
  return lines.map(l => {
    const cls = [l.c ? 'ln-calc' : '', l.m ? 'ln-sd' : '', l.b ? 'ln-b' : '', l.r ? 'ln-red' : ''].join(' ');
    return `<div class="ln ${cls}" ${l.f ? `title="${h(l.f)}"` : ''}>${h(l.t)}${l.s ? ` <span class="stale" title="Dato del ${fmtD(l.s, true)}: no hay carga del día">${fmtD(l.s)}</span>` : ''}${l.c ? ' <i class="fx">ƒ</i>' : ''}</div>`;
  }).join('');
}

/* Imagen: reducir y convertir a dataURL */
function fileToImage(file, max = 1600, q = 0.82) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        const sc = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', q));
      };
      img.onerror = () => rej(new Error('Imagen no válida'));
      img.src = fr.result;
    };
    fr.onerror = () => rej(fr.error);
    fr.readAsDataURL(file);
  });
}
function downloadText(name, text, mime = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/* ------------------------- Lista editable genérica -------------------------
   cfg: { store, pid, defs, title, rows(items)->items, row(item)->html, defaults(), beforeSave(obj, root), extraForm(item) }
--------------------------------------------------------------------------- */
async function crudList(container, cfg) {
  const ro = !Auth.can('edit');
  const items = cfg.rows(await DB.byPatient(cfg.store, cfg.pid));
  container.innerHTML = `<div class="list-head"><h4>${h(cfg.title)} <span class="count">${items.length}</span></h4>
      ${ro ? '' : `<button class="btn primary sm" data-add>+ Agregar</button>`}${cfg.headExtra || ''}</div>
    ${items.length ? `<div class="items">${items.map(it => `<div class="item ${cfg.cls ? cfg.cls(it) : ''}" data-id="${it.id}">${cfg.row(it)}
        <div class="item-actions">${ro ? `<button class="btn sm" data-edit>Ver</button>` : `<button class="btn sm" data-edit>Editar</button><button class="btn sm danger" data-del>Eliminar</button>`}</div></div>`).join('')}</div>`
      : `<p class="empty-msg">Sin registros.</p>`}`;
  const edit = (item) => {
    const obj = item ? structuredClone(item) : Object.assign({ patientId: cfg.pid }, cfg.defaults ? cfg.defaults() : {});
    openModal((item ? 'Editar · ' : 'Nuevo · ') + cfg.title, formHTML(cfg.defs, obj) + (cfg.extraForm ? cfg.extraForm(obj) : ''), {
      wide: cfg.wide, onOpen: cfg.onOpen ? (m) => cfg.onOpen(m, obj) : null,
      onSave: async (m) => {
        const data = readForm(m, cfg.defs);
        Object.assign(obj, data);
        if (cfg.beforeSave) await cfg.beforeSave(obj, m);
        await DB.put(cfg.store, obj);
        toast('Guardado'); cfg.after ? cfg.after() : crudList(container, cfg);
      }
    });
  };
  const add = $('[data-add]', container); if (add) add.onclick = () => edit(null);
  $$('.item', container).forEach(el => {
    const it = items.find(x => x.id === el.dataset.id);
    $('[data-edit]', el).onclick = () => edit(it);
    const del = $('[data-del]', el);
    if (del) del.onclick = async () => {
      if (!await confirmBox('¿Eliminar este registro? Quedará constancia en la auditoría.')) return;
      await DB.del(cfg.store, it.id); toast('Eliminado'); cfg.after ? cfg.after() : crudList(container, cfg);
    };
  });
  if (cfg.onRender) cfg.onRender(container, items);
}

function badge(txt, kind = '') { return txt ? `<span class="badge ${kind}">${h(txt)}</span>` : ''; }
function supportBadge(s) {
  if (!s) return '<span class="badge muted">s/d</span>';
  const k = isVentilated(s) ? 'red' : isNonInvasive(s) ? 'amber' : 'green';
  return badge(s, k);
}
function complexBadge(c) { return badge(c || 'Sin clasificar', { 'Crítico': 'red solid', 'Alta': 'amber', 'Intermedia': 'blue', 'Baja': 'green' }[c] || 'muted'); }
