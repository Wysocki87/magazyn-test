import { state } from './state.js';
import { db, ref, push, set, update, remove } from './firebase.js';
import { escapeHtml, getDaysDiff, formatExpiryBadge } from './utils.js';
import { renderDictSelects } from './settings.js';
import { stopScanner } from './scanner.js';

export function onSearchInput() {
  const input = document.getElementById('searchInput');
  const query = input.value.trim().toLowerCase();
  document.getElementById('clearSearchBtn').classList.toggle('hidden', input.value.length === 0);
  renderSuggestions(query);
  render();
}

function renderSuggestions(query) {
  const box = document.getElementById('searchSuggestions');
  const source = state.currentTab === 'archive' ? state.archivedProducts : state.products;
  const uniqueMap = new Map();

  for (const p of source) {
    const name = (p.name || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const variant = (p.variant || '').trim();
    const loc = (p.location || '').trim();
    const barcode = (p.barcode || '').trim();

    if (query) {
      const hay = `${name} ${variant} ${loc} ${barcode}`.toLowerCase();
      if (!hay.includes(query)) continue;
    }

    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, { name, count: 0, totalQty: 0, unit: p.unit || 'szt', variants: new Set() });
    }
    const entry = uniqueMap.get(key);
    entry.count++;
    entry.totalQty += Number(p.quantity) || 0;
    if (variant) entry.variants.add(variant);
  }

  const list = Array.from(uniqueMap.values())
    .sort((a, b) => a.name.localeCompare(b.name, 'pl'))
    .slice(0, 12);

  if (list.length === 0) {
    box.classList.add('hidden');
    return;
  }

  box.innerHTML = list.map(entry => {
    const safeName = entry.name.replace(/'/g, "\\'");
    const vars = Array.from(entry.variants).slice(0, 2).join(', ');
    return `
      <button type="button" onmousedown="pickSuggestion('${safeName}')"
        class="w-full text-left px-3 py-2 hover:bg-emerald-50 flex items-center justify-between gap-2 text-sm">
        <div class="truncate">
          <span class="font-medium text-slate-800">${escapeHtml(entry.name)}</span>
          ${vars ? `<span class="text-xs text-slate-400 ml-1.5">${escapeHtml(vars)}</span>` : ''}
        </div>
        <span class="text-xs text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded shrink-0">
          ${Number(entry.totalQty.toFixed(2))} ${escapeHtml(entry.unit)}
        </span>
      </button>
    `;
  }).join('');

  box.classList.remove('hidden');
}

