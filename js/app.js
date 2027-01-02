import { state, DEFAULT_LOCATIONS, DEFAULT_CATEGORIES } from './state.js';
import {
  activeCfg, db, auth, ref, onValue, push, set,
  initDictionary, registerUser, logoutUser,
  onAuthStateChanged, signInWithEmailAndPassword, signInAnonymously
} from './firebase.js';
import { scanExpiryDateForModal, shareOcrDebugReport } from './ocr-date.js';
import {
  lookupOpenFoodFacts, scanBarcodeFromFile,
  startScanner, captureBarcodeSnapshot, stopScanner
} from './scanner.js';
import {
  openReceiptModal, closeReceiptModal, cancelAndClearReceipt,
  applyDefaultLocationToAllReceiptItems, processReceiptImage,
  onReceiptVariantInput, pickReceiptVariantSuggestion, hideReceiptVariantSuggestions,
  adjustReceiptQty, startReceiptBarcodeScanner, captureReceiptBarcodeSnapshot, stopReceiptScanner,
  scanReceiptItemBarcodeFile, scanReceiptItemExpiry,
  renderReceiptItems, addEmptyReceiptItem, saveReceiptItemsToFirebase
} from './receipt.js';
import {
  openSettingsModal, closeSettingsModal, renderDictSelects, renderDictLists,
  addDictItem, editDictItem, deleteDictItem,
  exportBackupJson, importBackupJson
} from './settings.js';
import {
  onSearchInput, pickSuggestion, hideSuggestions, clearSearch,
  onNameInput, pickNameSuggestion, hideNameSuggestions,
  onVariantInput, pickVariantSuggestion, hideVariantSuggestions,
  toggleLocationFilter, clearLocationFilters, renderLocationFilters,
  switchTab, toggleGroup, copyShoppingList, shareShoppingList,
  adjustModalQty, changeQty, openOneProduct, consumeOneProduct,
  deleteProduct, restoreFromArchive, deleteFromArchive,
  openModal, closeModal, editProduct, duplicateProduct, render
} from './ui.js';

// Eksponowanie funkcji dla atrybutów onclick / onchange w HTML
Object.assign(window, {
  state,
  registerUser, logoutUser,
  scanExpiryDateForModal, shareOcrDebugReport,
  lookupOpenFoodFacts, scanBarcodeFromFile,
  startScanner, captureBarcodeSnapshot, stopScanner,
  openReceiptModal, closeReceiptModal, cancelAndClearReceipt,
  applyDefaultLocationToAllReceiptItems, processReceiptImage,
  onReceiptVariantInput, pickReceiptVariantSuggestion, hideReceiptVariantSuggestions,
  adjustReceiptQty, startReceiptBarcodeScanner, captureReceiptBarcodeSnapshot, stopReceiptScanner,
  scanReceiptItemBarcodeFile, scanReceiptItemExpiry,
  renderReceiptItems, addEmptyReceiptItem, saveReceiptItemsToFirebase,
  openSettingsModal, closeSettingsModal,
  addDictItem, editDictItem, deleteDictItem,
  exportBackupJson, importBackupJson,
  onSearchInput, pickSuggestion, hideSuggestions, clearSearch,
  onNameInput, pickNameSuggestion, hideNameSuggestions,
  onVariantInput, pickVariantSuggestion, hideVariantSuggestions,
  toggleLocationFilter, clearLocationFilters,
  switchTab, toggleGroup, copyShoppingList, shareShoppingList,
  adjustModalQty, changeQty, openOneProduct, consumeOneProduct,
  deleteProduct, restoreFromArchive, deleteFromArchive,
  openModal, closeModal, editProduct, duplicateProduct, render
});

document.getElementById('currentDbHint').textContent = activeCfg.databaseURL;

let dataInitialized = false;

