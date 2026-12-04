/* =========================================================================
   Pase UCIN — esquemas de formularios
   ========================================================================= */
'use strict';

const F_PATIENT = [
  { sec: 'Ubicación' },
  { k: 'cama', l: 'Cama', req: true }, { k: 'sector', l: 'Sector', ph: 'Ej.: UCIN A' }, { k: 'complejidad', l: 'Nivel de complejidad', t: 'sel', o: CAT.complejidad },
  { sec: 'Identificación del RN' },
  { k: 'apellido', l: 'Apellido', req: true }, { k: 'nombre', l: 'Nombre', ph: 'o "RN de …"' }, { k: 'gemelar', l: 'Gemelar', ph: 'Gemelar I / II' },
  { k: 'hc', l: 'Historia clínica (HC)' }, { k: 'his', l: 'HIS' }, { k: 'dni', l: 'DNI del RN' },
  { k: 'fnac', l: 'Fecha de nacimiento', t: 'date' }, { k: 'hnac', l: 'Hora de nacimiento', t: 'time' }, { k: 'sexo', l: 'Sexo', t: 'sel', o: ['Masculino', 'Femenino', 'Indeterminado'] },
  { k: 'egNacSem', l: 'EG al nacer', t: 'num', u: 'semanas' }, { k: 'egNacDias', l: 'EG al nacer', t: 'num', u: '+ días (0-6)' }, { k: 'pesoNac', l: 'Peso al nacer', t: 'num', u: 'g' },
  { k: 'ballard', l: 'EG por Ballard', ph: 'ej. 27 semanas' }, { k: 'grupoRN', l: 'Grupo y factor RN', t: 'sel', o: CAT.grupoFactor }, { k: 'grupoMat', l: 'Grupo y factor materno', t: 'sel', o: CAT.grupoFactor },
  { k: 'pcd', l: 'PCD (Coombs directa)', t: 'sel', o: ['Negativa', 'Positiva', 'No realizada'] }, { k: 'fechaIngreso', l: 'Fecha de ingreso', t: 'date' },
  { sec: 'Madre' },
  { k: 'madreNombre', l: 'Nombre de la madre' }, { k: 'madreEdad', l: 'Edad materna', t: 'num', u: 'años' }, { k: 'madreDni', l: 'DNI materno' },
  { k: 'madreDomicilio', l: 'Domicilio' }, { k: 'madreTel', l: 'Teléfono' }, { k: 'madreOS', l: 'Obra social' },
  { k: 'formulaObst', l: 'Fórmula obstétrica', ph: 'G2 P0 C1 A0' }, { k: 'sgb', l: 'SGB materno', ph: 'Negativo (26/11)' }, { k: 'serologias', l: 'Serologías maternas', ph: 'VDRL, HIV, toxo, HBV — fecha', w: 1 },
  { sec: 'Antecedentes y nacimiento' },
  { k: 'antPerinatales', l: 'Antecedentes perinatales (embarazo, parto)', t: 'area', w: 3 },
  { k: 'apgar', l: 'Apgar', ph: '3/7' }, { k: 'reanimacion', l: 'Reanimación en sala de partos', w: 2, ph: 'VPP 5/100% → TET N°3 F 8.5' },
  { k: 'antMaternos', l: 'Antecedentes maternos relevantes', t: 'area', w: 3 },
  { sec: 'Diagnósticos' },
  { k: 'dxPrincipales', l: 'Diagnósticos principales', t: 'area', w: 3, rows: 3, help: 'Uno por línea' },
  { k: 'dxSecundarios', l: 'Diagnósticos secundarios', t: 'area', w: 3 },
  { k: 'scores', l: 'Scores de gravedad', ph: 'SNAPPE-II 33', w: 2 }, { k: 'altaPrevista', l: 'Alta prevista', t: 'date' },
  { sec: 'Screening y egreso' },
  { k: 'hvb', l: 'Vacuna HBV', t: 'date' }, { k: 'bcg', l: 'BCG', t: 'date' }, { k: 'rcp', l: 'RCP a padres', t: 'date' },
  { k: 'ppn1', l: '1ª pesquisa neonatal (PPN)', t: 'date' }, { k: 'ppn1Nro', l: 'N° de muestra 1ª PPN' }, { k: 'oea', l: 'OEA / PEAT', ph: 'pasa bilateral (fecha)' },
  { k: 'ppn2', l: '2ª pesquisa neonatal', t: 'date' }, { k: 'ppn2Nro', l: 'N° de muestra 2ª PPN' }, { k: 'dniTramite', l: 'DNI (trámite)', ph: 'pendiente / iniciado / listo' }
];
const F_EGRESO = [
  { k: 'estado', l: 'Estado', t: 'sel', o: ['Internado', 'Egresado'] }, { k: 'fechaEgreso', l: 'Fecha de egreso', t: 'date' }, { k: 'tipoEgreso', l: 'Tipo de egreso', t: 'sel', o: CAT.egreso }
];

