import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getDatabase,
  ref,
  onValue,
  push,
  set,
  update,
  remove,
  get
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInAnonymously,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const DEFAULT_CFG = {
  apiKey: "",
  authDomain: "",
  databaseURL: "https://twoj-projekt-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "",
  authMode: "public"
};

function loadActiveConfig() {
  try {
    const raw = localStorage.getItem("pantry_firebase_cfg");
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_CFG, ...parsed };
    }
  } catch (e) {
    console.warn("Błąd odczytu konfiguracji Firebase z localStorage:", e);
  }
  return DEFAULT_CFG;
}

export const activeCfg = loadActiveConfig();

const app = initializeApp(activeCfg);
export const db = getDatabase(app);
export const auth = getAuth(app);

// Eksport funkcji bazy danych (w tym remove)
export { ref, onValue, push, set, update, remove, get };

// Eksport funkcji uwierzytelniania
export { onAuthStateChanged, signInWithEmailAndPassword, signInAnonymously };

export async function initDictionary(dictName, defaults = []) {
  const dictRef = ref(db, dictName);
  const snap = await get(dictRef);
  if (!snap.exists()) {
    for (const item of defaults) {
      await push(dictRef, { name: item });
    }
  }
}

export async function registerUser() {
  const email = document.getElementById("authEmail")?.value.trim();
  const pass = document.getElementById("authPassword")?.value;
  const errEl = document.getElementById("authError");
  if (!email || !pass) {
    if (errEl) {
      errEl.textContent = "Podaj e-mail i hasło.";
      errEl.classList.remove("hidden");
    }
    return;
  }
  if (errEl) errEl.classList.add("hidden");
  try {
    await createUserWithEmailAndPassword(auth, email, pass);
  } catch (err) {
    if (errEl) {
      errEl.textContent = "Błąd rejestracji: " + err.message;
      errEl.classList.remove("hidden");
    }
  }
}

export async function logoutUser() {
  try {
    await signOut(auth);
  } catch (err) {
    console.error("Błąd wylogowania:", err);
  }
}
