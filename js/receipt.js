import { state } from './state.js';
import { db, ref, push } from './firebase.js';
import { escapeHtml, rotateImageFile, mapCategoryFromOff } from './utils.js';
import { renderDictSelects } from './settings.js';
import { scanReceiptItemExpiryFile } from './ocr-date.js';

let receiptVideoStream = null;
let activeReceiptBarcodeIdx = null;

export function openReceiptModal() {
  renderDictSelects();
  document.getElementById('receiptProgressWrap').classList.add('hidden');
  document.getElementById('receiptResultsWrap').classList.toggle('hidden', state.parsedReceiptItems.length === 0);
  document.getElementById('receiptModal').classList.remove('hidden');
}

export function closeReceiptModal() {
  stopReceiptScanner();
  document.getElementById('receiptModal').classList.add('hidden');
}

export function cancelAndClearReceipt() {
  stopReceiptScanner();
  state.parsedReceiptItems = [];
  document.getElementById('receiptItemsList').innerHTML = '';
  document.getElementById('receiptResultsWrap').classList.add('hidden');
  document.getElementById('receiptProgressWrap').classList.add('hidden');
  document.getElementById('receiptFileInput').value = '';
  document.getElementById('receiptModal').classList.add('hidden');
}

export function applyDefaultLocationToAllReceiptItems() {
  const defLoc = document.getElementById('receiptDefaultLocation').value;
  state.parsedReceiptItems.forEach(item => { item.location = defLoc; });
  renderReceiptItems();
}

function addOrMergeReceiptItem(map, result, rawName, qty, unit) {
  const cleanName = rawName.replace(/\s+/g, ' ').trim();
  if (cleanName.length < 2) return;

  const key = `${cleanName.toLowerCase()}__${unit}`;
  if (map.has(key)) {
    map.get(key).quantity = Number((map.get(key).quantity + qty).toFixed(3));
  } else {
    const itemObj = {
      checked: true,
      name: cleanName.charAt(0).toUpperCase() + cleanName.slice(1),
      variant: '',
      quantity: Number(qty.toFixed(3)),
      unit,
      category: mapCategoryFromOff('', cleanName, state.categories),
      location: document.getElementById('receiptDefaultLocation').value || '',
      expiryDate: '',
      barcode: '',
      opened: false,
      scanNote: ''
    };
    map.set(key, itemObj);
    result.push(itemObj);
  }
}