const F_BALANCE = [
  { sec: 'Antropometría' },
  { k: 'peso', l: 'Peso del día', t: 'num', u: 'g' }, { k: 'pesoCalculo', l: 'Peso de cálculo (opcional)', t: 'num', u: 'g', help: 'Si se carga, se usa para los cálculos por kg' },
  { k: 'longitud', l: 'Longitud', t: 'num', u: 'cm' }, { k: 'pc', l: 'Perímetro cefálico', t: 'num', u: 'cm' },
  { sec: 'Balance (registro de 24 h)' },
  { k: 'balanceUnidad', l: 'Unidad de ingresos/egresos', t: 'sel', o: ['ml', 'ml/kg/día'] }, { k: 'ingresos', l: 'Ingresos (I)', t: 'num' }, { k: 'egresos', l: 'Egresos (E)', t: 'num' },
  { k: 'rd', l: 'RD cargado (opcional)', t: 'num', u: 'ml/kg/h', help: 'Si se carga se muestra este; si no, se calcula con diuresis' }, { k: 'balanceObs', l: 'Observaciones del balance', w: 2 },
  { k: 'diuresisMl', l: 'Diuresis', t: 'num', u: 'ml' }, { k: 'diuresisHoras', l: 'Horas de registro de diuresis', t: 'num', u: 'h', ph: 'ej. 24' }, { k: 'catarsis', l: 'Catarsis', t: 'num', u: 'n° en 24 h' },
  { sec: 'Antropometría con percentilos (cuando se mide)' },
  { k: 'pesoPc', l: 'Peso: percentilo / Z', ph: 'pc63 / Z −0.4' }, { k: 'longPc', l: 'Talla: percentilo / Z', ph: 'Z −1.8' }, { k: 'pcPc', l: 'PC: percentilo / Z', ph: 'Z −2.6' }
];

