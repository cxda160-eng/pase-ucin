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
function bedSort(a, b) { return String(a.cama || '').localeCompare(String(b.cama || ''), 'es', { numeric: true }); }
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
    const add = (nivel, tipo, txt) => out.push({ pid: pt.id, cama: pt.cama, nombre: ptName(pt), nivel, tipo, txt });
    if (S.cateter.on) activeAccesses(ctx, pt.id).filter(a => a.categoria !== 'Dispositivo').forEach(a => {
      const dn = Calc.dayN(a.fechaColocacion, ref), um = num(S.cateter.umbrales[a.tipo]);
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
      if (h < 0) add('alta', 'Pendiente', `Vencido (${fmtD(x.fecha)}): ${x.descripcion}`);
      else if (h <= num(S.pendProx.horas)) add('info', 'Pendiente', `${h === 0 ? 'Hoy' : fmtD(x.fecha)}: ${x.descripcion}`);
    });
    if (S.estudios.on) pend.filter(x => x.tipo === 'proximo' && !x.fecha).forEach(x => add('info', 'Pendiente', `Sin fecha asignada: ${x.descripcion}`));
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

function ptName(pt) { return [pt.apellido ? pt.apellido.toUpperCase() : '', pt.nombre || ''].filter(Boolean).join(', ') || '(sin nombre)'; }

/* --------------------------- Armado del pase --------------------------- */
// Cada línea: { t: texto, c: true si es calculado, f: fórmula, m: true si es "sin dato", s: fecha si es dato de otro día, b: negrita }
function L(t, o = {}) { return Object.assign({ t }, o); }
function C(label, calc, suffix = '') { return calc ? L(`${label}${calc.txt}${suffix}`, { c: true, f: calc.f }) : null; }
function V(label, val, unit = '') { return has(val) ? L(`${label}${val}${unit ? ' ' + unit : ''}`) : null; }
function SD(label) { return L(`${label}s/d`, { m: true }); }

const PASE_COLS = ['Paciente y diagnósticos', 'EG, peso y balance', 'Vías y accesos', 'Aportes nutricionales', 'Respiratorio', 'Tratamiento', 'Laboratorio (3 días)', 'Cultivos y estudios', 'Pendientes próximos', 'Pendientes alejados'];

