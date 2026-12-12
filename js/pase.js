/* =========================================================================
   Pase UCIN — contexto de datos, alertas, armado del pase y exportaciones
   ========================================================================= */
'use strict';

async function loadCtx(ref) {
  const names = ['patients', 'dailies', 'accesses', 'meds', 'labs', 'cultures', 'studies', 'pendings'];
  const res = await Promise.all(names.map(n => DB.all(n)));
  const ctx = { ref, by: {} };
  names.forEach((n, i) => ctx[n] = res[i]);
  names.slice(1).forEach(n => {
    const m = {}; ctx[n].forEach(r => (m[r.patientId] = m[r.patientId] || []).push(r)); ctx.by[n] = m;
  });
  ctx.internados = ctx.patients.filter(x => x.estado !== 'Egresado').sort(bedSort);
  return ctx;
}
const SECTORS = ['UCIN', 'Intermedia', 'Prealta', 'Internación conjunta'];
function sectorOf(p) {
  const t = String((p && p.sector) || '').trim().toLowerCase();
  if (!t || /^(uci|ucin|terapia|uti|neo)/.test(t)) return 'UCIN';
  if (/^(pre|pr[eé]?alta)/.test(t)) return 'Prealta';
  if (/conjunta|^rooming|^ic$/.test(t)) return 'Internación conjunta';
  if (/^int/.test(t)) return 'Intermedia';
  return p.sector;
}
function secCls(p) { return 'sec-' + sectorOf(p).toLowerCase().replace(/\s+/g, '-'); }
function sectorRank(p) { const i = SECTORS.indexOf(sectorOf(p)); return i < 0 ? 0 : i; }
function bedSort(a, b) { return sectorRank(a) - sectorRank(b) || String(a.cama || '').localeCompare(String(b.cama || ''), 'es', { numeric: true }); }
function list(ctx, store, pid) { return (ctx.by[store] && ctx.by[store][pid]) || []; }

function dailyFor(ctx, pid, ref) {
  const ds = list(ctx, 'dailies', pid).filter(d => d.date <= ref).sort((a, b) => b.date.localeCompare(a.date));
  if (!ds.length) return { d: null, stale: false };
  return { d: ds[0], stale: ds[0].date !== ref };
}
function prevWeighed(ctx, pid, date) {
  return list(ctx, 'dailies', pid).filter(d => d.date < date && has(d.peso)).sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}
function latestRespDaily(ctx, pid, ref) {
  return list(ctx, 'dailies', pid).filter(d => d.date <= ref && d.resp && d.resp.soporte).sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}
function activeMeds(ctx, pid, ref) {
  return list(ctx, 'meds', pid).filter(m => m.estado === 'Activo' && (!m.inicio || m.inicio <= ref))
    .sort((a, b) => CAT.catMed.indexOf(a.categoria) - CAT.catMed.indexOf(b.categoria));
}
function activeAccesses(ctx, pid) { return list(ctx, 'accesses', pid).filter(a => a.estado !== 'Retirado'); }
function isVentilated(sop) { return CAT.soporteInvasivo.includes(sop); }
function isNonInvasive(sop) { return CAT.soporteNoInvasivo.includes(sop); }

