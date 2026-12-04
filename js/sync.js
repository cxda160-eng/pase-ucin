/* =========================================================================
   Pase UCIN — sesión, clave de la unidad (cifrado de extremo a extremo)
   y sincronización con la nube.
   - Cada registro se cifra en el dispositivo (AES-GCM 256) con la clave de la
     unidad antes de subirlo; Firebase solo guarda texto ilegible.
   - La clave nunca sale del dispositivo: se deriva de la frase de la unidad
     (PBKDF2-SHA256) y se guarda aquí como clave no exportable.
   ========================================================================= */
'use strict';

const CHECK_TEXT = 'paseUCIN-clave-ok';

const UnitKey = {
  async derive(pass, saltB64) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: unb64(saltB64), iterations: 250000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  },
  async enc(key, text) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
    return { c: b64(ct), iv: b64(iv) };
  },
  async dec(key, o) {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, key, unb64(o.c));
    return new TextDecoder().decode(pt);
  },
  async newMeta(pass) {
    const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    const key = await this.derive(pass, salt);
    return { meta: { salt, check: await this.enc(key, CHECK_TEXT), v: 1 }, key };
  },
  async verify(pass, meta) {
    const key = await this.derive(pass, meta.salt);
    try { if (await this.dec(key, meta.check) === CHECK_TEXT) return key; } catch (e) { /* clave incorrecta */ }
    return null;
  },
  async load() { const r = await DB.get('local', 'unitKey'); return r ? r.key : null; },
  async save(key, salt) { await DB.rawPut('local', { id: 'unitKey', key, salt }); },
  async forget() { await DB.rawDel('local', 'unitKey'); }
};

/* ------------------------------ Sincronización ------------------------------ */
const Sync = {
  active: false, key: null, unsubs: [], firstLoad: {}, pendingUI: false, errors: 0,
  async start(key) {
    this.key = key; this.active = true; this.firstLoad = {};
    const all = SYNC_STORES.map(s => new Promise(resolve => {
      const un = Cloud.watch(s, async (changes) => { await this.apply(s, changes); if (!this.firstLoad[s]) { this.firstLoad[s] = true; resolve(); } else this.refreshUI(s); },
        (e) => { console.error(s, e); this.status('error', e.message); if (!this.firstLoad[s]) { this.firstLoad[s] = true; resolve(); } });
      this.unsubs.push(un);
    }));
    await Promise.race([Promise.all(all), new Promise(r => setTimeout(r, 15000))]);
    window.addEventListener('online', () => this.status('ok')); window.addEventListener('offline', () => this.status('offline'));
    this.status(navigator.onLine ? 'ok' : 'offline');
  },
  stop() { this.unsubs.forEach(u => { try { u(); } catch (e) { } }); this.unsubs = []; this.active = false; this.key = null; },
  async apply(s, changes) {
    for (const ch of changes) {
      if (ch.local) continue; // eco de una escritura propia
      try {
        if (ch.type === 'removed' || ch.data.del) { await DB.rawDel(s, ch.id); continue; }
        if (!ch.data.c) continue;
        const rec = JSON.parse(await UnitKey.dec(this.key, ch.data));
        await DB.rawPut(s, rec);
        if (s === 'settings' && rec.id === 'settings') await Settings.load();
      } catch (e) { this.errors++; console.warn('No se pudo descifrar', s, ch.id, e); this.status('error', 'Hay registros que no se pueden descifrar con esta clave de la unidad'); }
    }
  },
  push(s, rec) {
    if (!this.active || (s !== 'audit' && !Auth.can('edit'))) return;
    UnitKey.enc(this.key, JSON.stringify(rec)).then(enc => Cloud.put(s, rec.id, Object.assign(enc, { by: Auth.user ? Auth.user.id : null, del: false })))
      .catch(e => { console.error(e); toast('No se pudo sincronizar: ' + (e.message || e), 'err'); this.status('error', e.message); });
  },
  pushDelete(s, id) {
    if (!this.active) return;
    Cloud.put(s, id, { del: true, by: Auth.user ? Auth.user.id : null }).catch(e => toast('No se pudo sincronizar la eliminación: ' + e.message, 'err'));
  },
  async pushAll(stores = SYNC_STORES) {
    let n = 0;
    for (const s of stores) for (const r of await DB.all(s)) { this.push(s, r); n++; }
    return n;
  },
  refreshTimer: null,
  refreshUI() {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => {
      if (!Auth.user || !$('#view')) return;
      const busy = $('.modal-bg') || (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) && document.activeElement.closest('#view'));
      if (busy) { this.showUpdateBanner(); return; }
      route();
    }, 600);
  },
  showUpdateBanner() {
    if ($('#syncBanner')) return;
    const b = document.createElement('button'); b.id = 'syncBanner'; b.className = 'sync-banner';
    b.textContent = '↻ Hay cambios de otro colega · tocar para actualizar';
    b.onclick = () => { b.remove(); route(); };
    document.body.appendChild(b);
  },
  status(kind, msg) {
    const el = $('#syncState'); if (!el) return;
    el.className = 'sync-state ' + kind;
    el.textContent = { ok: '● En línea', offline: '● Sin conexión (se sincroniza al volver)', error: '● Error de sincronización' }[kind] || '';
    el.title = msg || '';
  }
};

