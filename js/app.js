/* =========================================================================
   Pase UCIN — aplicación (arranque, sesión, navegación y vistas)
   ========================================================================= */
'use strict';

let lastActivity = Date.now();
function startApp() {
  document.body.className = Auth.can('edit') ? '' : 'ro';
  $('#app').innerHTML = `
  <header class="top">
    <button class="icon-btn back-btn" id="backBtn" aria-label="Volver a la página anterior" title="Volver">←</button>
    <button class="icon-btn menu-btn" id="menuBtn" aria-label="Menú">☰</button>
    <a class="brand" href="#/panel"><span class="logo">PU</span><div><b>Pase ${h(Settings.get().unitName)}</b><small id="refLabel"></small></div></a>
    <div class="search"><input id="q" placeholder="Buscar paciente, cama, HC o diagnóstico…" autocomplete="off"><div id="qres" class="qres"></div></div>
    <label class="refdate" title="Fecha de trabajo: los datos diarios se cargan y el pase se genera para esta fecha">Fecha<input type="date" id="refDate" value="${App.ref}"></label>
    <div class="user"><span>${h(Auth.user.name)}<small>${h(ROLES[Auth.user.role])} · <i id="syncState" class="sync-state"></i></small></span><button class="btn sm" id="logout">Salir</button></div>
  </header>
  <nav class="side" id="side">
    <a href="#/panel" data-nav="panel">▦ Panel</a>
    <a href="#/censo" data-nav="censo">☰ Censo UCIN</a>
    <a href="#/pase" data-nav="pase">⎙ Pase diario</a>
    <a href="#/paciente/nuevo" data-nav="nuevo" class="edit-only">＋ Nuevo paciente</a>
    <hr>
    <a href="#/obstetricia" data-nav="obstetricia">♀ Alto/bajo riesgo obst.</a>
    <a href="#/perinatologia" data-nav="perinatologia">◎ Perinatología</a>
    <hr>
    <a href="#/comparar" data-nav="comparar">⇄ Comparar fechas</a>
    <a href="#/auditoria" data-nav="auditoria">⌚ Auditoría</a>
    <a href="#/config" data-nav="config">⚙ Configuración</a>
    <small class="ver">v2.10.6</small>
    <hr class="side-logout"><a href="#" class="side-logout" id="logout2">⎋ Salir (${h(Auth.user.name)})</a>
  </nav>
  <main id="view"></main>`;
  $('#refDate').onchange = (e) => { App.ref = e.target.value || todayStr(); updateRefLabel(); route(); };
  $('#logout').onclick = $('#logout2').onclick = (e) => { if (e) e.preventDefault(); fullLogout(); };
  $('#menuBtn').onclick = () => $('#side').classList.toggle('open');
  setupSearch(); updateRefLabel(); Sync.status(navigator.onLine ? 'ok' : 'offline');
  ['click', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, () => lastActivity = Date.now(), { passive: true }));
  App.navDepth = 0;
  window.onhashchange = () => { App.section = null; $$('.modal-bg').forEach(m => m.remove()); if (App.goingBack) App.goingBack = false; else App.navDepth++; route(); };
  $('#backBtn').onclick = () => {
    const open = $$('.modal-bg'); if (open.length) { const m = open[open.length - 1]; m._close ? m._close() : m.remove(); return; }
    if (App.navDepth > 0) { App.navDepth--; App.goingBack = true; history.back(); }
    else location.hash = '#/panel';
  };
  route();
}
/* Si la app queda abierta y cambia el día, la fecha de trabajo pasa sola al día nuevo (solo si estaba en "hoy") */
let _lastToday = todayStr();
function checkDayChange() {
  const t = todayStr(); if (t === _lastToday) return;
  const wasToday = App.ref === _lastToday; _lastToday = t;
  if (wasToday && !document.querySelector('.modal-bg')) { App.ref = t; const r = $('#refDate'); if (r) r.value = t; updateRefLabel(); route(); toast('Nuevo día: ' + fmtD(t, true) + '. Cargá los pesos del día.'); }
}
setInterval(checkDayChange, 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDayChange(); });
function updateRefLabel() { const l = $('#refLabel'); if (l) l.textContent = (App.ref === todayStr() ? 'Hoy ' : 'Fecha de trabajo ') + fmtD(App.ref, true); }

setInterval(() => {
  if (!Auth.user) return;
  const min = num(Settings.get().autoLockMin) || 15;
  if (Date.now() - lastActivity > min * 60000) lockScreen();
}, 30000);

/* ------------------------------ Búsqueda ------------------------------ */
function setupSearch() {
  const q = $('#q'), box = $('#qres');
  q.oninput = async () => {
    const t = q.value.trim().toLowerCase();
    if (t.length < 2) { box.innerHTML = ''; box.classList.remove('on'); return; }
    const pts = await DB.all('patients');
    const hits = pts.filter(x => [x.cama, x.apellido, x.nombre, x.hc, x.dxPrincipales, x.dxSecundarios].some(v => String(v || '').toLowerCase().includes(t))).slice(0, 12);
    box.innerHTML = hits.length ? hits.map(x => `<a href="#/paciente/${x.id}/resumen">Cama ${h(x.cama)} · <b>${h(ptName(x))}</b> ${x.hc ? '· HC ' + h(x.hc) : ''} ${x.estado === 'Egresado' ? '<span class="badge muted">egresado</span>' : ''}<small>${h((x.dxPrincipales || '').slice(0, 90))}</small></a>`).join('') : '<p>Sin resultados</p>';
    box.classList.add('on');
  };
  q.onblur = () => setTimeout(() => box.classList.remove('on'), 200);
  q.onfocus = () => { if (q.value.trim().length >= 2) box.classList.add('on'); };
}