export function parseReceiptText(rawText) {
  const allLines = rawText
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.length >= 2);

  const footerStopRegex = /^(ptu\s*[a-e]\b|kwota\s*[a-e]\b|sprzeda[żz]\s*opodatk|suma\b|razem\b|opakowania\s*zwrotne|kaucja\b|p[łl]atno[śs][ćc]\b|karta\s*p[łl]atn|got[óo]wka\b|reszta\b|z\s*lidl\s*plus\s*zaoszcz|wykorzystane\s*kupony|oferty\s*lidl\s*plus|miejsce\s*zakupu|aby\s*zwr[óo]ci[ćc]|dzi[ęe]kujemy)/i;
  const ignoreLineRegex = /(adres\s*siedziby|siedziby:|sp\.\s*z\s*o\.?o|z\s*o\.?o\.?\s*sp\.?\s*k|sp\.?\s*k\.?|nr\s*rej:|bdo\b|\bnip\b|\bul\.|\bal\.|\b\d{2}-\d{3}\b|^\d{4}-\d{2}-\d{2}|^\d{2}:\d{2}|lidl\s*plus\s*kupon|lidl\s*plus\s*oferta|taniej\s*za\b|\d+\s*%\s*taniej|rabat|upust|oszcz[ęe]dz)/i;
  const priceQtyLineRegex = /^(\d+(?:[.,]\d+)?)\s*(kg|g|l|szt\.?|op\.?)?\s*[x*×]\s*(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d{2}))\s*([A-Ea-e])?$/;
  const singleLinePriceRegex = /^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(kg|g|l|szt\.?|op\.?)?\s*[x*×]\s*\d+(?:[.,]\d+)?\s+\d+[.,]\d{2}\s*[A-Ea-e]?$/;

  const result = [];
  const map = new Map();
  let lastValidName = '';

  for (let i = 0; i < allLines.length; i++) {
    const line = allLines[i];
    if (result.length > 0 && footerStopRegex.test(line)) break;
    if (ignoreLineRegex.test(line) || footerStopRegex.test(line)) {
      lastValidName = '';
      continue;
    }
    if (/^[-–—]\s*\d+[.,]\d{2}$/.test(line)) continue;

    const pqMatch = line.match(priceQtyLineRegex);
    if (pqMatch && lastValidName) {
      const qty = parseFloat(pqMatch[1].replace(',', '.')) || 1;
      const rawUnit = (pqMatch[2] || 'szt').toLowerCase().replace('.', '');
      const unit = ['kg', 'g', 'l', 'op', 'szt'].includes(rawUnit) ? rawUnit : 'szt';
      addOrMergeReceiptItem(map, result, lastValidName, qty, unit);
      lastValidName = '';
      continue;
    }

    const slMatch = line.match(singleLinePriceRegex);
    if (slMatch) {
      const namePart = slMatch[1].trim();
      const qty = parseFloat(slMatch[2].replace(',', '.')) || 1;
      const rawUnit = (slMatch[3] || 'szt').toLowerCase().replace('.', '');
      const unit = ['kg', 'g', 'l', 'op', 'szt'].includes(rawUnit) ? rawUnit : 'szt';
      if (!ignoreLineRegex.test(namePart) && namePart.length >= 3) {
        addOrMergeReceiptItem(map, result, namePart, qty, unit);
        lastValidName = '';
        continue;
      }
    }

    const lettersCount = (line.match(/[a-ząćęłńóśźżA-ZĄĆĘŁŃÓŚŹŻ]/g) || []).length;
    if (lettersCount >= 3) lastValidName = line;
  }

  return result;
}

export async function processReceiptImage(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  const wrap = document.getElementById('receiptProgressWrap');
  const statusText = document.getElementById('receiptStatusText');
  const percentText = document.getElementById('receiptPercent');
  const bar = document.getElementById('receiptProgressBar');

  wrap.classList.remove('hidden');
  bar.style.width = '0%';
  statusText.textContent = 'Ładowanie modelu języka polskiego...';
  percentText.textContent = '0%';

  try {
    const result = await Tesseract.recognize(file, 'pol', {
      logger: m => {
        if (m.status === 'recognizing text') {
          const p = Math.round((m.progress || 0) * 100);
          statusText.textContent = 'Odczytuję pozycje z paragonu...';
          percentText.textContent = `${p}%`;
          bar.style.width = `${p}%`;
        }
      }
    });

    state.parsedReceiptItems = parseReceiptText(result.data.text || '');
    statusText.textContent = state.parsedReceiptItems.length === 0
      ? 'Nie wykryto produktów. Możesz dodać je ręcznie poniżej.'
      : `Rozpoznano ${state.parsedReceiptItems.length} pozycji!`;
    renderReceiptItems();
    document.getElementById('receiptResultsWrap').classList.remove('hidden');
  } catch (err) {
    statusText.textContent = 'Błąd OCR: ' + err.message;
  } finally {
    event.target.value = '';
  }
}

