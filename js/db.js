/* =========================================================================
   Pase UCIN — capa de datos (IndexedDB), usuarios, auditoría y respaldo
   Los datos se guardan SOLO en este navegador/dispositivo.
   ========================================================================= */
'use strict';

const DB_NAME = 'paseUCIN';
const DB_VER = 1;
const PATIENT_STORES = ['dailies', 'accesses', 'meds', 'labs', 'cultures', 'studies', 'pendings'];
const STORES = ['patients', ...PATIENT_STORES, 'obstetric', 'perinatal', 'audit', 'users', 'settings'];
const META_KEYS = ['updatedAt', 'updatedBy', 'createdAt', 'createdBy'];

let _db = null;

function uid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

function openDB() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      STORES.forEach(s => {
        if (!db.objectStoreNames.contains(s)) {
          const os = db.createObjectStore(s, { keyPath: 'id' });
          if (PATIENT_STORES.includes(s)) os.createIndex('patientId', 'patientId');
          if (s === 'audit') os.createIndex('ts', 'ts');
        }
      });
    };
    r.onsuccess = () => { _db = r.result; resolve(_db); };
    r.onerror = () => reject(r.error);
  });
}

function store(name, mode = 'readonly') { return _db.transaction(name, mode).objectStore(name); }
function p(req) { return new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); }); }

function shortVal(v) {
  if (v === null || v === undefined || v === '') return '∅';
  if (typeof v === 'string' && v.startsWith('data:image')) return '[imagen]';
  if (typeof v === 'object') {
    const s = JSON.stringify(v, (k, x) => (typeof x === 'string' && x.startsWith('data:image')) ? '[imagen]' : x);
    return s.length > 300 ? s.slice(0, 300) + '…' : s;
  }
  const s = String(v);
  return s.length > 300 ? s.slice(0, 300) + '…' : s;
}

function diffObjects(prev, next) {
  const out = [];
  const keys = new Set([...Object.keys(prev || {}), ...Object.keys(next || {})]);
  keys.forEach(k => {
    if (META_KEYS.includes(k) || k === 'id') return;
    const a = prev ? prev[k] : undefined, b = next ? next[k] : undefined;
    if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) out.push({ campo: k, antes: shortVal(a), despues: shortVal(b) });
  });
  return out;
}

async function logAudit(entity, entityId, action, changes, patientId) {
  const rec = {
    id: uid(), ts: new Date().toISOString(),
    user: Auth.user ? Auth.user.username : '(sistema)',
    userName: Auth.user ? Auth.user.name : '',
    entity, entityId, action, patientId: patientId || null, changes
  };
  await p(store('audit', 'readwrite').put(rec));
}

const DB = {
  all: (s) => p(store(s).getAll()),
  get: (s, id) => p(store(s).get(id)),
  byPatient: (s, pid) => p(store(s).index('patientId').getAll(pid)),

  async put(s, obj, opts = {}) {
    const prev = obj.id ? await DB.get(s, obj.id) : null;
    if (!obj.id) obj.id = uid();
    const now = new Date().toISOString();
    const user = Auth.user ? Auth.user.username : '(sistema)';
    obj.updatedAt = now; obj.updatedBy = user;
    if (!prev) { obj.createdAt = now; obj.createdBy = user; }
    else { obj.createdAt = prev.createdAt; obj.createdBy = prev.createdBy; }
    const changes = diffObjects(prev, obj);
    await p(store(s, 'readwrite').put(obj));
    if (opts.audit !== false && s !== 'audit' && (changes.length || !prev)) {
      await logAudit(s, obj.id, prev ? 'modificación' : 'alta', changes,
        obj.patientId || (s === 'patients' ? obj.id : null));
    }
    return obj;
  },

  async del(s, id) {
    const prev = await DB.get(s, id);
    await p(store(s, 'readwrite').delete(id));
    if (s !== 'audit') await logAudit(s, id, 'eliminación', diffObjects(prev, null), prev && (prev.patientId || (s === 'patients' ? id : null)));
  },

  async dump() {
    const out = { app: 'paseUCIN', version: DB_VER, exportedAt: new Date().toISOString(), data: {} };
    for (const s of STORES) out.data[s] = await DB.all(s);
    return out;
  },

  async restore(dump) {
    if (!dump || dump.app !== 'paseUCIN' || !dump.data) throw new Error('Archivo de respaldo no válido');
    const t = _db.transaction(STORES, 'readwrite');
    STORES.forEach(s => t.objectStore(s).clear());
    STORES.forEach(s => (dump.data[s] || []).forEach(r => t.objectStore(s).put(r)));
    await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); });
    await logAudit('sistema', '-', 'restauración de respaldo', [{ campo: 'archivo', antes: '', despues: dump.exportedAt }], null);
  },

  async wipeClinical() {
    const keep = ['users', 'settings', 'audit'];
    const t = _db.transaction(STORES, 'readwrite');
    STORES.filter(s => !keep.includes(s)).forEach(s => t.objectStore(s).clear());
    await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); });
    await logAudit('sistema', '-', 'borrado de datos clínicos', [], null);
  }
};