function buildPaseRow(ctx, pt) {
  const ref = ctx.ref, cols = PASE_COLS.map(() => []);
  const push = (i, ...ls) => ls.forEach(l => l && cols[i].push(l));
  const { d, stale } = dailyFor(ctx, pt.id, ref);
  const sMark = (dd) => (dd && dd.date !== ref) ? { s: dd.date } : {};

  /* 1. Paciente */
  push(0, L(`Cama ${pt.cama || '?'} · ${ptName(pt)}`, { b: true }),
    V('HC ', pt.hc), pt.fnac ? L(`FN ${fmtD(pt.fnac, true)}${pt.hnac ? ' ' + pt.hnac : ''}`) : SD('FN '),
    pt.fechaIngreso ? L(`Ingreso ${fmtD(pt.fechaIngreso)}`) : null, C('Internación: ', Calc.dayN(pt.fechaIngreso, ref)),
    V('Complejidad: ', pt.complejidad), V('Dx: ', pt.dxPrincipales), V('Dx sec.: ', pt.dxSecundarios), V('Scores: ', pt.scores),
    (pt.grupoRN || pt.grupoMat) ? L(`GyF RN ${pt.grupoRN || 's/d'} · Mat ${pt.grupoMat || 's/d'}`) : null,
    V('Ant. perinatales: ', pt.antPerinatales), V('Ant. maternos: ', pt.antMaternos));

  /* 2. EG, peso, balance */
  push(1, (has(pt.egNacSem) ? L(`EG nac ${pt.egNacSem}+${pt.egNacDias || 0}`) : SD('EG nac ')),
    has(pt.pesoNac) ? L(`PN ${pt.pesoNac} g`) : SD('PN '),
    C('EG corr ', Calc.egCorr(pt, ref)), C('Edad ', Calc.edad(pt, ref)));
  if (d) {
    const so = sMark(d);
    push(1, has(d.peso) ? L(`Peso ${d.peso} g`, so) : SD('Peso '),
      C('Var. ', Calc.pesoVar(d, prevWeighed(ctx, pt.id, d.date))), V('Peso cálc. ', d.pesoCalculo, 'g'),
      (has(d.longitud) || has(d.pc)) ? L(`Long ${d.longitud || 's/d'} cm · PC ${d.pc || 's/d'} cm`, so) : null,
      (has(d.ingresos) || has(d.egresos)) ? L(`I ${d.ingresos ?? 's/d'} / E ${d.egresos ?? 's/d'} ml`, so) : SD('Balance '),
      C('BH ', Calc.balance(d)), C('BH ', Calc.balanceKg(d)), C('I/E ', Calc.relIE(d)),
      C('Diuresis ', Calc.diuresis(d)), C('Ingreso ', Calc.ingresoKg(d)));
  } else push(1, SD('Peso del día '));

  /* 3. Vías */
  const acc = activeAccesses(ctx, pt.id);
  if (!acc.length) push(2, L('Sin accesos/dispositivos activos cargados', { m: true }));
  acc.forEach(a => {
    const dn = Calc.dayN(a.fechaColocacion, ref);
    push(2, L(`${a.tipo}${a.ubicacion ? ' (' + a.ubicacion + ')' : ''}${a.estado && a.estado !== 'Funcionante' ? ' · ' + a.estado : ''}`, { b: a.categoria !== 'Dispositivo' }));
    if (dn) push(2, L(`  ${dn.txt} · coloc. ${fmtD(a.fechaColocacion)}`, { c: true, f: dn.f }));
    if (a.fechaRetiro) push(2, L(`  retiro previsto ${fmtD(a.fechaRetiro)}`));
  });

  /* 4. Aportes */
  const n = d && d.nut;
  if (n && Object.values(n).some(has)) {
    const so = sMark(d);
    push(3, (n.tipoAlim && n.tipoAlim.length) ? L(n.tipoAlim.join(' + '), Object.assign({ b: true }, so)) : null,
      C('Vol total ', Calc.volTotal(n)),
      (has(n.volEnteral) || has(n.volParenteral)) ? L(`Ent ${n.volEnteral ?? 's/d'} · Par ${n.volParenteral ?? 's/d'} ml/kg/d`, so) : null,
      V('Dextrosa ', n.dextrosa, '%'), C('GIR ', Calc.gir(n)), V('Glucosa ', n.glucosa, 'g/kg/d'),
      V('Kcal ', n.kcal, 'kcal/kg/d'), V('Prot ', n.prot, 'g/kg/d'), V('Líp ', n.lip, 'g/kg/d'),
      [['Na', n.na, 'mEq'], ['K', n.k, 'mEq'], ['Ca', n.ca, 'mg'], ['P', n.p, 'mg']].some(x => has(x[1]))
        ? L([['Na', n.na, 'mEq'], ['K', n.k, 'mEq'], ['Ca', n.ca, 'mg'], ['P', n.p, 'mg']].filter(x => has(x[1])).map(x => `${x[0]} ${x[1]} ${x[2]}`).join(' · ') + '/kg/d') : null,
      V('Otros: ', n.otrosElectrolitos), V('Fortif.: ', n.fortificacion), V('Tolerancia: ', n.tolerancia),
      V('Deposiciones: ', n.deposiciones), V('Residuo: ', n.residuo), V('Objetivo: ', n.objetivo));
  } else push(3, SD('Aportes '));

  /* 5. Respiratorio */
  const rd = latestRespDaily(ctx, pt.id, ref);
  if (rd) {
    const r = rd.resp, so = sMark(rd);
    const params = (RESP_PARAMS[r.soporte] || []).filter(x => has(r[x[0]])).map(x => `${x[1]} ${r[x[0]]}${x[2] ? ' ' + x[2] : ''}`);
    push(4, L(r.soporte, Object.assign({ b: true }, so)), params.length ? L(params.join(' · ')) : null,
      V('Sat obj ', r.satObj, '%'), r.ultMod ? L(`Últ. modif. ${fmtD(r.ultMod)}`) : null);
    push(4, V('Eventos ABD: ', r.eventos), V('Extubación: ', r.extubacion), V('Evolución: ', r.evolucion), V('Plan: ', r.plan));
  } else push(4, SD('Soporte '));
  const gases = list(ctx, 'labs', pt.id).filter(g => g.tipo === 'gas' && last3Days(ref).includes(g.dt.slice(0, 10)))
    .sort((a, b) => b.dt.localeCompare(a.dt)).slice(0, 3);
  gases.forEach(g => push(4, L(`Gas ${(g.muestra || '').slice(0, 3).toLowerCase()}. ${fmtDT(g.dt)}: ` + GAS_FIELDS.filter(x => has(g.v[x[0]])).map(x => `${x[1]} ${g.v[x[0]]}`).join(' / '))));

  /* 6. Tratamiento */
  const meds = activeMeds(ctx, pt.id, ref);
  if (!meds.length) push(5, L('Sin tratamientos activos cargados', { m: true }));
  meds.forEach(m => {
    const dn = Calc.dayN(m.inicio, ref), fin = Calc.medFin(m), dur = num(m.duracion);
    const base = `${m.nombre} ${m.dosis ?? ''} ${m.unidad === 'Otra' ? (m.unidadOtra || '') : (m.unidad || '')} ${m.intervalo ? 'c/' + m.intervalo : ''} ${m.via || ''}`.replace(/\s+/g, ' ').trim();
    push(5, L(base));
    if (dn) push(5, L(`  ${dn.txt}${dur ? '/' + dur : ''}${fin ? ' · fin ' + fin.txt : ''}`, { c: true, f: dn.f + (fin && !fin.loaded ? ' | ' + fin.f : '') }));
    if (m.obs) push(5, L('  ' + m.obs));
  });

  /* 7. Laboratorio (sin gases) */
  const labs = list(ctx, 'labs', pt.id).filter(l => l.tipo === 'lab' && last3Days(ref).includes(l.dt.slice(0, 10))).sort((a, b) => b.dt.localeCompare(a.dt));
  if (!labs.length) push(6, L('Sin laboratorios en los últimos 3 días', { m: true }));
  labs.forEach(l => {
    push(6, L(fmtDT(l.dt), { b: true }));
    const vals = LAB_FIELDS.filter(x => has(l.v[x[0]])).map(x => `${x[1]} ${l.v[x[0]]}`);
    if (vals.length) push(6, L(vals.join(' · ')));
    if (l.otros) push(6, L(l.otros));
  });

  /* 8. Cultivos y estudios */
  const win = num(Settings.get().cultureWindowDays) || 10;
  const cults = list(ctx, 'cultures', pt.id).filter(c => c.estado === 'Pendiente' || (c.fecha && diffDays(c.fecha, ref) <= win))
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  cults.forEach(c => push(7, L(`${c.tipo} ${fmtD(c.fecha)}: ${c.estado}${c.microorganismo ? ' — ' + c.microorganismo : ''}${c.antibiograma ? ' (ATB: ' + c.antibiograma + ')' : ''}`, { b: c.estado === 'Positivo' })));
  const lastStudy = {};
  list(ctx, 'studies', pt.id).filter(s => !s.fecha || s.fecha <= ref).forEach(s => { const k = s.tipo === 'Otro' ? 'Otro:' + s.otroTipo : s.tipo; if (!lastStudy[k] || (s.fecha || '') > (lastStudy[k].fecha || '')) lastStudy[k] = s; });
  Object.values(lastStudy).forEach(s => push(7, L(`${s.tipo === 'Otro' ? (s.otroTipo || 'Estudio') : s.tipo} ${fmtD(s.fecha)}: ${s.resultado || 'sin resultado cargado'}${s.imagen ? ' [img]' : ''}`)));
  if (!cults.length && !Object.keys(lastStudy).length) push(7, L('Sin cultivos/estudios cargados', { m: true }));

  /* 9-10. Pendientes */
  const pend = list(ctx, 'pendings', pt.id).filter(x => x.estado === 'Pendiente').sort((a, b) => (a.fecha || '9').localeCompare(b.fecha || '9'));
  const fmtP = x => L(`${x.prioridad === 'Alta' ? '[!] ' : ''}${x.fecha ? fmtD(x.fecha) + ' ' : ''}${x.categoria ? x.categoria + ': ' : ''}${x.descripcion}`, { b: x.prioridad === 'Alta' });
  pend.filter(x => x.tipo === 'proximo').forEach(x => push(8, fmtP(x)));
  const guard = d && d.date === ref ? d.guardia : null;
  if (guard) push(8, L('Guardia: ' + guard, { b: true }));
  pend.filter(x => x.tipo === 'alejado').forEach(x => push(9, fmtP(x)));

  return { pt, crit: pt.complejidad === 'Crítico', stale, cols };
}

