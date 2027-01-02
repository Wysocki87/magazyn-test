import { state } from './state.js';
import { db, ref, push, set, update, remove, get } from './firebase.js';
import { escapeHtml } from './utils.js';

export function openSettingsModal() {
  renderDictLists();
  document.getElementById('backupStatus')?.classList.add('hidden');
  document.getElementById('settingsModal').classList.remove('hidden');
}

export function closeSettingsModal() {
  document.getElementById('settingsModal').classList.add('hidden');
}

export function renderDictSelects() {
  const catSel = document.getElementById('category');
  const locSel = document.getElementById('location');
  const recLocSel = document.getElementById('receiptDefaultLocation');

  if (catSel) {
    const prev = catSel.value;
    catSel.innerHTML = `<option value="">-- Wybierz kategorię --</option>` +
      state.categories.map(c => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join('');
    if (prev) catSel.value = prev;
  }

  if (locSel) {
    const prev = locSel.value;
    locSel.innerHTML = `<option value="">-- Wybierz lokalizację --</option>` +
      state.locations.map(l => `<option value="${escapeHtml(l.name)}">${escapeHtml(l.name)}</option>`).join('');
    if (prev) locSel.value = prev;
  }

  if (recLocSel) {
    const prev = recLocSel.value;
    recLocSel.innerHTML = `<option value="">-- Brak --</option>` +
      state.locations.map(l => `<option value="${escapeHtml(l.name)}">${escapeHtml(l.name)}</option>`).join('');
    if (prev) recLocSel.value = prev;
  }
}

export function renderDictLists() {
  const locList = document.getElementById('locationsList');
  const catList = document.getElementById('categoriesList');

  if (locList) {
    locList.innerHTML = state.locations.map(item => `
      <div class="flex items-center justify-between bg-slate-50 px-3 py-1.5 rounded-lg border text-sm">
        <span>${escapeHtml(item.name)}</span>
        <div class="flex gap-2">
          <button onclick="editDictItem('locations', '${item.id}', '${escapeHtml(item.name).replace(/'/g, "\\'")}')" class="text-blue-600 hover:text-blue-800 text-xs"><i class="fa-solid fa-pen"></i></button>
          <button onclick="deleteDictItem('locations', '${item.id}')" class="text-red-500 hover:text-red-700 text-xs"><i class="fa-solid fa-trash"></i></button>
        </div>
      </div>
    `).join('');
  }

  if (catList) {
    catList.innerHTML = state.categories.map(item => `
      <div class="flex items-center justify-between bg-slate-50 px-3 py-1.5 rounded-lg border text-sm">
        <span>${escapeHtml(item.name)}</span>
        <div class="flex gap-2">
          <button onclick="editDictItem('categories', '${item.id}', '${escapeHtml(item.name).replace(/'/g, "\\'")}')" class="text-blue-600 hover:text-blue-800 text-xs"><i class="fa-solid fa-pen"></i></button>
          <button onclick="deleteDictItem('categories', '${item.id}')" class="text-red-500 hover:text-red-700 text-xs"><i class="fa-solid fa-trash"></i></button>
        </div>
      </div>
    `).join('');
  }
}

export async function addDictItem(path, inputId) {
  const input = document.getElementById(inputId);
  const val = input.value.trim();
  if (!val) return;
  await push(ref(db, path), { name: val });
  input.value = '';
}

export async function editDictItem(path, id, currentName) {
  const next = prompt('Nowa nazwa:', currentName);
  if (!next || !next.trim()) return;
  await update(ref(db, `${path}/${id}`), { name: next.trim() });
}

export async function deleteDictItem(path, id) {
  if (confirm('Usunąć ten element?')) {
    await remove(ref(db, `${path}/${id}`));
  }
}

export async function exportBackupJson() {
  const status = document.getElementById('backupStatus');
  try {
    const snap = await get(ref(db, '/'));
    const data = snap.val() || {};
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `domowy-magazyn-backup-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    if (status) {
      status.textContent = 'Wyeksportowano kopię zapasową JSON.';
      status.className = 'text-[11px] text-emerald-700';
      status.classList.remove('hidden');
    }
  } catch (err) {
    if (status) {
      status.textContent = 'Błąd eksportu: ' + err.message;
      status.className = 'text-[11px] text-red-600';
      status.classList.remove('hidden');
    }
  }
}

export async function importBackupJson(event) {
  const file = event.target.files?.[0];
  const status = document.getElementById('backupStatus');
  event.target.value = '';
  if (!file) return;

  if (!confirm('Import pliku JSON nadpisze obecne dane w bazie Firebase. Kontynuować?')) return;

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    await set(ref(db, '/'), parsed);
    if (status) {
      status.textContent = 'Import zakończony pomyślnie!';
      status.className = 'text-[11px] text-emerald-700 font-semibold';
      status.classList.remove('hidden');
    }
  } catch (err) {
    if (status) {
      status.textContent = 'Błąd importu: ' + err.message;
      status.className = 'text-[11px] text-red-600';
      status.classList.remove('hidden');
    }
  }
}