/* ---------------------------- Configuración ---------------------------- */
const DEFAULT_SETTINGS = {
  id: 'settings',
  unitName: 'UCIN',
  dayOneBased: true,            // día de inicio = día 1 (internación, tratamiento, catéter)
  autoLockMin: 15,
  cultureWindowDays: 10,
  pdfPage: 'legal',
  lastBackup: null,
  alerts: {
    cateter: { on: true, umbrales: { 'CUA': 5, 'CUV': 7, 'PICC': 21, 'CVC percutáneo': 21, 'CVC quirúrgico': 30, 'Vía periférica': 3, 'Línea arterial periférica': 7 } },
    medFin: { on: true, dias: 1 },
    pendProx: { on: true, horas: 48 },
    screening: { on: true },
    cultivos: { on: true },
    estudios: { on: true },
    alejados: { on: true, dias: 7 }
  }
};

const Settings = {
  cur: structuredClone(DEFAULT_SETTINGS),
  async load() {
    const s = await DB.get('settings', 'settings');
    this.cur = deepMerge(structuredClone(DEFAULT_SETTINGS), s || {});
    return this.cur;
  },
  get() { return this.cur; },
  async save(s, audit = true) { this.cur = s; await DB.put('settings', s, { audit }); }
};

function deepMerge(base, over) {
  Object.keys(over || {}).forEach(k => {
    if (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && base[k] && typeof base[k] === 'object') base[k] = deepMerge(base[k], over[k]);
    else base[k] = over[k];
  });
  return base;
}

/* ------------------------------ Usuarios ------------------------------ */
const ROLES = { admin: 'Administrador', medico: 'Médico', consulta: 'Consulta (solo lectura)' };

function b64(buf) {
  const bytes = new Uint8Array(buf); let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }

async function hashSecret(secret, saltB64) {
  const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, key, 256);
  return { hash: b64(bits), salt: b64(salt) };
}

const Auth = {
  user: null,
  async hasUsers() { return (await DB.all('users')).length > 0; },
  async createUser({ username, name, role, secret }) {
    username = username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw new Error('Usuario: 3-30 caracteres (letras, números, . _ -)');
    if (!secret || secret.length < 6) throw new Error('La clave debe tener al menos 6 caracteres');
    const exists = (await DB.all('users')).some(u => u.username === username);
    if (exists) throw new Error('Ese usuario ya existe');
    const h = await hashSecret(secret);
    return DB.put('users', { id: 'u_' + username, username, name: name || username, role, hash: h.hash, salt: h.salt, active: true });
  },
  async setSecret(userId, secret) {
    if (!secret || secret.length < 6) throw new Error('La clave debe tener al menos 6 caracteres');
    const u = await DB.get('users', userId);
    const h = await hashSecret(secret);
    u.hash = h.hash; u.salt = h.salt;
    return DB.put('users', u);
  },
  async login(username, secret) {
    username = (username || '').trim().toLowerCase();
    const u = (await DB.all('users')).find(x => x.username === username && x.active !== false);
    if (!u) throw new Error('Usuario o clave incorrectos');
    const h = await hashSecret(secret, u.salt);
    if (h.hash !== u.hash) throw new Error('Usuario o clave incorrectos');
    this.user = { id: u.id, username: u.username, name: u.name, role: u.role };
    sessionStorage.setItem('paseUCIN.session', JSON.stringify({ ...this.user, at: Date.now() }));
    await logAudit('sesión', u.id, 'inicio de sesión', [], null);
    return this.user;
  },
  async restoreSession() {
    try {
      const s = JSON.parse(sessionStorage.getItem('paseUCIN.session') || 'null');
      if (!s) return null;
      const u = await DB.get('users', s.id);
      if (!u || u.active === false) return null;
      this.user = { id: u.id, username: u.username, name: u.name, role: u.role };
      return this.user;
    } catch (e) { return null; }
  },
  logout() { this.user = null; sessionStorage.removeItem('paseUCIN.session'); },
  can(what) {
    if (!this.user) return false;
    if (what === 'edit') return this.user.role === 'admin' || this.user.role === 'medico';
    if (what === 'admin') return this.user.role === 'admin';
    return true;
  }
};

/* ------------------------- Respaldo cifrado (AES) ------------------------- */
async function deriveAesKey(pass, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 200000, hash: 'SHA-256' }, key, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encryptJSON(obj, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(pass, salt);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  return JSON.stringify({ format: 'paseUCIN-aesgcm-v1', salt: b64(salt), iv: b64(iv), data: b64(ct) });
}
async function decryptJSON(text, pass) {
  const env = JSON.parse(text);
  if (env.format !== 'paseUCIN-aesgcm-v1') throw new Error('Formato de respaldo desconocido');
  const key = await deriveAesKey(pass, unb64(env.salt));
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, key, unb64(env.data));
    return JSON.parse(new TextDecoder().decode(pt));
  } catch (e) { throw new Error('Contraseña incorrecta o archivo dañado'); }
}