/* -------------------------------- Alertas -------------------------------- */
function computeAlerts(ctx, onlyPid) {
  const S = Settings.get().alerts, ref = ctx.ref, out = [];
  const pts = onlyPid ? ctx.patients.filter(x => x.id === onlyPid) : ctx.internados;
  pts.forEach(pt => {
    const add = (nivel, tipo, txt, pend) => out.push({ pid: pt.id, cama: pt.cama, nombre: ptName(pt), nivel, tipo, txt, pends: pend ? [{ id: pend.id, label: pend.descripcion }] : undefined });
    if (S.cateter.on) activeAccesses(ctx, pt.id).filter(a => a.categoria !== 'Dispositivo').forEach(a => {
      const dn = Calc.devDay(a.fechaColocacion, ref), um = num(S.cateter.umbrales[a.tipo]);
      if (dn && um && dn.v >= um) add('media', 'Catéter', `${a.tipo} ${dn.txt} (umbral configurado: ${um})`);
      if (a.fechaRetiro && a.fechaRetiro <= ref) add('media', 'Catéter', `${a.tipo}: fecha prevista de retiro ${fmtD(a.fechaRetiro)} alcanzada`);
    });
    if (S.medFin.on) activeMeds(ctx, pt.id, ref).forEach(m => {
      const f = Calc.medFin(m); if (!f) return;
      const left = diffDays(ref, f.v);
      if (left < 0) add('alta', 'Tratamiento', `${m.nombre}: fecha de fin (${fmtD(f.v)}) superada y sigue marcado Activo — verificar`);
      else if (left <= num(S.medFin.dias)) add('media', 'Tratamiento', `${m.nombre}: finaliza ${left === 0 ? 'hoy' : 'el ' + fmtD(f.v)}`);
    });
    const pend = list(ctx, 'pendings', pt.id).filter(x => x.estado === 'Pendiente');
    if (S.pendProx.on) pend.filter(x => x.tipo === 'proximo' && x.fecha).forEach(x => {
      const h = hoursUntil(x.fecha, ref);
      if (h < 0) add('alta', 'Pendiente', `Vencido (${fmtD(x.fecha)}): ${x.descripcion}`, x);
      else if (h <= num(S.pendProx.horas)) add('info', 'Pendiente', `${h === 0 ? 'Hoy' : fmtD(x.fecha)}: ${x.descripcion}`, x);
    });
    { const today = list(ctx, 'dailies', pt.id).find(d => d.date === ref && has(d.peso));
      if (!today) { const last = prevWeighed(ctx, pt.id, ref); add('media', 'Peso', last ? `Peso del día sin actualizar (último: ${last.peso} g del ${fmtD(last.date)})` : 'Peso del día sin cargar'); } }
    if (S.estudios.on) pend.filter(x => x.tipo === 'proximo' && !x.fecha).forEach(x => add('info', 'Pendiente', `Sin fecha asignada: ${x.descripcion}`, x));
    if (S.screening.on) pend.filter(x => x.tipo === 'alejado' && /^Screening/.test(x.categoria || '')).forEach(x => add('info', 'Screening', `Screening neonatal pendiente${x.fecha ? ' (' + fmtD(x.fecha) + ')' : ''}`));
    if (S.alejados.on) pend.filter(x => x.tipo === 'alejado' && x.fecha && !/^Screening/.test(x.categoria || '')).forEach(x => {
      const d = diffDays(ref, x.fecha);
      if (d <= num(S.alejados.dias)) add(d < 0 ? 'alta' : 'info', 'Control', `${x.categoria || 'Control'}: ${x.descripcion} (${fmtD(x.fecha)})`);
    });
    if (S.cultivos.on) {
      const n = list(ctx, 'cultures', pt.id).filter(c => c.estado === 'Pendiente').length;
      if (n) add('info', 'Cultivos', `${n} cultivo(s) pendiente(s)`);
    }
  });
  return out;
}

function ptName(pt) { const ini = /^([A-ZÁÉÍÓÚÑÜ]\.\s?)+$/; const a = pt.apellido ? pt.apellido.toUpperCase() : '', n = pt.nombre || ''; return [a, n].filter(Boolean).join(ini.test(a.trim()) && ini.test(n.trim()) ? ' ' : ', ') || '(sin nombre)'; }

/* --------------------------- Armado del pase --------------------------- */
// Cada línea: { t: texto, c: true si es calculado, f: fórmula, m: true si es "sin dato", s: fecha si es dato de otro día, b: negrita }
function L(t, o = {}) { return Object.assign({ t }, o); }
function C(label, calc, suffix = '') { return calc ? L(`${label}${calc.txt}${suffix}`, { c: true, f: calc.f }) : null; }
function V(label, val, unit = '') { return has(val) ? L(`${label}${val}${unit ? ' ' + unit : ''}`) : null; }
function SD(label) { return L(`${label}s/d`, { m: true }); }

const PASE_COLS = ['Paciente', 'Antecedentes y diagnósticos', 'EG, peso y balance', 'Vías', 'Aportes', 'Respiratorio', 'Tratamiento', 'Laboratorio (3 días, sin gases)', 'Cultivos, estudios y labo nutricional', 'Pendientes próximos', 'Pendientes alejados'];

function weightCourse(ctx, pt, ref) { // nadir y recuperación del PN
  const pn = num(pt.pesoNac); if (pn === null || !pt.fnac) return null;
  const ws = list(ctx, 'dailies', pt.id).filter(d => has(d.peso) && d.date <= ref).sort((a, b) => a.date.localeCompare(b.date));
  if (!ws.length) return null;
  const nad = ws.reduce((m, d) => num(d.peso) < num(m.peso) ? d : m, ws[0]);
  const nadPc = (num(nad.peso) - pn) / pn * 100;
  const rec = nadPc < 0 ? ws.find(d => d.date > nad.date && num(d.peso) >= pn) : null;
  return {
    nadir: nadPc < 0 ? { txt: `Nadir ${nad.peso} g (${signed(nadPc)} %) día ${diffDays(pt.fnac, nad.date)}`, f: `menor peso cargado: ${nad.peso} g el ${fmtD(nad.date)} = ${signed(nadPc)} % del PN ${pn} g` } : null,
    recup: rec ? { txt: `Recuperó PN día ${diffDays(pt.fnac, rec.date)}`, f: `primer peso cargado ≥ PN (${pn} g) después del nadir: ${rec.peso} g el ${fmtD(rec.date)}` }
      : (nadPc >= 0 ? { txt: 'Supera el PN (sin registro del descenso)', f: `todos los pesos cargados son ≥ PN (${pn} g): no hay datos para saber cuándo lo recuperó` } : null)
  };
}

