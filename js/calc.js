/* =========================================================================
   Pase UCIN — utilidades de fecha, catálogos y CÁLCULOS VERIFICABLES
   Regla: un cálculo solo se hace si todos sus datos de entrada están cargados.
   Cada cálculo devuelve { v (valor), txt (texto), f (fórmula con números) }.
   ========================================================================= */
'use strict';

/* ------------------------------- Fechas ------------------------------- */
function pad(n) { return String(n).padStart(2, '0'); }
function todayStr() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function nowLocalDT() { const d = new Date(); return `${todayStr()}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function dateParts(s) { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return [y, m, d]; }
function diffDays(a, b) { // días calendario entre a y b (b - a)
  if (!a || !b) return null;
  const [y1, m1, d1] = dateParts(a), [y2, m2, d2] = dateParts(b);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 864e5);
}
function addDays(s, n) { const [y, m, d] = dateParts(s); const t = new Date(Date.UTC(y, m - 1, d + n)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; }
function fmtD(s, year = false) { if (!s) return ''; const [y, m, d] = dateParts(s); return year ? `${pad(d)}/${pad(m)}/${y}` : `${pad(d)}/${pad(m)}`; }
function fmtDT(s) { if (!s) return ''; const t = s.length > 10 ? s.slice(11, 16) : ''; return fmtD(s) + (t && t !== '00:00' ? ' ' + t : ''); }
function fmtStamp(iso) { const d = new Date(iso); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function hoursUntil(dateStr, refStr) { return diffDays(refStr, dateStr) * 24; }

/* ------------------------------ Números ------------------------------ */
function num(v) { if (v === null || v === undefined || v === '') return null; const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; }
function has(v) { return v !== null && v !== undefined && v !== ''; }
function r1(n) { return Math.round(n * 10) / 10; }
function r2(n) { return Math.round(n * 100) / 100; }
function signed(n, dec = 1) { const v = dec === 0 ? Math.round(n) : (dec === 1 ? r1(n) : r2(n)); return (v > 0 ? '+' : '') + v; }

/* ------------------------------ Catálogos ------------------------------ */
const CAT = {
  complejidad: ['Crítico', 'Alta', 'Intermedia', 'Baja'],
  soporte: ['Aire ambiente', 'Cánula nasal', 'CNAF', 'CPAP', 'VNI', 'VMI', 'VAFO', 'Otro'],
  soporteInvasivo: ['VMI', 'VAFO'],
  soporteNoInvasivo: ['Cánula nasal', 'CNAF', 'CPAP', 'VNI'],
  modVMI: ['SIMV', 'SIMV + PS', 'A/C (SIPPV)', 'A/C + VG', 'SIMV + VG', 'PSV', 'PSV + VG', 'PRVC', 'NAVA', 'Otra'],
  modVNI: ['NIPPV', 'SNIPPV', 'BiPAP', 'NIV-NAVA', 'Otra'],
  tipoAlim: ['Ayuno', 'NPT', 'Leche humana', 'Leche humana fortificada', 'Leche de banco', 'Fórmula de prematuros', 'Fórmula de término', 'Fórmula especial', 'Otra'],
  accesoVascular: ['CUV', 'CUA', 'PICC', 'CVC percutáneo', 'CVC quirúrgico', 'Vía periférica', 'Línea arterial periférica', 'Otro acceso vascular'],
  dispositivo: ['TET', 'SOG', 'SNG', 'Gastrostomía', 'Sonda vesical', 'Drenaje pleural', 'Drenaje peritoneal', 'Ostomía', 'Otro dispositivo'],
  estadoAcceso: ['Funcionante', 'Con dificultad', 'Retirado'],
  catMed: ['Antibióticos', 'Antifúngicos', 'Cafeína', 'Diuréticos', 'Drogas vasoactivas', 'Sedoanalgesia', 'Corticoides', 'Vitaminas y suplementos', 'Transfusiones / hemoderivados', 'Otros'],
  unidadMed: ['mg/kg/dosis', 'mg/kg/día', 'mcg/kg/min', 'mcg/kg/h', 'mg/kg/h', 'UI/kg/dosis', 'UI/kg/día', 'mEq/kg/día', 'ml/kg/dosis', 'mg/dosis', 'Otra'],
  viaMed: ['EV', 'VO / SOG', 'IM', 'SC', 'Inhalatoria', 'Tópica', 'Intratraqueal', 'Otra'],
  estadoMed: ['Activo', 'Suspendido', 'Finalizado'],
  tipoCultivo: ['Hemocultivo', 'Urocultivo', 'Aspirado traqueal (AT)', 'Cultivo de catéter', 'LCR', 'Hisopado', 'FilmArray / panel viral', 'CMV en orina', 'Búsqueda de hifas', 'Materno: urocultivo', 'Materno: placenta', 'Materno: SGB', 'Otro material'],
  estadoCultivo: ['Pendiente', 'Negativo', 'Positivo'],
  tipoEstudio: ['Ecocardiograma', 'Ecografía cerebral', 'POCUS cerebral', 'Ecografía abdominal', 'Radiografía', 'ECG', 'EEG / aEEG', 'Fondo de ojo', 'OEA / PEAT', 'Otro'],
  catPendProx: ['Laboratorio', 'Estudio', 'Interconsulta', 'Procedimiento', 'Control', 'Otro'],
  catPendLejos: ['Vacunación', 'Screening neonatal (pesquisa metabólica)', 'Pesquisa auditiva (OEA/PEAT)', 'Fondo de ojo (ROP)', 'Potenciales evocados', 'Ecografía de control', 'DNI / trámites', 'RCP (curso a padres)', 'Fonoaudiología', 'Seguimiento / consultorio', 'Otro'],
  prioridad: ['Alta', 'Media', 'Baja'],
  estadoPend: ['Pendiente', 'Realizado', 'Cancelado'],
  grupoFactor: ['', '0+', '0−', 'A+', 'A−', 'B+', 'B−', 'AB+', 'AB−'],
  muestraGas: ['Arterial', 'Venosa', 'Capilar'],
  egreso: ['Alta', 'Traslado', 'Óbito', 'Otro']
};

/* Laboratorios (sin gases). Unidades editables aquí si su laboratorio usa otras. */
const LAB_GROUPS = [
  { g: 'Hemograma', f: [['hb', 'Hb', 'g/dL'], ['hto', 'Hto', '%'], ['gb', 'GB', '/mm³'], ['cay', 'Cayados', '%'], ['neut', 'Neutrófilos', '%'], ['linf', 'Linfocitos', '%'], ['mono', 'Monocitos', '%'], ['eos', 'Eosinófilos', '%'], ['baso', 'Basófilos', '%'], ['plaq', 'Plaquetas', '/mm³'], ['ret', 'Reticulocitos', '%'], ['ferr', 'Ferritina', 'ng/mL']] },
  { g: 'Ionograma y minerales', f: [['na', 'Na', 'mEq/L'], ['k', 'K', 'mEq/L'], ['cl', 'Cl', 'mEq/L'], ['ca', 'Ca total', 'mg/dL'], ['cai', 'Ca iónico', 'mmol/L'], ['p', 'P', 'mg/dL'], ['mg', 'Mg', 'mg/dL']] },
  { g: 'Metabólico y renal', f: [['glu', 'Glucemia', 'mg/dL'], ['dxt', 'HGT / dextro', 'mg/dL'], ['urea', 'Urea', 'mg/dL'], ['crea', 'Creatinina', 'mg/dL'], ['lact', 'Lactato', 'mmol/L'], ['tg', 'Triglicéridos', 'mg/dL'], ['ct', 'Colesterol total', 'mg/dL']] },
  { g: 'Hepático', f: [['bt', 'BT', 'mg/dL'], ['bd', 'BD', 'mg/dL'], ['btc', 'BT transcutánea', 'mg/dL'], ['got', 'GOT', 'UI/L'], ['gpt', 'GPT', 'UI/L'], ['fal', 'FAL', 'UI/L'], ['ggt', 'GGT', 'UI/L'], ['prot', 'Proteínas tot.', 'g/dL'], ['alb', 'Albúmina', 'g/dL']] },
  { g: 'Infección / inflamación', f: [['pcr', 'PCR', 'mg/L'], ['pct', 'Procalcitonina', 'ng/mL']] }
];
const LAB_FIELDS = LAB_GROUPS.flatMap(g => g.f);
const GAS_FIELDS = [['ph', 'pH', ''], ['pco2', 'pCO2', 'mmHg'], ['po2', 'pO2', 'mmHg'], ['hco3', 'HCO3', 'mEq/L'], ['eb', 'EB', 'mEq/L'], ['sat', 'Sat', '%'], ['lact', 'Lactato', 'mmol/L']];
/* Analitos del "labo nutricional" (se muestra el último en la columna de estudios) */
const NUT_LAB = ['ca', 'p', 'mg', 'fal', 'alb', 'prot', 'urea', 'tg', 'ret', 'ferr'];

/* Parámetros respiratorios por modalidad */
const RESP_PARAMS = {
  'Aire ambiente': [],
  'Cánula nasal': [['flujo', 'Flujo', 'L/min'], ['fio2', 'FiO2', '%']],
  'CNAF': [['flujo', 'Flujo', 'L/min'], ['fio2', 'FiO2', '%']],
  'CPAP': [['peep', 'PEEP', 'cmH2O'], ['fio2', 'FiO2', '%'], ['interfaz', 'Interfaz', '', 'text'], ['detalle', 'Detalle (AC, con soporte…)', '', 'text']],
  'VNI': [['modalidad', 'Modalidad', '', 'select', CAT.modVNI], ['pip', 'PIP', 'cmH2O'], ['peep', 'PEEP', 'cmH2O'], ['fr', 'FR prog.', 'rpm'], ['ti', 'Ti', 's'], ['fio2', 'FiO2', '%']],
  'VMI': [['modalidad', 'Modalidad', '', 'select', CAT.modVMI], ['pip', 'PIP', 'cmH2O'], ['peep', 'PEEP', 'cmH2O'], ['fr', 'FR prog.', 'rpm'], ['ti', 'Ti', 's'], ['ps', 'PS', 'cmH2O'], ['vt', 'VT', 'ml/kg'], ['map', 'MAP', 'cmH2O'], ['fio2', 'FiO2', '%']],
  'VAFO': [['map', 'MAP', 'cmH2O'], ['amp', 'DP / amplitud', 'cmH2O', 'text'], ['hz', 'Frecuencia', 'Hz'], ['ie', 'I:E / Ti%', '', 'text'], ['vthf', 'VThf (VT)', 'ml/kg', 'text'], ['dco2', 'DCO2', ''], ['fio2', 'FiO2', '%']],
  'Otro': [['detalle', 'Detalle', '', 'text'], ['fio2', 'FiO2', '%']]
};

/* ------------------------------ Cálculos ------------------------------ */
const Calc = {
  dayN(start, ref, oneOverride) {
    if (!start || !ref) return null;
    const d = diffDays(start, ref);
    const one = oneOverride === undefined ? Settings.get().dayOneBased : oneOverride;
    const v = one ? d + 1 : d;
    return { v, txt: `día ${v}`, f: `(${fmtD(ref, true)} − ${fmtD(start, true)}) = ${d} días${one ? ' + 1 (día de inicio = día 1)' : ' (día de inicio = día 0)'} → día ${v}` };
  },
  edad(p, ref) {
    if (!p.fnac) return null;
    const d = diffDays(p.fnac, ref);
    return { v: d, txt: `${d} d de vida`, f: `fecha del pase ${fmtD(ref, true)} − fecha de nacimiento ${fmtD(p.fnac, true)} = ${d} días cumplidos` };
  },
  egCorr(p, ref) {
    const s = num(p.egNacSem); if (s === null || !p.fnac) return null;
    const dn = num(p.egNacDias) || 0;
    const life = diffDays(p.fnac, ref);
    const tot = s * 7 + dn + life;
    const w = Math.floor(tot / 7), d = tot % 7;
    return { v: tot, txt: `${w}+${d} sem`, f: `EG al nacer ${s}+${dn} (${s * 7 + dn} d) + ${life} días de vida = ${tot} d = ${w}+${d} semanas` + (has(p.egNacDias) ? '' : ' (días de EG al nacer no cargados: se tomó +0)') };
  },
  pesoCalc(d) {
    const pc = num(d && d.pesoCalculo), pd = num(d && d.peso);
    if (pc) return { v: pc / 1000, txt: `${pc} g`, f: `peso de cálculo cargado: ${pc} g = ${r2(pc / 1000)} kg`, src: 'peso de cálculo' };
    if (pd) return { v: pd / 1000, txt: `${pd} g`, f: `peso del día: ${pd} g = ${r2(pd / 1000)} kg`, src: 'peso del día' };
    return null;
  },
  pesoVar(d, prev) {
    const a = num(d && d.peso), b = num(prev && prev.peso);
    if (a === null || b === null) return null;
    const g = a - b, pc = g / b * 100;
    return { v: g, txt: `${signed(g, 0)} g`, f: `peso de hoy ${a} g − peso anterior ${b} g (${fmtD(prev.date)}) = ${signed(g, 0)} g` };
  },
  balance(d) {
    const i = num(d && d.ingresos), e = num(d && d.egresos);
    if (i === null || e === null) return null;
    const b = i - e, u = d.balanceUnidad || 'ml';
    return { v: b, txt: `${signed(b)} ${u}`, f: `ingresos ${i} − egresos ${e} = ${signed(b)} ${u}` };
  },
  balanceKg(d) {
    if (d && d.balanceUnidad && d.balanceUnidad !== 'ml') return null;
    const b = Calc.balance(d), w = Calc.pesoCalc(d);
    if (!b || !w) return null;
    const v = b.v / w.v;
    return { v, txt: `${signed(v)} ml/kg`, f: `${signed(b.v)} ml / ${r2(w.v)} kg (${w.src}) = ${signed(v)} ml/kg` };
  },
  /* Ingresos / egresos: se cargan como volumen total en ml (24 h). Registros viejos en ml/kg/día se respetan. */
  _vol(d, k) {
    const x = num(d && d[k]); if (x === null) return null;
    const w = Calc.pesoCalc(d), perKg = d.balanceUnidad === 'ml/kg/día';
    return { ml: perKg ? (w ? x * w.v : null) : x, kgd: perKg ? x : (w ? x / w.v : null), perKg, raw: x, w };
  },
  volKg(d, k) {
    const o = Calc._vol(d, k); if (!o || o.kgd === null) return null;
    const lbl = k === 'ingresos' ? 'Ingresos' : 'Egresos';
    return { v: o.kgd, txt: `${Math.round(o.kgd)} ml/kg/día`, f: o.perKg ? `${lbl} cargados directamente en ml/kg/día (registro anterior): ${o.raw}` : `${lbl} ${o.raw} ml / ${r2(o.w.v)} kg (${o.w.src}) = ${r1(o.kgd)} ml/kg/día (registro de 24 h)` };
  },
  ingKg(d) { return Calc.volKg(d, 'ingresos'); },
  egrKg(d) { return Calc.volKg(d, 'egresos'); },
  rd(d) {
    const o = Calc._vol(d, 'egresos'); if (!o || o.kgd === null) return null;
    const v = o.kgd / 24;
    return { v, txt: `${r1(v)} ml/kg/h`, f: o.perKg ? `RD = egresos ${o.raw} ml/kg/día / 24 h = ${r2(v)} ml/kg/h` : `RD = egresos ${o.raw} ml / ${r2(o.w.v)} kg / 24 h = ${r2(v)} ml/kg/h` };
  },
  relEI(d) {
    const i = num(d && d.ingresos), e = num(d && d.egresos);
    if (i === null || e === null || i === 0) return null;
    const v = e / i;
    return { v, txt: r2(v).toString(), f: `egresos ${e} / ingresos ${i} = ${r2(v)}` };
  },
  diuresis(d) {
    const ml = num(d && d.diuresisMl), h = num(d && d.diuresisHoras), w = Calc.pesoCalc(d);
    if (ml === null || !h || !w) return null;
    const v = ml / w.v / h;
    return { v, txt: `${r1(v)} ml/kg/h`, f: `RD = ${ml} ml / ${r2(w.v)} kg (${w.src}) / ${h} h = ${r2(v)} ml/kg/h` };
  },
  ingresoKg(d) {
    if (d && d.balanceUnidad && d.balanceUnidad !== 'ml') return null;
    const i = num(d && d.ingresos), w = Calc.pesoCalc(d);
    if (i === null || !w) return null;
    const v = i / w.v;
    return { v, txt: `${Math.round(v)} ml/kg/día`, f: `ingresos ${i} ml / ${r2(w.v)} kg (${w.src}) = ${r1(v)} ml/kg/día (asume registro de 24 h)` };
  },
  enteralKg(n, d) {
    const t = num(n && n.volToma), k = num(n && n.nTomas), w = Calc.pesoCalc(d);
    if (t === null || k === null || !w) return null;
    const v = t * k / w.v;
    return { v, txt: `${Math.round(v)} ml/kg/día`, f: `${t} ml × ${k} tomas = ${t * k} ml / ${r2(w.v)} kg (${w.src}) = ${r1(v)} ml/kg/día` };
  },
  incPond(d, older) { // incremento ponderal (método del peso promedio)
    const a = num(d && d.peso), b = num(older && older.peso);
    if (a === null || b === null) return null;
    const days = diffDays(older.date, d.date); if (!days) return null;
    const avg = (a + b) / 2 / 1000, v = (a - b) / avg / days;
    return { v, txt: `${signed(v)} g/kg/día (${days} d)`, f: `(${a} − ${b} g) / peso promedio ${r2(avg)} kg / ${days} días (desde ${fmtD(older.date)}) = ${signed(v)} g/kg/día` };
  },
  vsPN(pt, d) { // diferencia con el peso de nacimiento
    const pn = num(pt && pt.pesoNac), w = num(d && d.peso);
    if (pn === null || w === null || !pt.fnac) return null;
    const g = w - pn, pc = g / pn * 100, dol = diffDays(pt.fnac, d.date);
    return { v: pc, g, txt: `${signed(g, 0)} g (${signed(pc)} %) vs PN`, f: `peso ${w} g − PN ${pn} g = ${signed(g, 0)} g; ${signed(g, 0)} / ${pn} × 100 = ${signed(pc)} % (día ${dol} de vida)` };
  },
  velPN(pt, d) { // velocidad de cambio de peso desde el nacimiento
    const pn = num(pt && pt.pesoNac), w = num(d && d.peso);
    if (pn === null || w === null || !pt.fnac) return null;
    const days = diffDays(pt.fnac, d.date); if (!days) return null;
    const avg = (w + pn) / 2 / 1000, gd = (w - pn) / days, gkd = (w - pn) / avg / days;
    return { v: gkd, txt: `${signed(gkd)} g/kg/día · ${signed(gd, 0)} g/día`, f: `(${w} − ${pn} g) / ${days} días = ${signed(gd)} g/día; / peso promedio ${r2(avg)} kg = ${signed(gkd)} g/kg/día (desde el nacimiento)` };
  },
  volTotal(n) {
    const e = num(n && n.volEnteral), pa = num(n && n.volParenteral), o = num(n && n.volOtros);
    if (e === null || pa === null) return null;
    const v = e + pa + (o || 0);
    return { v, txt: `${r1(v)} ml/kg/día`, f: `enteral ${e} + parenteral ${pa}${o !== null ? ' + otros ' + o : ''} = ${r1(v)} ml/kg/día` };
  },
  gir(n) {
    const dx = num(n && n.dextrosa), vol = num(n && n.volGlucosado);
    if (dx === null || vol === null) return null;
    const v = dx * vol / 144;
    return { v, txt: `${r1(v)} mg/kg/min`, f: `GIR = dextrosa ${dx} % × ${vol} ml/kg/día / 144 = ${r2(v)} mg/kg/min  [equivale a ${r1(v * 1.44)} g/kg/día de glucosa]` };
  },
  egActual(sem, dias, fechaRef, ref) { // embarazadas / perinatología
    const s = num(sem); if (s === null || !fechaRef) return null;
    const dd = num(dias) || 0, add = diffDays(fechaRef, ref);
    const tot = s * 7 + dd + add, w = Math.floor(tot / 7), d = tot % 7;
    return { v: tot, txt: `${w}+${d} sem`, f: `EG ${s}+${dd} al ${fmtD(fechaRef, true)} + ${add} días = ${w}+${d} semanas` };
  },
  // Dispositivos: por defecto el día de colocación es el día 0 (D1 al día siguiente), como en el pase de la unidad
  devDay(start, ref) { return this.dayN(start, ref, !!Settings.get().dayOneBasedDisp); },
  isTri(m) { return /trisemanal/i.test(m.esquema || ''); },
  // Esquema trisemanal (lunes, miércoles y viernes): cuenta dosis aplicadas, no días
  triDose(m, ref) {
    if (!this.isTri(m) || !m.inicio || !ref) return null;
    const isDay = (s) => { const [y, mo, d] = dateParts(s); return [1, 3, 5].includes(new Date(Date.UTC(y, mo - 1, d)).getUTCDay()); };
    let n = 0; const tot = diffDays(m.inicio, ref);
    for (let i = 0; i <= tot; i++) if (isDay(addDays(m.inicio, i))) n++;
    const hoy = isDay(ref); let next = addDays(ref, 1); while (!isDay(next)) next = addDays(next, 1);
    const dn = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
    const wd = (s) => { const [y, mo, d] = dateParts(s); return dn[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()]; };
    return { v: n, hoy, next, txt: `dosis ${n}`, nextTxt: `${wd(next)} ${fmtD(next)}`,
      f: `esquema trisemanal (lunes, miércoles y viernes): dosis aplicadas desde ${fmtD(m.inicio, true)} hasta ${fmtD(ref, true)} inclusive = ${n}${hoy ? ' (hoy corresponde dosis)' : ''}` };
  },
  medFin(m) {
    if (m.fin) return { v: m.fin, txt: fmtD(m.fin), f: 'fecha de finalización cargada', loaded: true };
    const dur = num(m.duracion);
    if (!m.inicio || !dur) return null;
    if (this.isTri(m)) {
      const isDay = (s) => { const [y, mo, d] = dateParts(s); return [1, 3, 5].includes(new Date(Date.UTC(y, mo - 1, d)).getUTCDay()); };
      let n = 0, d = m.inicio, guard = 0; while (guard++ < 400) { if (isDay(d) && ++n === dur) break; d = addDays(d, 1); }
      return { v: d, txt: fmtD(d), f: `inicio ${fmtD(m.inicio, true)} · esquema lunes, miércoles y viernes · ${dur} dosis → última dosis ${fmtD(d, true)}` };
    }
    const one = Settings.get().dayOneBased;
    const fin = addDays(m.inicio, one ? dur - 1 : dur);
    return { v: fin, txt: fmtD(fin), f: `inicio ${fmtD(m.inicio, true)} + duración ${dur} días → último día ${fmtD(fin, true)}${one ? ' (día de inicio = día 1)' : ''}` };
  }
};

/* Días calendario de 3 días (ref, ref-1, ref-2) */
function last3Days(ref) { return [ref, addDays(ref, -1), addDays(ref, -2)]; }

/* EG en una sola casilla: "26+4", "26.4", "26,4" o "26" → { sem, dias } */
function parseEG(txt, label = 'EG') {
  if (!has(txt)) return { sem: null, dias: null };
  const m = String(txt).trim().match(/^(\d{1,2})(?:\s*[+.,]\s*(\d))?\s*(?:sem\w*)?$/i);
  if (!m) throw new Error(`${label}: escribila como semanas+días, por ejemplo 26+4 (o 26.4)`);
  const sem = Number(m[1]), dias = m[2] !== undefined ? Number(m[2]) : 0;
  if (dias > 6) throw new Error(`${label}: los días van de 0 a 6`);
  if (sem < 15 || sem > 45) throw new Error(`${label}: semanas fuera de rango (${sem})`);
  return { sem, dias };
}
function egText(sem, dias) { return has(sem) ? `${sem}+${num(dias) || 0}` : ''; }
