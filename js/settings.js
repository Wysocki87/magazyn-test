import { state } from './state.js';
import { db, ref, get, push, set, update, remove } from './firebase.js';
import { escapeHtml } from './utils.js';

export function openSettingsModal() {
  document.getElementById('settingsModal').classList.remove('hidden');
}

export function closeSettingsModal() {
  document.getElementById('settingsModal').classList.add('hidden');
}

export function renderDictSelects() {
  const locSelect = document.getElementById('location');
  const catSelect = document.getElementById('category');
  const recLocSelect = document.getElementById('receiptDefaultLocation');
  const curLoc = locSelect.value;
  const curCat = catSelect.value;
  const curRecLoc = recLocSelect.value;

  const locOptions = `<option value="">-- Wybierz --</option>` +
    state.locations.map(l => `<option value="${escapeHtml(l.name)}">${escapeHtml(l.name)}</option>`).join('');

  locSelect.innerHTML = locOptions;
  recLocSelect.innerHTML = locOptions;
  catSelect.innerHTML = `<option value="">-- Wybierz --</option>` +
    state.categories.map(c => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join('');

  if (curLoc) locSelect.value = curLoc;
  if (curCat) catSelect.value = curCat;
  if (curRecLoc) recLocSelect.value = curRecLoc;
}

function dictRowHtml(node, item) {
  const safeName = item.name.replace(/'/g, "\\'");
  return `
    <div class="flex justify-between items-center bg-slate-50 border rounded-lg px-3 py-1.5 text-sm">
      <span>${escapeHtml(item.name)}</span>
      <div class="flex gap-2">
        <button onclick="editDictItem('${node}', '${item.id}', '${safeName}')" class="text-blue-600 hover:text-blue-800" title="Edytuj"><i class="fa-solid fa-pen"></i></button>
        <button onclick="deleteDictItem('${node}', '${item.id}')" class="text-red-500 hover:text-red-700" title="Usuń"><i class="fa-solid fa-trash"></i></button>
      </div>
    </div>`;
}

export function renderDictLists() {
  document.getElementById('locationsList').innerHTML =
    state.locations.map(item => dictRowHtml('locations', item)).join('') || '<p class="text-xs text-slate-400">Brak wpisów.</p>';
  document.getElementById('categoriesList').innerHTML =
    state.categories.map(item => dictRowHtml('categories', item)).join('') || '<p class="text-xs text-slate-400">Brak wpisów.</p>';
}

export async function addDictItem(node, inputId) {
  const input = document.getElementById(inputId);
  const val = input.value.trim();
  if (!val) return;
  await push(ref(db, node), { name: val });
  input.value = '';
}

export async function editDictItem(node, id, oldName) {
  const newName = prompt("Nowa nazwa:", oldName);
  if (newName && newName.trim() && newName.trim() !== oldName) {
    const trimmed = newName.trim();
    await update(ref(db, `${node}/${id}`), { name: trimmed });
    const field = node === 'locations' ? 'location' : 'category';
    state.products
      .filter(p => p[field] === oldName)
      .forEach(p => update(ref(db, `products/${p.id}`), { [field]: trimmed }));
  }
}

export async function deleteDictItem(node, id) {
  if (confirm("Usunąć tę pozycję z listy?")) {
    await remove(ref(db, `${node}/${id}`));
  }
}

function showBackupStatus(msg, isError = false) {
  const el = document.getElementById('backupStatus');
  el.textContent = msg;
  el.className = `text-[11px] mt-1 ${isError ? 'text-red-600' : 'text-emerald-700'}`;
  el.classList.remove('hidden');
  setTimeout(() => { el.classList.add('hidden'); }, 4000);
}

export async function exportBackupJson() {
  try {
    showBackupStatus("Przygotowuję kopię zapasową...");
    const [prodSnap, locSnap, catSnap] = await Promise.all([
      get(ref(db, 'products')),
      get(ref(db, 'locations')),
      get(ref(db, 'categories'))
    ]);
    const backup = {
      exportedAt: new Date().toISOString(),
      products: prodSnap.val() || {},
      locations: locSnap.val() || {},
      categories: catSnap.val() || {}
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `domowy-magazyn-backup-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showBackupStatus("Kopia zapasowa została pobrana!");
  } catch (err) {
    showBackupStatus("Błąd eksportu: " + err.message, true);
  }
}

export async function importBackupJson(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (typeof data !== 'object' || data === null) {
      throw new Error("Nieprawidłowy format pliku JSON.");
    }
    if (!confirm("Import zastąpi obecne dane w bazie Firebase. Kontynuować?")) {
      event.target.value = '';
      return;
    }
    showBackupStatus("Importuję dane do Firebase...");
    const updates = [];
    if (data.products !== undefined) updates.push(set(ref(db, 'products'), data.products));
    if (data.locations !== undefined) updates.push(set(ref(db, 'locations'), data.locations));
    if (data.categories !== undefined) updates.push(set(ref(db, 'categories'), data.categories));
    await Promise.all(updates);
    showBackupStatus("Zaimportowano kopię zapasową!");
  } catch (err) {
    showBackupStatus("Błąd importu: " + err.message, true);
  } finally {
    event.target.value = '';
  }
}