function weekAgoWeighed(ctx, pid, date) {
  const ws = list(ctx, 'dailies', pid).filter(d => d.date < date && has(d.peso)).sort((a, b) => b.date.localeCompare(a.date));
  return ws.find(d => diffDays(d.date, date) >= 7) || ws.filter(d => diffDays(d.date, date) >= 2).pop() || null;
}

function buildPaseRow(ctx, pt) {
  const ref = ctx.ref, cols = PASE_COLS.map(() => []);
  const push = (i, ...ls) => ls.forEach(l => l && cols[i].push(l));
  const { d, stale } = dailyFor(ctx, pt.id, ref);
  const sMark = (dd) => (dd && dd.date !== ref) ? { s: dd.date } : {};

  /* 1. Paciente */
  push(0, L(`${pt.cama || '?'}. ${ptName(pt)}`, { b: true }), V('', pt.gemelar),
    V('HC ', pt.hc), V('HIS ', pt.his), V('DNI ', pt.dni),
    pt.fnac ? L(`FN ${fmtD(pt.fnac)}${pt.hnac ? ' ' + pt.hnac : ''}`) : SD('FN '),
    (has(pt.egNacSem) || has(pt.pesoNac)) ? L(`${has(pt.egNacSem) ? pt.egNacSem + (num(pt.egNacDias) ? '.' + pt.egNacDias : '') : 's/d'}/${pt.pesoNac ?? 's/d'} g`) : null,
    (pt.grupoRN || pt.grupoMat || pt.pcd) ? L(`GyF ${pt.grupoRN || 's/d'}/${pt.grupoMat || 's/d'}${pt.pcd ? ' PCD ' + pt.pcd.slice(0, 3).toLowerCase() : ''}`) : null,
    pt.madreNombre ? L(`${pt.madreNombre}${has(pt.madreEdad) ? ' (' + pt.madreEdad + ' años)' : ''}`, { b: true }) : null,
    V('DNI mat ', pt.madreDni), V('Dom: ', pt.madreDomicilio), V('Tel: ', pt.madreTel), V('OS: ', pt.madreOS),
    V('Serologías: ', pt.serologias), V('SGB: ', pt.sgb));

  /* 2. Antecedentes y diagnósticos */
  const dxLines = (t) => String(t || '').split(/\n+/).map(x => x.trim()).filter(Boolean);
  push(1, (pt.formulaObst || pt.antPerinatales) ? L('ANTECEDENTES', { b: true }) : null, V('', pt.formulaObst), V('', pt.antPerinatales),
    V('Apgar ', pt.apgar), V('', pt.reanimacion), V('Ant. mat.: ', pt.antMaternos));
  if (pt.dxPrincipales || pt.dxSecundarios) push(1, L('DX', { b: true }));
  dxLines(pt.dxPrincipales).forEach(x => push(1, L(x.startsWith('-') ? x : '-' + x)));
  dxLines(pt.dxSecundarios).forEach(x => push(1, L(x.startsWith('-') ? x : '-' + x)));
  push(1, V('', pt.scores), V('Ballard: ', pt.ballard), C('Internación: ', Calc.dayN(pt.fechaIngreso, ref)));
  const scr = [['HBV', pt.hvb], ['BCG', pt.bcg], ['PPN', pt.ppn1 ? fmtD(pt.ppn1) + (pt.ppn1Nro ? ' ' + pt.ppn1Nro : '') : (pt.ppn1Nro || '')], ['2ª PPN', pt.ppn2 ? fmtD(pt.ppn2) + (pt.ppn2Nro ? ' ' + pt.ppn2Nro : '') : (pt.ppn2Nro || '')], ['OEA', pt.oea], ['RCP', pt.rcp], ['DNI', pt.dniTramite]];
  push(1, L('SCREENING', { b: true }));
  scr.filter(([, v]) => has(v)).forEach(([k, v]) => push(1, L(`${k}: ${/^\d{4}-\d\d-\d\d$/.test(v) ? fmtD(v) : v}`)));
  const falta = scr.filter(([, v]) => !has(v)).map(([k]) => k);
  if (falta.length) push(1, L('Sin registrar: ' + falta.join(', '), { m: true }));

  /* 3. EG, peso, balance */
  const eg = Calc.egCorr(pt, ref), ed = Calc.edad(pt, ref);
  if (ed || eg) push(2, L(`${ed ? ed.v : '?'}/${eg ? eg.txt.replace(' sem', '').replace('+', '.') : '?'}`, { c: true, f: [ed && ed.f, eg && eg.f].filter(Boolean).join(' | '), b: true }));
  if (d) {
    const so = sMark(d), pv = Calc.pesoVar(d, prevWeighed(ctx, pt.id, d.date)), vp = Calc.vsPN(pt, d);
    push(2, has(pt.pesoNac) ? L(`PN: ${pt.pesoNac} g`) : SD('PN: '), (has(pt.tallaNac) || has(pt.pcNac)) ? L(`Al nacer: T ${pt.tallaNac ?? 's/d'} cm · PC ${pt.pcNac ?? 's/d'} cm`) : null,
      has(d.peso) ? L(`P: ${d.peso} g`, so) : SD('P: '), (d.date !== ctx.ref || !has(d.peso)) ? L('⚠ Peso de hoy sin actualizar', { r: true }) : null,
      pv ? L(`Var. día ant.: ${signed(pv.v, 0)} g`, { c: true, f: pv.f }) : null,
      vp ? L(`${vp.v < 0 ? 'Descenso' : 'Variación'} vs PN: ${signed(vp.v)} %`, { c: true, f: vp.f }) : null,
      ...balLines(d, so, sectorOf(pt) === 'UCIN'));
    const an = list(ctx, 'dailies', pt.id).filter(x => x.date <= ref && (has(x.longitud) || has(x.pc))).sort((x, y) => y.date.localeCompare(x.date))[0];
    if (an) push(2, L(`Antropometría ${fmtD(an.date)}`, { b: true }), has(an.peso) ? L(`P ${an.peso}${an.pesoPc ? ' (' + an.pesoPc + ')' : ''}`) : null,
      has(an.longitud) ? L(`T ${an.longitud}${an.longPc ? ' (' + an.longPc + ')' : ''}`) : null, has(an.pc) ? L(`PC ${an.pc}${an.pcPc ? ' (' + an.pcPc + ')' : ''}`) : null, V('IS: ', an.is));
  } else push(2, SD('Peso del día '));

  /* 4. Vías */
  const acc = activeAccesses(ctx, pt.id);
  if (!acc.length) push(3, L('Sin accesos/dispositivos activos', { m: true }));
  acc.forEach(a => {
    const dn = Calc.devDay(a.fechaColocacion, ref);
    push(3, L(`${a.tipo}${a.ubicacion ? ' ' + a.ubicacion : ''}${a.estado && a.estado !== 'Funcionante' ? ' · ' + a.estado : ''}${dn ? ' D' + dn.v : ''}`, dn ? { c: true, f: dn.f } : {}));
    if (a.fechaRetiro) push(3, L(`  retiro previsto ${fmtD(a.fechaRetiro)}`));
  });
  const ret = list(ctx, 'accesses', pt.id).filter(a => a.estado === 'Retirado' && (!a.fechaRetiroReal || a.fechaRetiroReal <= ref) && (!a.fechaColocacion || a.fechaColocacion <= ref))
    .sort((x, y) => (y.fechaRetiroReal || y.fechaColocacion || '').localeCompare(x.fechaRetiroReal || x.fechaColocacion || ''));
  if (ret.length) { push(3, L('Retirados', { b: true }));
    ret.forEach(a => { const d = a.fechaColocacion && a.fechaRetiroReal ? Math.round((new Date(a.fechaRetiroReal) - new Date(a.fechaColocacion)) / 864e5) : null;
      push(3, L(`${a.tipo}${a.ubicacion ? ' ' + a.ubicacion : ''} // ${a.fechaColocacion ? fmtD(a.fechaColocacion) : '?'} – ${a.fechaRetiroReal ? fmtD(a.fechaRetiroReal) : 'retiro s/fecha'}${d !== null ? ` (${d} d)` : ''}`, { m: true })); }); }

  /* 5. Aportes */
  const n = d && d.nut;
  if (n && Object.values(n).some(x => has(x) && !(Array.isArray(x) && !x.length))) {
    const so = sMark(d), ek = Calc.enteralKg(n, d);
    const toma = [n.modoEnteral, n.leche, has(n.volToma) ? `${n.volToma}x${n.nTomas ?? '?'}` : ''].filter(Boolean).join(' ');
    push(4, (n.tipoAlim && n.tipoAlim.length) ? L(n.tipoAlim.join(' + '), Object.assign({ b: true }, so)) : null,
      toma ? L(toma, so) : null, has(n.volEnteral) && toma ? L(`(${n.volEnteral} ml/kg/d)`) : ek ? L(`(${ek.txt})`, { c: true, f: ek.f }) : null, V('', n.suplementos),
      V('', n.planParenteral), has(n.lt) ? L(`LT: ${n.lt} ml/kg`) : C('LT: ', Calc.volTotal(n)),
      (has(n.volParenteral) || (has(n.volEnteral) && !toma)) ? L(`Ent ${n.volEnteral ?? 's/d'} · Par ${n.volParenteral ?? 's/d'} ml/kg/d`, so) : null,
      V('Dextrosa ', n.dextrosa, '%'), C('GIR ', Calc.gir(n)), V('Glucosa ', n.glucosa, 'g/kg/d'),
      V('Kcal: ', n.kcal), V('Prot: ', n.prot), V('Líp: ', n.lip), V('Na: ', n.na), V('K: ', n.k), V('Ca: ', n.ca), V('P: ', n.p),
      V('Otros: ', n.otrosElectrolitos), V('Fortif.: ', n.fortificacion), V('Tolerancia: ', n.tolerancia),
      V('Deposiciones: ', n.deposiciones), V('Residuo: ', n.residuo), V('Objetivo: ', n.objetivo));
    if (has(n.tecnica)) push(4, L('Técnica alimentaria / fono', { b: true }), ...String(n.tecnica).split('\n').filter(x => x.trim()).map(x => L(x.trim())));
  } else push(4, SD('Aportes '));

  /* 6. Respiratorio (con EAB) */
  const rd = latestRespDaily(ctx, pt.id, ref);
  if (rd) {
    const r = rd.resp, so = sMark(rd);
    const params = (RESP_PARAMS[r.soporte] || []).filter(x => has(r[x[0]])).map(x => `${x[1].replace(/ \(.*\)/, '')} ${r[x[0]]}${x[2] && x[2] !== 'cmH2O' ? x[2] === '%' ? '%' : ' ' + x[2] : ''}`);
    push(5, L(r.soporte, Object.assign({ b: true }, so)), params.length ? L(params.join(' · ')) : null,
      V('Sat obj ', r.satObj, '%'), r.ultMod ? L(`Últ. modif. ${fmtD(r.ultMod)}`) : null);
    push(5, V('Eventos ABD: ', r.eventos), V('Extubación: ', r.extubacion), V('Evolución: ', r.evolucion), V('Plan: ', r.plan));
  } else push(5, SD('Soporte '));
  const gases = list(ctx, 'labs', pt.id).filter(g => g.tipo === 'gas' && last3Days(ref).includes(g.dt.slice(0, 10)))
    .sort((a, b) => b.dt.localeCompare(a.dt)).slice(0, 3);
  gases.forEach(g => push(5, L(`${fmtDT(g.dt)} EAB (${(g.muestra || '?').charAt(0).toLowerCase()})`, { b: true }),
    Object.keys(g.v || {}).length ? L(GAS_FIELDS.filter(x => x[0] !== 'lact').map(x => has(g.v[x[0]]) ? g.v[x[0]] + (x[0] === 'sat' ? '%' : '') : '-').join('/') + (has(g.v.lact) ? ` lac ${g.v.lact}` : '')) : null, g.otros ? L(g.otros) : null));

  /* 7. Tratamiento */
  const meds = activeMeds(ctx, pt.id, ref);
  if (!meds.length) push(6, L('Sin tratamientos activos cargados', { m: true }));
  meds.forEach(m => {
    const dn = Calc.dayN(m.inicio, ref), fin = Calc.medFin(m), dur = num(m.duracion);
    const base = `${m.nombre} ${has(m.dosis) ? '(' + m.dosis + ')' : ''} ${m.intervalo ? 'c/' + m.intervalo : ''} ${m.via && m.via !== 'EV' ? m.via : ''}`.replace(/\s+/g, ' ').trim();
    const tri = Calc.triDose(m, ref);
    if (tri) push(6, L(`${base} L-M-V · dosis ${tri.v}${dur ? '/' + dur : ''} · ${tri.hoy ? 'hoy corresponde' : 'próx. ' + tri.nextTxt}`, { c: true, f: tri.f + (fin && !fin.loaded ? ' | ' + fin.f : '') }));
    else push(6, L(base + (dn ? ` D${dn.v}${dur ? '/' + dur : ''}` : ''), dn ? { c: true, f: dn.f + (fin && !fin.loaded ? ' | ' + fin.f : '') + (m.unidad ? ` | unidad: ${m.unidad === 'Otra' ? m.unidadOtra || '' : m.unidad}` : '') } : {}));
    if (m.obs) push(6, L('  ' + m.obs));
  });
  list(ctx, 'meds', pt.id).filter(m => m.categoria === 'Transfusiones / hemoderivados' && m.estado !== 'Activo').sort((a, b) => (b.fechaSuspension || '').localeCompare(a.fechaSuspension || ''))
    .forEach(m => push(6, L(`${m.nombre}${m.obs ? ' — ' + m.obs : ''}`)));
  const susp = list(ctx, 'meds', pt.id).filter(m => m.categoria !== 'Transfusiones / hemoderivados' && m.estado !== 'Activo' && (m.fechaSuspension || m.fin) && diffDays(m.fechaSuspension || m.fin, ref) >= 0 && diffDays(m.fechaSuspension || m.fin, ref) <= 3);
  if (susp.length) { push(6, L('Suspendidos', { b: true })); susp.forEach(m => push(6, L(`${m.nombre} // ${fmtD(m.fechaSuspension || m.fin)}`))); }

  /* 8. Laboratorio (sin gases) */
  const labs = list(ctx, 'labs', pt.id).filter(l => l.tipo === 'lab' && last3Days(ref).includes(l.dt.slice(0, 10))).sort((a, b) => b.dt.localeCompare(a.dt));
  if (!labs.length) push(7, L('Sin laboratorios en los últimos 3 días', { m: true }));
  labs.forEach(l => {
    const v = l.v, parts = [];
    if (has(v.gb)) parts.push(`GB ${v.gb}` + (['neut', 'linf', 'mono', 'eos', 'baso'].some(k => has(v[k])) ? ` (${has(v.cay) ? 'c' + v.cay + ' ' : ''}${['neut', 'linf', 'mono', 'eos', 'baso'].map(k => has(v[k]) ? v[k] : '-').join('/')})` : ''));
    if (has(v.na) || has(v.k) || has(v.cl)) parts.push(`${v.na ?? '-'}/${v.k ?? '-'}/${v.cl ?? '-'}`);
    LAB_FIELDS.filter(x => !(has(v.gb) ? ['gb', 'cay', 'neut', 'linf', 'mono', 'eos', 'baso'] : []).concat(['na', 'k', 'cl']).includes(x[0]) && has(v[x[0]])).forEach(x => parts.push(`${x[1]} ${v[x[0]]}`));
    push(7, L(fmtDT(l.dt), { b: true }));
    if (parts.length) push(7, L(parts.join(' · ')));
    if (l.otros) push(7, L(l.otros));
  });

  /* 9. Cultivos, estudios y último labo nutricional */
  const win = num(Settings.get().cultureWindowDays) || 10;
  const cults = list(ctx, 'cultures', pt.id).filter(c => c.estado === 'Pendiente' || c.estado === 'Positivo' || /^Materno/.test(c.tipo) || (c.fecha && diffDays(c.fecha, ref) <= win))
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  if (cults.length) push(8, L('Cultivos', { b: true }));
  cults.forEach(c => push(8, L(`${c.tipo.replace('Hemocultivo', 'HMC')}${c.material ? ' ' + c.material : ''} (${fmtD(c.fecha)}): ${c.estado === 'Pendiente' ? 'en curso' : c.estado.toLowerCase()}${c.microorganismo ? ' — ' + c.microorganismo : ''}${c.antibiograma ? ' (' + c.antibiograma + ')' : ''}`, { b: c.estado === 'Positivo' })));
  const byType = {};
  list(ctx, 'studies', pt.id).filter(s => !s.fecha || s.fecha <= ref).forEach(s => { const k = s.tipo === 'Otro' ? (s.otroTipo || 'Otro') : s.tipo; (byType[k] = byType[k] || []).push(s); });
  Object.entries(byType).forEach(([k, arr]) => {
    arr.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
    push(8, L(k, { b: true }));
    arr.slice(0, 2).forEach(s => push(8, L(`${fmtD(s.fecha)}: ${s.resultado || 'sin resultado cargado'}${s.imagen ? ' [img]' : ''}`)));
  });
  const nl = list(ctx, 'labs', pt.id).filter(l => l.tipo === 'lab' && l.dt.slice(0, 10) <= ref && NUT_LAB.some(k => has(l.v[k]))).sort((a, b) => b.dt.localeCompare(a.dt))[0];
  if (nl) push(8, L(`Labo nutricional ${fmtD(nl.dt)}`, { b: true }), L(NUT_LAB.filter(k => has(nl.v[k])).map(k => `${LAB_FIELDS.find(x => x[0] === k)[1]} ${nl.v[k]}`).join(' · ')));
  if (!cults.length && !Object.keys(byType).length && !nl) push(8, L('Sin cultivos/estudios cargados', { m: true }));

  /* 10-11. Pendientes + notas destacadas */
  const pend = list(ctx, 'pendings', pt.id).filter(x => x.estado === 'Pendiente').sort((a, b) => (a.fecha || '9').localeCompare(b.fecha || '9'));
  const fmtP = x => L(`${x.prioridad === 'Alta' ? '[!] ' : ''}${x.categoria && !/^Otro/.test(x.categoria) ? x.categoria.replace(/ \(.*\)/, '') + ': ' : ''}${x.descripcion}${x.fecha ? ' ' + fmtD(x.fecha) : ''}`, { b: x.prioridad === 'Alta' });
  pend.filter(x => x.tipo === 'proximo').forEach(x => push(9, fmtP(x)));
  if (pt.notaDestacada) push(9, L(pt.notaDestacada.toUpperCase(), { r: true, b: true }));
  const guard = d && d.date === ref ? d.guardia : null;
  if (guard) push(9, L('Guardia: ' + guard, { r: true, b: true }));
  pend.filter(x => x.tipo === 'alejado').forEach(x => push(10, fmtP(x)));

  return { pt, crit: pt.complejidad === 'Crítico', stale, cols };
}

