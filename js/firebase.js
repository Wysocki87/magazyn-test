import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase, ref, get, onValue, push, set, update, remove, runTransaction
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signInAnonymously, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const DEFAULT_CFG = {
  databaseURL: "https://lista-9c0c4-default-rtdb.europe-west1.firebasedatabase.app/",
  authMode: "public",
  apiKey: ""
};

export function loadFirebaseCfg() {
  try {
    const saved = JSON.parse(localStorage.getItem('magazyn_firebase_cfg') || 'null');
    if (saved && saved.databaseURL) return { ...DEFAULT_CFG, ...saved };
  } catch {}
  return { ...DEFAULT_CFG };
}

export const activeCfg = loadFirebaseCfg();

const firebaseAppConfig = { databaseURL: activeCfg.databaseURL };
if (activeCfg.apiKey) firebaseAppConfig.apiKey = activeCfg.apiKey;

export const app = initializeApp(firebaseAppConfig);
export const db = getDatabase(app);
export const auth = activeCfg.authMode !== 'public' ? getAuth(app) : null;

export async function initDictionary(node, defaults) {
  const nodeRef = ref(db, node);
  try {
    const snap = await get(nodeRef);
    if (!snap.exists()) {
      for (const name of defaults) await push(nodeRef, { name });
    }
  } catch (err) {
    console.error(`Błąd inicjalizacji ${node}:`, err);
  }
}

export async function registerUser() {
  const email = document.getElementById('authEmail').value.trim();
  const pass = document.getElementById('authPassword').value;
  const errEl = document.getElementById('authError');
  errEl.classList.add('hidden');
  if (!email || !pass) {
    errEl.textContent = "Podaj e-mail i hasło.";
    errEl.classList.remove('hidden');
    return;
  }
  try {
    await createUserWithEmailAndPassword(auth, email, pass);
  } catch (err) {
    errEl.textContent = "Błąd rejestracji: " + err.message;
    errEl.classList.remove('hidden');
  }
}

export async function logoutUser() {
  if (auth) await signOut(auth);
  location.reload();
}

export {
  ref, get, onValue, push, set, update, remove, runTransaction,
  onAuthStateChanged, signInWithEmailAndPassword, signInAnonymously
};
