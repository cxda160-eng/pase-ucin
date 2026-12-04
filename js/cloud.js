/* =========================================================================
   Pase UCIN — conexión con Firebase (Authentication + Firestore)
   Los datos clínicos viajan y se guardan CIFRADOS (ver sync.js).
   ========================================================================= */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut, sendPasswordResetEmail, updateProfile, setPersistence, browserLocalPersistence
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, getDoc, setDoc,
  updateDoc, collection, onSnapshot, writeBatch, serverTimestamp, getDocs
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyCXkur7rF866XuMHRq68TV1uqogD2oW5sA',
  authDomain: 'pase-29d3b.firebaseapp.com',
  projectId: 'pase-29d3b',
  storageBucket: 'pase-29d3b.firebasestorage.app',
  messagingSenderId: '564759541702',
  appId: '1:564759541702:web:071cb007648106868ee4c7'
};
const UNIT = 'ucin';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
await setPersistence(auth, browserLocalPersistence).catch(() => {});
let db;
try { db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
catch (e) { db = initializeFirestore(app, {}); }

const errMsg = (e) => {
  const c = (e && e.code) || '';
  const M = {
    'auth/invalid-credential': 'Correo o contraseña incorrectos', 'auth/wrong-password': 'Correo o contraseña incorrectos',
    'auth/user-not-found': 'Correo o contraseña incorrectos', 'auth/invalid-email': 'El correo no es válido',
    'auth/email-already-in-use': 'Ese correo ya tiene una cuenta: usá "Ingresar"', 'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres',
    'auth/too-many-requests': 'Demasiados intentos. Esperá unos minutos', 'auth/network-request-failed': 'Sin conexión a internet',
    'permission-denied': 'Sin permiso para esta acción (revisá tu rol o las reglas de Firestore)', 'unavailable': 'Sin conexión con el servidor'
  };
  return new Error(M[c] || (e && e.message) || String(e));
};
const wrap = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { throw errMsg(e); } };

window.Cloud = {
  ready: true,
  currentUser: () => auth.currentUser,
  onAuth: (cb) => onAuthStateChanged(auth, cb),
  login: wrap((email, pass) => signInWithEmailAndPassword(auth, email.trim(), pass)),
  register: wrap(async (email, pass, name) => { const c = await createUserWithEmailAndPassword(auth, email.trim(), pass); await updateProfile(c.user, { displayName: name }); return c; }),
  logout: () => signOut(auth),
  resetPassword: wrap((email) => sendPasswordResetEmail(auth, email.trim())),

  getMember: wrap(async (uid) => { const s = await getDoc(doc(db, 'members', uid)); return s.exists() ? s.data() : null; }),
  createMember: wrap((uid, data) => setDoc(doc(db, 'members', uid), Object.assign({}, data, { createdAt: serverTimestamp() }))),
  listMembers: wrap(async () => (await getDocs(collection(db, 'members'))).docs.map(d => Object.assign({ uid: d.id }, d.data()))),
  updateMember: wrap((uid, patch) => updateDoc(doc(db, 'members', uid), patch)),

  getMeta: wrap(async (name) => { const s = await getDoc(doc(db, 'meta', name)); return s.exists() ? s.data() : null; }),
  setMeta: wrap((name, data) => setDoc(doc(db, 'meta', name), data)),
  bootstrap: wrap(async (uid, member, cryptoMeta) => {
    const b = writeBatch(db);
    b.set(doc(db, 'meta', 'bootstrap'), { uid, at: serverTimestamp() });
    b.set(doc(db, 'meta', 'crypto'), cryptoMeta);
    b.set(doc(db, 'members', uid), Object.assign({}, member, { role: 'admin', createdAt: serverTimestamp() }));
    await b.commit();
  }),

  /* Registros clínicos: units/ucin/{store}/{id} = { c: texto cifrado, iv, by, at, del } */
  put: (store, id, payload) => setDoc(doc(db, 'units', UNIT, store, id), Object.assign({}, payload, { at: serverTimestamp() })),
  watch: (store, onChanges, onError) => onSnapshot(collection(db, 'units', UNIT, store), { includeMetadataChanges: false },
    (snap) => onChanges(snap.docChanges().map(ch => ({ type: ch.type, id: ch.doc.id, data: ch.doc.data(), local: ch.doc.metadata.hasPendingWrites })), snap.metadata.fromCache),
    (e) => onError && onError(errMsg(e)))
};
window.dispatchEvent(new Event('cloud-ready'));