const F_NUT = [
  { k: 'tipoAlim', l: 'Tipo de alimentación', t: 'checks', o: CAT.tipoAlim, w: 3 },
  { sec: 'Enteral (tomas)' },
  { k: 'modoEnteral', l: 'Modo', ph: 'SOG / gavage / S/A / pecho' }, { k: 'leche', l: 'Leche', ph: 'LH / LHF / LPT / FI' }, { k: 'suplementos', l: 'Suplementos / módulos', ph: '+ 2 MP' },
  { k: 'volToma', l: 'Volumen por toma', t: 'num', u: 'ml' }, { k: 'nTomas', l: 'N° de tomas por día', t: 'num', ph: '8' },
  { sec: 'Volúmenes' },
  { k: 'volEnteral', l: 'Volumen enteral', t: 'num', u: 'ml/kg/día', help: 'Cargar 0 si está en ayuno (abajo se calcula desde las tomas)' }, { k: 'volParenteral', l: 'Volumen parenteral', t: 'num', u: 'ml/kg/día', help: 'Cargar 0 si no recibe' }, { k: 'volOtros', l: 'Otros (drogas, flush)', t: 'num', u: 'ml/kg/día' },
  { k: 'planParenteral', l: 'Plan parenteral / goteo', ph: 'GCL 2:1 + ClNa 1 ml', w: 2 }, { k: 'lt', l: 'LT cargado (opcional)', t: 'num', u: 'ml/kg/día', help: 'Si no se carga, se calcula enteral + parenteral' },
  { sec: 'Glucosa y macronutrientes' },
  { k: 'dextrosa', l: 'Concentración de dextrosa', t: 'num', u: '%' }, { k: 'volGlucosado', l: 'Vol. solución glucosada', t: 'num', u: 'ml/kg/día', help: 'Solo la solución con dextrosa (sin lípidos) — para GIR' }, { k: 'glucosa', l: 'Aporte de glucosa (prescripto)', t: 'num', u: 'g/kg/día' },
  { k: 'kcal', l: 'Calorías totales', t: 'num', u: 'kcal/kg/día' }, { k: 'prot', l: 'Proteínas', t: 'num', u: 'g/kg/día' }, { k: 'lip', l: 'Lípidos', t: 'num', u: 'g/kg/día' },
  { sec: 'Electrolitos y minerales' },
  { k: 'na', l: 'Sodio', t: 'num', u: 'mEq/kg/día' }, { k: 'k', l: 'Potasio', t: 'num', u: 'mEq/kg/día' }, { k: 'ca', l: 'Calcio', t: 'num', u: 'mg/kg/día' },
  { k: 'p', l: 'Fósforo', t: 'num', u: 'mg/kg/día' }, { k: 'otrosElectrolitos', l: 'Otros electrolitos', w: 2 },
  { sec: 'Enteral' },
  { k: 'fortificacion', l: 'Tipo de fortificación', w: 2 }, { k: 'tolerancia', l: 'Tolerancia alimentaria' },
  { k: 'deposiciones', l: 'Deposiciones' }, { k: 'residuo', l: 'Residuo gástrico' }, { k: 'objetivo', l: 'Objetivo nutricional y progresión', t: 'area', w: 3 }
];

const F_RESP_COMMON = [
  { sec: 'Objetivos y evolución' },
  { k: 'satObj', l: 'Saturación objetivo', u: '%', ph: '90-95' }, { k: 'ultMod', l: 'Fecha de última modificación', t: 'date' }, { k: 'eventos', l: 'Eventos apnea/bradicardia/desat.' },
  { k: 'extubacion', l: 'Última extubación y fallos previos', w: 3 },
  { k: 'evolucion', l: 'Evolución respiratoria', t: 'area', w: 3 },
  { k: 'plan', l: 'Plan respiratorio', t: 'area', w: 3 }
];
function respParamDefs(sop) {
  return (RESP_PARAMS[sop] || []).map(([k, l, u, t, o]) => ({ k, l, u, t: t === 'text' ? 'text' : t === 'select' ? 'sel' : 'num', o }));
}

const F_ACCESS = [
  { k: 'tipo', l: 'Tipo', t: 'sel', o: [...CAT.accesoVascular, ...CAT.dispositivo], req: true },
  { k: 'ubicacion', l: 'Ubicación / posición', ph: 'Ej.: punta en T9 (Rx 03/12)', w: 2 },
  { k: 'fechaColocacion', l: 'Fecha de colocación', t: 'date' }, { k: 'estado', l: 'Estado actual', t: 'sel', o: CAT.estadoAcceso },
  { k: 'fechaRetiro', l: 'Fecha prevista de retiro', t: 'date' }, { k: 'fechaRetiroReal', l: 'Fecha de retiro (real)', t: 'date' },
  { k: 'obs', l: 'Observaciones', t: 'area', w: 3 }
];

