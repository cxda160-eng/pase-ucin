/* =========================================================================
   Pase UCIN — Módulo 2 (Alto y bajo riesgo obstétrico), Módulo 3 (Perinatología),
   Configuración y datos de demostración
   ========================================================================= */
'use strict';

/* ============================== OBSTETRICIA ============================== */
/* Vista tipo pase (tabla imprimible) para obstetricia y perinatología */
function cellLines(...items) { return items.filter(x => has(x) && String(x).trim()).map(x => `<div class="ln">${h(x).replace(/\n/g, '<br>')}</div>`).join(''); }
function tableDoc(title, cols, rows, cls) {
  return `<div class="pase-doc"><div class="pase-title"><h2>${h(title)}</h2><span>${rows.length} paciente(s) · generado ${fmtStamp(new Date().toISOString())} por ${h(Auth.user.name)}</span></div>
    ${rows.length ? `<div class="table-wrap"><table class="pase ${cls}"><thead><tr>${cols.map(c => `<th>${h(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr class="${r.hi ? 'crit' : ''}">${r.cells.map((c, i) => `<td data-label="${h(cols[i])}">${i === 0 && r.href ? `<a href="${r.href}">${c}</a>` : c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="empty-msg">Sin registros.</p>'}
    <p class="pase-foot">Confidencial — información clínica protegida (Ley 25.326).</p></div>`;
}


const obsFilter = { riesgo: '', egresadas: false, vista: 'tabla' };
async function viewObsList() {
  const all = await DB.all('obstetric');
  VIEW().innerHTML = `<div class="page-head"><h1>Alto y bajo riesgo obstétrico</h1><div class="actions"><div class="view-toggle"><button class="btn sm" data-v="tabla">Tabla (pase)</button><button class="btn sm" data-v="tarjetas">Tarjetas</button></div><button class="btn" id="oprint">⎙ Imprimir</button><button class="btn" id="oxls">Excel</button><a class="btn primary edit-only" href="#/obstetricia/nueva">＋ Nueva paciente</a></div></div>
  <div class="card filters"><label>Clasificación<select id="or"><option value="">Todas</option><option>Alto riesgo</option><option>Bajo riesgo</option></select></label>
  <label class="chk"><input type="checkbox" id="oe"> Incluir egresadas</label></div><div id="olist"></div>`;
  $('#or').value = obsFilter.riesgo; $('#oe').checked = obsFilter.egresadas;
  let rows = [];
  const render = () => {
    obsFilter.riesgo = $('#or').value; obsFilter.egresadas = $('#oe').checked;
    rows = all.filter(o => (!obsFilter.riesgo || o.riesgo === obsFilter.riesgo) && (obsFilter.egresadas || o.estado !== 'Egresada'))
      .sort((a, b) => (a.riesgo || '').localeCompare(b.riesgo || '') || String(a.cama || '').localeCompare(String(b.cama || ''), 'es', { numeric: true }));
    $$('[data-v]').forEach(b => b.classList.toggle('primary', b.dataset.v === obsFilter.vista));
    if (obsFilter.vista === 'tabla') {
      $('#olist').className = '';
      $('#olist').innerHTML = tableDoc(`${Settings.get().unitName} — Alto y bajo riesgo obstétrico ${fmtD(App.ref, true)}`, ['Paciente', 'Debido a', 'Estudios', 'Tratamiento', 'Otros', 'Pendientes'], rows.map((o, i) => {
        const eg = Calc.egActual(o.egSem, o.egDias, o.egFecha, App.ref);
        return { hi: o.riesgo === 'Alto riesgo', href: '#/obstetricia/' + o.id, cells: [
          cellLines(`${String(i + 1).padStart(2, '0')}. ${o.nombre}${has(o.edad) ? ' (' + o.edad + ')' : ''}`, [o.grupo, o.formulaObst].filter(Boolean).join(' '), o.dni ? 'DNI ' + o.dni : '', o.cama ? 'Cama ' + o.cama : '', o.riesgo),
          cellLines(eg ? `${eg.txt}${o.egNota ? ' ' + o.egNota : ''}` : '', o.motivo, o.cmpf ? 'MPF: ' + o.cmpf : ''),
          cellLines(o.ecografias, o.laboratorios, o.serologias),
          cellLines(o.tratamientos),
          cellLines(o.otros, o.patologias, o.antObst),
          cellLines(o.pendientes, o.conducta ? 'Conducta: ' + o.conducta : '', o.planNacimiento ? 'Nacimiento: ' + o.planNacimiento : '', o.evolucion ? 'Evol.: ' + o.evolucion : '')] };
      }), 'obs');
      return;
    }
    $('#olist').className = 'cards';
    $('#olist').innerHTML = rows.length ? rows.map(o => { const eg = Calc.egActual(o.egSem, o.egDias, o.egFecha, App.ref);
      return `<a class="card mini ${o.riesgo === 'Alto riesgo' ? 'hi' : ''}" href="#/obstetricia/${o.id}"><div>${badge(o.riesgo || 'Sin clasificar', o.riesgo === 'Alto riesgo' ? 'red solid' : 'green')} ${o.estado === 'Egresada' ? badge('egresada', 'muted') : ''}</div>
        <h3>${h(o.nombre)}</h3><div class="sub">${o.cama ? 'Cama ' + h(o.cama) + ' · ' : ''}${has(o.edad) ? o.edad + ' años · ' : ''}${eg ? `<span class="calcv" title="${h(eg.f)}">EG ${eg.txt} ƒ</span>` : ''} ${o.grupo ? '· ' + h(o.grupo) : ''}</div>
        <div class="sub">${h((o.motivo || '').slice(0, 140))}</div>${o.pendientes ? `<div class="sub"><b>Pend.:</b> ${h(o.pendientes.slice(0, 120))}</div>` : ''}</a>`; }).join('')
      : '<p class="empty-msg">Sin pacientes registradas.</p>';
  };
  $('#or').onchange = $('#oe').onchange = render;
  $$('[data-v]').forEach(b => b.onclick = () => { obsFilter.vista = b.dataset.v; render(); });
  $('#oprint').onclick = () => { obsFilter.vista = 'tabla'; render(); window.print(); };
  render();
  $('#oxls').onclick = () => exportSimpleExcel('Obstetricia', F_OBS.filter(d => d.k).map(d => d.l + (d.u ? ` (${d.u})` : '')).concat(['EG actual (calc)']), rows.map(o => F_OBS.filter(d => d.k).map(d => o[d.k] ?? '').concat([(Calc.egActual(o.egSem, o.egDias, o.egFecha, App.ref) || {}).txt || ''])));
}
async function viewObsForm(id) {
  const isNew = id === 'nueva';
  const o = isNew ? { estado: 'Internada', fechaIngreso: App.ref, egFecha: App.ref } : await DB.get('obstetric', id);
  if (!o) { VIEW().innerHTML = '<div class="card">No encontrada.</div>'; return; }
  o.egTxt = egText(o.egSem, o.egDias);
  VIEW().innerHTML = `<div class="page-head"><h1>${isNew ? 'Nueva paciente obstétrica' : h(o.nombre)}</h1><div class="actions"><a class="btn" href="#/obstetricia">← Volver</a></div></div>
   <div class="card"><form id="of"><div class="calcs">${calcHTML('EG actual', Calc.egActual(o.egSem, o.egDias, o.egFecha, App.ref), 'EG y fecha de referencia')}</div>${formHTML(F_OBS, o)}
   <div class="form-actions edit-only"><button class="btn primary">Guardar</button>${!isNew ? '<button type="button" class="btn danger" id="odel">Eliminar</button>' : ''}</div></form></div>`;
  $('#of').onsubmit = async (e) => { e.preventDefault(); try { Object.assign(o, readForm(VIEW(), F_OBS)); const eg = parseEG(o.egTxt); o.egSem = eg.sem; o.egDias = eg.dias; delete o.egTxt; const s = await DB.put('obstetric', o); toast('Guardado'); location.hash = '#/obstetricia/' + s.id; if (!isNew) route(); } catch (err) { toast(err.message, 'err'); } };
  const del = $('#odel'); if (del) del.onclick = async () => { if (!await confirmBox('¿Eliminar este registro? Quedará en la auditoría.')) return; await DB.del('obstetric', o.id); location.hash = '#/obstetricia'; };
}

/* ============================== PERINATOLOGÍA ============================== */
const periView = { vista: 'tabla' };
async function viewPeriList() {
  const all = (await DB.all('perinatal')).sort((a, b) => (a.estado || '').localeCompare(b.estado || '') || (a.fpp || '9').localeCompare(b.fpp || '9'));
  VIEW().innerHTML = `<div class="page-head"><h1>Perinatología</h1><div class="actions"><div class="view-toggle"><button class="btn sm" data-v="tabla">Tabla (pase)</button><button class="btn sm" data-v="tarjetas">Tarjetas</button></div><button class="btn" id="pprint">⎙ Imprimir</button><button class="btn" id="pxls">Excel</button><a class="btn primary edit-only" href="#/perinatologia/nuevo">＋ Nuevo seguimiento</a></div></div><div id="plist"></div>`;
  const render = () => {
    $$('[data-v]').forEach(b => b.classList.toggle('primary', b.dataset.v === periView.vista));
    if (periView.vista === 'tabla') {
      $('#plist').innerHTML = tableDoc(`${Settings.get().unitName} — Perinatología ${fmtD(App.ref, true)}`, ['Nombre de la madre', 'Patología / EG', 'Relevancia', 'Observaciones'], all.map((o, i) => {
        const eg = Calc.egActual(o.egSem, o.egDias, o.egFecha, App.ref), fet = o.fetos || [];
        return { href: '#/perinatologia/' + o.id, cells: [
          cellLines(`${i + 1}. ${o.nombre}`, has(o.edad) ? o.edad + ' años' : '', o.formulaObst, o.dni ? 'DNI: ' + o.dni : '', o.os ? 'OS: ' + o.os : ''),
          cellLines(`${eg ? eg.txt : 's/d EG'} / ${o.patologia || fet.map(f => f.patologia).filter(Boolean).join(' · ')}`, o.derivada ? 'Derivada de ' + o.derivada : '', o.patMaterna),
          cellLines(o.antecedentes, o.screening1T ? 'Screening 1er T: ' + o.screening1T : '', o.estudios,
            ...fet.filter(f => F_FETO.some(d => f[d.k])).map(f => `${f.etiqueta}: ` + F_FETO.filter(d => f[d.k]).map(d => `${d.l}: ${f[d.k]}`).join(' · ')),
            o.triage ? 'TRIAGE: ' + o.triage : '', o.torch ? 'TORCH: ' + o.torch : ''),
          cellLines(o.fpp ? 'FPP ' + fmtD(o.fpp, true) : '', o.proxControl ? `Control ${fmtD(o.proxControl)}${o.proxControlNota ? ' ' + o.proxControlNota : ''}` : '', o.planNacimiento, o.observaciones, o.evolucion, o.estado && o.estado !== 'En seguimiento' ? o.estado : '')] };
      }), 'peri');
      return;
    }
    $('#plist').innerHTML = `<div class="cards">${all.length ? all.map(o => { const eg = Calc.egActual(o.egSem, o.egDias, o.egFecha, App.ref), fet = o.fetos || [];
     return `<a class="card mini" href="#/perinatologia/${o.id}"><div>${badge(o.estado || 'En seguimiento', o.estado === 'Cerrado' ? 'muted' : 'blue')} ${fet.length > 1 ? badge('Múltiple · ' + fet.length + ' fetos', 'amber') : ''}</div>
       <h3>${h(o.nombre)}</h3><div class="sub">${eg ? `<span class="calcv" title="${h(eg.f)}">EG ${eg.txt} ƒ</span>` : ''} ${o.patologia ? '· ' + h(o.patologia) : ''}</div>
       ${fet.map(f => `<div class="sub"><b>${h(f.etiqueta)}:</b> ${h(f.patologia || 'sin patología cargada')}</div>`).join('')}${o.fpp ? `<div class="sub">FPP ${fmtD(o.fpp, true)}</div>` : ''}</a>`; }).join('') : '<p class="empty-msg">Sin seguimientos registrados.</p>'}</div>`;
  };
  $$('[data-v]').forEach(b => b.onclick = () => { periView.vista = b.dataset.v; render(); });
  $('#pprint').onclick = () => { periView.vista = 'tabla'; render(); window.print(); };
  render();
  $('#pxls').onclick = () => exportSimpleExcel('Perinatologia', ['Madre', 'Edad', 'Fórmula', 'DNI', 'OS', 'Estado', 'EG actual (calc)', 'Patología', 'Derivada de', 'Antecedentes', 'Screening 1er T', 'Estudios', 'Feto', ...F_FETO.map(d => d.l), 'TRIAGE', 'TORCH', 'FPP', 'Próximo control', 'Planificación del nacimiento', 'Observaciones y pendientes'],
    all.flatMap(o => (o.fetos && o.fetos.length ? o.fetos : [{}]).map(f => [o.nombre, o.edad ?? '', o.formulaObst || '', o.dni || '', o.os || '', o.estado || '', (Calc.egActual(o.egSem, o.egDias, o.egFecha, App.ref) || {}).txt || '', o.patologia || '', o.derivada || '', o.antecedentes || '', o.screening1T || '', o.estudios || '', f.etiqueta || '', ...F_FETO.map(d => f[d.k] || ''), o.triage || '', o.torch || '', o.fpp || '', o.proxControl || '', o.planNacimiento || '', o.observaciones || ''])));
}
async function viewPeriForm(id) {
  const isNew = id === 'nuevo';
  const o = isNew ? { estado: 'En seguimiento', egFecha: App.ref, fetos: [{ etiqueta: 'Feto único' }] } : await DB.get('perinatal', id);
  if (!o) { VIEW().innerHTML = '<div class="card">No encontrado.</div>'; return; }
  o.fetos = o.fetos || [];
  o.egTxt = egText(o.egSem, o.egDias);
  const ro = !Auth.can('edit');
  const fetoHTML = (f, i) => `<div class="card feto" data-i="${i}"><div class="list-head"><h4><input class="feto-name" value="${h(f.etiqueta || 'Feto ' + String.fromCharCode(65 + i))}" ${ro ? 'disabled' : ''} aria-label="Identificación del feto"></h4>${ro ? '' : '<button type="button" class="btn sm danger" data-rmf>Quitar</button>'}</div>${formHTML(F_FETO, f)}</div>`;
  VIEW().innerHTML = `<div class="page-head"><h1>${isNew ? 'Nuevo seguimiento perinatal' : h(o.nombre)}</h1><div class="actions"><a class="btn" href="#/perinatologia">← Volver</a></div></div>
   <form id="prf"><div class="card"><div class="calcs">${calcHTML('EG actual', Calc.egActual(o.egSem, o.egDias, o.egFecha, App.ref), 'EG y fecha de referencia')}</div>${formHTML(F_PERI, o)}</div>
   <div class="list-head"><h3>Fetos</h3>${ro ? '' : '<button type="button" class="btn sm" id="addF">+ Agregar feto (embarazo múltiple)</button>'}</div>
   <div id="fetos">${o.fetos.map(fetoHTML).join('')}</div>
   <div class="form-actions edit-only"><button class="btn primary">Guardar</button>${!isNew ? '<button type="button" class="btn danger" id="pdel">Eliminar</button>' : ''}</div></form>`;
  const bindRm = () => $$('[data-rmf]').forEach(b => b.onclick = () => { if (confirm('¿Quitar este feto del registro?')) b.closest('.feto').remove(); });
  bindRm();
  const add = $('#addF'); if (add) add.onclick = () => { const n = $$('.feto').length; $('#fetos').insertAdjacentHTML('beforeend', fetoHTML({ etiqueta: 'Feto ' + String.fromCharCode(65 + n) }, n)); if (n === 1 && /único/i.test($('.feto-name').value)) $('.feto-name').value = 'Feto A'; bindRm(); };
  $('#prf').onsubmit = async (e) => {
    e.preventDefault();
    try {
      Object.assign(o, readForm($('#prf > .card'), F_PERI));
      const eg = parseEG(o.egTxt); o.egSem = eg.sem; o.egDias = eg.dias; delete o.egTxt;
      o.fetos = $$('.feto').map(el => Object.assign({ etiqueta: $('.feto-name', el).value.trim() || 'Feto' }, readForm(el, F_FETO)));
      const s = await DB.put('perinatal', o); toast('Guardado'); location.hash = '#/perinatologia/' + s.id; if (!isNew) route();
    } catch (err) { toast(err.message, 'err'); }
  };
  const del = $('#pdel'); if (del) del.onclick = async () => { if (!await confirmBox('¿Eliminar este seguimiento? Quedará en la auditoría.')) return; await DB.del('perinatal', o.id); location.hash = '#/perinatologia'; };
}

/* ============================== CONFIGURACIÓN ============================== */
async function viewConfig() {
  const S = structuredClone(Settings.get()), A = S.alerts, admin = Auth.can('admin');
  let users = [];
  if (admin) { try { users = await Cloud.listMembers(); } catch (e) { toast(e.message, 'err'); } }
  const RANK = { pendiente: 0, medico: 1, consulta: 2, admin: 3, inactivo: 4 };
  users.sort((a, b) => (RANK[a.role] ?? 5) - (RANK[b.role] ?? 5) || (a.name || '').localeCompare(b.name || ''));
  const dis = admin ? '' : 'disabled';
  VIEW().innerHTML = `<div class="page-head"><h1>Configuración</h1></div>
  <div class="cols2">
   <div class="card"><h3>General</h3>${!admin ? '<p class="muted small">Solo el administrador puede modificar la configuración.</p>' : ''}
    <div class="grid">
      <div class="fld w2"><label>Nombre de la unidad</label><input id="sUnit" value="${h(S.unitName)}" ${dis}></div>
      <div class="fld"><label>Bloqueo por inactividad <span class="unit">min</span></label><input id="sLock" inputmode="numeric" value="${h(S.autoLockMin)}" ${dis}></div>
      <div class="fld w2"><label>Conteo de días (internación y tratamientos)</label><select id="sOne" ${dis}><option value="1" ${S.dayOneBased ? 'selected' : ''}>Día de inicio = día 1</option><option value="0" ${!S.dayOneBased ? 'selected' : ''}>Día de inicio = día 0</option></select></div>
      <div class="fld w2"><label>Conteo de días de vías y dispositivos</label><select id="sOneDisp" ${dis}><option value="0" ${!S.dayOneBasedDisp ? 'selected' : ''}>Día de colocación = día 0 (D1 al día siguiente)</option><option value="1" ${S.dayOneBasedDisp ? 'selected' : ''}>Día de colocación = día 1</option></select></div>
      <div class="fld"><label>Cultivos en el pase <span class="unit">últimos días</span></label><input id="sCw" inputmode="numeric" value="${h(S.cultureWindowDays)}" ${dis}></div>
    </div>
    <h3>Alertas (informativas)</h3>
    <div class="alert-cfg">
      <label class="chk"><input type="checkbox" id="aCat" ${A.cateter.on ? 'checked' : ''} ${dis}> Catéteres: avisar a partir del día…</label>
      <div class="grid g4">${Object.keys(A.cateter.umbrales).map(k => `<div class="fld"><label>${h(k)}</label><input data-um="${h(k)}" inputmode="numeric" value="${h(A.cateter.umbrales[k] ?? '')}" ${dis}></div>`).join('')}</div>
      <p class="muted small">Valores iniciales de ejemplo: ajústelos al protocolo de su unidad. Vacío = sin alerta para ese tipo.</p>
      <label class="chk"><input type="checkbox" id="aMed" ${A.medFin.on ? 'checked' : ''} ${dis}> Tratamientos: avisar <input id="aMedD" class="inline" inputmode="numeric" value="${h(A.medFin.dias)}" ${dis}> día(s) antes del fin</label>
      <label class="chk"><input type="checkbox" id="aPend" ${A.pendProx.on ? 'checked' : ''} ${dis}> Pendientes próximos: dentro de <input id="aPendH" class="inline" inputmode="numeric" value="${h(A.pendProx.horas)}" ${dis}> h</label>
      <label class="chk"><input type="checkbox" id="aEst" ${A.estudios.on ? 'checked' : ''} ${dis}> Pendientes próximos sin fecha asignada</label>
      <label class="chk"><input type="checkbox" id="aScr" ${A.screening.on ? 'checked' : ''} ${dis}> Screening neonatal pendiente</label>
      <label class="chk"><input type="checkbox" id="aLej" ${A.alejados.on ? 'checked' : ''} ${dis}> Controles alejados: dentro de <input id="aLejD" class="inline" inputmode="numeric" value="${h(A.alejados.dias)}" ${dis}> días</label>
      <label class="chk"><input type="checkbox" id="aCul" ${A.cultivos.on ? 'checked' : ''} ${dis}> Cultivos pendientes</label>
    </div>
    ${admin ? '<div class="form-actions"><button class="btn primary" id="sSave">Guardar configuración</button></div>' : ''}
   </div>
   <div>
    <div class="card"><h3>Respaldo cifrado</h3>
      <p class="small">El pase se guarda cifrado en la nube y se sincroniza entre dispositivos. Igual conviene descargar un respaldo propio de vez en cuando: el archivo se cifra con AES-256 y una contraseña que usted elige (no se puede recuperar si la olvida).</p>
      <p class="small">Último respaldo: <b>${S.lastBackup ? fmtStamp(S.lastBackup) : 'nunca'}</b></p>
      <div class="form-actions"><button class="btn primary" id="bExp">Descargar respaldo cifrado</button>${admin ? '<label class="btn">Restaurar respaldo<input type="file" id="bImp" accept=".pucin,.json" hidden></label>' : ''}</div>
    </div>
    ${admin ? `<div class="card"><h3>Privacidad: nombres como iniciales</h3>
      <p class="small">${Settings.get().iniciales ? '<b>✔ Activado.</b> Los nombres del bebé, de la madre y de las pacientes de obstetricia/perinatología se guardan solo como iniciales (ej.: <i>C. A.</i>). Lo nuevo que se cargue o importe se convierte automáticamente. DNI, HC, domicilio y teléfono se mantienen.' :
        'Convierte los nombres y apellidos (bebé, madre, obstetricia y perinatología) a <b>iniciales</b> en todos los registros y en la auditoría, para todos los colegas. DNI, HC, domicilio y teléfono se mantienen. <b>No se puede deshacer</b>: antes se descarga un respaldo cifrado con los nombres completos, que queda solo en tu poder.'}</p>
      ${Settings.get().iniciales ? '' : '<div class="form-actions"><button class="btn danger" id="bInit">Pasar todos los nombres a iniciales…</button></div>'}</div>` : ''}
    ${admin ? `<div class="card"><h3>Usuarios del pase ${users.some(u => u.role === 'pendiente') ? badge(users.filter(u => u.role === 'pendiente').length + ' pendiente(s)', 'amber') : ''}</h3>
      <p class="small">Cada colega crea su cuenta desde la pantalla de ingreso ("Crear cuenta nueva") y aparece acá como <b>pendiente</b>. Asignale un rol para darle acceso y pasale en persona la <b>clave de la unidad</b>.</p>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th></tr></thead><tbody>
      ${users.map(u => `<tr><td>${h(u.name || '')}${u.uid === Auth.user.id ? ' <span class="badge muted">vos</span>' : ''}</td><td>${h(u.email || '')}</td>
        <td><select data-role="${u.uid}" ${u.uid === Auth.user.id ? 'disabled' : ''}>${Object.entries(ROLES).map(([k, l]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>
      <p class="muted small">Administrador: todo + usuarios · Médico: carga y edita · Consulta: solo lectura · Inactivo: sin acceso.</p></div>` : ''}
    <div class="card"><h3>Mi cuenta</h3><p class="small">${h(Auth.user.name)} · ${h(Auth.user.username)} · ${h(ROLES[Auth.user.role])}</p>
      <div class="form-actions"><button class="btn" id="myPass">Cambiar mi contraseña</button></div></div>
    ${Auth.can('edit') ? `<div class="card"><h3>Importar pacientes</h3><p class="small">Agrega pacientes desde un archivo de importación (.json) sin borrar lo que ya está cargado. Si un paciente del archivo ya existe, se actualiza.</p>
      <div class="form-actions"><label class="btn primary">Elegir archivo de importación<input type="file" id="impFile" hidden></label></div></div>` : ''}
    <div class="card"><h3>Acerca de</h3><p class="small"><b>Versión 2.10.6</b> · Pase UCIN — herramienta de organización y documentación. No toma decisiones clínicas, no completa datos faltantes y no interpreta resultados. Los valores calculados se identifican con <i class="fx">ƒ</i> y muestran su fórmula.</p></div>
   </div></div>`;

  if (admin) $('#sSave').onclick = async () => {
    S.unitName = $('#sUnit').value.trim() || 'UCIN'; S.autoLockMin = num($('#sLock').value) || 15; S.dayOneBased = $('#sOne').value === '1'; S.dayOneBasedDisp = $('#sOneDisp').value === '1'; S.cultureWindowDays = num($('#sCw').value) || 10;
    A.cateter.on = $('#aCat').checked; $$('[data-um]').forEach(i => A.cateter.umbrales[i.dataset.um] = num(i.value));
    A.medFin = { on: $('#aMed').checked, dias: num($('#aMedD').value) ?? 1 }; A.pendProx = { on: $('#aPend').checked, horas: num($('#aPendH').value) ?? 48 };
    A.estudios.on = $('#aEst').checked; A.screening.on = $('#aScr').checked; A.alejados = { on: $('#aLej').checked, dias: num($('#aLejD').value) ?? 7 }; A.cultivos.on = $('#aCul').checked;
    await Settings.save(S); toast('Configuración guardada'); startApp();
  };
  $('#bExp').onclick = () => openModal('Respaldo cifrado', `<div class="grid"><div class="fld w3"><label>Contraseña del respaldo (mín. 8)</label><input type="password" id="bp1" autocomplete="new-password"></div><div class="fld w3"><label>Repetir</label><input type="password" id="bp2" autocomplete="new-password"></div></div>`, {
    saveLabel: 'Descargar', onSave: async (m) => {
      const p1 = $('#bp1', m).value; if (p1.length < 8) throw new Error('Mínimo 8 caracteres'); if (p1 !== $('#bp2', m).value) throw new Error('No coinciden');
      const dump = await DB.dump(); const enc = await encryptJSON(dump, p1);
      downloadText(`PaseUCIN_respaldo_${todayStr()}.pucin`, enc);
      const s = Settings.get(); s.lastBackup = new Date().toISOString(); await Settings.save(s, false);
      await logAudit('sistema', '-', 'respaldo descargado', [], null); toast('Respaldo descargado');
    }
  });
  const bi = $('#bInit'); if (bi) bi.onclick = () => openModal('Pasar nombres a iniciales', `<p class="small">Primero se descarga un <b>respaldo cifrado</b> con los datos actuales (nombres completos incluidos). Elegí una contraseña para ese respaldo y guardala.</p>
      <div class="grid"><div class="fld w3"><label>Contraseña del respaldo (mín. 8)</label><input type="password" id="ip1" autocomplete="new-password"></div><div class="fld w3"><label>Repetir</label><input type="password" id="ip2" autocomplete="new-password"></div></div>
      <p class="small">Después se convierten a iniciales todos los nombres guardados en la nube. <b>No se puede deshacer.</b></p>`, {
    saveLabel: 'Descargar respaldo y convertir', onSave: async (m) => {
      const p1 = $('#ip1', m).value; if (p1.length < 8) throw new Error('Mínimo 8 caracteres'); if (p1 !== $('#ip2', m).value) throw new Error('Las contraseñas no coinciden');
      const dump = await DB.dump(); downloadText(`PaseUCIN_respaldo_antes_de_iniciales_${todayStr()}.pucin`, await encryptJSON(dump, p1));
      if (!await confirmBox('El respaldo se descargó. ¿Convertir ahora todos los nombres a iniciales? No se puede deshacer.')) return;
      const st = Settings.get(); st.iniciales = true; await Settings.save(st);
      let n = 0;
      for (const store of Object.keys(NAME_KEYS)) for (const r of await DB.all(store)) { const before = JSON.stringify(NAME_KEYS[store].map(k => r[k])); applyInitials(store, r); if (JSON.stringify(NAME_KEYS[store].map(k => r[k])) !== before) { await DB.put(store, r, { audit: false }); n++; } }
      let a = 0;
      for (const r of await DB.all('audit')) { if (!NAME_KEYS[r.entity] || !Array.isArray(r.changes)) continue; const c2 = scrubChanges(r.entity, r.changes); if (JSON.stringify(c2) !== JSON.stringify(r.changes)) { r.changes = c2; await DB.put('audit', r, { audit: false }); a++; } }
      await logAudit('sistema', '-', 'nombres convertidos a iniciales', [{ campo: 'registros', antes: '', despues: String(n) }], null);
      toast(`Listo: ${n} registros y ${a} entradas de auditoría pasadas a iniciales`); route();
    }
  });
  const imp = $('#bImp'); if (imp) imp.onchange = async () => {
    const f = imp.files[0]; if (!f) return; const text = await f.text();
    openModal('Restaurar respaldo', `<p class="small"><b>Atención:</b> se reemplazarán TODOS los datos del pase compartido (para todos los colegas) por los del respaldo.</p><div class="grid"><div class="fld w3"><label>Contraseña del respaldo</label><input type="password" id="rp"></div></div>`, {
      saveLabel: 'Restaurar', onSave: async (m) => { const dump = await decryptJSON(text, $('#rp', m).value); await DB.restore(dump); await Settings.load(); toast('Respaldo restaurado y subido al pase compartido'); location.hash = '#/panel'; }
    });
    imp.value = '';
  };
  const impF = $('#impFile'); if (impF) impF.onchange = async () => {
    const f = impF.files[0]; if (!f) return;
    try {
      let obj; try { obj = JSON.parse((await f.text()).replace(/^\uFEFF/, '').trim()); } catch (e) { throw new Error('No se pudo leer el archivo (¿es el .json de importación?)'); }
      if (!obj || obj.app !== 'paseUCIN-import' || !obj.data) throw new Error('El archivo no es una importación de Pase UCIN');
      const stores = ['patients', 'dailies', 'accesses', 'meds', 'labs', 'cultures', 'studies', 'pendings', 'obstetric', 'perinatal'];
      const total = stores.reduce((a, s) => a + (obj.data[s] || []).length, 0);
      if (!await confirmBox(`Se importarán/actualizarán ${(obj.data.patients || []).length} pacientes, ${(obj.data.obstetric || []).length} obstétricas y ${(obj.data.perinatal || []).length} de perinatología (${total} registros). ¿Continuar?`)) return;
      // Fusiona con lo existente: los campos que trae el archivo se actualizan y lo que cargó el equipo en la app se conserva
      const deep = (a, b) => { const o = Object.assign({}, a); Object.entries(b).forEach(([k, v]) => { if (v === null || v === undefined || v === '') return; o[k] = (v && typeof v === 'object' && !Array.isArray(v) && a && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) ? deep(a[k], v) : v; }); return o; };
      // Si el paciente ya existe en la app con la misma HC (cargado a mano), se usa ese y no se crea otro
      const existing = await DB.all('patients'), remap = {};
      for (const pt of (obj.data.patients || [])) { if (await DB.get('patients', pt.id)) continue; const same = pt.hc && existing.find(e => String(e.hc || '').replace(/\D/g, '') === String(pt.hc).replace(/\D/g, '') && e.estado !== 'Egresado'); if (same) remap[pt.id] = same.id; }
      if (Object.keys(remap).length) for (const s of stores) for (const r of (obj.data[s] || [])) { if (remap[r.id] && s === 'patients') r.id = remap[r.id]; if (remap[r.patientId]) { r.patientId = remap[r.patientId]; if (s === 'dailies') r.id = r.patientId + '_' + r.date; } }
      for (const s of stores) for (const r0 of (obj.data[s] || [])) { const { _upd, _replace, ...r } = r0; const cur = await DB.get(s, r.id); if (!cur && _upd) continue; const m = cur ? deep(cur, r) : r; (_replace || []).forEach(k => { if (k in r) m[k] = r[k]; }); await DB.put(s, m); }  // _upd: solo actualiza si el registro existe · _replace: campos que se reemplazan enteros (p. ej. el respiratorio cuando cambió el soporte)
      if (obj.unitNote) await setUnitNote(obj.unitNote.date, obj.unitNote.texto);
      toast(`Importación completa: ${total} registros`); location.hash = '#/pase';
    } catch (err) { toast(err.message, 'err'); }
    impF.value = '';
  };
  $$('[data-role]').forEach(sel => sel.onchange = async () => {
    const u = users.find(x => x.uid === sel.dataset.role);
    if (!await confirmBox(`¿Cambiar el rol de ${u.name || u.email} a "${ROLES[sel.value]}"?`)) { sel.value = u.role; return; }
    try { await Cloud.updateMember(u.uid, { role: sel.value }); u.role = sel.value; await logAudit('usuarios', u.uid, 'cambio de rol', [{ campo: u.email, antes: '', despues: ROLES[sel.value] }], null); toast('Rol actualizado'); }
    catch (e) { toast(e.message, 'err'); sel.value = u.role; }
  });
  $('#myPass').onclick = async () => {
    if (!await confirmBox(`Te vamos a enviar un correo a ${Auth.user.username} para elegir una contraseña nueva. ¿Continuar?`)) return;
    try { await Cloud.resetPassword(Auth.user.username); toast('Correo enviado'); } catch (e) { toast(e.message, 'err'); }
  };
}

/* ============================== DEMO ============================== */
async function loadDemo() {
  const r = App.ref, d = (n) => addDays(r, n);
  const mk = async (s, o) => DB.put(s, o);
  const P = [];
  P[0] = await mk('patients', { cama: '1', sector: 'UCIN A', complejidad: 'Crítico', apellido: 'DEMO', nombre: 'RN Uno', hc: 'D-0001', his: 'H-0001', madreNombre: 'Madre DEMO', madreEdad: 29, formulaObst: 'G1 P0 C1 A0', apgar: '5/8', sgb: 'Negativo', serologias: 'VDRL, HIV, HBV neg', pcd: 'Negativa', hvb: d(-12), ppn1: d(-9), ppn1Nro: '000001', notaDestacada: 'Control de glucemia c/6 h todo el fin de semana', fnac: d(-12), hnac: '03:40', sexo: 'Masculino', egNacSem: 26, egNacDias: 4, pesoNac: 820, grupoRN: '0+', grupoMat: '0+', fechaIngreso: d(-12), estado: 'Internado', antPerinatales: 'Cesárea por preeclampsia grave. Maduración pulmonar completa.', reanimacion: 'VPP → TET N°2.5 F 7', antMaternos: 'Primigesta, 29 años, preeclampsia.', dxPrincipales: 'RNPT/PAEG\nSDR (surfactante x1)\nSepsis tardía en estudio', dxSecundarios: 'Hiperbilirrubinemia del prematuro\nAnemia del prematuro', scores: 'SNAPPE-II 42 (ingreso)' });
  P[1] = await mk('patients', { cama: '2', sector: 'UCIN A', complejidad: 'Alta', apellido: 'DEMO', nombre: 'RN Dos', hc: 'D-0002', fnac: d(-25), sexo: 'Femenino', egNacSem: 30, egNacDias: 1, pesoNac: 1350, grupoRN: 'A+', grupoMat: 'A+', fechaIngreso: d(-25), estado: 'Internado', dxPrincipales: 'RNPT 30.1 sem. DBP en evolución.', altaPrevista: null });
  P[2] = await mk('patients', { cama: '3', sector: 'UCIN B', complejidad: 'Intermedia', apellido: 'DEMO', nombre: 'RN Tres', hc: 'D-0003', fnac: d(-1), hnac: '22:10', sexo: 'Masculino', egNacSem: 39, egNacDias: 2, pesoNac: 3400, fechaIngreso: d(-1), estado: 'Internado', dxPrincipales: 'RNT. Encefalopatía hipóxico-isquémica moderada. Hipotermia terapéutica.' });
  P[3] = await mk('patients', { cama: '4', sector: 'UCIN B', complejidad: 'Baja', apellido: 'DEMO', nombre: 'RN Cuatro', hc: 'D-0004', fnac: d(-40), sexo: 'Femenino', egNacSem: 32, egNacDias: 0, pesoNac: 1600, fechaIngreso: d(-40), estado: 'Internado', dxPrincipales: 'RNPT 32 sem. En recuperación nutricional.', altaPrevista: d(3) });

  const daily = async (p, date, o) => DB.put('dailies', Object.assign({ id: `${p.id}_${date}`, patientId: p.id, date }, o));
  await daily(P[0], d(-1), { peso: 860, ingresos: 128, egresos: 95, diuresisMl: 70, diuresisHoras: 24, resp: { soporte: 'VAFO', map: 12, amp: 22, hz: 12, fio2: 40, satObj: '90-95', ultMod: d(-1) }, nut: { tipoAlim: ['NPT', 'Leche humana'], volEnteral: 20, volParenteral: 120, dextrosa: 10, volGlucosado: 110, prot: 3.5, lip: 3, kcal: 95 } });
  await daily(P[0], r, { peso: 875, ingresos: 135, egresos: 110, diuresisMl: 82, diuresisHoras: 24, catarsis: 3, resp: { soporte: 'VAFO', map: 11, dco2: 40, amp: 20, hz: 12, fio2: 35, satObj: '90-95', ultMod: r, evolucion: 'Descenso progresivo de FiO2.', plan: 'Bajar MAP según oxigenación. Rx control.' }, nut: { tipoAlim: ['NPT', 'Leche humana'], modoEnteral: 'SOG', leche: 'LH', volToma: 3, nTomas: 8, planParenteral: 'NPT', volEnteral: 30, volParenteral: 115, dextrosa: 10, volGlucosado: 105, prot: 3.5, lip: 3, kcal: 98, na: 3, k: 2, ca: 80, p: 50, tolerancia: 'Buena', deposiciones: 'Meconiales' }, guardia: 'Control de glucemia a las 22 h. Ver resultado de hemocultivo.' });
  await daily(P[1], r, { peso: 1610, ingresos: 260, egresos: 190, diuresisMl: 160, diuresisHoras: 24, resp: { soporte: 'CPAP', peep: 6, fio2: 28, interfaz: 'Prongs', satObj: '90-95', ultMod: d(-4) }, nut: { tipoAlim: ['Leche humana fortificada'], volEnteral: 160, volParenteral: 0, kcal: 125, prot: 3.8, fortificacion: 'Fortificador LH 1 sobre/25 ml' } });
  await daily(P[2], r, { peso: 3380, ingresos: 190, egresos: 140, diuresisMl: 110, diuresisHoras: 24, resp: { soporte: 'Aire ambiente' }, nut: { tipoAlim: ['Ayuno', 'NPT'], volEnteral: 0, volParenteral: 50, dextrosa: 10, volGlucosado: 50 } });
  await daily(P[3], d(-1), { peso: 2050, resp: { soporte: 'Aire ambiente' }, nut: { tipoAlim: ['Leche humana'], volEnteral: 170, volParenteral: 0 } });

  await mk('accesses', { patientId: P[0].id, categoria: 'Vascular', tipo: 'CUV', ubicacion: 'Punta T9', fechaColocacion: d(-8), estado: 'Funcionante', fechaRetiro: d(1) });
  await mk('accesses', { patientId: P[0].id, categoria: 'Dispositivo', tipo: 'TET', ubicacion: 'N° 2.5, fijado a 7 cm', fechaColocacion: d(-12), estado: 'Funcionante' });
  await mk('accesses', { patientId: P[1].id, categoria: 'Vascular', tipo: 'PICC', ubicacion: 'MSD', fechaColocacion: d(-15), estado: 'Funcionante' });
  await mk('accesses', { patientId: P[2].id, categoria: 'Vascular', tipo: 'CUA', fechaColocacion: d(-1), estado: 'Funcionante' });

  await mk('meds', { patientId: P[0].id, categoria: 'Antibióticos', nombre: 'Vancomicina', dosis: '15', unidad: 'mg/kg/dosis', via: 'EV', intervalo: '12 h', inicio: d(-2), duracion: 7, estado: 'Activo' });
  await mk('meds', { patientId: P[0].id, categoria: 'Antibióticos', nombre: 'Amikacina', dosis: '15', unidad: 'mg/kg/dosis', via: 'EV', intervalo: '36 h', inicio: d(-6), duracion: 7, estado: 'Activo' });
  await mk('meds', { patientId: P[0].id, categoria: 'Cafeína', nombre: 'Citrato de cafeína', dosis: '5', unidad: 'mg/kg/día', via: 'EV', intervalo: '24 h', inicio: d(-12), estado: 'Activo' });
  await mk('meds', { patientId: P[1].id, categoria: 'Diuréticos', nombre: 'Furosemida', dosis: '1', unidad: 'mg/kg/dosis', via: 'VO / SOG', intervalo: '24 h', inicio: d(-3), duracion: 5, estado: 'Activo' });
  await mk('meds', { patientId: P[2].id, categoria: 'Sedoanalgesia', nombre: 'Fentanilo', dosis: '1', unidad: 'mcg/kg/h', via: 'EV', intervalo: 'continua', inicio: d(-1), estado: 'Activo' });

  await mk('labs', { patientId: P[0].id, tipo: 'lab', dt: d(-1) + 'T06:00', v: { hb: 11.2, hto: 34, gb: 18500, neut: 68, plaq: 98000, pcr: 24, na: 136, k: 4.8, bt: 7.9, bd: 0.5 } });
  await mk('labs', { patientId: P[0].id, tipo: 'lab', dt: r + 'T06:00', v: { hb: 10.6, hto: 32, plaq: 110000, pcr: 15, glu: 92, crea: 0.8 } });
  await mk('labs', { patientId: P[0].id, tipo: 'gas', muestra: 'Arterial', dt: r + 'T05:30', v: { ph: 7.32, pco2: 48, po2: 55, hco3: 24, eb: -2, sat: 92, lact: 1.8 } });
  await mk('labs', { patientId: P[2].id, tipo: 'gas', muestra: 'Arterial', dt: r + 'T07:00', v: { ph: 7.38, pco2: 40, po2: 70, hco3: 23, eb: -3, lact: 2.5 } });

  await mk('cultures', { patientId: P[0].id, tipo: 'Hemocultivo', material: 'Periférico x2', fecha: d(-2), estado: 'Pendiente' });
  await mk('cultures', { patientId: P[1].id, tipo: 'Urocultivo', fecha: d(-5), estado: 'Negativo' });
  await mk('studies', { patientId: P[0].id, tipo: 'Ecografía cerebral', fecha: d(-5), resultado: 'HIV grado I bilateral.' });
  await mk('studies', { patientId: P[0].id, tipo: 'Ecocardiograma', fecha: d(-10), resultado: 'DAP 1.8 mm, sin repercusión.' });
  await mk('studies', { patientId: P[2].id, tipo: 'EEG / aEEG', fecha: d(0), resultado: 'Trazado continuo de bajo voltaje.' });

  await mk('pendings', { patientId: P[0].id, tipo: 'proximo', categoria: 'Estudio', descripcion: 'Rx de tórax control', fecha: r, prioridad: 'Alta', estado: 'Pendiente' });
  await mk('pendings', { patientId: P[0].id, tipo: 'proximo', categoria: 'Laboratorio', descripcion: 'Vancocinemia valle', fecha: d(1), prioridad: 'Media', estado: 'Pendiente' });
  await mk('pendings', { patientId: P[0].id, tipo: 'alejado', categoria: 'Fondo de ojo (ROP)', descripcion: 'Primer FO', fecha: d(16), prioridad: 'Media', estado: 'Pendiente' });
  await mk('pendings', { patientId: P[0].id, tipo: 'alejado', categoria: 'Screening neonatal (pesquisa metabólica)', descripcion: 'Segunda muestra de pesquisa', prioridad: 'Media', estado: 'Pendiente' });
  await mk('pendings', { patientId: P[3].id, tipo: 'alejado', categoria: 'Vacunación', descripcion: 'Vacunas de los 2 meses', fecha: d(5), prioridad: 'Baja', estado: 'Pendiente' });
  await mk('pendings', { patientId: P[2].id, tipo: 'proximo', categoria: 'Interconsulta', descripcion: 'Neurología infantil', prioridad: 'Media', estado: 'Pendiente' });

  await mk('obstetric', { riesgo: 'Alto riesgo', cama: 'ARO 3', estado: 'Internada', nombre: 'DEMO Paciente obstétrica', edad: 34, formulaObst: 'G2 P1', ecografias: 'Eco: PFE 1300 g (pc 9). Doppler UT > pc95.', laboratorios: 'Hto 33 / Hb 11.7 / GB 18400 / Plaq 260000', otros: 'HTA crónica', egSem: 31, egDias: 2, egFecha: r, grupo: '0−', fechaIngreso: d(-3), motivo: 'Preeclampsia con criterios de gravedad.', antObst: 'G2 P1', tratamientos: 'Sulfato de magnesio. Maduración pulmonar completa.', conducta: 'Expectante con controles estrictos.', planNacimiento: 'Cesárea si deterioro materno o fetal.', pendientes: 'Doppler fetal mañana.' });
  await mk('perinatal', { nombre: 'DEMO Madre perinatología', edad: 30, formulaObst: 'G2P1', estado: 'En seguimiento', patologia: 'Gemelar MCBA / cardiopatía fetal (Feto A)', fpp: addDays(r, 84), proxControl: addDays(r, 7), proxControlNota: 'Eco + sala', estudios: 'Eco fetal: crecimiento acorde x2.\nEcocardio fetal: pendiente confirmación Feto A.', triage: 'Negativo', egSem: 28, egDias: 0, egFecha: r, patMaterna: 'Sin patología relevante.', planNacimiento: 'Nacimiento en centro con cirugía cardiovascular.', fetos: [
    { etiqueta: 'Feto A', patologia: 'Cardiopatía congénita compleja (sospecha)', ecoFetal: 'Pendiente confirmación', relevancia: 'Requiere evaluación cardiológica al nacer.' },
    { etiqueta: 'Feto B', patologia: 'Sin patología detectada', ecografias: 'Crecimiento acorde.' }] });
}

boot();