function lineText(l, mode = 'plain') {
  let t = l.t;
  if (l.m) return t;
  if (l.s) t += ` [${fmtD(l.s)}]`;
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
  const prop = [1.25, 1.05, 0.9, 1.1, 1.15, 1.25, 1.2, 1.05, 1.0, 0.85];
  const tot = prop.reduce((a, b) => a + b, 0);
  const columnStyles = {}; prop.forEach((x, i) => columnStyles[i] = { cellWidth: usable * x / tot });
  doc.autoTable({
    head: [PASE_COLS.map(pdfSafe)],
    body: rows.map(r => r.cols.map(c => pdfSafe(cellText(c, 'pdf')))),
    startY: 20, margin: { left: 8, right: 8, top: 20, bottom: 12 },
    styles: { fontSize: 6.3, cellPadding: 1.1, overflow: 'linebreak', valign: 'top', lineColor: [180, 195, 215], lineWidth: 0.15 },
    headStyles: { fillColor: [14, 45, 87], textColor: 255, fontSize: 7, fontStyle: 'bold' },
    columnStyles, rowPageBreak: 'avoid',
    didParseCell: (data) => { if (data.section === 'body' && rows[data.row.index].crit && data.column.index === 0) { data.cell.styles.fillColor = [253, 228, 228]; } },
    didDrawPage: () => {
      doc.setFontSize(11); doc.setTextColor(14, 45, 87); doc.text(pdfSafe(paseTitle(meta)), 8, 10);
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
  const head = [[paseTitle(meta)], [`Generado ${fmtStamp(meta.generated)} por ${meta.user} · ${meta.scope} · ƒ = calculado · s/d = sin dato`], [], PASE_COLS];
  const ws = XLSX.utils.aoa_to_sheet(head.concat(rows.map(r => r.cols.map(c => cellText(c, 'plain')))));
  ws['!cols'] = PASE_COLS.map(() => ({ wch: 42 }));
  XLSX.utils.book_append_sheet(wb, ws, 'Pase');

  const dataHead = ['Cama', 'Paciente', 'HC', 'Complejidad', 'EG nac (sem)', 'EG nac (días)', 'EG corregida', 'Edad (días)', 'Día internación', 'PN (g)', 'Peso día (g)', 'Fecha peso', 'Ingresos (ml)', 'Egresos (ml)', 'Balance (ml) [calc]', 'Diuresis ml/kg/h [calc]', 'Soporte', 'FiO2', 'PEEP', 'MAP', 'Vol total ml/kg/d [calc]', 'Kcal/kg/d', 'Prot g/kg/d', 'GIR [calc]', 'Dx principales'];
  const data = rows.map(({ pt }) => {
    const { d } = dailyFor(ctx, pt.id, ctx.ref), rd = latestRespDaily(ctx, pt.id, ctx.ref), r = rd ? rd.resp : {}, n = (d && d.nut) || {};
    const v = (c) => c ? r2(c.v) : '';
    return [pt.cama, ptName(pt), pt.hc, pt.complejidad, num(pt.egNacSem), num(pt.egNacDias), (Calc.egCorr(pt, ctx.ref) || {}).txt || '', (Calc.edad(pt, ctx.ref) || {}).v ?? '',
      (Calc.dayN(pt.fechaIngreso, ctx.ref) || {}).v ?? '', num(pt.pesoNac), num(d && d.peso), d ? d.date : '', num(d && d.ingresos), num(d && d.egresos),
      v(Calc.balance(d)), v(Calc.diuresis(d)), r.soporte || '', num(r.fio2), num(r.peep), num(r.map), v(Calc.volTotal(n)), num(n.kcal), num(n.prot), v(Calc.gir(n)), pt.dxPrincipales || ''];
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