function startDataListeners() {
  if (dataInitialized) return;
  dataInitialized = true;
  initDictionary('locations', DEFAULT_LOCATIONS);
  initDictionary('categories', DEFAULT_CATEGORIES);

  onValue(ref(db, 'products'), (snapshot) => {
    const data = snapshot.val() || {};
    state.products = Object.entries(data).map(([id, val]) => ({ id, ...val }));
    renderLocationFilters();
    render();
  }, (error) => {
    document.getElementById('productList').innerHTML =
      `<div class="bg-red-50 text-red-700 p-4 rounded-lg text-sm">Błąd połączenia z Firebase: ${error.message}</div>`;
  });

  onValue(ref(db, 'archive'), (snapshot) => {
    const data = snapshot.val() || {};
    state.archivedProducts = Object.entries(data).map(([id, val]) => ({ id, ...val }));
    render();
  });

  onValue(ref(db, 'locations'), (snapshot) => {
    const data = snapshot.val() || {};
    state.locations = Object.entries(data)
      .map(([id, val]) => ({ id, name: val.name || val }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pl'));
    renderDictSelects();
    renderDictLists();
    renderLocationFilters();
    if (state.parsedReceiptItems.length > 0) renderReceiptItems();
  });

  onValue(ref(db, 'categories'), (snapshot) => {
    const data = snapshot.val() || {};
    state.categories = Object.entries(data)
      .map(([id, val]) => ({ id, name: val.name || val }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pl'));
    renderDictSelects();
    renderDictLists();
    if (state.parsedReceiptItems.length > 0) renderReceiptItems();
  });
}

// Formularz logowania
document.getElementById('authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('authEmail').value.trim();
  const pass = document.getElementById('authPassword').value;
  const errEl = document.getElementById('authError');
  errEl.classList.add('hidden');
  try {
    await signInWithEmailAndPassword(auth, email, pass);
  } catch (err) {
    errEl.textContent = "Błąd logowania: " + err.message;
    errEl.classList.remove('hidden');
  }
});

// Formularz dodawania / edycji produktu
document.getElementById('productForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('editId').value;
  const nameVal = document.getElementById('name').value.trim();
  const existing = id ? state.products.find(x => x.id === id) : null;
  const isOpened = Boolean(document.getElementById('opened')?.checked);
  const todayStr = new Date().toISOString().split('T')[0];

  const data = {
    barcode: document.getElementById('barcode').value.trim(),
    name: nameVal,
    variant: document.getElementById('variant').value.trim(),
    category: document.getElementById('category').value.trim(),
    location: document.getElementById('location').value.trim(),
    quantity: Number(document.getElementById('quantity').value),
    unit: document.getElementById('unit').value,
    minStock: Number(document.getElementById('minStock').value),
    expiryDate: document.getElementById('expiryDate').value,
    addedDate: document.getElementById('addedDate').value || todayStr,
    opened: isOpened,
    openedDate: isOpened
      ? (existing && existing.opened && existing.openedDate ? existing.openedDate : todayStr)
      : ''
  };
  if (id) await set(ref(db, `products/${id}`), data);
  else await push(ref(db, 'products'), data);
  state.expandedGroups.add(nameVal.toLowerCase());
  closeModal();
});

// Start aplikacji w zależności od trybu uwierzytelniania
if (activeCfg.authMode === 'public') {
  startDataListeners();
} else if (activeCfg.authMode === 'anonymous') {
  signInAnonymously(auth).then(startDataListeners).catch(err => {
    document.getElementById('productList').innerHTML =
      `<div class="bg-red-50 text-red-700 p-4 rounded-lg text-sm">Błąd logowania anonimowego: ${err.message}</div>`;
  });
} else if (activeCfg.authMode === 'email') {
  document.getElementById('appContent').classList.add('hidden');
  document.getElementById('authGate').classList.remove('hidden');
  onAuthStateChanged(auth, (user) => {
    if (user) {
      document.getElementById('authGate').classList.add('hidden');
      document.getElementById('appContent').classList.remove('hidden');
      document.getElementById('logoutBtn').classList.remove('hidden');
      startDataListeners();
    } else {
      document.getElementById('authGate').classList.remove('hidden');
      document.getElementById('appContent').classList.add('hidden');
      document.getElementById('logoutBtn').classList.add('hidden');
    }
  });
}
