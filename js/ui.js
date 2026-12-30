import { state } from './state.js';
import { db, ref, remove, runTransaction } from './firebase.js';
import { escapeHtml } from './utils.js';
import { renderDictSelects } from './settings.js';
import { stopScanner } from './scanner.js';

export function onSearchInput() {
  const input = document.getElementById('searchInput');
  const q = input.value.trim().toLowerCase();
  document.getElementById('clearSearchBtn').classList.toggle('hidden', q.length === 0);
  render();

  const box = document.getElementById('searchSuggestions');
  if (q.length === 0) {
    box.classList.add('hidden');
    return;
  }

  const suggestions = new Map();
  for (const p of state.products) {
    const name = (p.name || '').trim();
    if (name && name.toLowerCase().includes(q)) suggestions.set(`name:${name.toLowerCase()}`, { label: name, type: 'Produkt', value: name });
    if (p.variant && p.variant.toLowerCase().includes(q)) suggestions.set(`var:${p.variant.toLowerCase()}`, { label: p.variant, type: 'Wariant', value: p.variant });
    if (p.location && p.location.toLowerCase().includes(q)) suggestions.set(`loc:${p.location.toLowerCase()}`, { label: p.location, type: 'Lokalizacja', value: p.location });
    if (p.category && p.category.toLowerCase().includes(q)) suggestions.set(`cat:${p.category.toLowerCase()}`, { label: p.category, type: 'Kategoria', value: p.category });
  }
  for (const l of state.locations) {
    if (l.name.toLowerCase().includes(q)) suggestions.set(`loc:${l.name.toLowerCase()}`, { label: l.name, type: 'Lokalizacja', value: l.name });
  }

  const list = Array.from(suggestions.values()).slice(0, 8);
  if (list.length === 0) {
    box.classList.add('hidden');
    return;
  }

  box.innerHTML = list.map(s => `
    <button type="button" onmousedown="pickSuggestion('${s.value.replace(/'/g, "\\'")}')"
      class="w-full text-left px-3 py-2 hover:bg-emerald-50 flex justify-between items-center text-sm">
      <span class="truncate font-medium text-slate-700">${escapeHtml(s.label)}</span>
      <span class="text-[10px] uppercase tracking-wide text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded ml-2 shrink-0">${s.type}</span>
    </button>
  `).join('');
  box.classList.remove('hidden');
}

export function pickSuggestion(val) {
  document.getElementById('searchInput').value = val;
  document.getElementById('clearSearchBtn').classList.remove('hidden');
  hideSuggestions();
  render();
}

export function hideSuggestions() {
  document.getElementById('searchSuggestions').classList.add('hidden');
}

export function clearSearch() {
  document.getElementById('searchInput').value = '';
  document.getElementById('clearSearchBtn').classList.add('hidden');
  hideSuggestions();
  render();
}

export function onNameInput() {
  const input = document.getElementById('name');
  const box = document.getElementById('nameSuggestions');
  if (!input || !box) return;

  const q = input.value.trim().toLowerCase();
  if (q.length === 0) {
    box.classList.add('hidden');
    return;
  }

  const uniqueMap = new Map();
  for (const p of state.products) {
    const name = (p.name || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (!key.includes(q)) continue;
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, p);
    }
  }

  const list = Array.from(uniqueMap.values())
    .sort((a, b) => {
      const aStarts = a.name.toLowerCase().startsWith(q);
      const bStarts = b.name.toLowerCase().startsWith(q);
      if (aStarts !== bStarts) return aStarts ? -1 : 1;
      return a.name.localeCompare(b.name, 'pl');
    })
    .slice(0, 8);

  if (list.length === 0) {
    box.classList.add('hidden');
    return;
  }

  box.innerHTML = list.map(p => {
    const pJson = escapeHtml(JSON.stringify({
      name: p.name || '',
      category: p.category || '',
      location: p.location || '',
      unit: p.unit || 'szt',
      minStock: p.minStock ?? 1,
      barcode: p.barcode || ''
    }));
    const meta = [p.category, p.location].filter(Boolean).join(' • ');
    return `
      <button type="button" onmousedown='pickNameSuggestion(${pJson})'
        class="w-full text-left px-3 py-2 hover:bg-emerald-50 flex justify-between items-center gap-2 text-sm">
        <span class="truncate font-medium text-slate-800">${escapeHtml(p.name)}</span>
        ${meta ? `<span class="text-[10px] text-slate-400 truncate max-w-[45%]">${escapeHtml(meta)}</span>` : ''}
      </button>
    `;
  }).join('');

  box.classList.remove('hidden');
}