/* --------------------------- Pantallas de acceso --------------------------- */
function authShell(inner) {
  document.body.className = 'login-mode';
  $('#app').innerHTML = `<div class="login"><div class="login-card">
    <div class="brand big"><span class="logo">PU</span><div><b>Pase UCIN</b><small>Pase médico compartido · Neonatología</small></div></div>${inner}</div></div>`;
}
function waitCloud() {
  return new Promise((res, rej) => {
    if (window.Cloud) return res();
    window.addEventListener('cloud-ready', res, { once: true });
    setTimeout(() => window.Cloud ? res() : rej(new Error('No se pudo conectar con el servidor. Revisá la conexión a internet y volvé a abrir la app.')), 20000);
  });
}

async function boot() {
  try { await openDB(); } catch (e) { document.body.innerHTML = `<p style="padding:2rem">No se pudo abrir el almacenamiento del navegador: ${h(e.message)}</p>`; return; }
  await Settings.load();
  authShell('<p class="muted">Conectando…</p>');
  try { await waitCloud(); } catch (e) { authShell(`<p class="err">${h(e.message)}</p>`); return; }
  let handled = false;
  Cloud.onAuth(async (u) => {
    if (u && !handled) { handled = true; await afterSignIn(u); }
    else if (!u) { handled = false; if (Auth.user) { Sync.stop(); Auth.user = null; } showLogin(); }
  });
}

function showLogin(mode = 'login', msg = '') {
  const reg = mode === 'register';
  authShell(`<h2>${reg ? 'Crear cuenta' : 'Ingresar'}</h2>
    <form id="lf">
      ${reg ? '<label>Nombre y apellido<input name="name" required autocomplete="name"></label>' : ''}
      <label>Correo electrónico<input name="u" type="email" autocomplete="username" required></label>
      <label>Contraseña${reg ? ' (mínimo 6 caracteres)' : ''}<input name="s" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" required></label>
      ${reg ? '<label>Repetir contraseña<input name="s2" type="password" autocomplete="new-password" required></label>' : ''}
      <button class="btn primary block">${reg ? 'Crear cuenta' : 'Entrar'}</button>
      <p class="err" id="lerr">${h(msg)}</p>
    </form>
    <div class="login-links">${reg ? '<a href="#" id="toLogin">Ya tengo cuenta: ingresar</a>' : '<a href="#" id="toReg">Crear cuenta nueva</a> · <a href="#" id="forgot">Olvidé mi contraseña</a>'}</div>
    <div class="notice">Cada colega usa su propia cuenta. Las cuentas nuevas quedan <b>pendientes</b> hasta que el administrador las aprueba. Los datos clínicos se guardan cifrados con la clave de la unidad.</div>`);
  const f = $('#lf');
  f.onsubmit = async (e) => {
    e.preventDefault(); $('#lerr').textContent = '';
    const btn = f.querySelector('button'); btn.disabled = true;
    try {
      if (reg) {
        if (f.s.value !== f.s2.value) throw new Error('Las contraseñas no coinciden');
        sessionStorage.setItem('paseUCIN.newName', f.name.value.trim());
        await Cloud.register(f.u.value, f.s.value, f.name.value.trim());
      } else await Cloud.login(f.u.value, f.s.value);
    } catch (err) { $('#lerr').textContent = err.message; btn.disabled = false; }
  };
  const a = $('#toReg'); if (a) a.onclick = (e) => { e.preventDefault(); showLogin('register'); };
  const b = $('#toLogin'); if (b) b.onclick = (e) => { e.preventDefault(); showLogin('login'); };
  const c = $('#forgot'); if (c) c.onclick = async (e) => {
    e.preventDefault(); const em = f.u.value.trim();
    if (!em) { $('#lerr').textContent = 'Escribí tu correo arriba y volvé a tocar "Olvidé mi contraseña"'; return; }
    try { await Cloud.resetPassword(em); $('#lerr').textContent = 'Te enviamos un correo para restablecer la contraseña.'; } catch (err) { $('#lerr').textContent = err.message; }
  };
}