const F_MED = [
  { k: 'categoria', l: 'Categoría', t: 'sel', o: CAT.catMed, req: true }, { k: 'nombre', l: 'Medicamento', req: true, w: 2 },
  { k: 'dosis', l: 'Dosis', ph: 'ej. 50' }, { k: 'unidad', l: 'Unidad', t: 'sel', o: CAT.unidadMed }, { k: 'unidadOtra', l: 'Unidad (si "Otra")' },
  { k: 'via', l: 'Vía', t: 'sel', o: CAT.viaMed }, { k: 'intervalo', l: 'Intervalo', ph: 'ej. 12 h / continua' }, { k: 'estado', l: 'Estado', t: 'sel', o: CAT.estadoMed, req: true },
  { k: 'inicio', l: 'Fecha de inicio', t: 'date' }, { k: 'duracion', l: 'Duración prevista', t: 'num', u: 'días' }, { k: 'fin', l: 'Fecha de finalización', t: 'date', help: 'Si se deja vacía y hay duración, se calcula' },
  { k: 'fechaSuspension', l: 'Fecha de suspensión real', t: 'date' }, { k: 'obs', l: 'Observaciones', t: 'area', w: 2 }
];

const F_CULT = [
  { k: 'tipo', l: 'Tipo', t: 'sel', o: CAT.tipoCultivo, req: true }, { k: 'material', l: 'Material / sitio' }, { k: 'fecha', l: 'Fecha de toma', t: 'date', req: true },
  { k: 'estado', l: 'Estado', t: 'sel', o: CAT.estadoCultivo, req: true }, { k: 'fechaResultado', l: 'Fecha de resultado', t: 'date' }, { k: 'microorganismo', l: 'Microorganismo' },
  { k: 'resultado', l: 'Resultado / informe', w: 3 }, { k: 'antibiograma', l: 'Antibiograma', t: 'area', w: 3 }
];
const F_STUDY = [
  { k: 'tipo', l: 'Estudio', t: 'sel', o: CAT.tipoEstudio, req: true }, { k: 'otroTipo', l: 'Especificar (si "Otro")' }, { k: 'fecha', l: 'Fecha', t: 'date' },
  { k: 'resultado', l: 'Resultado', t: 'area', w: 3, rows: 3 }, { k: 'obs', l: 'Observaciones', t: 'area', w: 3 }
];
function fPend(tipo) {
  return [
    { k: 'categoria', l: 'Categoría', t: 'sel', o: tipo === 'proximo' ? CAT.catPendProx : CAT.catPendLejos }, { k: 'descripcion', l: 'Descripción', req: true, w: 2 },
    { k: 'fecha', l: 'Fecha', t: 'date' }, { k: 'prioridad', l: 'Prioridad', t: 'sel', o: CAT.prioridad }, { k: 'estado', l: 'Estado', t: 'sel', o: CAT.estadoPend, req: true },
    { k: 'obs', l: 'Observaciones', t: 'area', w: 3 }
  ];
}