export function pickNameSuggestion(p) {
  document.getElementById('name').value = p.name || '';
  if (p.category) document.getElementById('category').value = p.category;
  if (p.location) document.getElementById('location').value = p.location;
  if (p.unit) document.getElementById('unit').value = p.unit;
  if (p.minStock !== undefined && p.minStock !== '') {
    document.getElementById('minStock').value = p.minStock;
  }
  const barcodeEl = document.getElementById('barcode');
  if (barcodeEl && !barcodeEl.value.trim() && p.barcode) {
    barcodeEl.value = p.barcode;
  }
  hideNameSuggestions();
}

export function hideNameSuggestions() {
  const box = document.getElementById('nameSuggestions');
  if (box) box.classList.add('hidden');
}

export function onVariantInput() {
  const variantInput = document.getElementById('variant');
  const nameInput = document.getElementById('name');
  const box = document.getElementById('variantSuggestions');
  if (!variantInput || !box) return;

  const productName = (nameInput?.value || '').trim().toLowerCase();
  const q = variantInput.value.trim().toLowerCase();

  const sameProductVariants = new Map();
  const otherVariants = new Map();

  for (const p of state.products) {
    const v = (p.variant || '').trim();
    if (!v) continue;
    const vKey = v.toLowerCase();
    if (q && !vKey.includes(q)) continue;

    const pName = (p.name || '').trim().toLowerCase();
    if (productName && pName === productName) {
      if (!sameProductVariants.has(vKey)) sameProductVariants.set(vKey, v);
    } else if (!productName) {
      if (!otherVariants.has(vKey)) otherVariants.set(vKey, v);
    }
  }

  const list = Array.from(sameProductVariants.size > 0 || productName ? sameProductVariants.values() : otherVariants.values())
    .sort((a, b) => a.localeCompare(b, 'pl'));

  if (list.length === 0) {
    box.classList.add('hidden');
    return;
  }

  box.innerHTML = list.map(v => {
    const safe = v.replace(/'/g, "\\'");
    return `
      <button type="button" onmousedown="pickVariantSuggestion('${safe}')"
        class="w-full text-left px-3 py-2 hover:bg-emerald-50 text-sm text-slate-800 truncate">
        ${escapeHtml(v)}
      </button>
    `;
  }).join('');

  box.classList.remove('hidden');
}

export function pickVariantSuggestion(val) {
  document.getElementById('variant').value = val;
  hideVariantSuggestions();
}

export function hideVariantSuggestions() {
  const box = document.getElementById('variantSuggestions');
  if (box) box.classList.add('hidden');
}

export function toggleLocationFilter(locName) {
  if (state.selectedLocations.has(locName)) state.selectedLocations.delete(locName);
  else state.selectedLocations.add(locName);
  renderLocationFilters();
  render();
}

export function clearLocationFilters() {
  state.selectedLocations.clear();
  renderLocationFilters();
  render();
}

export function renderLocationFilters() {
  const container = document.getElementById('locationFilters');
  const allLocNames = new Set(state.locations.map(l => l.name));
  state.products.forEach(p => { if (p.location) allLocNames.add(p.location); });
  const sorted = Array.from(allLocNames).sort((a, b) => a.localeCompare(b, 'pl'));

  if (sorted.length === 0) {
    container.innerHTML = '';
    return;
  }

  const allBtn = `
    <button type="button" onclick="clearLocationFilters()"
      class="shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold border transition ${state.selectedLocations.size === 0 ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'}">
      Wszystkie
    </button>`;

  const btns = sorted.map(loc => {
    const active = state.selectedLocations.has(loc);
    const safe = loc.replace(/'/g, "\\'");
    return `
      <button type="button" onclick="toggleLocationFilter('${safe}')"
        class="shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold border transition ${active ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'}">
        <i class="fa-solid fa-location-dot mr-1 ${active ? 'text-emerald-100' : 'text-slate-400'}"></i>${escapeHtml(loc)}
      </button>`;
  }).join('');

  container.innerHTML = allBtn + btns;
}

export function switchTab(tab) {
  state.currentTab = tab;
  document.getElementById('tab-inventory').className = tab === 'inventory'
    ? "flex-1 py-2 rounded-lg font-semibold bg-emerald-600 text-white shadow text-sm sm:text-base"
    : "flex-1 py-2 rounded-lg font-semibold bg-white text-slate-700 shadow text-sm sm:text-base";
  document.getElementById('tab-shopping').className = tab === 'shopping'
    ? "flex-1 py-2 rounded-lg font-semibold bg-emerald-600 text-white shadow text-sm sm:text-base"
    : "flex-1 py-2 rounded-lg font-semibold bg-white text-slate-700 shadow text-sm sm:text-base";
  render();
}

export function toggleGroup(key) {
  if (state.expandedGroups.has(key)) state.expandedGroups.delete(key);
  else state.expandedGroups.add(key);
  render();
}

function buildShoppingListText() {
  if (state.lastShoppingGroups.length === 0) return "";
  const todayStr = new Date().toLocaleDateString('pl-PL');
  const lines = [`Lista zakupów (${todayStr}):`, ""];
  for (const g of state.lastShoppingGroups) {
    const variantInfo = g.variants.length ? ` (${g.variants.join(', ')})` : '';
    const unitStr = g.sameUnit ? ` ${g.unit}` : '';
    const missing = g.maxMinStock > g.totalQty ? ` — dokup min. ${Number((g.maxMinStock - g.totalQty).toFixed(2))}${unitStr}` : '';
    lines.push(`• ${g.name}${variantInfo} [stan: ${g.totalQty}${unitStr} / min: ${g.maxMinStock}${unitStr}]${missing}`);
    lines.push(""); // dodatkowy odstęp (enter) między pozycjami
  }
  return lines.join('\n').trimEnd();
}

function showCopyFeedback(msg) {
  const el = document.getElementById('copyFeedback');
  el.innerHTML = `<i class="fa-solid fa-check text-emerald-600 mr-1"></i>${msg}`;
  setTimeout(() => { el.innerHTML = `<i class="fa-solid fa-basket-shopping mr-1"></i>Gotowe do wysłania`; }, 2500);
}

export async function copyShoppingList() {
  const text = buildShoppingListText();
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showCopyFeedback("Skopiowano do schowka!");
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showCopyFeedback("Skopiowano do schowka!");
  }
}

export async function shareShoppingList() {
  const text = buildShoppingListText();
  if (!text) return;
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Lista zakupów', text });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  copyShoppingList();
}

export function adjustModalQty(delta) {
  const input = document.getElementById('quantity');
  const val = parseFloat(input.value) || 0;
  input.value = Math.max(0, Number((val + delta).toFixed(2)));
}

export async function changeQty(id, delta) {
  await runTransaction(ref(db, `products/${id}/quantity`), (currentQty) => {
    const next = (Number(currentQty) || 0) + delta;
    return next < 0 ? 0 : Number(next.toFixed(2));
  });
}

export async function deleteProduct(id) {
  if (confirm("Usunąć tę partię produktu z magazynu?")) {
    await remove(ref(db, `products/${id}`));
  }
}

export function openModal() {
  document.getElementById('productForm').reset();
  document.getElementById('editId').value = '';
  document.getElementById('addedDate').value = new Date().toISOString().split('T')[0];
  document.getElementById('offStatus').textContent = '';
  document.getElementById('expiryOcrStatus').classList.add('hidden');
  document.getElementById('modalTitle').textContent = 'Dodaj produkt';
  hideNameSuggestions();
  hideVariantSuggestions();
  renderDictSelects();
  document.getElementById('productModal').classList.remove('hidden');
}

export function closeModal() {
  stopScanner();
  hideNameSuggestions();
  hideVariantSuggestions();
  document.getElementById('productModal').classList.add('hidden');
}

export function editProduct(p) {
  openModal();
  document.getElementById('modalTitle').textContent = 'Edytuj partię';
  document.getElementById('editId').value = p.id;
  document.getElementById('barcode').value = p.barcode || '';
  document.getElementById('name').value = p.name || '';
  document.getElementById('variant').value = p.variant || '';
  document.getElementById('category').value = p.category || '';
  document.getElementById('location').value = p.location || '';
  document.getElementById('quantity').value = p.quantity ?? 1;
  document.getElementById('unit').value = p.unit || 'szt';
  document.getElementById('minStock').value = p.minStock ?? 1;
  document.getElementById('expiryDate').value = p.expiryDate || '';
  document.getElementById('addedDate').value = p.addedDate || '';
}

export function duplicateProduct(p) {
  openModal();
  document.getElementById('modalTitle').textContent = `Nowa partia: ${p.name}`;
  document.getElementById('editId').value = '';
  document.getElementById('barcode').value = p.barcode || '';
  document.getElementById('name').value = p.name || '';
  document.getElementById('variant').value = p.variant || '';
  document.getElementById('category').value = p.category || '';
  document.getElementById('location').value = p.location || '';
  document.getElementById('quantity').value = 1;
  document.getElementById('unit').value = p.unit || 'szt';
  document.getElementById('minStock').value = p.minStock ?? 1;
  document.getElementById('expiryDate').value = '';
  document.getElementById('addedDate').value = new Date().toISOString().split('T')[0];
}

export function render() {
  const q = document.getElementById('searchInput').value.toLowerCase();
  const sortBy = document.getElementById('sortSelect').value;
  const today = new Date().toISOString().split('T')[0];

  const filteredProducts = state.selectedLocations.size > 0
    ? state.products.filter(p => state.selectedLocations.has(p.location || ''))
    : state.products;

  const groupsMap = new Map();
  for (const p of filteredProducts) {
    const key = (p.name || 'Bez nazwy').trim().toLowerCase();
    if (!groupsMap.has(key)) {
      groupsMap.set(key, { key, name: (p.name || 'Bez nazwy').trim(), category: p.category || '', unit: p.unit || 'szt', items: [] });
    }
    const g = groupsMap.get(key);
    g.items.push(p);
    if (!g.category && p.category) g.category = p.category;
  }

  let allGroups = Array.from(groupsMap.values()).map(g => {
    g.items.sort((a, b) => (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31'));
    g.totalQty = Number(g.items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0).toFixed(2));
    g.maxMinStock = Math.max(...g.items.map(i => Number(i.minStock) || 0), 0);
    g.isLow = g.totalQty <= g.maxMinStock;
    g.earliestExpiry = g.items.find(i => i.expiryDate)?.expiryDate || '';
    g.hasExpired = g.items.some(i => i.expiryDate && i.expiryDate < today && Number(i.quantity) > 0);
    g.locations = [...new Set(g.items.map(i => i.location).filter(Boolean))];
    g.variants = [...new Set(g.items.map(i => i.variant).filter(Boolean))];
    g.sameUnit = new Set(g.items.map(i => i.unit || 'szt')).size === 1;
    return g;
  });

  const shoppingGroups = allGroups.filter(g => g.isLow);
  state.lastShoppingGroups = shoppingGroups;
  document.getElementById('count-all').textContent = allGroups.length;
  document.getElementById('count-shop').textContent = shoppingGroups.length;
  document.getElementById('shoppingActions').classList.toggle('hidden', !(state.currentTab === 'shopping' && shoppingGroups.length > 0));

  let list = state.currentTab === 'shopping' ? shoppingGroups : allGroups;
  if (q) {
    list = list.filter(g =>
      g.name.toLowerCase().includes(q) || g.category.toLowerCase().includes(q) ||
      g.items.some(i => (i.variant || '').toLowerCase().includes(q) || (i.location || '').toLowerCase().includes(q) || (i.barcode || '').includes(q))
    );
  }

  list.sort((a, b) => {
    if (sortBy === 'name') return a.name.localeCompare(b.name, 'pl');
    if (sortBy === 'location') {
      const cmp = (a.locations[0] || 'zzz').localeCompare(b.locations[0] || 'zzz', 'pl');
      return cmp !== 0 ? cmp : a.name.localeCompare(b.name, 'pl');
    }
    return (a.earliestExpiry || '9999-12-31').localeCompare(b.earliestExpiry || '9999-12-31');
  });

  const container = document.getElementById('productList');
  if (list.length === 0) {
    container.innerHTML = `<div class="text-center text-slate-400 py-10">Brak produktów w tym widoku.</div>`;
    return;
  }

  container.innerHTML = list.map(g => {
    const isExpanded = state.expandedGroups.has(g.key) || !!q;
    const borderClass = g.hasExpired ? 'border-l-4 border-red-600' : (g.isLow ? 'border-l-4 border-amber-500' : 'border-l-4 border-emerald-500');
    const safeKey = g.key.replace(/'/g, "\\'");
    const firstItemJson = escapeHtml(JSON.stringify(g.items[0]));
    const qtyBadge = g.sameUnit
      ? `<div class="text-lg font-bold text-slate-800 leading-none">${g.totalQty} <span class="text-xs font-medium text-slate-500">${escapeHtml(g.unit)}</span></div>`
      : `<div class="text-xs font-bold text-slate-700">${g.items.length} partii</div>`;

    return `
      <div class="bg-white rounded-xl shadow-sm ${borderClass} overflow-hidden">
        <div onclick="toggleGroup('${safeKey}')" class="p-3.5 cursor-pointer hover:bg-slate-50 transition flex justify-between items-center gap-3">
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-1.5 flex-wrap">
              <i class="fa-solid ${isExpanded ? 'fa-chevron-down' : 'fa-chevron-right'} text-slate-400 text-xs mr-1"></i>
              <h3 class="font-bold text-slate-800 text-base truncate">${escapeHtml(g.name)}</h3>
              ${g.category ? `<span class="text-[11px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">${escapeHtml(g.category)}</span>` : ''}
              ${g.items.length > 1 ? `<span class="text-[11px] bg-indigo-50 text-indigo-700 font-semibold px-2 py-0.5 rounded-full">${g.items.length} partie</span>` : ''}
              ${g.hasExpired ? `<span class="text-[11px] bg-red-100 text-red-700 px-2 py-0.5 rounded-full font-semibold">Przeterminowane</span>` : ''}
              ${g.isLow ? `<span class="text-[11px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-semibold">Dokup</span>` : ''}
            </div>
            <div class="text-xs text-slate-500 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
              ${g.variants.length ? `<span><i class="fa-solid fa-tags mr-1 text-blue-500"></i>${g.variants.map(escapeHtml).join(', ')}</span>` : ''}
              <span><i class="fa-solid fa-location-dot mr-1"></i>${g.locations.length ? g.locations.map(escapeHtml).join(', ') : 'Brak'}</span>
              <span><i class="fa-regular fa-calendar mr-1"></i>Najbliższa: <b>${escapeHtml(g.earliestExpiry || '—')}</b></span>
            </div>
          </div>
          <div class="text-right shrink-0">
            ${qtyBadge}
            <div class="text-[10px] text-slate-400 mt-0.5">min: ${g.maxMinStock}</div>
          </div>
        </div>

        ${isExpanded ? `
          <div class="border-t border-slate-100 bg-slate-50/70 divide-y divide-slate-200/70">
            ${g.items.map(p => {
              const isExp = p.expiryDate && p.expiryDate < today && Number(p.quantity) > 0;
              const pJson = escapeHtml(JSON.stringify(p));
              return `
                <div class="px-3.5 py-2.5 flex justify-between items-center gap-2 text-sm">
                  <div class="flex-1 min-w-0">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="font-semibold text-slate-700">
                        ${p.variant ? `<span class="bg-blue-100 text-blue-800 text-xs px-2 py-0.5 rounded-full mr-1">${escapeHtml(p.variant)}</span>` : '<span class="text-slate-500 text-xs italic">Standard</span>'}
                      </span>
                      ${isExp ? `<span class="text-[10px] bg-red-100 text-red-700 px-1.5 py-0.5 rounded font-semibold">Po terminie</span>` : ''}
                    </div>
                    <div class="text-[11px] text-slate-500 mt-0.5 flex flex-wrap gap-x-2.5 gap-y-0.5">
                      <span><i class="fa-solid fa-location-dot mr-1"></i>${escapeHtml(p.location || 'Brak')}</span>
                      <span><i class="fa-regular fa-calendar mr-1"></i><b>${escapeHtml(p.expiryDate || '—')}</b></span>
                      ${p.barcode ? `<span class="text-[10px] text-slate-400 font-mono"><i class="fa-solid fa-barcode mr-1"></i>${escapeHtml(p.barcode)}</span>` : ''}
                    </div>
                  </div>
                  <div class="flex items-center gap-1">
                    <button onclick="event.stopPropagation(); changeQty('${p.id}', -1)" class="w-7 h-7 rounded bg-white border border-slate-300 hover:bg-slate-100 font-bold">-</button>
                    <div class="text-center min-w-[40px]">
                      <div class="font-bold text-xs">${p.quantity}</div>
                      <div class="text-[10px] text-slate-500">${escapeHtml(p.unit || 'szt')}</div>
                    </div>
                    <button onclick="event.stopPropagation(); changeQty('${p.id}', 1)" class="w-7 h-7 rounded bg-white border border-slate-300 hover:bg-slate-100 font-bold">+</button>
                  </div>
                  <div class="flex items-center gap-1">
                    <button onclick='event.stopPropagation(); editProduct(${pJson})' class="text-blue-600 text-xs p-1" title="Edytuj"><i class="fa-solid fa-pen"></i></button>
                    <button onclick="event.stopPropagation(); deleteProduct('${p.id}')" class="text-red-500 text-xs p-1" title="Usuń"><i class="fa-solid fa-trash"></i></button>
                  </div>
                </div>`;
            }).join('')}
            <div class="px-3.5 py-2 flex justify-end">
              <button onclick='event.stopPropagation(); duplicateProduct(${firstItemJson})' class="text-xs font-semibold text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 px-3 py-1 rounded-lg border border-emerald-200">
                <i class="fa-solid fa-plus mr-1"></i>Dodaj kolejną partię / wariant
              </button>
            </div>
          </div>` : ''}
      </div>`;
  }).join('');
}
