/* =========================================================================
   Pase UCIN — capa de datos (IndexedDB), usuarios, auditoría y respaldo
   Los datos se guardan SOLO en este navegador/dispositivo.
   ========================================================================= */
'use strict';

const DB_NAME = 'paseUCIN';
const DB_VER = 2;
const PATIENT_STORES = ['dailies', 'accesses', 'meds', 'labs', 'cultures', 'studies', 'pendings'];
const STORES = ['patients', ...PATIENT_STORES, 'obstetric', 'perinatal', 'audit', 'users', 'settings', 'local'];
/* Stores que se sincronizan (cifrados) con la nube */
const SYNC_STORES = ['patients', ...PATIENT_STORES, 'obstetric', 'perinatal', 'audit', 'settings'];
const CLINICAL_STORES = ['patients', ...PATIENT_STORES, 'obstetric', 'perinatal', 'audit', 'settings'];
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

/* ---- Privacidad: nombres guardados solo como iniciales ---- */
const NAME_KEYS = { patients: ['apellido', 'nombre', 'madreNombre'], obstetric: ['nombre'], perinatal: ['nombre'] };
function toInitials(v) {
  if (v === null || v === undefined || v === '') return v;
  const t = String(v).trim(); if (!t) return v;
  const words = t.split(/[\s,]+/).filter(Boolean);
  if (words.every(w => /^[A-Za-zÁÉÍÓÚÑÜáéíóúñü]\.$/.test(w))) return t;        // ya son iniciales
  return words.filter(w => /[A-Za-zÁÉÍÓÚÑÜáéíóúñü]/.test(w)).map(w => w.match(/[A-Za-zÁÉÍÓÚÑÜáéíóúñü]/)[0].toUpperCase() + '.').join(' ');
}
function initialsOn() { try { return typeof Settings !== 'undefined' && !!Settings.get().iniciales; } catch (e) { return false; } }
function applyInitials(s, obj) { (NAME_KEYS[s] || []).forEach(k => { if (obj && obj[k]) obj[k] = toInitials(obj[k]); }); return obj; }
function scrubChanges(entity, changes) {
  if (!initialsOn() || !NAME_KEYS[entity] || !Array.isArray(changes)) return changes;
  return changes.map(c => NAME_KEYS[entity].includes(c.campo) ? Object.assign({}, c, { antes: toInitials(c.antes), despues: toInitials(c.despues) }) : c);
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
    entity, entityId, action, patientId: patientId || null, changes: scrubChanges(entity, changes)
  };
  await p(store('audit', 'readwrite').put(rec));
  if (typeof Sync !== 'undefined' && Sync.active) Sync.push('audit', rec);
}

const DB = {
  all: (s) => p(store(s).getAll()),
  get: (s, id) => p(store(s).get(id)),
  byPatient: (s, pid) => p(store(s).index('patientId').getAll(pid)),

  async put(s, obj, opts = {}) {
    const prev = obj.id ? await DB.get(s, obj.id) : null;
    if (!obj.id) obj.id = uid();
    if (initialsOn() && NAME_KEYS[s]) applyInitials(s, obj);
    const now = new Date().toISOString();
    const user = Auth.user ? Auth.user.username : '(sistema)';
    obj.updatedAt = now; obj.updatedBy = user;
    if (!prev) { obj.createdAt = now; obj.createdBy = user; }
    else { obj.createdAt = prev.createdAt; obj.createdBy = prev.createdBy; }
    const changes = diffObjects(prev, obj);
    await p(store(s, 'readwrite').put(obj));
    if (typeof Sync !== 'undefined' && Sync.active && SYNC_STORES.includes(s)) Sync.push(s, obj);
    if (opts.audit !== false && s !== 'audit' && (changes.length || !prev)) {
      await logAudit(s, obj.id, prev ? 'modificación' : 'alta', changes,
        obj.patientId || (s === 'patients' ? obj.id : null));
    }
    return obj;
  },

  async del(s, id) {
    const prev = await DB.get(s, id);
    await p(store(s, 'readwrite').delete(id));
    if (typeof Sync !== 'undefined' && Sync.active && SYNC_STORES.includes(s)) Sync.pushDelete(s, id);
    if (s !== 'audit') await logAudit(s, id, 'eliminación', diffObjects(prev, null), prev && (prev.patientId || (s === 'patients' ? id : null)));
  },

  rawPut: (s, obj) => p(store(s, 'readwrite').put(obj)),
  rawDel: (s, id) => p(store(s, 'readwrite').delete(id)),
  async clearLocal(stores = CLINICAL_STORES) {
    const t = _db.transaction(stores, 'readwrite'); stores.forEach(s => t.objectStore(s).clear());
    await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); });
  },
  async dump() {
    const out = { app: 'paseUCIN', version: DB_VER, exportedAt: new Date().toISOString(), data: {} };
    for (const s of STORES.filter(x => !['local', 'users'].includes(x))) out.data[s] = await DB.all(s);
    return out;
  },

  async restore(dump) {
    if (!dump || dump.app !== 'paseUCIN' || !dump.data) throw new Error('Archivo de respaldo no válido');
    const RS = CLINICAL_STORES;
    const t = _db.transaction(RS, 'readwrite');
    RS.forEach(s => t.objectStore(s).clear());
    RS.forEach(s => (dump.data[s] || []).forEach(r => t.objectStore(s).put(r)));
    await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); });
    if (typeof Sync !== 'undefined' && Sync.active) await Sync.pushAll(SYNC_STORES.filter(s => s !== 'audit'));
    await logAudit('sistema', '-', 'restauración de respaldo', [{ campo: 'archivo', antes: '', despues: dump.exportedAt }], null);
  },

  async wipeClinical() { await DB.clearLocal(); }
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

/* ------------------------------ Usuarios ------------------------------
   Las cuentas son de Firebase Authentication; el rol está en Firestore (members/{uid}).
------------------------------------------------------------------------- */
const ROLES = { admin: 'Administrador', medico: 'Médico', consulta: 'Consulta (solo lectura)', pendiente: 'Pendiente de aprobación', inactivo: 'Inactivo' };

function b64(buf) {
  const bytes = new Uint8Array(buf); let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }

const Auth = {
  user: null,   // { id: uid, username: email, name, role }
  can(what) {
    if (!this.user) return false;
    if (what === 'edit') return this.user.role === 'admin' || this.user.role === 'medico';
    if (what === 'admin') return this.user.role === 'admin';
    return ['admin', 'medico', 'consulta'].includes(this.user.role);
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