export function pickSuggestion(name) {
  const input = document.getElementById('searchInput');
  input.value = name;
  document.getElementById('clearSearchBtn').classList.remove('hidden');
  hideSuggestions();
  state.expandedGroups.add(name.toLowerCase());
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
  const query = input.value.trim().toLowerCase();

  const map = new Map();
  for (const p of state.products) {
    const name = (p.name || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (query && !key.includes(query)) continue;
    if (!map.has(key)) map.set(key, name);
  }

  const list = Array.from(map.values())
    .sort((a, b) => a.localeCompare(b, 'pl'))
    .slice(0, 10);

  if (list.length === 0) {
    box.classList.add('hidden');
    return;
  }

  box.innerHTML = list.map(name => {
    const safe = name.replace(/'/g, "\\'");
    return `
      <button type="button" onmousedown="pickNameSuggestion('${safe}')"
        class="w-full text-left px-3 py-2 hover:bg-emerald-50 text-sm text-slate-800 truncate">
        ${escapeHtml(name)}
      </button>
    `;
  }).join('');
  box.classList.remove('hidden');
}

export function pickNameSuggestion(val) {
  document.getElementById('name').value = val;
  hideNameSuggestions();
}

export function hideNameSuggestions() {
  document.getElementById('nameSuggestions').classList.add('hidden');
}

export function onVariantInput() {
  const input = document.getElementById('variant');
  const box = document.getElementById('variantSuggestions');
  const productName = document.getElementById('name').value.trim().toLowerCase();
  const q = input.value.trim().toLowerCase();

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
  document.getElementById('variantSuggestions').classList.add('hidden');
}

export function toggleLocationFilter(locName) {
  const key = locName.toLowerCase();
  if (state.selectedLocationFilters.has(key)) {
    state.selectedLocationFilters.delete(key);
  } else {
    state.selectedLocationFilters.add(key);
  }
  renderLocationFilters();
  render();
}

export function clearLocationFilters() {
  state.selectedLocationFilters.clear();
  renderLocationFilters();
  render();
}

export function renderLocationFilters() {
  const container = document.getElementById('locationFilters');
  if (!container) return;

  const allLocNames = new Set(state.locations.map(l => l.name));
  state.products.forEach(p => { if (p.location) allLocNames.add(p.location); });
  const sorted = Array.from(allLocNames).sort((a, b) => a.localeCompare(b, 'pl'));

  if (sorted.length === 0) {
    container.innerHTML = '';
    return;
  }

  const allActive = state.selectedLocationFilters.size === 0;
  let html = `
    <button type="button" onclick="clearLocationFilters()"
      class="px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 border transition ${allActive ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'}">
      Wszystkie
    </button>
  `;

  html += sorted.map(loc => {
    const isActive = state.selectedLocationFilters.has(loc.toLowerCase());
    const safe = loc.replace(/'/g, "\\'");
    return `
      <button type="button" onclick="toggleLocationFilter('${safe}')"
        class="px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 border transition ${isActive ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'}">
        <i class="fa-solid fa-location-dot mr-1 text-[10px] ${isActive ? 'text-emerald-100' : 'text-slate-400'}"></i>${escapeHtml(loc)}
      </button>
    `;
  }).join('');

  container.innerHTML = html;
}

export function switchTab(tab) {
  state.currentTab = tab;
  const activeCls = "flex-1 py-2 rounded-lg font-semibold bg-emerald-600 text-white shadow text-xs sm:text-sm";
  const idleCls = "flex-1 py-2 rounded-lg font-semibold bg-white text-slate-700 shadow text-xs sm:text-sm";

  document.getElementById('tab-inventory').className = tab === 'inventory' ? activeCls : idleCls;
  document.getElementById('tab-shopping').className = tab === 'shopping' ? activeCls : idleCls;
  document.getElementById('tab-archive').className = tab === 'archive' ? activeCls : idleCls;

  document.getElementById('locationFiltersWrap').classList.toggle('hidden', tab === 'archive');
  render();
}

export function toggleGroup(key) {
  if (state.expandedGroups.has(key)) state.expandedGroups.delete(key);
  else state.expandedGroups.add(key);
  render();
}

function getShoppingItemsToBuy() {
  const byName = new Map();
  for (const p of state.products) {
    const k = (p.name || 'Bez nazwy').trim().toLowerCase();
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(p);
  }
  const toBuy = [];
  for (const items of byName.values()) {
    const totalQty = items.reduce((s, x) => s + (Number(x.quantity) || 0), 0);
    const maxMinStock = Math.max(...items.map(x => Number(x.minStock) || 0));
    if (totalQty <= maxMinStock) {
      toBuy.push({
        name: items[0].name || 'Bez nazwy',
        unit: items[0].unit || 'szt',
        totalQty,
        maxMinStock
      });
    }
  }
  return toBuy.sort((a, b) => a.name.localeCompare(b.name, 'pl'));
}

function buildShoppingListText() {
  const items = getShoppingItemsToBuy();
  if (items.length === 0) return '';
  const lines = items.map(it => {
    const need = Math.max(1, Math.ceil((it.maxMinStock + 1) - it.totalQty));
    return `- ${it.name} (stan: ${Number(it.totalQty.toFixed(2))} ${it.unit}, warto dokupić: ~${need} ${it.unit})`;
  });
  return `Lista zakupów (${new Date().toLocaleDateString('pl-PL')}):\n${lines.join('\n')}`;
}

export async function copyShoppingList() {
  const text = buildShoppingListText();
  if (!text) return;
  const feedback = document.getElementById('copyFeedback');
  try {
    await navigator.clipboard.writeText(text);
    feedback.innerHTML = `<i class="fa-solid fa-check mr-1 text-emerald-600"></i>Skopiowano do schowka!`;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    feedback.innerHTML = `<i class="fa-solid fa-check mr-1 text-emerald-600"></i>Skopiowano do schowka!`;
  }
  setTimeout(() => {
    feedback.innerHTML = `<i class="fa-solid fa-basket-shopping mr-1"></i>Gotowe do wysłania`;
  }, 2500);
}

export async function shareShoppingList() {
  const text = buildShoppingListText();
  if (!text) return;
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Lista zakupów', text });
    } catch {}
  } else {
    copyShoppingList();
  }
}

export function adjustModalQty(delta) {
  const input = document.getElementById('quantity');
  const current = Number(input.value) || 0;
  input.value = Math.max(0, Number((current + delta).toFixed(2)));
}

export async function changeQty(id, delta) {
  const p = state.products.find(x => x.id === id);
  if (!p) return;
  const newQty = Math.max(0, Number(((Number(p.quantity) || 0) + delta).toFixed(2)));
  await update(ref(db, `products/${id}`), { quantity: newQty });
}

// Zapis produktu do archiwum
async function archiveProductData(productObj, qtyRemoved, reason = 'deleted') {
  const { id, ...rest } = productObj;
  await push(ref(db, 'archive'), {
    ...rest,
    quantity: Number(qtyRemoved.toFixed(2)),
    archivedDate: new Date().toISOString().split('T')[0],
    archivedAt: Date.now(),
    reason // 'used' | 'deleted'
  });
}

// Przycisk "Otwieram" -> wyciąga 1 sztukę i oznacza jako otwarte
export async function openOneProduct(id) {
  const p = state.products.find(x => x.id === id);
  if (!p) return;
  const currentQty = Number(p.quantity) || 0;
  if (currentQty <= 0) return;
  const todayStr = new Date().toISOString().split('T')[0];

  if (currentQty <= 1) {
    await update(ref(db, `products/${id}`), {
      opened: true,
      openedDate: todayStr
    });
  } else {
    const newQty = Number((currentQty - 1).toFixed(2));
    await update(ref(db, `products/${id}`), { quantity: newQty });
    const { id: _id, ...rest } = p;
    await push(ref(db, 'products'), {
      ...rest,
      quantity: 1,
      opened: true,
      openedDate: todayStr
    });
  }
}

// Przycisk "Zużyte" -> wyciąga 1 sztukę i usuwa z magazynu (przenosi do archiwum)
export async function consumeOneProduct(id) {
  const p = state.products.find(x => x.id === id);
  if (!p) return;
  const currentQty = Number(p.quantity) || 0;
  if (currentQty <= 0) return;

  const removedQty = Math.min(1, currentQty);
  await archiveProductData(p, removedQty, 'used');

  const newQty = Number((currentQty - 1).toFixed(2));
  if (newQty <= 0) {
    await remove(ref(db, `products/${id}`));
  } else {
    await update(ref(db, `products/${id}`), { quantity: newQty });
  }
}

// Usunięcie całej partii -> przenosi do archiwum
export async function deleteProduct(id) {
  const p = state.products.find(x => x.id === id);
  if (!p) return;
  if (confirm(`Usunąć tę partię „${p.name}” z magazynu? (Trafi do archiwum)`)) {
    await archiveProductData(p, Number(p.quantity) || 0, 'deleted');
    await remove(ref(db, `products/${id}`));
  }
}

// Przywrócenie produktu z archiwum do magazynu
export async function restoreFromArchive(archiveId) {
  const a = state.archivedProducts.find(x => x.id === archiveId);
  if (!a) return;
  const { id, archivedDate, archivedAt, reason, ...productData } = a;
  await push(ref(db, 'products'), {
    ...productData,
    quantity: Number(productData.quantity) || 1
  });
  await remove(ref(db, `archive/${archiveId}`));
}

// Trwałe usunięcie z archiwum
export async function deleteFromArchive(archiveId) {
  if (confirm('Trwale usunąć tę pozycję z archiwum?')) {
    await remove(ref(db, `archive/${archiveId}`));
  }
}

export function openModal() {
  renderDictSelects();
  document.getElementById('productForm').reset();
  document.getElementById('editId').value = '';
  document.getElementById('modalTitle').textContent = 'Dodaj produkt';
  document.getElementById('offStatus').textContent = '';
  document.getElementById('expiryOcrStatus').classList.add('hidden');
  document.getElementById('expiryOcrPreview').classList.add('hidden');
  document.getElementById('addedDate').value = new Date().toISOString().split('T')[0];
  const openedEl = document.getElementById('opened');
  if (openedEl) openedEl.checked = false;
  hideNameSuggestions();
  hideVariantSuggestions();
  document.getElementById('productModal').classList.remove('hidden');
}

export function closeModal() {
  stopScanner();
  hideNameSuggestions();
  hideVariantSuggestions();
  document.getElementById('productModal').classList.add('hidden');
}

export function editProduct(id) {
  const p = state.products.find(x => x.id === id);
  if (!p) return;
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
  const openedEl = document.getElementById('opened');
  if (openedEl) openedEl.checked = Boolean(p.opened);
}

export function duplicateProduct(id) {
  const p = state.products.find(x => x.id === id);
  if (!p) return;
  openModal();
  document.getElementById('modalTitle').textContent = 'Dodaj kolejną partię';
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
  const openedEl = document.getElementById('opened');
  if (openedEl) openedEl.checked = false;
}

function renderArchiveView(container, query) {
  let list = [...state.archivedProducts];
  if (query) {
    list = list.filter(p =>
      (p.name || '').toLowerCase().includes(query) ||
      (p.variant || '').toLowerCase().includes(query) ||
      (p.location || '').toLowerCase().includes(query) ||
      (p.barcode || '').toLowerCase().includes(query)
    );
  }
  list.sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0));

  if (list.length === 0) {
    container.innerHTML = `<div class="bg-white p-8 rounded-xl text-center text-slate-400 shadow">Archiwum jest puste.</div>`;
    return;
  }

  container.innerHTML = list.map(p => {
    const reasonBadge = p.reason === 'used'
      ? `<span class="text-[11px] bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded font-semibold">Zużyte</span>`
      : `<span class="text-[11px] bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded font-semibold">Usunięte</span>`;

    return `
      <div class="bg-white rounded-xl p-3.5 shadow border border-slate-200 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="font-bold text-slate-800">${escapeHtml(p.name || 'Bez nazwy')}</span>
            ${p.variant ? `<span class="text-xs bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded font-medium">${escapeHtml(p.variant)}</span>` : ''}
            ${reasonBadge}
          </div>
          <div class="text-xs text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
            <span><i class="fa-solid fa-box mr-1"></i>${Number((Number(p.quantity) || 0).toFixed(2))} ${escapeHtml(p.unit || 'szt')}</span>
            ${p.location ? `<span><i class="fa-solid fa-location-dot mr-1"></i>${escapeHtml(p.location)}</span>` : ''}
            <span><i class="fa-solid fa-clock-rotate-left mr-1"></i>${escapeHtml(p.archivedDate || '')}</span>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button onclick="restoreFromArchive('${p.id}')" class="bg-emerald-100 hover:bg-emerald-200 text-emerald-800 px-2.5 py-1.5 rounded-lg text-xs font-semibold" title="Przywróć do magazynu">
            <i class="fa-solid fa-rotate-left mr-1"></i>Przywróć
          </button>
          <button onclick="deleteFromArchive('${p.id}')" class="text-slate-400 hover:text-red-600 p-1.5" title="Usuń trwale">
            <i class="fa-solid fa-trash"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

export function render() {
  const query = document.getElementById('searchInput').value.toLowerCase().trim();
  const sortBy = document.getElementById('sortSelect').value;

  const shoppingItems = getShoppingItemsToBuy();
  const byNameAll = new Map();
  for (const p of state.products) {
    const k = (p.name || 'Bez nazwy').trim().toLowerCase();
    if (!byNameAll.has(k)) byNameAll.set(k, []);
    byNameAll.get(k).push(p);
  }

  document.getElementById('count-all').textContent = byNameAll.size;
  document.getElementById('count-shop').textContent = shoppingItems.length;
  const archiveCountEl = document.getElementById('count-archive');
  if (archiveCountEl) archiveCountEl.textContent = state.archivedProducts.length;

  const container = document.getElementById('productList');
  document.getElementById('shoppingActions').classList.toggle(
    'hidden',
    !(state.currentTab === 'shopping' && shoppingItems.length > 0)
  );

  if (state.currentTab === 'archive') {
    renderArchiveView(container, query);
    return;
  }

  const groupsMap = new Map();
  for (const p of state.products) {
    const key = (p.name || 'Bez nazwy').trim().toLowerCase();
    if (!groupsMap.has(key)) {
      groupsMap.set(key, { key, name: p.name || 'Bez nazwy', items: [] });
    }
    groupsMap.get(key).items.push(p);
  }

  let groups = Array.from(groupsMap.values()).map(g => {
    g.items.sort((a, b) => {
      if (!a.expiryDate && !b.expiryDate) return 0;
      if (!a.expiryDate) return 1;
      if (!b.expiryDate) return -1;
      return a.expiryDate.localeCompare(b.expiryDate);
    });

    const totalQty = g.items.reduce((s, x) => s + (Number(x.quantity) || 0), 0);
    const maxMinStock = Math.max(...g.items.map(x => Number(x.minStock) || 0));
    const unit = g.items[0].unit || 'szt';
    const earliestExpiry = g.items.find(x => x.expiryDate)?.expiryDate || '';
    const uniqueLocations = [...new Set(g.items.map(x => x.location).filter(Boolean))];
    const uniqueVariants = [...new Set(g.items.map(x => x.variant).filter(Boolean))];
    const openedCount = g.items.filter(x => x.opened).length;
    const isLow = totalQty <= maxMinStock;

    return { ...g, totalQty, maxMinStock, unit, earliestExpiry, uniqueLocations, uniqueVariants, openedCount, isLow };
  });

  if (state.currentTab === 'shopping') groups = groups.filter(g => g.isLow);

  if (state.selectedLocationFilters.size > 0) {
    groups = groups.filter(g =>
      g.items.some(p => p.location && state.selectedLocationFilters.has(p.location.toLowerCase()))
    );
  }

  if (query) {
    groups = groups.filter(g =>
      g.name.toLowerCase().includes(query) ||
      g.items.some(p =>
        (p.variant || '').toLowerCase().includes(query) ||
        (p.location || '').toLowerCase().includes(query) ||
        (p.category || '').toLowerCase().includes(query) ||
        (p.barcode || '').toLowerCase().includes(query)
      )
    );
  }

  groups.sort((a, b) => {
    if (sortBy === 'name') return a.name.localeCompare(b.name, 'pl');
    if (sortBy === 'location') {
      const la = (a.uniqueLocations[0] || '').toLowerCase();
      const lb = (b.uniqueLocations[0] || '').toLowerCase();
      return la.localeCompare(lb, 'pl');
    }
    if (!a.earliestExpiry && !b.earliestExpiry) return 0;
    if (!a.earliestExpiry) return 1;
    if (!b.earliestExpiry) return -1;
    return a.earliestExpiry.localeCompare(b.earliestExpiry);
  });

  if (groups.length === 0) {
    container.innerHTML = `<div class="bg-white p-8 rounded-xl text-center text-slate-400 shadow">Brak produktów do wyświetlenia.</div>`;
    return;
  }

  container.innerHTML = groups.map(g => {
    const isExpanded = state.expandedGroups.has(g.key);
    const earliestDiff = getDaysDiff(g.earliestExpiry);
    const expiryBadge = formatExpiryBadge(g.earliestExpiry);
    const safeKey = g.key.replace(/'/g, "\\'");

    let borderColor = 'border-emerald-500';
    if (earliestDiff !== null && earliestDiff < 0) borderColor = 'border-red-600';
    else if (earliestDiff !== null && earliestDiff <= 7) borderColor = 'border-orange-400';
    else if (g.isLow) borderColor = 'border-amber-400';

    const itemsHtml = g.items.map(p => {
      const b = formatExpiryBadge(p.expiryDate);
      const isOpened = Boolean(p.opened);
      return `
        <div class="pt-2.5 mt-2.5 border-t border-slate-100 flex flex-col gap-2">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                ${p.variant ? `<span class="text-xs font-bold bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded">${escapeHtml(p.variant)}</span>` : ''}
                ${isOpened ? `<span class="text-[11px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded"><i class="fa-solid fa-box-open mr-1"></i>Otwarte${p.openedDate ? ` (${escapeHtml(p.openedDate)})` : ''}</span>` : ''}
                ${p.location ? `<span class="text-xs text-slate-600"><i class="fa-solid fa-location-dot mr-1 text-slate-400"></i>${escapeHtml(p.location)}</span>` : ''}
                ${p.category ? `<span class="text-[11px] text-slate-400">• ${escapeHtml(p.category)}</span>` : ''}
              </div>
              <div class="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1">
                ${p.expiryDate ? `<span><i class="fa-regular fa-calendar mr-1"></i>${p.expiryDate}</span>` : '<span class="text-slate-400">Brak daty</span>'}
                ${b}
                ${p.barcode ? `<span class="font-mono text-[11px] text-slate-400"><i class="fa-solid fa-barcode mr-1"></i>${escapeHtml(p.barcode)}</span>` : ''}
              </div>
            </div>

            <div class="flex items-center gap-1 shrink-0">
              <button onclick="changeQty('${p.id}', -1)" class="w-7 h-7 bg-slate-200 hover:bg-slate-300 rounded-md font-bold text-sm">-</button>
              <span class="min-w-[44px] text-center font-bold text-xs">${Number((Number(p.quantity) || 0).toFixed(2))} ${escapeHtml(p.unit || 'szt')}</span>
              <button onclick="changeQty('${p.id}', 1)" class="w-7 h-7 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md font-bold text-sm">+</button>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-1.5">
            <div class="flex gap-1.5">
              ${!isOpened ? `
                <button onclick="openOneProduct('${p.id}')" class="bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1">
                  <i class="fa-solid fa-box-open"></i>Otwieram (1)
                </button>
              ` : ''}
              <button onclick="consumeOneProduct('${p.id}')" class="bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1">
                <i class="fa-solid fa-check"></i>Zużyte (1)
              </button>
            </div>
            <div class="flex items-center gap-1.5">
              <button onclick="duplicateProduct('${p.id}')" class="text-slate-400 hover:text-emerald-600 p-1 text-xs" title="Dodaj kolejną partię"><i class="fa-solid fa-copy"></i></button>
              <button onclick="editProduct('${p.id}')" class="text-slate-400 hover:text-blue-600 p-1 text-xs" title="Edytuj"><i class="fa-solid fa-pen"></i></button>
              <button onclick="deleteProduct('${p.id}')" class="text-slate-400 hover:text-red-600 p-1 text-xs" title="Usuń do archiwum"><i class="fa-solid fa-trash"></i></button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="bg-white rounded-xl p-3.5 shadow border-l-4 ${borderColor}">
        <div onclick="toggleGroup('${safeKey}')" class="cursor-pointer flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-1.5">
              <h3 class="font-bold text-base text-slate-800">${escapeHtml(g.name)}</h3>
              <span class="text-xs font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full">
                ${Number(g.totalQty.toFixed(2))} ${escapeHtml(g.unit)}
              </span>
              ${g.openedCount > 0 ? `<span class="text-[11px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-semibold">Otwarte: ${g.openedCount}</span>` : ''}
              ${g.isLow ? `<span class="text-[11px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded font-semibold">Dokup</span>` : ''}
            </div>
            <div class="text-xs text-slate-500 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1">
              <span>${g.items.length} ${g.items.length === 1 ? 'partia' : 'partie/i'}</span>
              ${g.uniqueVariants.length > 0 ? `<span>• ${escapeHtml(g.uniqueVariants.join(', '))}</span>` : ''}
              ${g.uniqueLocations.length > 0 ? `<span>• <i class="fa-solid fa-location-dot mr-0.5 text-slate-400"></i>${escapeHtml(g.uniqueLocations.join(', '))}</span>` : ''}
              ${expiryBadge}
            </div>
          </div>
          <i class="fa-solid fa-chevron-${isExpanded ? 'up' : 'down'} text-slate-400 shrink-0"></i>
        </div>
        ${isExpanded ? `<div class="mt-2">${itemsHtml}</div>` : ''}
      </div>
    `;
  }).join('');
}