async function afterSignIn(u) {
  authShell('<p class="muted">Verificando tu cuenta…</p>');
  try {
    let m = await Cloud.getMember(u.uid);
    const name = u.displayName || sessionStorage.getItem('paseUCIN.newName') || u.email;
    if (!m) {
      const boot = await Cloud.getMeta('bootstrap');
      if (!boot) return firstAdminSetup(u, name);
      await Cloud.createMember(u.uid, { email: u.email, name, role: 'pendiente' });
      m = { email: u.email, name, role: 'pendiente' };
    }
    if (!['admin', 'medico', 'consulta'].includes(m.role)) return pendingScreen(u, m);
    Auth.user = { id: u.uid, username: u.email, name: m.name || name, role: m.role };
    await ensureUnitKey();
  } catch (e) { authShell(`<p class="err">${h(e.message)}</p><button class="btn block" onclick="Cloud.logout()">Volver a ingresar</button>`); }
}

function pendingScreen(u, m) {
  authShell(`<h2>${m.role === 'inactivo' ? 'Cuenta desactivada' : 'Cuenta pendiente de aprobación'}</h2>
    <p>Hola ${h(m.name || u.email)}. ${m.role === 'inactivo' ? 'El administrador desactivó tu acceso.' : 'Tu cuenta se creó correctamente. El administrador del pase tiene que aprobarla y asignarte un rol.'}</p>
    <div class="form-actions"><button class="btn primary" id="again">Ya me aprobaron: actualizar</button><button class="btn" onclick="Cloud.logout()">Salir</button></div>`);
  $('#again').onclick = () => afterSignIn(u);
}

function firstAdminSetup(u, name) {
  authShell(`<h2>Configuración inicial del pase</h2>
    <p class="small">Sos la primera persona en entrar: tu cuenta (${h(u.email)}) será la de <b>administrador</b>. Ahora elegí la <b>clave de la unidad</b>: con ella se cifran todos los datos clínicos en el dispositivo antes de subirlos. Cada médico la carga una vez en cada dispositivo.</p>
    <div class="notice"><b>Importante:</b> si se pierde la clave de la unidad, los datos no se pueden recuperar (ni siquiera Google ni el administrador pueden leerlos). Guardala en un lugar seguro y compartila solo en persona con el equipo.</div>
    <form id="kf">
      <label>Tu nombre<input name="name" value="${h(name)}" required></label>
      <label>Clave de la unidad (mínimo 10 caracteres; puede ser una frase)<input name="k1" type="password" autocomplete="off" required></label>
      <label>Repetir clave de la unidad<input name="k2" type="password" autocomplete="off" required></label>
      <button class="btn primary block">Crear el pase compartido</button><p class="err" id="kerr"></p>
    </form><button class="btn block" onclick="Cloud.logout()">Cancelar</button>`);
  $('#kf').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; $('#kerr').textContent = '';
    try {
      if (f.k1.value.length < 10) throw new Error('La clave de la unidad debe tener al menos 10 caracteres');
      if (f.k1.value !== f.k2.value) throw new Error('Las claves no coinciden');
      f.querySelector('button').disabled = true;
      const { meta, key } = await UnitKey.newMeta(f.k1.value);
      await Cloud.bootstrap(u.uid, { email: u.email, name: f.name.value.trim() }, meta);
      await UnitKey.save(key, meta.salt);
      Auth.user = { id: u.uid, username: u.email, name: f.name.value.trim(), role: 'admin' };
      await enterApp(key, true);
    } catch (err) { $('#kerr').textContent = err.message; f.querySelector('button').disabled = false; }
  };
}