/* Nota general del pase (por fecha), p. ej. "NPT: inicio vence 09/12" */
async function getUnitNote(date) { const r = await DB.get('settings', 'nota_' + date); return r ? r.texto : ''; }
async function setUnitNote(date, texto) { await DB.put('settings', { id: 'nota_' + date, texto }); }

function lineText(l, mode = 'plain') {
  let t = l.t;
  if (l.m) return t;
  if (l.s) t += ` [${fmtD(l.s)}]`;
  if (l.r && mode === 'pdf') t = '>> ' + t;
  if (l.c) t += mode === 'pdf' ? ' *' : ' ƒ';
  return t;
}
function cellText(lines, mode) { return lines.map(l => lineText(l, mode)).join('\n'); }

function pdfSafe(s) {
  return s.replace(/Δ/g, 'd').replace(/→/g, '->').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/−/g, '-').replace(/ƒ/g, '*')
    .replace(/³/g, '3').replace(/[^\x00-\xFF—–·]/g, '?');
}

/* ------------------------------ Exportación ------------------------------ */
function paseTitle(meta) { return `${Settings.get().unitName} — Pase médico ${fmtD(meta.ref, true)}`; }

function exportPasePDF(rows, meta) {
  if (!window.jspdf || !window.jspdf.jsPDF) { toast('No se pudo cargar la librería PDF (requiere conexión la primera vez). Use Imprimir → Guardar como PDF.', 'err'); return; }
  const { jsPDF } = window.jspdf;
  const fmt = Settings.get().pdfPage || 'legal';
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: fmt });
  const W = doc.internal.pageSize.getWidth();
  const usable = W - 16;
  const prop = [0.95, 1.15, 0.8, 0.75, 0.95, 1.0, 1.1, 1.25, 1.25, 0.8, 0.65];
  const tot = prop.reduce((a, b) => a + b, 0);
  const columnStyles = {}; prop.forEach((x, i) => columnStyles[i] = { cellWidth: usable * x / tot });
  doc.autoTable({
    head: [PASE_COLS.map(pdfSafe)],
    body: rows.map(r => r.cols.map(c => pdfSafe(cellText(c, 'pdf')))),
    startY: 20, margin: { left: 8, right: 8, top: 20, bottom: 12 },
    styles: { fontSize: 6.3, cellPadding: 1.1, overflow: 'linebreak', valign: 'top', lineColor: [180, 195, 215], lineWidth: 0.15 },
    headStyles: { fillColor: [14, 45, 87], textColor: 255, fontSize: 7, fontStyle: 'bold' },
    columnStyles, rowPageBreak: 'avoid',
    didParseCell: (data) => { if (data.section !== 'body') return; if (rows[data.row.index].crit && data.column.index === 0) data.cell.styles.fillColor = [253, 228, 228]; if (rows[data.row.index].cols[data.column.index].some(l => l.r) && data.column.index === 9) data.cell.styles.textColor = [170, 20, 20]; },
    didDrawPage: () => {
      doc.setFontSize(11); doc.setTextColor(14, 45, 87); doc.text(pdfSafe(paseTitle(meta)), 8, 10);
      if (meta.note) { doc.setTextColor(170, 20, 20); doc.text(pdfSafe(meta.note), W - 8, 10, { align: 'right' }); }
      doc.setFontSize(7); doc.setTextColor(90);
      doc.text(pdfSafe(`Generado ${fmtStamp(meta.generated)} por ${meta.user} · ${meta.scope} · * = valor calculado (fórmula en la app) · s/d = sin dato · [dd/mm] = dato de otro día`), 8, 15);
      doc.text(`CONFIDENCIAL — Información clínica protegida (Ley 25.326). Pág. ${doc.internal.getNumberOfPages()}`, 8, doc.internal.pageSize.getHeight() - 5);
    }
  });
  doc.save(`Pase_${meta.ref}_${meta.scopeFile}.pdf`);
}

