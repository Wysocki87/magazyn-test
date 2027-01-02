import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase,
  ref,
  onValue,
  push,
  set,
  update,
  remove,
  get
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInAnonymously,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const STORAGE_KEY = 'domowy_magazyn_firebase_cfg';

const DEFAULT_CONFIG = {
  apiKey: "",
  authDomain: "",
  databaseURL: "",
  projectId: "",
  authMode: "public"
};

let savedCfg = {};
try {
  savedCfg = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
} catch {}

export const activeCfg = {
  ...DEFAULT_CONFIG,
  ...savedCfg
};

if (!activeCfg.databaseURL) {
  window.location.href = 'dbconfig.html';
}

const app = initializeApp({
  apiKey: activeCfg.apiKey || "dummy-key",
  authDomain: activeCfg.authDomain || "localhost",
  databaseURL: activeCfg.databaseURL,
  projectId: activeCfg.projectId || "default"
});

export const db = getDatabase(app);
export const auth = getAuth(app);

export {
  ref,
  onValue,
  push,
  set,
  update,
  remove,
  get,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInAnonymously
};

export async function initDictionary(path, defaults) {
  const dictRef = ref(db, path);
  const snap = await get(dictRef);
  if (!snap.exists()) {
    await Promise.all(defaults.map(name => push(dictRef, { name })));
  }
}

export async function registerUser() {
  const email = document.getElementById('authEmail').value.trim();
  const pass = document.getElementById('authPassword').value;
  const errEl = document.getElementById('authError');
  errEl.classList.add('hidden');
  if (!email || !pass) {
    errEl.textContent = "Podaj e-mail i hasło (min. 6 znaków).";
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
  await signOut(auth);
}

const DEFAULT_CONFIG = {
  apiKey: "",
  authDomain: "magazyn-test-c5964.firebaseapp.com",
  databaseURL: "https://magazyn-test-c5964-default-rtdb.europe-west1.firebasedatabase.app/",
  projectId: "magazyn-test-c5964",
  authMode: "public"
};