/* ------------------------------ Router ------------------------------ */
const ROUTES = [
  [/^#?\/?$/, () => viewDashboard(), 'panel'],
  [/^#\/panel$/, () => viewDashboard(), 'panel'],
  [/^#\/censo$/, () => viewCenso(), 'censo'],
  [/^#\/pase$/, () => viewPase(), 'pase'],
  [/^#\/paciente\/nuevo$/, () => viewPatient(null, 'ident'), 'nuevo'],
  [/^#\/paciente\/([^/]+)(?:\/(\w+))?$/, m => viewPatient(m[1], m[2] || 'resumen'), 'censo'],
  [/^#\/obstetricia$/, () => viewObsList(), 'obstetricia'],
  [/^#\/obstetricia\/([^/]+)$/, m => viewObsForm(m[1]), 'obstetricia'],
  [/^#\/perinatologia$/, () => viewPeriList(), 'perinatologia'],
  [/^#\/perinatologia\/([^/]+)$/, m => viewPeriForm(m[1]), 'perinatologia'],
  [/^#\/comparar(?:\/([^/]+))?$/, m => viewCompare(m[1]), 'comparar'],
  [/^#\/auditoria$/, () => viewAudit(), 'auditoria'],
  [/^#\/config$/, () => viewConfig(), 'config']
];
async function route() {
  if (!Auth.user) return;
  const hash = location.hash || '#/panel';
  $('#side').classList.remove('open');
  for (const [re, fn, nav] of ROUTES) {
    const m = hash.match(re);
    if (m) {
      $$('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === nav));
      const bb = $('#backBtn'); if (bb) bb.style.visibility = (hash === '#/panel' || hash === '#/' || hash === '#' || hash === '') && !$('.modal-bg') ? 'hidden' : 'visible';
      try { await fn(m); } catch (e) { console.error(e); $('#view').innerHTML = `<div class="card err">Error: ${h(e.message)}</div>`; }
      await refreshSection();
      window.scrollTo(0, 0);
      return;
    }
  }
  location.hash = '#/panel';
}
const VIEW = () => $('#view');

/* ============================== PANEL ============================== */
async function viewDashboard() {
  const ctx = await loadCtx(App.ref);
  const pts = ctx.internados;
  const sup = pts.map(p => { const r = latestRespDaily(ctx, p.id, App.ref); return r ? r.resp.soporte : null; });
  const ventil = pts.filter((p, i) => isVentilated(sup[i]));
  const nonInv = pts.filter((p, i) => isNonInvasive(sup[i]));
  const atb = pts.filter(p => activeMeds(ctx, p.id, App.ref).some(m => m.categoria === 'Antibióticos'));
  const cultP = pts.filter(p => list(ctx, 'cultures', p.id).some(c => c.estado === 'Pendiente'));
  const pendP = pts.filter(p => list(ctx, 'pendings', p.id).some(x => x.estado === 'Pendiente' && x.tipo === 'proximo'));
  const crit = pts.filter(p => p.complejidad === 'Crítico');
  const altas = pts.filter(p => p.altaPrevista);
  const recientes = pts.filter(p => p.fechaIngreso && diffDays(p.fechaIngreso, App.ref) <= 2 && diffDays(p.fechaIngreso, App.ref) >= 0);
  const alerts = computeAlerts(ctx);
  const lb = Settings.get().lastBackup;
  const card = (n, l, k, f) => `<button class="stat ${k}" data-filter="${f || ''}"><b>${n}</b><span>${l}</span></button>`;

  VIEW().innerHTML = `
  <div class="page-head"><h1>Panel UCIN</h1><span class="muted">${fmtD(App.ref, true)}</span>
    <div class="actions"><a class="btn primary" href="#/pase">⎙ Generar pase</a><a class="btn edit-only" href="#/paciente/nuevo">＋ Nuevo paciente</a></div></div>
  ${Auth.can('admin') && (!lb || diffDays(lb.slice(0, 10), todayStr()) > 7) ? `<div class="banner info">Último respaldo propio: ${lb ? fmtStamp(lb) : 'nunca'}. El pase está en la nube, pero conviene <a href="#/config">descargar un respaldo cifrado</a> cada tanto.</div>` : ''}
  <div class="stats">
    ${card(pts.length, 'Internados', 'blue', 'all')}${card(crit.length, 'Críticos', 'red', 'crit')}${card(ventil.length, 'Ventilación invasiva', 'red', 'vent')}
    ${card(nonInv.length, 'Soporte no invasivo', 'amber', 'noinv')}${card(atb.length, 'Con antibióticos', 'blue', 'atb')}${card(cultP.length, 'Cultivos pendientes', 'amber', 'cult')}
    ${card(pendP.length, 'Con pendientes próximos', 'blue', 'pend')}${card(altas.length, 'Altas previstas', 'green', 'alta')}${card(recientes.length, 'Ingresos ≤48 h', 'green', 'rec')}
  </div>
  <div class="cols2">
    <section class="card"><h3>Distribución por cama</h3>
      ${pts.length ? `${SECTORS.concat([...new Set(pts.map(sectorOf))].filter(x => !SECTORS.includes(x))).filter(sc => pts.some(p => sectorOf(p) === sc)).map(sc => `<div class="bed-sec ${secCls({ sector: sc })}"><h4>${h(sc)} <small>${pts.filter(p => sectorOf(p) === sc).length} pacientes</small></h4><div class="beds">${pts.map((p, i) => sectorOf(p) !== sc ? '' : (() => {
        const { d } = dailyFor(ctx, p.id, App.ref), eg = Calc.egCorr(p, App.ref), na = alerts.filter(a => a.pid === p.id).length;
        return `<a class="bed ${secCls(p)} ${p.complejidad === 'Crítico' ? 'crit' : ''}" href="#/paciente/${p.id}/resumen">
          <div class="bed-top"><b>${h(p.cama || '?')}</b>${na ? `<span class="badge amber" title="Alertas">⚑ ${na}</span>` : ''}</div>
          <div class="bed-name">${h(ptName(p))}</div>
          <div class="bed-meta">${eg ? 'EGc ' + h(eg.txt) : ''} ${d && has(d.peso) ? '· ' + d.peso + ' g' : ''}</div>
          <div>${supportBadge(sup[i])} ${p.complejidad ? complexBadge(p.complejidad) : ''}</div></a>`;
      })()).join('')}</div></div>`).join('')}` : `<p class="empty-msg">No hay pacientes internados. <a href="#/paciente/nuevo" class="edit-only">Cargar el primero</a> o cargar datos de demostración en <a href="#/config">Configuración</a>.</p>`}
    </section>
    <section class="card"><h3>Alertas informativas <span class="count">${new Set(alerts.map(a => a.pid)).size} pacientes · ${alerts.length}</span></h3>
      <p class="muted small">No modifican ni suspenden tratamientos. Umbrales configurables en Configuración.</p>
      ${alerts.length ? alertGroupsHTML(alerts) : '<p class="empty-msg">Sin alertas.</p>'}
      ${recientes.length ? `<h4>Ingresos recientes</h4><ul class="plain">${recientes.map(p => `<li><a href="#/paciente/${p.id}/resumen">Cama ${h(p.cama)} · ${h(ptName(p))}</a> — ingreso ${fmtD(p.fechaIngreso)}</li>`).join('')}</ul>` : ''}
      ${altas.length ? `<h4>Altas previstas</h4><ul class="plain">${altas.sort((a, b) => a.altaPrevista.localeCompare(b.altaPrevista)).map(p => `<li><a href="#/paciente/${p.id}/resumen">Cama ${h(p.cama)} · ${h(ptName(p))}</a> — ${fmtD(p.altaPrevista)}</li>`).join('')}</ul>` : ''}
    </section>
  </div>`;
  const groups = { crit, vent: ventil, noinv: nonInv, atb, cult: cultP, pend: pendP, alta: altas, rec: recientes, all: pts };
  $$('.stat').forEach(b => b.onclick = () => {
    const g = groups[b.dataset.filter] || [];
    openModal(b.querySelector('span').textContent, g.length ? `<ul class="plain">${g.map(p => `<li><a href="#/paciente/${p.id}/resumen" onclick="this.closest('.modal-bg').remove()">Cama ${h(p.cama)} · ${h(ptName(p))}</a></li>`).join('')}</ul>` : '<p class="empty-msg">Ninguno.</p>');
  });
}

/* ============================== CENSO ============================== */
const censoFilter = { cama: '', egMin: '', egMax: '', dx: '', soporte: '', complejidad: '', sector: '', egresados: false };
async function viewCenso() {
  const ctx = await loadCtx(App.ref);
  const sectors = [...new Set(ctx.patients.map(sectorOf))].sort((a, b) => SECTORS.indexOf(a) - SECTORS.indexOf(b));
  VIEW().innerHTML = `<div class="page-head"><h1>Censo UCIN</h1><div class="actions"><button class="btn" id="cxls">Excel</button><a class="btn primary edit-only" href="#/paciente/nuevo">＋ Nuevo paciente</a></div></div>
  <div class="card filters">
    <label>Cama<input id="fc" value="${h(censoFilter.cama)}"></label>
    <label>EG nac. desde<input id="fmin" inputmode="decimal" value="${h(censoFilter.egMin)}" placeholder="sem"></label>
    <label>hasta<input id="fmax" inputmode="decimal" value="${h(censoFilter.egMax)}" placeholder="sem"></label>
    <label>Diagnóstico<input id="fdx" value="${h(censoFilter.dx)}"></label>
    <label>Soporte<select id="fsop"><option value="">Todos</option><option value="__inv">Invasivo (VMI/VAFO)</option><option value="__noinv">No invasivo</option>${CAT.soporte.map(s => `<option ${censoFilter.soporte === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
    <label>Complejidad<select id="fcx"><option value="">Todas</option>${CAT.complejidad.map(s => `<option ${censoFilter.complejidad === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
    <label>Sector<select id="fsec"><option value="">Todos</option>${sectors.map(s => `<option ${censoFilter.sector === s ? 'selected' : ''}>${h(s)}</option>`).join('')}</select></label>
    <label class="chk"><input type="checkbox" id="feg" ${censoFilter.egresados ? 'checked' : ''}> Incluir egresados</label>
  </div>
  <div class="card"><div class="table-wrap"><table class="tbl" id="ctbl"></table></div></div>`;
  if (censoFilter.soporte.startsWith('__')) $('#fsop').value = censoFilter.soporte;
  const render = () => {
    Object.assign(censoFilter, { cama: $('#fc').value.trim(), egMin: $('#fmin').value, egMax: $('#fmax').value, dx: $('#fdx').value.trim().toLowerCase(), soporte: $('#fsop').value, complejidad: $('#fcx').value, sector: $('#fsec').value, egresados: $('#feg').checked });
    const rows = (censoFilter.egresados ? ctx.patients.slice().sort(bedSort) : ctx.internados).map(p => {
      const rd = latestRespDaily(ctx, p.id, App.ref); return { p, sop: rd ? rd.resp.soporte : null, d: dailyFor(ctx, p.id, App.ref).d };
    }).filter(({ p, sop }) => {
      const f = censoFilter, eg = num(p.egNacSem);
      if (f.cama && !String(p.cama || '').toLowerCase().includes(f.cama.toLowerCase())) return false;
      if (num(f.egMin) !== null && (eg === null || eg < num(f.egMin))) return false;
      if (num(f.egMax) !== null && (eg === null || eg > num(f.egMax))) return false;
      if (f.dx && !((p.dxPrincipales || '') + ' ' + (p.dxSecundarios || '')).toLowerCase().includes(f.dx)) return false;
      if (f.soporte === '__inv' && !isVentilated(sop)) return false;
      if (f.soporte === '__noinv' && !isNonInvasive(sop)) return false;
      if (f.soporte && !f.soporte.startsWith('__') && sop !== f.soporte) return false;
      if (f.complejidad && p.complejidad !== f.complejidad) return false;
      if (f.sector && sectorOf(p) !== f.sector) return false;
      return true;
    });
    $('#ctbl').innerHTML = `<thead><tr><th>Cama</th><th>Paciente</th><th>HC</th><th>EG nac / PN</th><th>EG corr <i class="fx">ƒ</i></th><th>Edad <i class="fx">ƒ</i></th><th>Peso día</th><th>Soporte</th><th>Diagnósticos</th><th>Complejidad</th><th>Día int. <i class="fx">ƒ</i></th></tr></thead>
    <tbody>${rows.map(({ p, sop, d }) => `<tr class="${p.complejidad === 'Crítico' ? 'crit' : ''} ${p.estado === 'Egresado' ? 'dim' : ''}" data-id="${p.id}">
      <td><b>${h(p.cama)}</b><small>${h(sectorOf(p))}</small></td><td><b>${h(ptName(p))}</b>${p.estado === 'Egresado' ? ' <span class="badge muted">egresado</span>' : ''}</td><td>${h(p.hc || '')}</td>
      <td>${has(p.egNacSem) ? `${p.egNacSem}+${p.egNacDias || 0}` : '<span class="sd">s/d</span>'} · ${has(p.pesoNac) ? p.pesoNac + ' g' : '<span class="sd">s/d</span>'}</td>
      <td class="calcv">${h((Calc.egCorr(p, App.ref) || {}).txt || '—')}</td><td class="calcv">${h((Calc.edad(p, App.ref) || {}).txt || '—')}</td>
      <td>${d && has(d.peso) ? d.peso + ' g' + (d.date !== App.ref ? ` <span class="stale">${fmtD(d.date)}</span>` : '') : '<span class="sd">s/d</span>'}</td>
      <td>${supportBadge(sop)}</td><td class="dx">${h(p.dxPrincipales || '')}</td><td>${complexBadge(p.complejidad)}</td><td class="calcv">${h((Calc.dayN(p.fechaIngreso, App.ref) || {}).v ?? '—')}</td></tr>`).join('') || '<tr><td colspan="11" class="empty-msg">Sin pacientes con estos filtros.</td></tr>'}</tbody>`;
    $$('#ctbl tbody tr[data-id]').forEach(tr => tr.onclick = () => location.hash = `#/paciente/${tr.dataset.id}/resumen`);
    $('#cxls').onclick = () => exportSimpleExcel('Censo_UCIN', ['Cama', 'Sector', 'Paciente', 'HC', 'EG nac', 'PN (g)', 'EG corr (calc)', 'Edad días (calc)', 'Peso día (g)', 'Soporte', 'Dx principales', 'Complejidad'],
      rows.map(({ p, sop, d }) => [p.cama, sectorOf(p), ptName(p), p.hc, has(p.egNacSem) ? `${p.egNacSem}+${p.egNacDias || 0}` : '', num(p.pesoNac), (Calc.egCorr(p, App.ref) || {}).txt || '', (Calc.edad(p, App.ref) || {}).v ?? '', num(d && d.peso), sop || '', p.dxPrincipales || '', p.complejidad || '']));
  };
  $$('.filters input, .filters select').forEach(el => el.oninput = el.onchange = render);
  render();
}

/* ============================== PASE ============================== */
const paseOpts = { scope: 'censo', value: '' };
async function viewPase() {
  const ctx = await loadCtx(App.ref);
  const pts = ctx.internados;
  const sectors = [...new Set(pts.map(sectorOf))];
  VIEW().innerHTML = `<div class="page-head no-print"><h1>Pase diario</h1>
    <div class="actions"><button class="btn" id="pPrint">⎙ Imprimir</button><button class="btn" id="pPdf">PDF</button><button class="btn" id="pXls">Excel</button></div></div>
  <div class="card filters no-print">
    <label>Vista<select id="pScope"><option value="censo">Censo completo (todos los sectores)</option><option value="sector">Por sector</option><option value="cama">Por cama</option><option value="paciente">Por paciente</option></select></label>
    <label id="pValWrap">Selección<select id="pVal"></select></label>
    <label class="wide">Nota del día (encabezado)<input id="pNote" placeholder="Ej.: NPT: inicio vence 09/12" ${Auth.can('edit') ? '' : 'disabled'}></label>
    <label>Hoja PDF<select id="pPage"><option value="legal">Oficio / Legal</option><option value="a4">A4</option><option value="a3">A3</option></select></label>
    <span class="legend">Tocá una celda para editarla · <span class="ln-calc">ƒ calculado</span> · <span class="sd">s/d sin dato</span> · <span class="stale">dd/mm</span> dato de otro día · <span class="critbox"></span> crítico</span>
  </div>
  <div class="pase-tools no-print"><div id="paseIdx" class="pase-idx" hidden></div>
    <label class="chk compact-sw"><input type="checkbox" id="pCompact" ${paseCompact ? 'checked' : ''}> Ver solo los nombres (tocá un paciente para abrirlo)</label></div>
  <div id="paseOut"></div><button type="button" class="to-top no-print" id="toTop" title="Volver arriba">▲</button>`;
  $('#pCompact').onchange = () => { paseCompact = $('#pCompact').checked; try { localStorage.setItem('paseCompact', paseCompact ? '1' : ''); } catch (e) {} render(); };
  $('#toTop').onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  $('#pNote').value = await getUnitNote(App.ref);
  $('#pNote').onchange = async () => { await setUnitNote(App.ref, $('#pNote').value.trim()); render(); toast('Nota guardada'); };
  $('#pScope').value = paseOpts.scope; $('#pPage').value = Settings.get().pdfPage || 'legal';
  const fillVal = () => {
    const s = $('#pScope').value, sel = $('#pVal');
    $('#pValWrap').style.display = s === 'censo' ? 'none' : '';
    const opts = s === 'sector' ? sectors.map(x => [x, x]) : s === 'cama' ? pts.map(p => [p.id, 'Cama ' + p.cama]) : s === 'paciente' ? pts.slice().sort((a, b) => ptName(a).localeCompare(ptName(b))).map(p => [p.id, ptName(p) + ' (cama ' + p.cama + ')']) : [];
    sel.innerHTML = opts.map(([v, l]) => `<option value="${h(v)}">${h(l)}</option>`).join('') || '<option value="">(sin opciones)</option>';
    if (opts.some(o => o[0] === paseOpts.value)) sel.value = paseOpts.value;
  };
  const meta = {};
  let rows = [];
  const render = () => {
    paseOpts.scope = $('#pScope').value; paseOpts.value = $('#pVal').value;
    let sel = pts;
    if (paseOpts.scope === 'sector') sel = pts.filter(p => sectorOf(p) === paseOpts.value);
    if (paseOpts.scope === 'cama' || paseOpts.scope === 'paciente') sel = pts.filter(p => p.id === paseOpts.value);
    rows = sel.map(p => buildPaseRow(ctx, p));
    Object.assign(meta, {
      ref: App.ref, note: $('#pNote').value.trim(), generated: new Date().toISOString(), user: Auth.user.name,
      scope: { censo: 'Censo completo', sector: 'Sector ' + paseOpts.value, cama: 'Cama ' + (sel[0] ? sel[0].cama : ''), paciente: 'Paciente: ' + (sel[0] ? ptName(sel[0]) : '') }[paseOpts.scope],
      scopeFile: { censo: 'censo', sector: 'sector_' + paseOpts.value, cama: 'cama_' + (sel[0] ? sel[0].cama : ''), paciente: 'cama_' + (sel[0] ? sel[0].cama : '') }[paseOpts.scope].replace(/[^\w-]+/g, '_')
    });
    $('#paseOut').innerHTML = `<div class="pase-doc">
      <div class="pase-title"><h2>${h(paseTitle(meta))}</h2>${meta.note ? `<b class="unit-note">${h(meta.note)}</b>` : ''}<span>${h(meta.scope)} · ${rows.length} paciente(s) · generado ${fmtStamp(meta.generated)} por ${h(meta.user)}</span></div>
      ${rows.length ? `<div class="table-wrap"><table class="pase"><thead><tr>${PASE_COLS.map((c, i) => `<th>${i + 1}. ${h(c)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r, ri) => `${new Set(rows.map(x => sectorOf(x.pt))).size > 1 && (ri === 0 || sectorOf(rows[ri - 1].pt) !== sectorOf(r.pt)) ? `<tr class="sec-row ${secCls(r.pt)}"><th colspan="${PASE_COLS.length}">Sector ${h(sectorOf(r.pt))}</th></tr>` : ''}<tr id="pr-${r.pt.id}" class="pt-row ${secCls(r.pt)} ${r.crit ? 'crit' : ''} ${paseCompact ? 'compact' : ''}">${r.cols.map((c, i) => `<td class="editable" data-pid="${r.pt.id}" data-col="${i}" data-label="${i + 1}. ${h(PASE_COLS[i])}">${i === 0 ? `<button type="button" class="tog-card no-print" data-tog title="Mostrar / ocultar el detalle">▾</button><a class="open-ficha no-print" href="#/paciente/${r.pt.id}/resumen" title="Abrir ficha completa">ficha ↗</a>` : ''}${i === 8 ? (() => { const n = studyImgs(ctx, r.pt.id).reduce((a, x) => a + x.imgs.length, 0); return n ? `<button type="button" class="img-btn no-print" data-imgs="${r.pt.id}" title="Ver imágenes (Rx, ecos)">🩻 Ver Rx / imágenes (${n})</button>` : ''; })() : ''}${linesHTML(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
      : '<p class="empty-msg">No hay pacientes para esta selección.</p>'}
      <p class="pase-foot">Confidencial — información clínica protegida (Ley 25.326). Documento de organización: no reemplaza la historia clínica.</p></div>`;
    $$('#paseOut td.editable').forEach(td => td.onclick = (e) => { if (e.target.closest('a')) return; const tr = td.closest('tr'); if (tr.classList.contains('compact')) { tr.classList.remove('compact'); return; } openSection(td.dataset.pid, COL_TAB[td.dataset.col]); });
    // índice rápido de pacientes (salta a la tarjeta)
    const idx = $('#paseIdx');
    if (rows.length > 1) {
      let last = null;
      idx.innerHTML = rows.map(r => { const sc = sectorOf(r.pt); const lab = sc !== last ? `<span class="idx-sec">${h({ UCIN: 'UCIN', Intermedia: 'Interm.', Prealta: 'Prealta', 'Internación conjunta': 'Int. conj.' }[sc] || sc)}</span>` : ''; last = sc;
        return lab + `<button type="button" class="idx-chip ${secCls(r.pt)} ${r.crit ? 'crit' : ''}" data-go="${r.pt.id}"><b>${h(r.pt.cama)}</b> ${h((r.pt.apellido || '').split(' ')[0])}</button>`; }).join('');
      idx.hidden = false;
      $$('[data-go]', idx).forEach(b => b.onclick = () => { const tr = document.getElementById('pr-' + b.dataset.go); if (!tr) return;
        tr.classList.remove('compact'); const y = tr.getBoundingClientRect().top + window.scrollY - (($('header.top') || {}).offsetHeight || 0) - idx.offsetHeight - 8;
        window.scrollTo({ top: y, behavior: 'smooth' }); tr.classList.add('flash'); setTimeout(() => tr.classList.remove('flash'), 1400); });
    } else idx.hidden = true;
    $$('#paseOut [data-imgs]').forEach(b => b.onclick = (e) => { e.stopPropagation(); openImgViewer(ctx.patients.find(p => p.id === b.dataset.imgs), ctx); });
    // modo compacto: tocar el encabezado de la tarjeta la abre / cierra
    $$('#paseOut [data-tog]').forEach(b => b.onclick = (e) => { e.stopPropagation(); b.closest('tr').classList.toggle('compact'); });
  };
  $('#pScope').onchange = () => { fillVal(); render(); };
  $('#pVal').onchange = render;
  $('#pPage').onchange = async () => { const s = Settings.get(); s.pdfPage = $('#pPage').value; await Settings.save(s, false); };
  $('#pPrint').onclick = () => { render(); logAudit('pase', App.ref, 'impresión del pase', [{ campo: 'alcance', antes: '', despues: meta.scope }], null); window.print(); };
  $('#pPdf').onclick = () => { render(); exportPasePDF(rows, meta); logAudit('pase', App.ref, 'exportación PDF', [{ campo: 'alcance', antes: '', despues: meta.scope }], null); };
  $('#pXls').onclick = () => { render(); exportPaseExcel(rows, meta, ctx); logAudit('pase', App.ref, 'exportación Excel', [{ campo: 'alcance', antes: '', despues: meta.scope }], null); };
  fillVal(); render();
}

/* ============================== PACIENTE ============================== */
const PT_TABS = [['resumen', 'Resumen'], ['ident', 'Identificación'], ['balance', 'Peso y balance'], ['vias', 'Vías'], ['nutricion', 'Nutrición'], ['resp', 'Respiratorio'], ['tto', 'Tratamientos'], ['lab', 'Laboratorio'], ['cult', 'Cultivos y estudios'], ['pend', 'Pendientes'], ['hist', 'Historial']];

async function viewPatient(id, tab) {
  const pt = id ? await DB.get('patients', id) : null;
  if (id && !pt) { VIEW().innerHTML = '<div class="card">Paciente no encontrado.</div>'; return; }
  if (!pt) return renderIdent(null);
  const ctx = await loadCtx(App.ref);
  const eg = Calc.egCorr(pt, App.ref), ed = Calc.edad(pt, App.ref), di = Calc.dayN(pt.fechaIngreso, App.ref);
  const { d } = dailyFor(ctx, pt.id, App.ref);
  const rd = latestRespDaily(ctx, pt.id, App.ref);
  const nAl = computeAlerts(ctx, pt.id).length;
  VIEW().innerHTML = `<div class="pt-head ${pt.complejidad === 'Crítico' ? 'crit' : ''}">
      <div class="pt-bed ${secCls(pt)}">${h(pt.cama || '?')}<small>${h(sectorOf(pt))}</small></div>
      <div class="pt-id"><h1>${h(ptName(pt))} ${pt.estado === 'Egresado' ? '<span class="badge muted">egresado</span>' : ''}</h1>
        <div class="pt-meta">${pt.hc ? 'HC ' + h(pt.hc) + ' · ' : ''}${has(pt.egNacSem) ? `EG nac ${pt.egNacSem}+${pt.egNacDias || 0} · ` : ''}${has(pt.pesoNac) ? `PN ${pt.pesoNac} g · ` : ''}
          ${eg ? `<span class="calcv" title="${h(eg.f)}">EGc ${h(eg.txt)} ƒ</span> · ` : ''}${ed ? `<span class="calcv" title="${h(ed.f)}">${h(ed.txt)} ƒ</span> · ` : ''}${di ? `<span class="calcv" title="${h(di.f)}">internación ${h(di.txt)} ƒ</span>` : ''}</div>
        <div class="pt-dx">${h(pt.dxPrincipales || '')}</div>
        ${Auth.can('edit') ? `<div class="pt-actions">${pt.estado === 'Egresado' ? `<button class="btn sm" id="ptReing">↺ Reingresar</button>` : `<button class="btn sm" id="ptMove">⇄ Cambiar de sector / cama</button><button class="btn sm" id="ptAlta">🏠 Dar egreso (alta)</button>`}</div>` : ''}</div>
      <div class="pt-badges">${complexBadge(pt.complejidad)} ${supportBadge(rd && rd.resp.soporte)} ${d && has(d.peso) ? badge(d.peso + ' g' + (d.date !== App.ref ? ' (' + fmtD(d.date) + ')' : ''), 'blue') : ''} ${nAl ? badge('⚑ ' + nAl + ' alertas', 'amber') : ''}</div>
    </div>
    <nav class="tabs">${PT_TABS.map(([k, l]) => `<a href="#/paciente/${pt.id}/${k}" class="${k === tab ? 'active' : ''}">${l}</a>`).join('')}</nav>
    <div id="tab" class="tab-body"></div>`;
  const T = $('#tab');
  bindPtActions(pt);
  await (TAB_FNS[tab] || tabResumen)(pt, T, ctx);
}

/* Cambio de sector / cama y egreso con un toque (queda en auditoría) */
function bindPtActions(pt) {
  const mv = $('#ptMove'), al = $('#ptAlta'), re = $('#ptReing');
  if (mv) mv.onclick = () => {
    const defs = [{ k: 'sector', l: 'Pasa a sector', t: 'sel', o: SECTORS, req: true }, { k: 'cama', l: 'Cama nueva', req: true }];
    openModal('Cambiar de sector · ' + ptName(pt), `<p class="muted small">Sector actual: <b>${h(sectorOf(pt))}</b> · cama <b>${h(pt.cama || '')}</b>. Se conservan todos sus datos.</p>${formHTML(defs, { sector: sectorOf(pt), cama: pt.cama })}`, {
      onSave: async (m) => { const v = readForm(m, defs); const cur = await DB.get('patients', pt.id);
        logAudit('patients', pt.id, 'cambio de sector', [{ campo: 'sector', antes: sectorOf(cur), despues: v.sector }, { campo: 'cama', antes: cur.cama, despues: v.cama }], pt.id);
        cur.sector = v.sector; cur.cama = v.cama; await DB.put('patients', cur); toast(`${ptName(pt)} pasa a ${v.sector} · cama ${v.cama}`); route(); }
    });
  };
  if (al) al.onclick = () => {
    const defs = [{ k: 'fechaEgreso', l: 'Fecha de egreso', t: 'date', req: true }, { k: 'tipoEgreso', l: 'Tipo de egreso', t: 'sel', o: CAT.egreso, req: true }, { k: 'obsEgreso', l: 'Observaciones (destino, seguimiento)', t: 'area', w: 3 }];
    openModal('Egreso · ' + ptName(pt), `<p class="muted small">Sale del pase y del censo, pero <b>no se borra</b>: su historia queda guardada y se puede ver con "Incluir egresados" en el Censo o buscándolo por nombre/HC.</p>${formHTML(defs, { fechaEgreso: App.ref, tipoEgreso: 'Alta' })}`, {
      saveLabel: 'Confirmar egreso',
      onSave: async (m) => { const v = readForm(m, defs); const cur = await DB.get('patients', pt.id);
        logAudit('patients', pt.id, 'egreso', [{ campo: 'estado', antes: cur.estado, despues: 'Egresado' }, { campo: 'tipo', antes: '', despues: v.tipoEgreso }], pt.id);
        Object.assign(cur, v, { estado: 'Egresado' }); await DB.put('patients', cur); toast(`${ptName(pt)}: egreso registrado`); location.hash = '#/censo'; }
    });
  };
  if (re) re.onclick = async () => { if (!confirm(`¿Reingresar a ${ptName(pt)} al censo?`)) return; const cur = await DB.get('patients', pt.id);
    logAudit('patients', pt.id, 'reingreso', [{ campo: 'estado', antes: 'Egresado', despues: 'Internado' }], pt.id);
    cur.estado = 'Internado'; await DB.put('patients', cur); toast('Reingresado'); route(); };
}

function dayBar(pt, label) {
  return `<div class="daybar"><span>${h(label)} del <b>${fmtD(App.ref, true)}</b>${App.ref !== todayStr() ? ' <span class="badge amber">no es hoy</span>' : ''}</span>
    <label>Cambiar fecha <input type="date" value="${App.ref}" onchange="App.ref=this.value||todayStr();document.getElementById('refDate').value=App.ref;updateRefLabel();route()"></label></div>`;
}
async function getDaily(pid, date) { return (await DB.get('dailies', `${pid}_${date}`)) || { id: `${pid}_${date}`, patientId: pid, date }; }
async function saveDaily(pid, date, patch) { const cur = await getDaily(pid, date); Object.assign(cur, patch); await DB.put('dailies', cur); }
async function prevDailyWith(pid, date, key) {
  return (await DB.byPatient('dailies', pid)).filter(x => x.date < date && x[key] && Object.values(x[key]).some(v => has(v) && !(Array.isArray(v) && !v.length))).sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}

/* ---- Resumen ---- */
async function tabResumen(pt, T, ctx) {
  const row = buildPaseRow(ctx, pt);
  const al = computeAlerts(ctx, pt.id);
  T.innerHTML = `${al.length ? `<div class="card"><h3>Alertas</h3><ul class="alerts">${al.map(a => `<li class="al-${a.nivel}">${h(a.tipo)}: ${h(a.txt)}</li>`).join('')}</ul></div>` : ''}
   <div class="summary-grid">${PASE_COLS.map((c, i) => `<section class="card sum"><div class="sum-head"><h4>${i + 1}. ${h(c)}</h4>${i === 8 && studyImgs(ctx, pt.id).length ? `<button type="button" class="img-btn" data-imgs="${pt.id}">🩻 Ver Rx</button>` : ''}<button type="button" class="btn sm sum-edit edit-only" data-sec="${COL_TAB[i]}">✎ Editar</button></div>${linesHTML(row.cols[i]) || '<span class="sd">—</span>'}</section>`).join('')}</div>
   <p class="muted small">Pase de este paciente: <a href="#/pase" onclick="paseOpts.scope='paciente';paseOpts.value='${pt.id}'">abrir en Pase diario</a> para imprimir o exportar.</p>`;
  $$('[data-sec]', T).forEach(b => b.onclick = () => openSection(pt.id, b.dataset.sec));
  $$('[data-imgs]', T).forEach(b => b.onclick = () => openImgViewer(pt, ctx));
}

/* ---- Identificación ---- */
async function renderIdent(pt, T) {
  const isNew = !pt;
  const obj = pt ? structuredClone(pt) : { estado: 'Internado', fechaIngreso: todayStr() };
  obj.egNacTxt = egText(obj.egNacSem, obj.egNacDias);
  const target = T || VIEW();
  if (isNew) target.innerHTML = `<div class="page-head"><h1>Nuevo paciente</h1></div>`;
  const box = document.createElement('div'); box.className = 'card'; target.appendChild(box);
  const calcs = pt ? `<div class="calcs">${calcHTML('EG corregida', Calc.egCorr(pt, App.ref), 'EG al nacer y fecha de nacimiento')}${calcHTML('Edad cronológica', Calc.edad(pt, App.ref), 'fecha de nacimiento')}${calcHTML('Día de internación', Calc.dayN(pt.fechaIngreso, App.ref), 'fecha de ingreso')}</div>` : '';
  box.innerHTML = `<form id="pf">${calcs}${formHTML(F_PATIENT, obj)}${!isNew ? `<details class="egreso"><summary>Egreso / estado</summary>${formHTML(F_EGRESO, obj)}</details>` : ''}
    <div class="form-actions edit-only"><button class="btn primary">Guardar</button>${!isNew && Auth.can('admin') ? '<button type="button" class="btn danger" id="delPt">Eliminar paciente</button>' : ''}</div></form>`;
  $('#pf').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const data = readForm(box, F_PATIENT);
      if (!isNew) Object.assign(data, readForm(box, F_EGRESO));
      const eg = parseEG(data.egNacTxt, 'EG al nacer'); data.egNacSem = eg.sem; data.egNacDias = eg.dias; delete data.egNacTxt;
      if (data.estado === 'Egresado' && !data.fechaEgreso) throw new Error('Cargue la fecha de egreso');
      Object.assign(obj, data);
      const saved = await DB.put('patients', obj);
      toast('Paciente guardado');
      if (App.section) { route(); return; }
      location.hash = `#/paciente/${saved.id}/${isNew ? 'resumen' : 'ident'}`;
      if (!isNew) route();
    } catch (err) { toast(err.message, 'err'); }
  };
  const del = $('#delPt');
  if (del) del.onclick = async () => {
    if (prompt(`Para eliminar definitivamente a ${ptName(pt)} y todos sus registros escriba ELIMINAR.\n(Para un egreso normal use "Egreso / estado").`) !== 'ELIMINAR') return;
    for (const s of PATIENT_STORES) for (const r of await DB.byPatient(s, pt.id)) await DB.del(s, r.id);
    await DB.del('patients', pt.id); toast('Paciente eliminado'); location.hash = '#/censo';
  };
}

/* ---- Peso y balance ---- */
async function tabBalance(pt, T, ctx) {
  const d = await getDaily(pt.id, App.ref);
  const prev = prevWeighed(ctx, pt.id, App.ref);
  const wc = weightCourse(ctx, pt, App.ref);
  T.innerHTML = `<div class="card">${dayBar(pt, 'Datos')}
    <form id="pnf" class="pn-box"><h4 class="sec" style="margin-top:0">Antropometría al nacer</h4><div class="grid">${PN_DEFS.map(f => fieldHTML(f, pt[f.k], !Auth.can('edit'))).join('')}<div class="fld edit-only"><label>&nbsp;</label><button class="btn">Guardar datos al nacer</button></div></div></form>
    <h4 class="sec">Evolución respecto del peso de nacimiento</h4>
    <div class="calcs">${calcHTML('Diferencia con el PN', Calc.vsPN(pt, d), 'PN, fecha de nacimiento y peso del día')}${calcHTML('Velocidad desde el nacimiento', Calc.velPN(pt, d), 'PN y peso del día')}
      ${wc && wc.nadir ? calcHTML('Descenso máximo (nadir)', wc.nadir) : ''}${wc && wc.recup ? calcHTML('Recuperación del PN', wc.recup) : ''}</div>
    <h4 class="sec">Progresión de peso y crecimiento ponderal</h4>${weightProgressHTML(pt, ctx)}
    <h4 class="sec">Peso y balance del día</h4>${!has(d.peso) ? `<div class="banner-warn"><b>⚠ Todavía no se cargó el peso del ${fmtD(App.ref)}.</b>${prev ? `<span>Último peso: ${prev.peso} g del ${fmtD(prev.date)} (queda guardado en ese día).</span>` : ''}</div>` : ''}<form id="bf">
    <p class="muted small">Cargá el peso y el volumen total de ingresos y egresos de las 24 h en ml. La app calcula ml/kg/día, E/I y RD. Las catarsis se registran aparte (no se suman a los egresos).</p>
    ${formHTML(F_BALANCE, balView(d))}
    <div class="calcs">${calcHTML('Variación de peso', Calc.pesoVar(d, prev), prev ? '' : 'no hay peso previo cargado')}${calcHTML('Ingresos', Calc.ingKg(d), 'ingresos y peso')}${calcHTML('Egresos', Calc.egrKg(d), 'egresos y peso')}
      ${calcHTML('Relación E/I', Calc.relEI(d), 'ingresos y egresos')}${calcHTML('RD (ritmo diurético)', Calc.rd(d), 'egresos y peso')}</div><div class="form-actions edit-only"><button class="btn primary">Guardar día</button></div></form></div>`;
  $('#pnf').onsubmit = async (e) => { e.preventDefault(); try { const v = readForm($('#pnf'), PN_DEFS); const cur = await DB.get('patients', pt.id); PN_DEFS.forEach(f => { cur[f.k] = v[f.k]; }); await DB.put('patients', cur); toast('Datos al nacer guardados'); route(); } catch (err) { toast(err.message, 'err'); } };
  $('#bf').onsubmit = async (e) => { e.preventDefault(); try { await saveDaily(pt.id, App.ref, Object.assign(readForm($('#bf'), F_BALANCE), { balanceUnidad: 'ml' })); toast('Guardado'); route(); } catch (err) { toast(err.message, 'err'); } };
}

/* ---- Vías ---- */
async function tabVias(pt, T) {
  T.innerHTML = `<div class="card" id="vl"></div><p class="muted small">Los retirados se conservan en el historial (filtro abajo).</p><label class="chk"><input type="checkbox" id="showRet"> Mostrar retirados</label>`;
  const cfg = {
    store: 'accesses', pid: pt.id, defs: F_ACCESS, title: 'Vías, accesos y dispositivos',
    defaults: () => ({ estado: 'Funcionante', fechaColocacion: App.ref }),
    rows: (it) => it.filter(a => $('#showRet') && $('#showRet').checked ? true : a.estado !== 'Retirado').sort((a, b) => (a.categoria || '').localeCompare(b.categoria || '') || (b.fechaColocacion || '').localeCompare(a.fechaColocacion || '')),
    beforeSave: (o) => { o.categoria = CAT.dispositivo.includes(o.tipo) ? 'Dispositivo' : 'Vascular'; if (o.estado === 'Retirado' && !o.fechaRetiroReal) o.fechaRetiroReal = App.ref; if (o.fechaRetiroReal && o.fechaRetiroReal <= App.ref) o.estado = 'Retirado'; },
    cls: (a) => a.estado === 'Retirado' ? 'dim' : '',
    row: (a) => { const dn = Calc.devDay(a.fechaColocacion, App.ref); const um = num(Settings.get().alerts.cateter.umbrales[a.tipo]);
      return `<div><b>${h(a.tipo)}</b> ${badge(a.categoria, 'muted')} ${badge(a.estado, a.estado === 'Retirado' ? 'muted' : a.estado === 'Con dificultad' ? 'amber' : 'green')} ${a.ubicacion ? '· ' + h(a.ubicacion) : ''}
        <div class="sub">Colocación ${a.fechaColocacion ? fmtD(a.fechaColocacion, true) : '<span class="sd">s/d</span>'} ${dn && a.estado !== 'Retirado' ? `· <span class="calcv" title="${h(dn.f)}">${dn.txt} ƒ</span>${um && dn.v >= um ? ' ' + badge('≥ umbral ' + um, 'amber') : ''}` : ''}
        ${a.fechaRetiro ? '· retiro previsto ' + fmtD(a.fechaRetiro, true) : ''} ${a.fechaRetiroReal ? '· retirado ' + fmtD(a.fechaRetiroReal, true) : ''}</div>${a.obs ? `<div class="sub">${h(a.obs)}</div>` : ''}</div>`; }
  };
  await crudList($('#vl'), cfg);
  $('#showRet').onchange = () => crudList($('#vl'), cfg);
}

/* ---- Nutrición ---- */
async function tabNut(pt, T) {
  const d = await getDaily(pt.id, App.ref);
  const n = d.nut || {};
  T.innerHTML = `<div class="card">${dayBar(pt, 'Aportes')}<div id="copyBanner"></div><form id="nf">
    <div class="calcs">${calcHTML('Enteral por tomas', Calc.enteralKg(n, d), 'volumen por toma, n° de tomas y peso del día')}${calcHTML('Volumen total (LT)', Calc.volTotal(n), 'enteral y parenteral')}${calcHTML('GIR', Calc.gir(n), 'dextrosa % y volumen glucosado')}</div>
    ${formHTML(F_NUT, n)}<div class="form-actions edit-only"><button type="button" class="btn" id="copyPrev">Traer del día anterior</button><button class="btn primary">Guardar aportes</button></div></form></div>`;
  $('#copyPrev').onclick = async () => {
    const pd = await prevDailyWith(pt.id, App.ref, 'nut');
    if (!pd) return toast('No hay aportes cargados en días previos', 'warn');
    $('#nf').querySelector('.grid').outerHTML = formHTML(F_NUT, pd.nut);
    $('#copyBanner').innerHTML = `<div class="banner warn">Se copiaron los aportes del ${fmtD(pd.date, true)} como borrador. Verifique cada valor y guarde: no se guardó nada todavía.</div>`;
  };
  $('#nf').onsubmit = async (e) => { e.preventDefault(); try { await saveDaily(pt.id, App.ref, { nut: readForm(T, F_NUT) }); toast('Aportes guardados'); route(); } catch (err) { toast(err.message, 'err'); } };
}

/* ---- Respiratorio ---- */
async function tabResp(pt, T) {
  const d = await getDaily(pt.id, App.ref);
  let r = d.resp || {};
  T.innerHTML = `<div class="card">${dayBar(pt, 'Soporte respiratorio')}<div id="copyBanner"></div><form id="rf">
     <div class="grid"><div class="fld w1"><label>Soporte / dispositivo <span class="req">*</span></label><select name="soporte" id="sop" ${Auth.can('edit') ? '' : 'disabled'}><option value="">—</option>${CAT.soporte.map(s => `<option ${r.soporte === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div></div>
     <div id="params"></div><div id="common"></div>
     <div class="form-actions edit-only"><button type="button" class="btn" id="copyPrev">Traer del día anterior</button><button class="btn primary">Guardar respiratorio</button></div></form></div>
   <div class="card" id="gases"></div>`;
  const renderParams = (obj) => {
    const sop = $('#sop').value;
    $('#params').innerHTML = sop ? `<h4 class="sec">Parámetros · ${h(sop)}</h4>` + formHTML(respParamDefs(sop), obj) : '<p class="muted small">Seleccione el soporte para ver sus parámetros.</p>';
    $('#common').innerHTML = formHTML(F_RESP_COMMON, obj);
  };
  $('#sop').onchange = () => { const cur = collect(true); renderParams(cur); };
  const collect = (loose) => {
    const sop = $('#sop').value;
    if (!sop && !loose) throw new Error('Seleccione el soporte respiratorio');
    const defs = [...respParamDefs(sop), ...F_RESP_COMMON];
    const o = loose ? Object.fromEntries(defs.map(dd => { const el = $(`[name="${dd.k}"]`, T); return [dd.k, el ? el.value : null]; })) : readForm(T, defs);
    o.soporte = sop; return o;
  };
  renderParams(r);
  $('#copyPrev').onclick = async () => {
    const pd = await prevDailyWith(pt.id, App.ref, 'resp');
    if (!pd) return toast('No hay datos respiratorios en días previos', 'warn');
    $('#sop').value = pd.resp.soporte || ''; renderParams(pd.resp);
    $('#copyBanner').innerHTML = `<div class="banner warn">Se copiaron los datos respiratorios del ${fmtD(pd.date, true)} como borrador. Verifique y guarde: no se guardó nada todavía.</div>`;
  };
  $('#rf').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const o = collect(false);
      const prevD = await prevDailyWith(pt.id, App.ref, 'resp');
      const paramsChanged = prevD && JSON.stringify(respParamDefs(o.soporte).map(x => o[x.k])) !== JSON.stringify(respParamDefs(o.soporte).map(x => prevD.resp[x.k] ?? null)) || (prevD && prevD.resp.soporte !== o.soporte);
      if (paramsChanged && !o.ultMod && confirm('Los parámetros cambiaron respecto al último registro. ¿Registrar hoy como fecha de última modificación?')) o.ultMod = App.ref;
      await saveDaily(pt.id, App.ref, { resp: o }); toast('Respiratorio guardado'); route();
    } catch (err) { toast(err.message, 'err'); }
  };
  await labList($('#gases'), pt, 'gas');
}

/* ---- Laboratorio y gases ---- */
async function labList(box, pt, tipo) {
  const ro = !Auth.can('edit');
  const all = (await DB.byPatient('labs', pt.id)).filter(l => l.tipo === tipo).sort((a, b) => b.dt.localeCompare(a.dt));
  const showAll = box.dataset.recent !== '1';
  const days = last3Days(App.ref);
  const items = showAll ? all : all.filter(l => days.includes(l.dt.slice(0, 10)));
  const fields = tipo === 'gas' ? GAS_FIELDS : LAB_FIELDS;
  const used = fields.filter(f => items.some(l => has(l.v[f[0]])));
  const cols = items.filter(l => fields.some(f => has(l.v[f[0]])));
  const txtOnly = tipo === 'lab' && !ro ? all.filter(l => !Object.keys(l.v || {}).length && l.otros && !l.orig) : [];
  box.innerHTML = `<div class="list-head"><h4>${tipo === 'gas' ? 'Estado ácido-base (gases)' : 'Laboratorio'} <span class="count">${items.length}${showAll ? ' · todos' : ' · últimos 3 días'}</span></h4>
    ${ro ? '' : `<button class="btn primary sm" data-add>+ ${tipo === 'gas' ? 'Gas' : 'Laboratorio'}</button>`}
    <label class="chk"><input type="checkbox" data-all ${showAll ? '' : 'checked'}> Solo últimos 3 días</label></div>
    ${tipo === 'lab' ? '<p class="muted small">Los gases se registran y visualizan en la pestaña Respiratorio. No se marcan valores como normales/patológicos.</p>' : ''}
    ${txtOnly.length ? `<div class="banner-warn"><b>${txtOnly.length} laboratorio(s) de este paciente están cargados solo como texto</b> y por eso no aparecen en la tabla ni en las tendencias.
      <button class="btn primary sm" data-desglosar>Desglosar los labos en texto de todos los pacientes</button><span class="muted small"> Se conserva el texto original para controlar.</span></div>` : ''}
    ${items.length ? `${used.length ? `<div class="table-wrap"><table class="tbl lab"><thead><tr><th>Parámetro</th>${cols.map(l => `<th class="lab-col" data-id="${l.id}" title="Editar">${fmtDT(l.dt)}${cols.some(o => o !== l && o.dt === l.dt) ? `<small>muestra ${(l.seq || 0) + 1}</small>` : ''}${tipo === 'gas' ? `<small>${h(l.muestra || '')}</small>` : ''}</th>`).join('')}</tr></thead>
      <tbody>${used.map(f => `<tr><td>${h(f[1])} <small>${h(f[2])}</small></td>${cols.map(l => `<td>${has(l.v[f[0]]) ? h(l.v[f[0]]) : ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
      <div class="lab-cards">${items.map(l => { const vals = fields.filter(f => has(l.v[f[0]])).map(f => `<span class="lab-v"><b>${h(f[1])}</b> ${h(l.v[f[0]])}${f[2] ? ' <small>' + h(f[2]) + '</small>' : ''}</span>`).join('');
        return `<div class="lab-card" data-id="${l.id}"><div class="lab-card-h"><b>${fmtDT(l.dt)}</b>${tipo === 'gas' && l.muestra ? ' · ' + h(l.muestra) : ''}<span class="edit-hint">${ro ? 'ver' : 'editar ›'}</span></div>
          ${vals ? `<div class="lab-vals">${vals}</div>` : ''}${l.otros ? `<div class="lab-txt">${h(l.otros)}</div>` : ''}${l.orig ? `<details class="lab-orig" onclick="event.stopPropagation()"><summary>Texto original del pase</summary>${h(l.orig)}</details>` : ''}</div>`; }).join('')}</div>
      <p class="muted small">Tocá un laboratorio para ${ro ? 'verlo' : 'editarlo o eliminarlo'}.</p>` : '<p class="empty-msg">Sin registros en el período.</p>'}`;
  const dg = $('[data-desglosar]', box);
  if (dg) dg.onclick = async () => { dg.disabled = true; const n = await desglosarLabsTexto(); toast(`${n.rec} labos desglosados en ${n.out} registros. Revisá los marcados con texto original.`); labList(box, pt, tipo); };
  $('[data-all]', box).onchange = (e) => { box.dataset.recent = e.target.checked ? '1' : ''; labList(box, pt, tipo); };
  const edit = (l) => {
    const obj = l ? structuredClone(l) : { patientId: pt.id, tipo, dt: App.ref === todayStr() ? nowLocalDT() : App.ref + 'T06:00', v: {} };
    const groups = tipo === 'gas' ? [{ g: 'Gasometría', f: GAS_FIELDS }] : LAB_GROUPS;
    const html = `<div class="grid">${fieldHTML({ k: 'dt', l: 'Fecha y hora del resultado', t: 'dt', req: true }, obj.dt, ro)}
      ${tipo === 'gas' ? fieldHTML({ k: 'muestra', l: 'Tipo de muestra', t: 'sel', o: CAT.muestraGas, req: true }, obj.muestra, ro) : ''}</div>
      ${groups.map(g => `<h4 class="sec">${h(g.g)}</h4><div class="grid g4">${g.f.map(([k, lab, u]) => fieldHTML({ k: 'v_' + k, l: lab, u, t: 'num' }, obj.v[k], ro)).join('')}</div>`).join('')}
      <div class="grid">${fieldHTML({ k: 'otros', l: tipo === 'gas' ? 'Observaciones (FiO2 al momento, etc.)' : 'Otros estudios / observaciones', t: 'area', w: 3 }, obj.otros, ro)}</div>
      ${l && !ro ? '<button type="button" class="btn danger sm" data-dellab>Eliminar este registro</button>' : ''}`;
    const pasteHTML = ro ? '' : `<div class="paste-box"><label>Pegar el labo como texto (como en el pase) y desglosar automáticamente<textarea id="labPaste" rows="2" placeholder="Ej.: GB 15.400 (75/12/12/1/0) Hto 42,4 Hb 15 Iono 133/4,8/110 PCR 0,02"></textarea></label>
      <button type="button" class="btn sm" id="labParseBtn">Desglosar en los campos</button><span class="muted small" id="labParseMsg"></span></div>`;
    const m = openModal((l ? 'Editar ' : 'Nuevo ') + (tipo === 'gas' ? 'gas' : 'laboratorio'), (tipo === 'lab' ? pasteHTML : '') + html, {
      wide: true, onSave: async (mm) => {
        const defs = [{ k: 'dt', l: 'Fecha y hora', t: 'dt', req: true }, ...(tipo === 'gas' ? [{ k: 'muestra', l: 'Tipo de muestra', req: true }] : []), { k: 'otros', l: 'Otros' }, ...fields.map(([k, lab]) => ({ k: 'v_' + k, l: lab, t: 'num' }))];
        const data = readForm(mm, defs);
        obj.dt = data.dt; obj.muestra = data.muestra || null; obj.otros = data.otros; obj.v = {};
        fields.forEach(([k]) => { if (has(data['v_' + k])) obj.v[k] = data['v_' + k]; });
        if (!Object.keys(obj.v).length && !obj.otros) throw new Error('No se cargó ningún valor');
        await DB.put('labs', obj); toast('Guardado'); labList(box, pt, tipo);
      }
    });
    const pb = $('#labParseBtn', m);
    if (pb) pb.onclick = () => {
      const r = LabParse.parse($('#labPaste', m).value);
      let n = 0; Object.entries(r.v).forEach(([k, val]) => { const el = $(`[name="v_${k}"]`, m); if (el) { el.value = val; el.closest('.fld').classList.remove('is-empty'); el.classList.add('parsed'); n++; } });
      if (r.resto) { const o = $('[name="otros"]', m); o.value = (o.value ? o.value + ' ' : '') + r.resto; }
      $('#labParseMsg', m).textContent = n ? ` ${n} valores cargados (resaltados): verificalos antes de guardar.${r.resto ? ' Lo no reconocido quedó en "Otros".' : ''}` : ' No se reconocieron valores.';
    };
    const dl = $('[data-dellab]', m);
    if (dl) dl.onclick = async () => { if (!await confirmBox('¿Eliminar este registro? Quedará en la auditoría.')) return; await DB.del('labs', l.id); m.remove(); toast('Eliminado'); labList(box, pt, tipo); };
  };
  const add = $('[data-add]', box); if (add) add.onclick = () => edit(null);
  $$('.lab-col', box).forEach(th => th.onclick = () => edit(all.find(x => x.id === th.dataset.id)));
  $$('.lab-card', box).forEach(c => c.onclick = () => edit(all.find(x => x.id === c.dataset.id)));
  $$('[data-trend]', box).forEach(b => b.onclick = () => { const set = new Set((box.dataset.trends || '').split(',').filter(Boolean)); const k = b.dataset.trend; set.has(k) ? set.delete(k) : set.add(k); box.dataset.trends = [...set].join(',') || '-'; labList(box, pt, tipo); });
}
async function tabLab(pt, T) { T.innerHTML = '<div class="card" id="labs"></div>'; await labList($('#labs'), pt, 'lab'); }

/* ---- Tratamientos ---- */
async function tabTto(pt, T) {
  T.innerHTML = `<div class="banner info">Las alertas son informativas: la aplicación nunca modifica, suspende ni finaliza tratamientos por sí sola.</div>
    <div class="card" id="ml"></div><label class="chk"><input type="checkbox" id="showInact"> Mostrar suspendidos / finalizados</label>`;
  const cfg = {
    store: 'meds', pid: pt.id, defs: F_MED, title: 'Tratamientos', wide: true,
    defaults: () => ({ estado: 'Activo', inicio: App.ref }),
    rows: (it) => it.filter(m => $('#showInact') && $('#showInact').checked ? true : m.estado === 'Activo').sort((a, b) => CAT.catMed.indexOf(a.categoria) - CAT.catMed.indexOf(b.categoria) || (a.nombre || '').localeCompare(b.nombre || '')),
    cls: (m) => m.estado !== 'Activo' ? 'dim' : '',
    row: (m) => {
      const dn = Calc.dayN(m.inicio, App.ref), fin = Calc.medFin(m), dur = num(m.duracion), tri = Calc.triDose(m, App.ref);
      const left = fin ? diffDays(App.ref, fin.v) : null;
      const al = m.estado === 'Activo' && left !== null ? (left < 0 ? badge('fin superado: verificar', 'red') : left <= num(Settings.get().alerts.medFin.dias) ? badge(left === 0 ? 'finaliza hoy' : 'finaliza ' + fmtD(fin.v), 'amber') : '') : '';
      return `<div><span class="badge muted">${h(m.categoria)}</span> <b>${h(m.nombre)}</b> ${h(m.dosis || '')} ${h(m.unidad === 'Otra' ? m.unidadOtra || '' : m.unidad || '')} ${m.intervalo ? 'c/' + h(m.intervalo) : ''} ${h(m.via || '')} ${badge(m.estado, m.estado === 'Activo' ? 'green' : 'muted')} ${al}
        <div class="sub">Inicio ${m.inicio ? fmtD(m.inicio, true) : '<span class="sd">s/d</span>'} ${tri && m.estado === 'Activo' ? `· L-M-V <span class="calcv" title="${h(tri.f)}">${tri.txt}${dur ? '/' + dur : ''} ƒ</span> · ${tri.hoy ? '<b>hoy corresponde</b>' : 'próx. ' + tri.nextTxt}` : dn && m.estado === 'Activo' ? `· <span class="calcv" title="${h(dn.f)}">${dn.txt}${dur ? '/' + dur : ''} ƒ</span>` : ''}
        ${fin ? `· fin <span class="${fin.loaded ? '' : 'calcv'}" title="${h(fin.f)}">${fmtD(fin.v, true)}${fin.loaded ? '' : ' ƒ'}</span>` : ''} ${m.fechaSuspension ? '· suspendido ' + fmtD(m.fechaSuspension, true) : ''}</div>${m.obs ? `<div class="sub">${h(m.obs)}</div>` : ''}</div>`;
    },
    beforeSave: (o) => { if (o.estado !== 'Activo' && !o.fechaSuspension && !o.fin) o.fechaSuspension = App.ref; }
  };
  await crudList($('#ml'), cfg);
  $('#showInact').onchange = () => crudList($('#ml'), cfg);
}

/* ---- Cultivos y estudios ---- */
async function tabCult(pt, T) {
  T.innerHTML = `<div class="card" id="cl"></div><div class="card" id="sl"></div>`;
  await crudList($('#cl'), {
    store: 'cultures', pid: pt.id, defs: F_CULT, title: 'Cultivos',
    defaults: () => ({ estado: 'Pendiente', fecha: App.ref }),
    rows: (it) => it.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '')),
    row: (c) => `<div><b>${h(c.tipo)}</b> ${c.material ? '(' + h(c.material) + ')' : ''} · ${fmtD(c.fecha, true)} ${badge(c.estado, { Pendiente: 'amber', Positivo: 'red', Negativo: 'green' }[c.estado])}
      ${c.microorganismo ? `<div class="sub"><b>${h(c.microorganismo)}</b></div>` : ''}${c.resultado ? `<div class="sub">${h(c.resultado)}</div>` : ''}${c.antibiograma ? `<div class="sub">ATB: ${h(c.antibiograma)}</div>` : ''}</div>`
  });
  let imgs = [];
  const imgsOf = (o) => (o.imagenes && o.imagenes.length ? o.imagenes : o.imagen ? [o.imagen] : []);
  const drawPrev = (m) => { $('[data-prev]', m).innerHTML = imgs.length ? imgs.map((src, i) => `<div class="thumb-wrap"><img src="${src}" class="thumb-lg">${Auth.can('edit') ? `<button type="button" class="thumb-x" data-rmi="${i}" title="Quitar">✕</button>` : ''}</div>`).join('') : '<span class="muted small">Sin imágenes</span>';
    $$('[data-rmi]', m).forEach(b => b.onclick = () => { imgs.splice(+b.dataset.rmi, 1); drawPrev(m); }); };
  await crudList($('#sl'), {
    store: 'studies', pid: pt.id, defs: F_STUDY, title: 'Estudios complementarios', wide: true,
    defaults: () => ({ fecha: App.ref }),
    rows: (it) => it.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '')),
    extraForm: (o) => `<div class="img-field"><b>Imágenes (Rx, eco, informe)</b>
      ${Auth.can('edit') ? `<div class="img-btns"><label class="btn sm primary">🖼 Elegir de la galería<input type="file" accept="image/*" multiple hidden data-gal></label>
        <label class="btn sm">📷 Sacar foto<input type="file" accept="image/*" capture="environment" hidden data-cam></label><span class="muted small" data-imgmsg></span></div>` : ''}
      <div class="thumbs" data-prev></div></div>`,
    onOpen: (m, o) => {
      imgs = imgsOf(o || {}).slice(); drawPrev(m);
      const add = async (inp) => { const msg = $('[data-imgmsg]', m); const files = [...inp.files]; if (!files.length) return;
        msg.textContent = ' Procesando…';
        for (const f of files) { try { imgs.push(await fileToImage(f, 1400, 0.78)); } catch (e) { toast('No se pudo leer una imagen: ' + e.message, 'err'); } }
        inp.value = ''; msg.textContent = ''; drawPrev(m); };
      $$('[data-gal], [data-cam]', m).forEach(inp => inp.onchange = () => add(inp));
    },
    beforeSave: (o) => {
      const tot = imgs.reduce((a, x) => a + x.length, 0);
      if (tot > 600000) throw new Error(`Demasiadas imágenes en un solo estudio (${imgs.length}). Guardá hasta 3 placas por estudio y cargá el resto como otro estudio.`);
      o.imagenes = imgs.slice(); o.imagen = null;
    },
    row: (s) => `<div class="study">${imgsOf(s).length ? `<div class="thumbs-row">${imgsOf(s).map(src => `<img src="${src}" class="thumb" data-zoom>`).join('')}</div>` : ''}<div><b>${h(s.tipo === 'Otro' ? s.otroTipo || 'Otro' : s.tipo)}</b> · ${s.fecha ? fmtD(s.fecha, true) : '<span class="sd">s/d</span>'}
      <div class="sub">${s.resultado ? h(s.resultado) : '<span class="sd">sin resultado cargado</span>'}</div>${s.obs ? `<div class="sub">${h(s.obs)}</div>` : ''}</div></div>`,
    onRender: (c) => $$('[data-zoom]', c).forEach(img => img.onclick = (e) => { e.stopPropagation(); openModal('Imagen', `<img src="${img.src}" class="full-img">`, { wide: true }); })
  });
}

/* ---- Pendientes ---- */
async function tabPend(pt, T) {
  const d = await getDaily(pt.id, App.ref);
  T.innerHTML = `<div class="card">${dayBar(pt, 'Indicaciones especiales para la próxima guardia')}
      <form id="gf">${formHTML([{ k: 'guardia', l: 'Indicaciones para la guardia', t: 'area', w: 3, rows: 3 }], d)}<div class="form-actions edit-only"><button class="btn primary">Guardar indicaciones</button></div></form></div>
    <div class="card"><form id="nd">${formHTML([{ k: 'notaDestacada', l: 'Nota destacada (se muestra en rojo en el pase todos los días hasta que la borre)', t: 'area', w: 3, ph: 'PERMANECER EN CPAP TODO EL FINDE / LUNES SUSPENDE MERO' }], pt)}<div class="form-actions edit-only"><button class="btn primary">Guardar nota</button></div></form></div>
    <div class="cols2"><div class="card" id="pp"></div><div class="card" id="pa"></div></div>
    <label class="chk"><input type="checkbox" id="showDone"> Mostrar realizados / cancelados</label>`;
  $('#nd').onsubmit = async (e) => { e.preventDefault(); const cur = await DB.get('patients', pt.id); cur.notaDestacada = readForm($('#nd'), [{ k: 'notaDestacada', l: 'n' }]).notaDestacada; await DB.put('patients', cur); toast('Nota guardada'); };
  $('#gf').onsubmit = async (e) => { e.preventDefault(); await saveDaily(pt.id, App.ref, readForm(T.querySelector('#gf'), [{ k: 'guardia', l: 'g' }])); toast('Guardado'); };
  const mk = (tipo, title, el) => ({
    store: 'pendings', pid: pt.id, defs: fPend(tipo), title,
    defaults: () => ({ tipo, estado: 'Pendiente', prioridad: 'Media', fecha: tipo === 'proximo' ? App.ref : null }),
    rows: (it) => it.filter(x => x.tipo === tipo && ($('#showDone').checked || x.estado === 'Pendiente')).sort((a, b) => (a.fecha || '9').localeCompare(b.fecha || '9')),
    cls: (x) => x.estado !== 'Pendiente' ? 'dim' : '',
    row: (x) => { const dd = x.fecha ? diffDays(App.ref, x.fecha) : null;
      return `<div>${x.estado === 'Pendiente' && Auth.can('edit') ? `<button class="tick" data-done="${x.id}" title="Marcar realizado">✓</button>` : ''}<b>${h(x.descripcion)}</b> ${badge(x.prioridad, x.prioridad === 'Alta' ? 'red' : x.prioridad === 'Media' ? 'amber' : 'muted')} ${x.estado !== 'Pendiente' ? badge(x.estado, 'muted') : ''}
      <div class="sub">${x.categoria ? h(x.categoria) + ' · ' : ''}${x.fecha ? fmtD(x.fecha, true) + (x.estado === 'Pendiente' && dd < 0 ? ' ' + badge('vencido', 'red') : '') : 'sin fecha'}</div>${x.obs ? `<div class="sub">${h(x.obs)}</div>` : ''}</div>`; },
    onRender: (c) => $$('[data-done]', c).forEach(b => b.onclick = async (e) => { e.stopPropagation(); const it = await DB.get('pendings', b.dataset.done); it.estado = 'Realizado'; it.fechaRealizado = App.ref; await DB.put('pendings', it); toast('Marcado como realizado'); crudList(el, mk(tipo, title, el)); }),
    after: () => crudList(el, mk(tipo, title, el))
  });
  await crudList($('#pp'), mk('proximo', 'Pendientes próximos (24-48 h)', $('#pp')));
  await crudList($('#pa'), mk('alejado', 'Pendientes alejados', $('#pa')));
  $('#showDone').onchange = () => { crudList($('#pp'), mk('proximo', 'Pendientes próximos (24-48 h)', $('#pp'))); crudList($('#pa'), mk('alejado', 'Pendientes alejados', $('#pa'))); };
}

/* ---- Historial ---- */
async function tabHist(pt, T, ctx) {
  const ds = list(ctx, 'dailies', pt.id).slice().sort((a, b) => b.date.localeCompare(a.date));
  const aud = (await DB.all('audit')).filter(a => a.patientId === pt.id && a.entity === 'patients' && a.changes && a.changes.some(c => /^dx/.test(c.campo))).sort((a, b) => b.ts.localeCompare(a.ts));
  const meds = list(ctx, 'meds', pt.id).slice().sort((a, b) => (b.inicio || '').localeCompare(a.inicio || ''));
  T.innerHTML = `<div class="card"><div class="list-head"><h4>Evolución diaria</h4><a class="btn sm" href="#/comparar/${pt.id}">⇄ Comparar dos fechas</a></div>
    ${ds.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Fecha</th><th>Peso</th><th>Var. ƒ</th><th>I ƒ</th><th>E ƒ</th><th>E/I ƒ</th><th>RD ƒ</th><th>Cx</th><th>Soporte</th><th>FiO2</th><th>PEEP/MAP</th><th>Vol total ƒ</th><th>Kcal</th><th>Prot</th></tr></thead><tbody>
    ${ds.map(d => { const pv = prevWeighed(ctx, pt.id, d.date), r = d.resp || {}, n = d.nut || {}; const c = (x) => x ? `<span class="calcv" title="${h(x.f)}">${h(x.txt)}</span>` : ''; return `<tr><td>${fmtD(d.date, true)}</td><td>${d.peso ?? ''}</td><td>${c(Calc.pesoVar(d, pv))}</td><td>${c(Calc.ingKg(d))}</td><td>${c(Calc.egrKg(d))}</td><td>${c(Calc.relEI(d))}</td><td>${c(Calc.rd(d))}</td><td>${h(d.catarsis ?? '')}</td><td>${h(r.soporte || '')}</td><td>${r.fio2 ?? ''}</td><td>${[r.peep, r.map].filter(has).join(' / ')}</td><td>${c(Calc.volTotal(n))}</td><td>${n.kcal ?? ''}</td><td>${n.prot ?? ''}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="empty-msg">Sin registros diarios.</p>'}</div>
    <div class="cols2"><div class="card"><h4>Cambios de diagnósticos</h4>${aud.length ? `<ul class="plain">${aud.map(a => `<li><small>${fmtStamp(a.ts)} · ${h(a.userName || a.user)}</small>${a.changes.filter(c => /^dx/.test(c.campo)).map(c => `<div class="sub"><b>${c.campo === 'dxPrincipales' ? 'Principales' : 'Secundarios'}:</b> ${h(c.despues)} <span class="muted">(antes: ${h(c.antes)})</span></div>`).join('')}</li>`).join('')}</ul>` : '<p class="empty-msg">Sin cambios registrados.</p>'}</div>
    <div class="card" id="histLabs"></div><div class="card" id="histGases"></div>
    <div class="card"><h4>Historial de tratamientos</h4>${meds.length ? `<ul class="plain">${meds.map(m => `<li><b>${h(m.nombre)}</b> ${badge(m.estado, m.estado === 'Activo' ? 'green' : 'muted')} <small>${m.inicio ? fmtD(m.inicio, true) : '?'} → ${m.fechaSuspension ? fmtD(m.fechaSuspension, true) : m.fin ? fmtD(m.fin, true) : '…'}</small></li>`).join('')}</ul>` : '<p class="empty-msg">Sin tratamientos.</p>'}</div></div>`;
  await labList($('#histLabs'), pt, 'lab'); await labList($('#histGases'), pt, 'gas');
}

/* ============================== COMPARAR ============================== */
async function viewCompare(pid) {
  const pts = (await DB.all('patients')).sort(bedSort);
  const sel = pid || (pts[0] && pts[0].id) || '';
  VIEW().innerHTML = `<div class="page-head"><h1>Comparar evolución entre dos fechas</h1></div>
   <div class="card filters"><label>Paciente<select id="cp">${pts.map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>Cama ${h(p.cama)} · ${h(ptName(p))}</option>`).join('')}</select></label>
   <label>Fecha A<input type="date" id="ca" value="${addDays(App.ref, -3)}"></label><label>Fecha B<input type="date" id="cb" value="${App.ref}"></label></div>
   <div class="card" id="cout"></div>`;
  const render = async () => {
    const id = $('#cp').value; if (!id) { $('#cout').innerHTML = '<p class="empty-msg">No hay pacientes.</p>'; return; }
    const A = $('#ca').value, B = $('#cb').value;
    const ctxA = await loadCtx(A), ctxB = await loadCtx(B), pt = ctxA.patients.find(p => p.id === id);
    const snap = (ctx, date) => {
      const d = list(ctx, 'dailies', id).find(x => x.date === date) || {};
      const r = d.resp || {}, n = d.nut || {};
      const labDay = (k) => { const l = list(ctx, 'labs', id).filter(x => x.tipo === 'lab' && x.dt.slice(0, 10) <= date && has(x.v[k])).sort((a, b) => b.dt.localeCompare(a.dt))[0]; return l ? { v: l.v[k], dt: l.dt } : null; };
      const gas = list(ctx, 'labs', id).filter(x => x.tipo === 'gas' && x.dt.slice(0, 10) <= date).sort((a, b) => b.dt.localeCompare(a.dt))[0];
      const rows = [
        ['EG corregida ƒ', (Calc.egCorr(pt, date) || {}).txt], ['Peso (g)', d.peso], ['Ingresos (ml/kg/día) ƒ', Calc.ingKg(d) ? Math.round(Calc.ingKg(d).v) : null], ['Egresos (ml/kg/día) ƒ', Calc.egrKg(d) ? Math.round(Calc.egrKg(d).v) : null], ['E/I ƒ', Calc.relEI(d) ? r2(Calc.relEI(d).v) : null], ['RD (ml/kg/h) ƒ', Calc.rd(d) ? r1(Calc.rd(d).v) : null], ['Catarsis', d.catarsis ?? null],
        ['Soporte', r.soporte], ['FiO2 (%)', r.fio2], ['PEEP', r.peep], ['PIP', r.pip], ['MAP', r.map],
        ['Vol total (ml/kg/d) ƒ', (Calc.volTotal(n) || {}).v], ['Kcal/kg/d', n.kcal], ['Prot g/kg/d', n.prot], ['GIR ƒ', Calc.gir(n) ? r2(Calc.gir(n).v) : null]
      ];
      ['hb', 'plaq', 'na', 'k', 'crea', 'bt', 'pcr'].forEach(k => { const f = LAB_FIELDS.find(x => x[0] === k), v = labDay(k); rows.push([`${f[1]} (${f[2]}) — último ≤ fecha`, v ? v.v : null, v ? v.dt : null]); });
      GAS_FIELDS.slice(0, 5).forEach(([k, l]) => rows.push([`Gas ${l} — último ≤ fecha`, gas && has(gas.v[k]) ? gas.v[k] : null, gas ? gas.dt : null]));
      rows.push(['Tratamientos activos', list(ctx, 'meds', id).filter(m => m.inicio && m.inicio <= date && (!(m.fechaSuspension || m.fin) || (m.fechaSuspension || m.fin) >= date)).map(m => m.nombre).join(', ')]);
      return rows;
    };
    const sa = snap(ctxA, A), sb = snap(ctxB, B);
    $('#cout').innerHTML = `<div class="table-wrap"><table class="tbl cmp"><thead><tr><th>Parámetro</th><th>${fmtD(A, true)}</th><th>${fmtD(B, true)}</th><th>Diferencia B − A ƒ</th></tr></thead><tbody>
      ${sa.map((r, i) => { const a = sa[i][1], b = sb[i][1]; const na = num(a), nb = num(b); return `<tr><td>${h(r[0])}</td><td>${has(a) ? h(a) : '<span class="sd">s/d</span>'}${sa[i][2] ? ` <small class="muted">${fmtDT(sa[i][2])}</small>` : ''}</td><td>${has(b) ? h(b) : '<span class="sd">s/d</span>'}${sb[i][2] ? ` <small class="muted">${fmtDT(sb[i][2])}</small>` : ''}</td><td class="calcv">${na !== null && nb !== null && typeof a !== 'string' ? signed(nb - na, 2) : ''}</td></tr>`; }).join('')}</tbody></table></div>
      <p class="muted small">La diferencia es aritmética (B − A); no implica interpretación clínica. "Tratamientos activos" según fechas de inicio/fin/suspensión cargadas.</p>`;
  };
  ['#cp', '#ca', '#cb'].forEach(s => $(s).onchange = render);
  render();
}

/* ============================== AUDITORÍA ============================== */
async function viewAudit() {
  const all = (await DB.all('audit')).sort((a, b) => b.ts.localeCompare(a.ts));
  const pts = await DB.all('patients'); const pmap = Object.fromEntries(pts.map(p => [p.id, p]));
  const ENT = { patients: 'Paciente', dailies: 'Datos diarios', accesses: 'Vías', meds: 'Tratamientos', labs: 'Laboratorio', cultures: 'Cultivos', studies: 'Estudios', pendings: 'Pendientes', obstetric: 'Obstetricia', perinatal: 'Perinatología', users: 'Usuarios', settings: 'Configuración' };
  VIEW().innerHTML = `<div class="page-head"><h1>Registro de modificaciones</h1><div class="actions"><button class="btn" id="axls">Excel</button></div></div>
   <div class="card filters"><label>Paciente<select id="ap"><option value="">Todos</option>${pts.sort(bedSort).map(p => `<option value="${p.id}">Cama ${h(p.cama)} · ${h(ptName(p))}</option>`).join('')}</select></label>
   <label>Usuario<select id="au"><option value="">Todos</option>${[...new Set(all.map(a => a.user))].map(u => `<option>${h(u)}</option>`).join('')}</select></label>
   <label>Texto<input id="at"></label></div><div class="card"><div class="table-wrap"><table class="tbl" id="atbl"></table></div></div>`;
  let rows = [];
  const render = () => {
    const pid = $('#ap').value, u = $('#au').value, t = $('#at').value.toLowerCase();
    rows = all.filter(a => (!pid || a.patientId === pid) && (!u || a.user === u) && (!t || JSON.stringify(a).toLowerCase().includes(t))).slice(0, 1000);
    $('#atbl').innerHTML = `<thead><tr><th>Fecha y hora</th><th>Usuario</th><th>Acción</th><th>Registro</th><th>Paciente</th><th>Cambios</th></tr></thead><tbody>
      ${rows.map(a => `<tr><td>${fmtStamp(a.ts)}</td><td>${h(a.userName || a.user)}</td><td>${h(a.action)}</td><td>${h(ENT[a.entity] || a.entity)}</td><td>${a.patientId && pmap[a.patientId] ? 'Cama ' + h(pmap[a.patientId].cama) + ' · ' + h(ptName(pmap[a.patientId])) : ''}</td>
      <td class="small">${(a.changes || []).slice(0, 12).map(c => `<div><b>${h(c.campo)}</b>: ${h(c.antes)} → ${h(c.despues)}</div>`).join('')}${(a.changes || []).length > 12 ? '…' : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="empty-msg">Sin registros.</td></tr>'}</tbody>`;
  };
  ['#ap', '#au', '#at'].forEach(s => $(s).oninput = $(s).onchange = render);
  $('#axls').onclick = () => exportSimpleExcel('Auditoria', ['Fecha y hora', 'Usuario', 'Acción', 'Registro', 'Paciente', 'Cambios'], rows.map(a => [fmtStamp(a.ts), a.user, a.action, ENT[a.entity] || a.entity, a.patientId && pmap[a.patientId] ? ptName(pmap[a.patientId]) : '', (a.changes || []).map(c => `${c.campo}: ${c.antes} -> ${c.despues}`).join(' | ')]));
  render();
}


/* ===================== EDICIÓN RÁPIDA DESDE EL PASE ===================== */
const TAB_FNS = { resumen: tabResumen, ident: (pt, T) => renderIdent(pt, T), balance: tabBalance, vias: tabVias, nutricion: tabNut, resp: tabResp, tto: tabTto, lab: tabLab, cult: tabCult, pend: tabPend, hist: tabHist };
const COL_TAB = { 0: 'ident', 1: 'ident', 2: 'balance', 3: 'vias', 4: 'nutricion', 5: 'resp', 6: 'tto', 7: 'lab', 8: 'cult', 9: 'pend', 10: 'pend' };
const TAB_LABEL = Object.fromEntries(PT_TABS);

async function openSection(pid, tab) {
  if (tab === 'balcalc') tab = 'balance';
  const pt = await DB.get('patients', pid); if (!pt) return;
  const m = openModal(`Cama ${pt.cama} · ${ptName(pt)} — ${TAB_LABEL[tab] || ''}`, `<div class="sec-body"></div>
      <div class="sec-tabs">${PT_TABS.filter(([k]) => !['resumen', 'hist'].includes(k)).map(([k, l]) => `<button class="btn sm ${k === tab ? 'primary' : ''}" data-st="${k}">${l}</button>`).join('')}</div>`,
    { wide: true, cls: 'section-modal', onClose: () => { App.section = null; route(); } });
  App.section = { pid, tab, m };
  $$('[data-st]', m).forEach(b => b.onclick = () => { App.section.tab = b.dataset.st; $$('[data-st]', m).forEach(x => x.classList.toggle('primary', x === b)); $('header h3', m).textContent = `Cama ${pt.cama} · ${ptName(pt)} — ${TAB_LABEL[b.dataset.st]}`; refreshSection(); });
  await refreshSection();
}
async function refreshSection() {
  const S = App.section;
  if (!S || !document.body.contains(S.m)) { App.section = null; return; }
  const pt = await DB.get('patients', S.pid); if (!pt) return;
  const body = $('.sec-body', S.m), scroll = $('.modal-body', S.m).scrollTop;
  body.innerHTML = '';
  await TAB_FNS[S.tab](pt, body, await loadCtx(App.ref));
  $('.modal-body', S.m).scrollTop = scroll;
}

/* ===================== CALCULADORA DE BALANCE ===================== */
const BAL_IN = [['iEnteral', 'Enteral (leche)'], ['iParenteral', 'Parenteral / goteo / NPT'], ['iInfus', 'Infusiones y drogas'], ['iOtros', 'Otros (flush, transfusión…)']];
const BAL_OUT = [['eDiuresis', 'Diuresis'], ['eDepos', 'Deposiciones (ml)'], ['eSog', 'Residuo / SOG / drenajes'], ['eOtros', 'Otros egresos']];

function balanceCalc(it, pesoG, horas) {
  const kg = num(pesoG) / 1000, hrs = num(horas);
  const sum = (arr) => { const xs = arr.map(([k, l]) => [l, num(it[k])]).filter(x => x[1] !== null); return { v: xs.reduce((a, x) => a + x[1], 0), parts: xs, n: xs.length }; };
  const I = sum(BAL_IN), E = sum(BAL_OUT), dz = num(it.eDiuresis);
  if (!kg || !hrs || (!I.n && !E.n)) return null;
  const f24 = 24 / hrs, Ik = I.v / kg * f24, Ek = E.v / kg * f24;
  const res = { I: I.v, E: E.v, Ik, Ek, BH: I.v - E.v, BHk: Ik - Ek, EI: I.v ? E.v / I.v : null, RD: dz !== null ? dz / kg / hrs : null, kg, hrs };
  const fmtParts = (x) => x.parts.map(p => `${p[0].toLowerCase().replace(/ \(.*\)/, '')} ${p[1]}`).join(' + ') || '0';
  res.formula = `Período ${hrs} h, peso ${r2(kg)} kg. I = ${fmtParts(I)} = ${I.v} ml → ${I.v} / ${r2(kg)} kg × 24/${hrs} = ${Math.round(Ik)} ml/kg/día. ` +
    `E = ${fmtParts(E)} = ${E.v} ml → ${Math.round(Ek)} ml/kg/día. BH = ${signed(I.v - E.v)} ml (${signed(Ik - Ek, 0)} ml/kg/día). ` +
    (res.EI !== null ? `E/I = ${E.v}/${I.v} = ${r2(res.EI)}. ` : '') + (res.RD !== null ? `RD = diuresis ${dz} ml / ${r2(kg)} kg / ${hrs} h = ${r1(res.RD)} ml/kg/h.` : 'RD: falta diuresis.');
  return res;
}

async function openBalanceCalc(pid) {
  const pt = await DB.get('patients', pid); if (!pt) return;
  const d = await getDaily(pid, App.ref);
  const it = Object.assign({}, (d.balCalc && d.balCalc.items) || {});
  const n = d.nut || {};
  const tomas = has(n.volToma) && has(n.nTomas) ? num(n.volToma) * num(n.nTomas) : null;
  const ro = !Auth.can('edit');
  const fld = (k, l, u = 'ml') => `<div class="fld"><label>${h(l)} <span class="unit">${u}</span></label><input data-b="${k}" inputmode="decimal" value="${h(it[k] ?? '')}" ${ro ? 'disabled' : ''}></div>`;
  const html = `<div class="daybar"><span>Balance del <b>${fmtD(App.ref, true)}</b> · Cama ${h(pt.cama)} · ${h(ptName(pt))}</span></div>
    <div class="grid g4">
      <div class="fld"><label>Peso <span class="unit">g</span></label><input data-b="peso" inputmode="decimal" value="${h(d.pesoCalculo ?? d.peso ?? '')}" ${ro ? 'disabled' : ''}><small class="help">${has(d.pesoCalculo) ? 'peso de cálculo del día' : has(d.peso) ? 'peso del día' : 'sin peso cargado hoy'}</small></div>
      <div class="fld"><label>Horas del registro <span class="unit">h</span></label><input data-b="horas" inputmode="decimal" value="${h((d.balCalc && d.balCalc.horas) ?? '')}" placeholder="24" ${ro ? 'disabled' : ''}>
        <div class="quick">${[6, 12, 24].map(x => `<button type="button" class="btn sm" data-h="${x}">${x} h</button>`).join('')}</div></div>
      <div class="fld"><label>Peso de nacimiento <span class="unit">g</span></label><input value="${h(pt.pesoNac ?? '')}" disabled><small class="help" id="pnInfo"></small></div>
      <div class="fld"><label>Catarsis <span class="unit">n°</span></label><input data-b="catarsis" inputmode="numeric" value="${h(d.catarsis ?? '')}" ${ro ? 'disabled' : ''}></div>
    </div>
    <div class="cols2 bal-cols"><div class="card"><h4>Ingresos (ml en el período)</h4><div class="grid g2">${BAL_IN.map(([k, l]) => fld(k, l)).join('')}</div>
        ${tomas !== null && !ro ? `<button type="button" class="btn sm" id="useTomas">Usar tomas: ${n.volToma} × ${n.nTomas} = ${tomas} ml</button>` : ''}</div>
      <div class="card"><h4>Egresos (ml en el período)</h4><div class="grid g2">${BAL_OUT.map(([k, l]) => fld(k, l)).join('')}</div></div></div>
    <div id="balRes" class="bal-res"></div>`;
  const m = openModal('⚖ Calculadora de balance', html, {
    wide: true, saveLabel: 'Guardar en el pase', onSave: async (mm) => {
      const v = read(mm), r = balanceCalc(v.it, v.peso, v.horas);
      if (!r) throw new Error('Faltan datos: peso, horas del registro y al menos un ingreso o egreso');
      const patch = { balanceUnidad: 'ml/kg/día', ingresos: Math.round(r.Ik), egresos: Math.round(r.Ek), rd: r.RD !== null ? r1(r.RD) : null,
        diuresisMl: num(v.it.eDiuresis), diuresisHoras: num(v.horas), catarsis: num(v.catarsis),
        balCalc: { items: v.it, horas: num(v.horas), peso: num(v.peso), at: new Date().toISOString(), formula: r.formula } };
      if (!has(d.peso) && !has(d.pesoCalculo)) patch.peso = num(v.peso);
      await saveDaily(pid, App.ref, patch); toast('Balance guardado'); route();
    }
  });
  const read = (mm) => {
    const g = (k) => { const el = $(`[data-b="${k}"]`, mm); return el ? el.value.trim() : ''; };
    const o = { it: {}, peso: g('peso'), horas: g('horas'), catarsis: g('catarsis') };
    [...BAL_IN, ...BAL_OUT].forEach(([k]) => { const x = g(k); if (x !== '') { if (num(x) === null) throw new Error('Valor no numérico: ' + x); o.it[k] = num(x); } });
    return o;
  };
  const update = () => {
    const pw = num($('[data-b="peso"]', m).value), vp = Calc.vsPN(pt, { peso: pw, date: App.ref });
    $('#pnInfo', m).textContent = vp ? vp.txt : '';
    let r = null;
    try { const v = read(m); r = balanceCalc(v.it, v.peso, v.horas); } catch (e) { $('#balRes', m).innerHTML = `<p class="err">${h(e.message)}</p>`; return; }
    $('#balRes', m).innerHTML = r ? `<div class="calcs">
        ${calcHTML('I (ingresos)', { txt: `${Math.round(r.Ik)} ml/kg/día`, f: `${r.I} ml en ${r.hrs} h` })}
        ${calcHTML('E (egresos)', { txt: `${Math.round(r.Ek)} ml/kg/día`, f: `${r.E} ml en ${r.hrs} h` })}
        ${calcHTML('Balance hídrico', { txt: `${signed(r.BH)} ml · ${signed(r.BHk, 0)} ml/kg/día`, f: 'I − E' })}
        ${calcHTML('E/I', r.EI !== null ? { txt: r2(r.EI).toString(), f: `${r.E} / ${r.I}` } : null, 'ingresos')}
        ${calcHTML('RD (ritmo diurético)', r.RD !== null ? { txt: `${r1(r.RD)} ml/kg/h`, f: 'diuresis / kg / horas' } : null, 'diuresis')}
      </div><p class="small formula">${h(r.formula)}</p>` : '<p class="muted small">Cargá peso, horas del registro y los ingresos/egresos: el resultado aparece acá mientras escribís.</p>';
  };
  $$('input', m).forEach(i => i.addEventListener('input', update));
  $$('[data-h]', m).forEach(b => b.onclick = () => { $('[data-b="horas"]', m).value = b.dataset.h; update(); });
  const ut = $('#useTomas', m); if (ut) ut.onclick = () => { $('[data-b="iEnteral"]', m).value = tomas; update(); };
  update();
}

/* Alertas agrupadas por paciente */
function alertGroupsHTML(alerts) {
  const R = { alta: 0, media: 1, info: 2 }, by = {};
  alerts.forEach(a => (by[a.pid] = by[a.pid] || { pid: a.pid, cama: a.cama, nombre: a.nombre, items: [] }).items.push(a));
  Object.values(by).forEach(g => { // une alertas del mismo tipo: "Sin fecha asignada: DNI, RCP"
    const m = {}; g.items.forEach(a => { const x = a.txt.match(/^([^:]{3,40}): (.+)$/); const k = x ? a.tipo + '|' + x[1] + '|' + a.nivel : a.tipo + '|' + a.txt + '|' + a.nivel;
      if (m[k] && x) { m[k].txt += ', ' + x[2]; if (a.pends) m[k].pends = (m[k].pends || []).concat(a.pends); } else m[k] = Object.assign({}, a); });
    g.items = Object.values(m);
  });
  const groups = Object.values(by).map(g => { g.items.sort((a, b) => R[a.nivel] - R[b.nivel]); g.top = g.items[0].nivel; return g; });  // orden del censo: UCIN → Intermedia → Prealta, por cama
  const pendLi = (a) => { const x = a.txt.match(/^([^:]{3,40}): (.+)$/); const pre = x ? x[1] + ':' : '';
    return `${h(pre)} ${a.pends.map(p => `<button type="button" class="pend-chip" data-pend="${h(p.id)}" title="Completar este pendiente">${h(p.label)} ›</button>`).join(' ')}`; };
  return `<div class="al-groups">${groups.map(g => `<div class="al-group al-${g.top}" data-goto="#/paciente/${g.pid}/resumen">
      <div class="al-head"><b>Cama ${h(g.cama)} · ${h(g.nombre)}</b><span class="count">${g.items.length}</span></div>
      <ul>${g.items.map(a => `<li class="al-${a.nivel}"><span class="al-tipo">${h(a.tipo)}</span> ${a.pends && Auth.can('edit') ? pendLi(a) : h(a.txt)}</li>`).join('')}</ul></div>`).join('')}</div>`;
}
/* clic en el grupo → ficha; clic en un pendiente → completar ese pendiente */
document.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-pend]'); if (chip) { e.preventDefault(); e.stopPropagation(); openPendQuick(chip.dataset.pend); return; }
  const g = e.target.closest('.al-group[data-goto]'); if (g && !e.target.closest('a,button')) location.hash = g.dataset.goto;
});
async function openPendQuick(id) {
  const x = await DB.get('pendings', id); if (!x) return toast('Ese pendiente ya no existe', 'err');
  const pt = await DB.get('patients', x.patientId), defs = fPend(x.tipo);
  const m = openModal(`Pendiente · ${pt ? 'Cama ' + pt.cama + ' · ' + ptName(pt) : ''}`, `<p class="pend-q"><b>${h(x.descripcion)}</b>${x.fecha ? ' · ' + fmtD(x.fecha) : ' · sin fecha'}</p>
      <div class="form-actions"><button type="button" class="btn primary" data-done>✔ Marcar como realizado</button><button type="button" class="btn" data-all>Ver todos sus pendientes</button></div>
      <h4 class="sec">O editar (poner fecha, prioridad, observaciones…)</h4>${formHTML(defs, x)}`, {
    onSave: async (mm) => { const v = readForm(mm, defs); Object.assign(x, v); if (x.estado === 'Realizado' && !x.fechaRealizado) x.fechaRealizado = App.ref; await DB.put('pendings', x); toast('Pendiente actualizado'); route(); }
  });
  $('[data-done]', m).onclick = async () => { x.estado = 'Realizado'; x.fechaRealizado = App.ref; await DB.put('pendings', x); toast(`✔ ${x.descripcion}: realizado`); m._close && m._close(); route(); };
  $('[data-all]', m).onclick = () => { m._close && m._close(); openSection(x.patientId, 'pend'); };
}


/* ================= PROGRESIÓN DE PESO: tabla + curvas de tendencia ================= */
function weightSeries(pt, ctx) {
  const pts = [];
  if (has(pt.pesoNac) && pt.fnac) pts.push({ date: pt.fnac.slice(0, 10), peso: num(pt.pesoNac), pn: true });
  list(ctx, 'dailies', pt.id).filter(d => has(d.peso) && d.date <= App.ref && (!pt.fnac || d.date >= pt.fnac.slice(0, 10)))
    .sort((a, b) => a.date.localeCompare(b.date)).forEach(d => { if (!pts.length || pts[pts.length - 1].date !== d.date || !pts[pts.length - 1].pn) pts.push({ date: d.date, peso: num(d.peso) }); else pts[pts.length - 1] = { date: d.date, peso: num(d.peso) }; });
  const pn = num(pt.pesoNac);
  pts.forEach((p, i) => {
    p.ddv = pt.fnac ? diffDays(pt.fnac, p.date) : null;
    const prev = pts[i - 1];
    if (prev) {
      const days = diffDays(prev.date, p.date) || 1;
      p.dif = p.peso - prev.peso; p.gap = days;
      p.gkd = (p.peso - prev.peso) / ((p.peso + prev.peso) / 2 / 1000) / days;
      p.fG = `(${p.peso} − ${prev.peso}) / ${r2((p.peso + prev.peso) / 2000)} kg / ${days} d`;
    }
    if (pn) p.pcPN = (p.peso - pn) / pn * 100;
  });
  return pts;
}
function linReg(xs, ys) {
  const n = xs.length; if (n < 2) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  if (!sxx) return null; const m = sxy / sxx; return { m, b: my - m * mx };
}
function svgChart({ xs, ys, title, unit, refY, refLabel, bars, trendLabel }) {
  const W = 640, H = 230, L = 52, R = 14, T = 30, B = 34;
  if (xs.length < 2) return `<div class="chart-empty">${h(title)}: hacen falta al menos 2 pesos cargados para graficar.</div>`;
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...ys, refY ?? Infinity, bars ? 0 : Infinity), y1 = Math.max(...ys, refY ?? -Infinity, bars ? 0 : -Infinity);
  const pad = (y1 - y0) * 0.12 || Math.abs(y1) * 0.1 || 1; y0 -= pad; y1 += pad;
  const X = x => L + (x - x0) / ((x1 - x0) || 1) * (W - L - R), Y = y => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  const ticks = 4, yt = [...Array(ticks + 1)].map((_, i) => y0 + (y1 - y0) * i / ticks);
  const reg = linReg(xs, ys);
  const xStep = Math.max(1, Math.ceil((x1 - x0) / 8));
  let xt = []; for (let x = x0; x <= x1; x += xStep) xt.push(x);
  return `<figure class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${h(title)}">
    <text x="${L}" y="16" class="ch-title">${h(title)}</text>
    ${yt.map(y => `<line x1="${L}" x2="${W - R}" y1="${Y(y)}" y2="${Y(y)}" class="ch-grid"/><text x="${L - 6}" y="${Y(y) + 4}" class="ch-ax" text-anchor="end">${Math.abs(y1 - y0) < 20 ? r1(y) : Math.round(y)}</text>`).join('')}
    ${xt.map(x => `<text x="${X(x)}" y="${H - 14}" class="ch-ax" text-anchor="middle">${x}</text>`).join('')}
    <text x="${(L + W - R) / 2}" y="${H - 1}" class="ch-ax" text-anchor="middle">días de vida</text>
    ${refY !== undefined && refY !== null ? `<line x1="${L}" x2="${W - R}" y1="${Y(refY)}" y2="${Y(refY)}" class="ch-ref"/><text x="${W - R}" y="${Y(refY) - 4}" class="ch-ax" text-anchor="end">${h(refLabel)}</text>` : ''}
    ${bars ? xs.map((x, i) => `<rect x="${X(x) - 5}" width="10" y="${Math.min(Y(ys[i]), Y(0))}" height="${Math.abs(Y(ys[i]) - Y(0))}" class="${ys[i] < 0 ? 'ch-bar neg' : 'ch-bar'}"><title>DDV ${x}: ${r1(ys[i])} ${unit}</title></rect>`).join('')
      : `<polyline points="${xs.map((x, i) => `${X(x)},${Y(ys[i])}`).join(' ')}" class="ch-line"/>${xs.map((x, i) => `<circle cx="${X(x)}" cy="${Y(ys[i])}" r="3.5" class="ch-dot"><title>DDV ${x}: ${ys[i]} ${unit}</title></circle>`).join('')}`}
    ${reg ? `<line x1="${X(x0)}" y1="${Y(reg.m * x0 + reg.b)}" x2="${X(x1)}" y2="${Y(reg.m * x1 + reg.b)}" class="ch-trend"/>` : ''}
  </svg><figcaption>${reg ? `<span class="leg-trend"></span> Tendencia ƒ (regresión lineal): ${signed(reg.m, 1)} ${h(trendLabel)}` : ''}</figcaption></figure>`;
}
function weightProgressHTML(pt, ctx) {
  const s = weightSeries(pt, ctx);
  if (!s.length) return '<p class="empty-msg">Sin pesos cargados.</p>';
  const wx = s.filter(p => p.ddv !== null);
  const g = wx.filter(p => p.gkd !== undefined);
  return `<div class="table-wrap"><table class="tbl wtbl"><thead><tr><th>Fecha</th><th>DDV</th><th>Peso (g)</th><th>Var. vs día ant. (g) ƒ</th><th>% vs PN ƒ</th><th>Crecimiento ponderal (g/kg/día) ƒ</th></tr></thead><tbody>
    ${s.slice().reverse().map(p => `<tr><td>${fmtD(p.date, true)}${p.pn ? ' <span class="badge muted">PN</span>' : ''}</td><td>${p.ddv ?? ''}</td><td><b>${p.peso}</b></td>
      <td class="calcv">${p.dif !== undefined ? signed(p.dif, 0) + (p.gap > 1 ? ` <small>(en ${p.gap} d)</small>` : '') : ''}</td><td class="calcv">${p.pcPN !== undefined && !p.pn ? signed(p.pcPN) + ' %' : ''}</td>
      <td class="calcv" title="${h(p.fG || '')}">${p.gkd !== undefined ? signed(p.gkd) : ''}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted small">Crecimiento ponderal = (peso − peso anterior) / peso promedio (kg) / días entre ambos pesos. Valores calculados con los pesos cargados.</p>
    <div class="charts">${svgChart({ xs: wx.map(p => p.ddv), ys: wx.map(p => p.peso), title: 'Peso (g)', unit: 'g', refY: num(pt.pesoNac), refLabel: 'PN', trendLabel: 'g/día' })}
    ${svgChart({ xs: g.map(p => p.ddv), ys: g.map(p => r1(p.gkd)), title: 'Crecimiento ponderal (g/kg/día)', unit: 'g/kg/día', bars: true, trendLabel: 'g/kg/día por día' })}</div>`;
}


/* ================= TENDENCIAS DE LABORATORIO ================= */
const TREND_DEFAULT = ['hb', 'hto', 'plaq', 'gb', 'pcr', 'na', 'k', 'bt', 'ph', 'pco2', 'hco3', 'eb'];
function labTrendsHTML(pt, items, fields, box) {
  const ser = {};
  items.forEach(l => fields.forEach(([k]) => { const n = num(l.v[k]); if (n !== null) (ser[k] = ser[k] || []).push({ x: pt.fnac ? diffDays(pt.fnac, l.dt) : diffDays(items[items.length - 1].dt, l.dt), y: n, dt: l.dt }); }));
  const avail = fields.filter(([k]) => (ser[k] || []).length >= 2);
  if (!avail.length) return '';
  let sel = (box.dataset.trends || '').split(',').filter(Boolean);
  if (!box.dataset.trends) sel = avail.map(f => f[0]).filter(k => TREND_DEFAULT.includes(k)).slice(0, 4);
  if (sel[0] === '-') sel = [];
  return `<div class="trends"><h4>Tendencias</h4><p class="muted small">Elegí los valores a graficar (eje: días de vida).</p>
    <div class="trend-chips">${avail.map(([k, l]) => `<button type="button" class="chip ${sel.includes(k) ? 'on' : ''}" data-trend="${k}">${h(l)}</button>`).join('')}</div>
    <div class="charts">${sel.filter(k => ser[k]).map(k => { const f = fields.find(x => x[0] === k), pts = ser[k].slice().sort((a, b) => a.dt.localeCompare(b.dt));
      return svgChart({ xs: pts.map(p => p.x), ys: pts.map(p => p.y), title: `${f[1]}${f[2] ? ' (' + f[2] + ')' : ''}`, unit: f[2], trendLabel: `${f[2] || ''} por día` }); }).join('')}</div></div>`;
}


/* Convierte los labos guardados solo como texto en registros con valores (uno por muestra) */
async function desglosarLabsTexto() {
  const labs = (await DB.all('labs')).filter(l => l.tipo === 'lab' && !Object.keys(l.v || {}).length && l.otros && !l.orig);
  let out = 0;
  for (const l of labs) {
    const segs = LabParse.split(l.otros);
    if (!segs.length) continue;
    for (let i = 0; i < segs.length; i++) {
      const sg = segs[i];
      const rec = Object.assign({}, l, { id: i === 0 ? l.id : `${l.id}-${String.fromCharCode(97 + i)}`, v: sg.v, otros: sg.resto, orig: l.otros, seq: i });
      if (sg.hora) rec.dt = l.dt.slice(0, 11) + sg.hora;
      await DB.put('labs', rec); out++;
    }
  }
  return { rec: labs.length, out };
}

const PN_DEFS = [{ k: 'pesoNac', l: 'Peso de nacimiento (PN)', t: 'num', u: 'g' }, { k: 'tallaNac', l: 'Talla al nacer', t: 'num', u: 'cm' }, { k: 'pcNac', l: 'Perímetro cefálico al nacer', t: 'num', u: 'cm' }];

/* Registros viejos cargados en ml/kg/día se muestran convertidos a ml totales */
function balView(d) {
  if (!d || d.balanceUnidad !== 'ml/kg/día') return d;
  const w = Calc.pesoCalc(d), o = Object.assign({}, d);
  ['ingresos', 'egresos'].forEach(k => { o[k] = w && has(d[k]) ? Math.round(num(d[k]) * w.v) : null; });
  return o;
}

let paseCompact = (() => { try { return !!localStorage.getItem('paseCompact'); } catch (e) { return false; } })();
/* alto real del encabezado (cambia en iPhone por la muesca y el buscador) para las barras fijas */
function syncHeaderH() { const hd = document.querySelector('header.top'); if (hd) document.documentElement.style.setProperty('--hdrH', hd.offsetHeight + 'px'); }
window.addEventListener('resize', syncHeaderH); setInterval(syncHeaderH, 1500);

/* ===================== VISOR DE IMÁGENES (Rx / ecos) ===================== */
function studyImgs(ctx, pid) {
  return ((ctx.by.studies || {})[pid] || []).map(x => ({ st: x, imgs: x.imagenes && x.imagenes.length ? x.imagenes : x.imagen ? [x.imagen] : [] }))
    .filter(x => x.imgs.length).sort((a, b) => (b.st.fecha || '').localeCompare(a.st.fecha || ''));
}
function openImgViewer(pt, ctx) {
  if (!pt) return;
  const all = studyImgs(ctx, pt.id), isRx = (x) => /radiog|rx/i.test(x.st.tipo || '') || /rx|radiog/i.test(x.st.otroTipo || '');
  let only = all.some(isRx), changed = false;
  const m = openModal(`🩻 ${pt.cama}. ${ptName(pt)}`, '<div id="ivBody"></div>', { wide: true, cls: 'img-viewer', saveLabel: null, onClose: () => { if (changed) route(); } });
  const draw = () => {
    const list = only ? all.filter(isRx) : all;
    $('#ivBody', m).innerHTML = `<div class="iv-bar"><button type="button" class="chip ${only ? 'on' : ''}" data-f="rx">Solo Rx</button><button type="button" class="chip ${!only ? 'on' : ''}" data-f="all">Todas las imágenes (${all.reduce((a, x) => a + x.imgs.length, 0)})</button>
      ${Auth.can('edit') ? `<button type="button" class="btn sm" data-addimg>＋ Agregar / editar</button>` : ''}</div>
      ${list.length ? list.map(x => `<section class="iv-study"><h4>${h(x.st.tipo === 'Otro' ? x.st.otroTipo || 'Otro' : x.st.tipo)} · ${x.st.fecha ? fmtD(x.st.fecha, true) : 'sin fecha'}</h4>
        ${x.st.resultado ? `<p class="iv-txt">${h(x.st.resultado)}</p>` : ''}
        <div class="iv-imgs">${x.imgs.map((src, k) => `<div class="iv-cell"><img src="${src}" class="iv-img" data-big alt="">${Auth.can('edit') ? `<button type="button" class="iv-del" data-del="${x.st.id}|${k}">🗑 Eliminar esta imagen</button>` : ''}</div>`).join('')}</div></section>`).join('')
      : '<p class="muted">No hay radiografías cargadas. Tocá "Todas las imágenes" o agregá una.</p>'}`;
    $$('[data-f]', m).forEach(b => b.onclick = () => { only = b.dataset.f === 'rx'; draw(); });
    const ad = $('[data-addimg]', m); if (ad) ad.onclick = () => { m._close && m._close(); openSection(pt.id, 'cult'); };
    $$('[data-big]', m).forEach(img => img.onclick = () => openBigImg(img.src));
    $$('[data-del]', m).forEach(b => b.onclick = async () => {
      const [sid, k] = b.dataset.del.split('|'); const st = await DB.get('studies', sid); if (!st) return;
      const imgs = st.imagenes && st.imagenes.length ? st.imagenes.slice() : st.imagen ? [st.imagen] : [];
      const last = imgs.length <= 1;
      const msg = last ? `¿Eliminar esta imagen? Es la única de este estudio (${st.tipo} ${st.fecha ? fmtD(st.fecha) : ''}), así que también se borra el registro del estudio con su informe.` : '¿Eliminar esta imagen del estudio? Las demás imágenes se conservan.';
      if (!await confirmBox(msg)) return;
      if (last) { await DB.del('studies', sid); logAudit('studies', sid, 'eliminar estudio con imagen', [], pt.id); }
      else { imgs.splice(+k, 1); st.imagenes = imgs; st.imagen = null; await DB.put('studies', st); logAudit('studies', sid, 'eliminar imagen', [], pt.id); }
      toast('Imagen eliminada');
      const i = all.findIndex(y => y.st.id === sid); if (i >= 0) { if (last) all.splice(i, 1); else all[i] = { st, imgs }; }
      changed = true; draw();
    });
  };
  draw();
}
function openBigImg(src) {
  const ov = document.createElement('div'); ov.className = 'big-img';
  ov.innerHTML = `<div class="big-tools"><button type="button" data-z="-">－</button><button type="button" data-z="+">＋</button><button type="button" data-z="x">✕ Cerrar</button></div><div class="big-scroll"><img src="${src}" alt=""></div>`;
  document.body.appendChild(ov);
  let z = 1; const img = $('img', ov), set = () => { img.style.width = (100 * z) + '%'; };
  $$('[data-z]', ov).forEach(b => b.onclick = () => { const k = b.dataset.z; if (k === 'x') return ov.remove(); z = Math.max(1, Math.min(4, z + (k === '+' ? .5 : -.5))); set(); });
  img.ondblclick = () => { z = z > 1 ? 1 : 2.5; set(); };
}