function exportPaseExcel(rows, meta, ctx) {
  if (!window.XLSX) { toast('No se pudo cargar la librería Excel (requiere conexión la primera vez).', 'err'); return; }
  const wb = XLSX.utils.book_new();
  const head = [[paseTitle(meta) + (meta.note ? '   —   ' + meta.note : '')], [`Generado ${fmtStamp(meta.generated)} por ${meta.user} · ${meta.scope} · ƒ = calculado · s/d = sin dato`], [], PASE_COLS];
  const ws = XLSX.utils.aoa_to_sheet(head.concat(rows.map(r => r.cols.map(c => cellText(c, 'plain')))));
  ws['!cols'] = PASE_COLS.map(() => ({ wch: 36 }));
  XLSX.utils.book_append_sheet(wb, ws, 'Pase');

  const dataHead = ['Cama', 'Paciente', 'HC', 'Complejidad', 'EG nac (sem)', 'EG nac (días)', 'EG corregida', 'Edad (días)', 'Día internación', 'PN (g)', 'Peso día (g)', 'Fecha peso', 'Ingresos (ml)', 'Egresos (ml)', 'Ingresos ml/kg/d [calc]', 'Egresos ml/kg/d [calc]', 'E/I [calc]', 'RD ml/kg/h [calc]', 'Catarsis', 'Soporte', 'FiO2', 'PEEP', 'MAP', 'Vol total ml/kg/d [calc]', 'Kcal/kg/d', 'Prot g/kg/d', 'GIR [calc]', 'Dx principales'];
  const data = rows.map(({ pt }) => {
    const { d } = dailyFor(ctx, pt.id, ctx.ref), rd = latestRespDaily(ctx, pt.id, ctx.ref), r = rd ? rd.resp : {}, n = (d && d.nut) || {};
    const v = (c) => c ? r2(c.v) : '';
    return [pt.cama, ptName(pt), pt.hc, pt.complejidad, num(pt.egNacSem), num(pt.egNacDias), (Calc.egCorr(pt, ctx.ref) || {}).txt || '', (Calc.edad(pt, ctx.ref) || {}).v ?? '',
      (Calc.dayN(pt.fechaIngreso, ctx.ref) || {}).v ?? '', num(pt.pesoNac), num(d && d.peso), d ? d.date : '', (Calc._vol(d, 'ingresos') || {}).ml ?? '', (Calc._vol(d, 'egresos') || {}).ml ?? '',
      v(Calc.ingKg(d)), v(Calc.egrKg(d)), v(Calc.relEI(d)), v(Calc.rd(d)), (d && d.catarsis) ?? '', r.soporte || '', num(r.fio2), num(r.peep), num(r.map), v(Calc.volTotal(n)), num(n.kcal), num(n.prot), v(Calc.gir(n)), pt.dxPrincipales || ''];
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([dataHead, ...data]), 'Datos');

  const labRows = [['Cama', 'Paciente', 'Fecha/hora', 'Tipo', 'Muestra', ...LAB_FIELDS.map(x => `${x[1]} (${x[2]})`), ...GAS_FIELDS.map(x => `Gas ${x[1]}${x[2] ? ' (' + x[2] + ')' : ''}`), 'Otros']];
  rows.forEach(({ pt }) => list(ctx, 'labs', pt.id).filter(l => last3Days(ctx.ref).includes(l.dt.slice(0, 10))).sort((a, b) => a.dt.localeCompare(b.dt)).forEach(l => {
    labRows.push([pt.cama, ptName(pt), l.dt.replace('T', ' '), l.tipo === 'gas' ? 'Gas' : 'Laboratorio', l.muestra || '',
      ...LAB_FIELDS.map(x => l.tipo === 'lab' ? num(l.v[x[0]]) : null), ...GAS_FIELDS.map(x => l.tipo === 'gas' ? num(l.v[x[0]]) : null), l.otros || '']);
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(labRows), 'Laboratorios 3 días');
  XLSX.writeFile(wb, `Pase_${meta.ref}_${meta.scopeFile}.xlsx`);
}

function exportSimpleExcel(name, head, rows) {
  if (!window.XLSX) { toast('No se pudo cargar la librería Excel.', 'err'); return; }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...rows]), name.slice(0, 30));
  XLSX.writeFile(wb, `${name}_${todayStr()}.xlsx`);
}

function balLines(d, so, full = true) {
  if (!full && !['ingresos', 'egresos', 'catarsis'].some(k => has(d && d[k]))) return [];
  const vi = Calc._vol(d, 'ingresos'), ve = Calc._vol(d, 'egresos'), ik = Calc.ingKg(d), ek = Calc.egrKg(d), rd = Calc.rd(d);
  const io = (lbl, v, k) => !v ? SD(lbl + ': ') : L(`${lbl}: ${v.ml !== null ? Math.round(v.ml) + ' ml' : ''}${k ? (v.ml !== null ? ' · ' : '') + k.txt : ''}`, Object.assign(k ? { c: true, f: k.f } : {}, so));
  return [io('I', vi, ik), io('E', ve, ek), C('E/I: ', Calc.relEI(d)), rd ? C('RD: ', rd) : has(d.rd) ? L(`RD: ${d.rd}`, so) : SD('RD: '), has(d && d.catarsis) ? L(`Cx: ${d.catarsis}`, so) : SD('Cx: ')];
}