/* ------------------------- Obstetricia / Perinatología ------------------------- */
const F_OBS = [
  { sec: 'Identificación' },
  { k: 'riesgo', l: 'Clasificación', t: 'sel', o: ['Alto riesgo', 'Bajo riesgo'], req: true }, { k: 'cama', l: 'Cama / sala' }, { k: 'estado', l: 'Estado', t: 'sel', o: ['Internada', 'Egresada'] },
  { k: 'nombre', l: 'Nombre', req: true, w: 2 }, { k: 'edad', l: 'Edad materna', t: 'num', u: 'años' },
  { k: 'dni', l: 'DNI' }, { k: 'formulaObst', l: 'Fórmula obstétrica', ph: 'G3 C1 AB1' }, { k: 'grupo', l: 'Grupo y factor', t: 'sel', o: CAT.grupoFactor },
  { k: 'egSem', l: 'EG', t: 'num', u: 'semanas' }, { k: 'egDias', l: 'EG', t: 'num', u: '+ días' }, { k: 'egFecha', l: 'EG calculada al día', t: 'date', help: 'Fecha a la que corresponde la EG cargada' },
  { k: 'egNota', l: 'Precisión de la EG', ph: '+/- 1 sem' }, { k: 'fechaIngreso', l: 'Fecha de internación', t: 'date' }, { k: 'cmpf', l: 'Maduración pulmonar (MPF)', ph: 'completa 25/11' },
  { sec: 'Clínica' },
  { k: 'motivo', l: 'Debido a (motivo de internación)', t: 'area', w: 3 },
  { k: 'otros', l: 'Otros diagnósticos (DBT gestacional, hipotiroidismo…)', t: 'area', w: 3 },
  { k: 'antObst', l: 'Antecedentes obstétricos', ph: 'G P C A', t: 'area' }, { k: 'patologias', l: 'Patologías maternas', t: 'area' }, { k: 'ecografias', l: 'Estudios ecográficos', t: 'area' },
  { k: 'laboratorios', l: 'Laboratorios', t: 'area' }, { k: 'serologias', l: 'Cultivos y serologías', t: 'area' }, { k: 'tratamientos', l: 'Tratamientos actuales / medicación', t: 'area' },
  { k: 'evolucion', l: 'Evolución', t: 'area', w: 3, rows: 3 },
  { sec: 'Conducta' },
  { k: 'conducta', l: 'Conducta obstétrica', t: 'area', w: 3 }, { k: 'planNacimiento', l: 'Planificación del nacimiento', t: 'area', w: 3 }, { k: 'pendientes', l: 'Pendientes', t: 'area', w: 3 }
];
const F_PERI = [
  { sec: 'Identificación materna' },
  { k: 'nombre', l: 'Nombre materno', req: true, w: 2 }, { k: 'hc', l: 'HC / documento interno' },
  { k: 'edad', l: 'Edad materna', t: 'num', u: 'años' }, { k: 'formulaObst', l: 'Fórmula obstétrica', ph: 'G3P2' }, { k: 'dni', l: 'DNI' },
  { k: 'os', l: 'Obra social' }, { k: 'derivada', l: 'Derivada de' }, { k: 'estado', l: 'Estado', t: 'sel', o: ['En seguimiento', 'Nacido', 'Cerrado'] },
  { k: 'egSem', l: 'EG', t: 'num', u: 'semanas' }, { k: 'egDias', l: 'EG', t: 'num', u: '+ días' }, { k: 'egFecha', l: 'EG calculada al día', t: 'date' },
  { k: 'patologia', l: 'Patología (resumen para el pase)', w: 2, ph: 'Gemelar MCBA + TAPS / HDC izquierda severa' }, { k: 'lugar', l: 'Lugar de nacimiento previsto' },
  { k: 'patMaterna', l: 'Patología materna', t: 'area', w: 3 },
  { k: 'antecedentes', l: 'Antecedentes personales y familiares', t: 'area', w: 3 },
  { k: 'screening1T', l: 'Screening del primer trimestre', t: 'area', w: 3 },
  { k: 'estudios', l: 'Estudios (cronológico, ambos fetos)', t: 'area', w: 3, rows: 6, help: 'Ecografías, ecocardio fetal, RMN, cariotipo… una línea por estudio con su fecha' },
  { k: 'triage', l: 'Triage' }, { k: 'torch', l: 'TORCH', w: 2 },
  { sec: 'Plan' },
  { k: 'fpp', l: 'FPP', t: 'date' }, { k: 'proxControl', l: 'Próximo control', t: 'date' }, { k: 'proxControlNota', l: 'Tipo de control', ph: 'Eco + sala' },
  { k: 'evolucion', l: 'Evolución', t: 'area', w: 3, rows: 3 }, { k: 'planNacimiento', l: 'Planificación del nacimiento', t: 'area', w: 3 },
  { k: 'observaciones', l: 'Observaciones y pendientes', t: 'area', w: 3 }
];
const F_FETO = [
  { k: 'patologia', l: 'Patología fetal', w: 2 }, { k: 'dxPrenatal', l: 'Diagnóstico prenatal', w: 1 },
  { k: 'ecografias', l: 'Ecografías evolutivas', t: 'area' }, { k: 'ecoFetal', l: 'Ecocardiografía fetal', t: 'area' }, { k: 'doppler', l: 'Doppler', t: 'area' },
  { k: 'rm', l: 'Resonancia fetal', t: 'area' }, { k: 'genetica', l: 'Estudios genéticos', t: 'area' }, { k: 'procedimientos', l: 'Procedimientos intrauterinos', t: 'area' },
  { k: 'relevancia', l: 'Relevancia neonatal / plan al nacer', t: 'area', w: 3 }
];