export function onReceiptVariantInput(idx) {
  const item = state.parsedReceiptItems[idx];
  const input = document.getElementById(`receiptVariantInput_${idx}`);
  const box = document.getElementById(`receiptVariantSuggestions_${idx}`);
  if (!item || !input || !box) return;

  item.variant = input.value;
  const productName = (item.name || '').trim().toLowerCase();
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
      <button type="button" onmousedown="pickReceiptVariantSuggestion(${idx}, '${safe}')"
        class="w-full text-left px-2.5 py-1.5 hover:bg-emerald-50 text-xs text-slate-800 truncate">
        ${escapeHtml(v)}
      </button>
    `;
  }).join('');

  box.classList.remove('hidden');
}

export function pickReceiptVariantSuggestion(idx, val) {
  const item = state.parsedReceiptItems[idx];
  const input = document.getElementById(`receiptVariantInput_${idx}`);
  if (item) item.variant = val;
  if (input) input.value = val;
  hideReceiptVariantSuggestions(idx);
}

export function hideReceiptVariantSuggestions(idx) {
  const box = document.getElementById(`receiptVariantSuggestions_${idx}`);
  if (box) box.classList.add('hidden');
}

export function adjustReceiptQty(idx, delta) {
  const item = state.parsedReceiptItems[idx];
  if (!item) return;
  item.quantity = Math.max(0, Number(((Number(item.quantity) || 0) + delta).toFixed(3)));
  renderReceiptItems();
}

export async function startReceiptBarcodeScanner(idx) {
  const item = state.parsedReceiptItems[idx];
  if (!item) return;

  stopReceiptScanner();
  activeReceiptBarcodeIdx = idx;

  const wrap = document.getElementById('receiptScannerContainer');
  const reader = document.getElementById('receiptReader');
  document.getElementById('receiptScannerTitle').textContent = `Skanujesz kod (migawka) dla: ${item.name}`;

  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      item.scanNote = 'Brak obsługi kamery w przeglądarce (wymagane HTTPS).';
      renderReceiptItems();
      return;
    }

    receiptVideoStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    });

    reader.innerHTML = '';
    const video = document.createElement('video');
    video.id = 'receiptBarcodeVideoPreview';
    video.srcObject = receiptVideoStream;
    video.setAttribute('playsinline', 'true');
    video.muted = true;
    video.className = 'w-full h-52 sm:h-60 object-cover bg-black rounded-lg';
    reader.appendChild(video);

    wrap.classList.remove('hidden');
    await video.play();
  } catch (err) {
    stopReceiptScanner();
    item.scanNote = 'Brak dostępu do kamery: ' + err.message;
    renderReceiptItems();
  }
}

export function captureReceiptBarcodeSnapshot() {
  const video = document.getElementById('receiptBarcodeVideoPreview');
  const idx = activeReceiptBarcodeIdx;
  const item = idx !== null ? state.parsedReceiptItems[idx] : null;
  if (!video || !video.videoWidth || !item) return;

  item.scanNote = 'Analizuję zrobioną klatkę...';
  renderReceiptItems();

  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);

  canvas.toBlob(async (blob) => {
    if (!blob) {
      item.scanNote = 'Nie udało się pobrać klatki z kamery.';
      renderReceiptItems();
      return;
    }

    const file = new File([blob], 'receipt-snapshot.jpg', { type: 'image/jpeg' });
    const angles = [0, 90, 180, 270];
    let foundCode = null;

    for (const angle of angles) {
      try {
        const testFile = angle === 0 ? file : await rotateImageFile(file, angle);
        const fileScanner = new Html5Qrcode('fileReaderTemp');
        const decodedText = await fileScanner.scanFile(testFile, false);
        fileScanner.clear();
        if (decodedText) {
          foundCode = decodedText;
          break;
        }
      } catch {}
    }

    if (foundCode) {
      item.barcode = foundCode;
      item.scanNote = `Odczytano kod: ${foundCode}`;
      stopReceiptScanner();
    } else {
      item.scanNote = 'Nie rozpoznano kodu. Ustaw bliżej/ostrzej i naciśnij migawkę ponownie.';
    }
    renderReceiptItems();
  }, 'image/jpeg', 0.92);
}

export function stopReceiptScanner() {
  if (receiptVideoStream) {
    receiptVideoStream.getTracks().forEach(t => t.stop());
    receiptVideoStream = null;
  }
  activeReceiptBarcodeIdx = null;
  const reader = document.getElementById('receiptReader');
  if (reader) reader.innerHTML = '';
  const wrap = document.getElementById('receiptScannerContainer');
  if (wrap) wrap.classList.add('hidden');
}

export async function scanReceiptItemBarcodeFile(event, idx) {
  const file = event.target.files?.[0];
  const item = state.parsedReceiptItems[idx];
  if (!file || !item) return;

  stopReceiptScanner();
  item.scanNote = 'Odczytuję kod ze zdjęcia...';
  renderReceiptItems();

  const angles = [0, 180, 90, 270];
  let foundCode = null;
  for (const angle of angles) {
    try {
      const testFile = angle === 0 ? file : await rotateImageFile(file, angle);
      const fileScanner = new Html5Qrcode('fileReaderTemp');
      const decodedText = await fileScanner.scanFile(testFile, false);
      fileScanner.clear();
      if (decodedText) { foundCode = decodedText; break; }
    } catch {}
  }

  if (foundCode) {
    item.barcode = foundCode;
    item.scanNote = `Odczytano kod: ${foundCode}`;
  } else {
    item.scanNote = 'Nie znaleziono kodu na zdjęciu.';
  }
  renderReceiptItems();
  event.target.value = '';
}

export function scanReceiptItemExpiry(event, idx) {
  scanReceiptItemExpiryFile(event, idx, renderReceiptItems);
}

export function renderReceiptItems() {
  const container = document.getElementById('receiptItemsList');
  const catOpts = (selected) => `<option value="">Kategoria...</option>` +
    state.categories.map(c => `<option value="${escapeHtml(c.name)}" ${c.name === selected ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('');
  const locOpts = (selected) => `<option value="">Lokalizacja...</option>` +
    state.locations.map(l => `<option value="${escapeHtml(l.name)}" ${l.name === selected ? 'selected' : ''}>${escapeHtml(l.name)}</option>`).join('');

  container.innerHTML = state.parsedReceiptItems.map((item, idx) => `
    <div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2 text-xs">
      <div class="flex items-center gap-1.5">
        <input type="checkbox" ${item.checked ? 'checked' : ''} onchange="state.parsedReceiptItems[${idx}].checked = this.checked" class="w-4 h-4 accent-emerald-600 shrink-0" />
        <input type="text" value="${escapeHtml(item.name)}" placeholder="Nazwa produktu"
          onchange="state.parsedReceiptItems[${idx}].name = this.value"
          class="flex-1 min-w-0 p-1.5 border rounded-lg bg-white font-semibold text-slate-800" />
        <button type="button" onclick="state.parsedReceiptItems.splice(${idx}, 1); renderReceiptItems();" class="text-red-500 hover:text-red-700 p-1 shrink-0" title="Usuń pozycję">
          <i class="fa-solid fa-trash"></i>
        </button>
      </div>

      <div class="relative">
        <input id="receiptVariantInput_${idx}" type="text" autocomplete="off"
          value="${escapeHtml(item.variant || '')}"
          placeholder="Wariant / typ (np. 3,2% bez laktozy)"
          oninput="onReceiptVariantInput(${idx})"
          onfocus="onReceiptVariantInput(${idx})"
          onblur="setTimeout(() => hideReceiptVariantSuggestions(${idx}), 180)"
          class="w-full p-1.5 border rounded-lg bg-white text-slate-700" />
        <div id="receiptVariantSuggestions_${idx}"
          class="hidden absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-40 max-h-40 overflow-y-auto divide-y divide-slate-100"></div>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        <div class="flex items-center">
          <button type="button" onclick="adjustReceiptQty(${idx}, -1)" class="px-2 py-1 bg-slate-200 hover:bg-slate-300 rounded-l-lg font-bold border border-r-0 border-slate-300">-</button>
          <input type="number" step="0.001" value="${item.quantity}"
            onchange="state.parsedReceiptItems[${idx}].quantity = Number(this.value)"
            class="w-14 p-1 border border-slate-300 bg-white text-center font-bold" />
          <button type="button" onclick="adjustReceiptQty(${idx}, 1)" class="px-2 py-1 bg-slate-200 hover:bg-slate-300 rounded-r-lg font-bold border border-l-0 border-slate-300">+</button>
        </div>
        <select onchange="state.parsedReceiptItems[${idx}].unit = this.value" class="p-1 border rounded-lg bg-white">
          ${['szt', 'kg', 'g', 'l', 'op'].map(u => `<option value="${u}" ${item.unit === u ? 'selected' : ''}>${u}</option>`).join('')}
        </select>
        <label class="flex items-center gap-1 bg-amber-50 border border-amber-200 px-2 py-1 rounded-lg cursor-pointer shrink-0 select-none">
          <input type="checkbox" ${item.opened ? 'checked' : ''}
            onchange="state.parsedReceiptItems[${idx}].opened = this.checked"
            class="w-3.5 h-3.5 accent-amber-600" />
          <span class="text-[11px] font-semibold text-amber-900">Otwarte</span>
        </label>
        <div class="flex-1 min-w-[140px] flex gap-1">
          <input type="date" value="${escapeHtml(item.expiryDate || '')}"
            onchange="state.parsedReceiptItems[${idx}].expiryDate = this.value"
            class="flex-1 min-w-0 p-1 border rounded-lg bg-white" title="Data przydatności" />
          <label class="bg-slate-700 hover:bg-slate-900 text-white px-2 py-1 rounded-lg cursor-pointer shrink-0 flex items-center justify-center" title="Skanuj datę ważności aparatem">
            <i class="fa-solid fa-camera text-[11px]"></i>
            <input type="file" accept="image/*" capture="environment" onchange="scanReceiptItemExpiry(event, ${idx})" class="hidden" />
          </label>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-1.5">
        <select onchange="state.parsedReceiptItems[${idx}].location = this.value" class="p-1.5 border rounded-lg bg-white">
          ${locOpts(item.location)}
        </select>
        <select onchange="state.parsedReceiptItems[${idx}].category = this.value" class="p-1.5 border rounded-lg bg-white">
          ${catOpts(item.category)}
        </select>
      </div>

      <div class="space-y-1">
        <div class="flex items-center gap-1">
          <input type="text" value="${escapeHtml(item.barcode || '')}" placeholder="Kod kreskowy EAN (opcjonalnie)"
            onchange="state.parsedReceiptItems[${idx}].barcode = this.value.trim()"
            class="flex-1 min-w-0 p-1.5 border rounded-lg bg-white font-mono text-[11px]" />
          <button type="button" onclick="startReceiptBarcodeScanner(${idx})" class="bg-slate-800 hover:bg-slate-900 text-white px-2.5 py-1.5 rounded-lg shrink-0" title="Skanuj kod kamerą (migawka)">
            <i class="fa-solid fa-barcode"></i>
          </button>
          <label class="bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1.5 rounded-lg cursor-pointer shrink-0 flex items-center justify-center" title="Wczytaj kod ze zdjęcia">
            <i class="fa-solid fa-image"></i>
            <input type="file" accept="image/*" onchange="scanReceiptItemBarcodeFile(event, ${idx})" class="hidden" />
          </label>
        </div>
        ${item.scanNote ? `<p class="text-[10px] text-emerald-700">${escapeHtml(item.scanNote)}</p>` : ''}
      </div>
    </div>
  `).join('');
}

export function addEmptyReceiptItem() {
  state.parsedReceiptItems.push({
    checked: true,
    name: 'Nowy produkt',
    variant: '',
    quantity: 1,
    unit: 'szt',
    category: '',
    location: document.getElementById('receiptDefaultLocation').value || '',
    expiryDate: '',
    barcode: '',
    opened: false,
    scanNote: ''
  });
  renderReceiptItems();
}

export async function saveReceiptItemsToFirebase() {
  const toSave = state.parsedReceiptItems.filter(i => i.checked && i.name.trim());
  if (toSave.length === 0) return alert('Zaznacz przynajmniej jedną pozycję.');
  const defaultLoc = document.getElementById('receiptDefaultLocation').value || '';
  const todayStr = new Date().toISOString().split('T')[0];

  await Promise.all(toSave.map(item => push(ref(db, 'products'), {
    barcode: (item.barcode || '').trim(),
    name: item.name.trim(),
    variant: (item.variant || '').trim(),
    category: item.category || mapCategoryFromOff('', item.name, state.categories),
    location: item.location || defaultLoc,
    quantity: Number(item.quantity) || 1,
    unit: item.unit || 'szt',
    minStock: 1,
    expiryDate: item.expiryDate || '',
    addedDate: todayStr,
    opened: Boolean(item.opened),
    openedDate: item.opened ? todayStr : ''
  })));

  cancelAndClearReceipt();
  alert(`Dodano ${toSave.length} produktów do magazynu!`);
}