async function ensureUnitKey() {
  const meta = await Cloud.getMeta('crypto');
  if (!meta) throw new Error('El pase todavía no fue configurado por el administrador.');
  const saved = await DB.get('local', 'unitKey');
  if (saved && saved.salt === meta.salt) return enterApp(saved.key, false);
  if (saved) await UnitKey.forget(); // la clave de la unidad cambió
  authShell(`<h2>Clave de la unidad</h2><p class="small">Ingresá la clave de la unidad que te dio el administrador. Se pide una sola vez en este dispositivo.</p>
    <form id="kf"><label>Clave de la unidad<input name="k" type="password" autocomplete="off" required></label>
    <button class="btn primary block">Continuar</button><p class="err" id="kerr"></p></form><button class="btn block" onclick="Cloud.logout()">Salir</button>`);
  $('#kf').onsubmit = async (e) => {
    e.preventDefault(); const btn = e.target.querySelector('button'); btn.disabled = true; $('#kerr').textContent = 'Verificando…';
    const key = await UnitKey.verify(e.target.k.value, meta);
    if (!key) { $('#kerr').textContent = 'Clave de la unidad incorrecta'; btn.disabled = false; return; }
    await UnitKey.save(key, meta.salt); await enterApp(key, false);
  };
}

async function enterApp(key, justCreated) {
  authShell('<p class="muted">Descargando el pase…</p>');
  const migrated = await DB.get('local', 'migrated');
  const local = (await DB.all('patients')).length + (await DB.all('obstetric')).length + (await DB.all('perinatal')).length;
  let upload = false;
  if (!migrated && local > 0 && Auth.can('edit')) {
    upload = await confirmBox(`Este dispositivo tiene ${local} pacientes guardados antes de la sincronización.\n\n¿Subirlos al pase compartido?\n\nAceptar = subirlos · Cancelar = descartarlos de este dispositivo (elegí Cancelar si ya los subiste desde otro dispositivo).`);
  }
  if (!upload) await DB.clearLocal();
  await DB.rawPut('local', { id: 'migrated', at: new Date().toISOString() });
  await Sync.start(key);
  if (upload) { const n = await Sync.pushAll(); toast(`Subiendo ${n} registros al pase compartido…`); }
  await Settings.load();
  lastActivity = Date.now();
  startApp();
  if (justCreated) toast('Pase compartido creado. Aprobá a tus colegas en Configuración → Usuarios');
}

/* Cerrar sesión: borra los datos y la clave de ESTE dispositivo (quedan en la nube) */
async function fullLogout() {
  if (!await confirmBox('¿Cerrar sesión?\nSe borran de este dispositivo los datos y la clave de la unidad (siguen guardados en la nube). Para volver a entrar vas a necesitar tu contraseña y la clave de la unidad.')) return;
  Sync.stop(); await DB.clearLocal(); await UnitKey.forget(); await DB.rawDel('local', 'migrated');
  Auth.user = null; location.hash = ''; await Cloud.logout();
}

/* Bloqueo por inactividad: pide la contraseña, sin borrar nada */
function lockScreen() {
  if (!Auth.user || $('#lockScreen')) return;
  $$('.modal-bg').forEach(m => m.remove());
  const d = document.createElement('div'); d.id = 'lockScreen'; d.className = 'login lock';
  d.innerHTML = `<div class="login-card"><div class="brand big"><span class="logo">PU</span><div><b>Pase bloqueado</b><small>${h(Auth.user.username)}</small></div></div>
    <form id="ulf"><label>Contraseña<input name="s" type="password" autocomplete="current-password" required></label><button class="btn primary block">Desbloquear</button><p class="err" id="ulerr"></p></form>
    <button class="btn block" id="ulOut">Cerrar sesión</button></div>`;
  document.body.appendChild(d);
  $('#ulf').onsubmit = async (e) => {
    e.preventDefault();
    try { await Cloud.login(Auth.user.username, e.target.s.value); d.remove(); lastActivity = Date.now(); }
    catch (err) { $('#ulerr').textContent = err.message; }
  };
  $('#ulOut').onclick = () => { d.remove(); fullLogout(); };
}
