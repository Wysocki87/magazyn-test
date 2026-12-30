import { state } from './state.js';
import { db, ref, push } from './firebase.js';
import { escapeHtml, rotateImageFile, mapCategoryFromOff } from './utils.js';

let html5QrCode = null;

export async function lookupOpenFoodFacts() {
  const code = document.getElementById('barcode').value.trim();
  const status = document.getElementById('offStatus');
  if (!code) {
    status.textContent = "Wpisz lub zeskanuj kod.";
    return;
  }

  const localMatch = state.products.find(p => (p.barcode || '').trim() === code);
  if (localMatch) {
    document.getElementById('name').value = localMatch.name || '';
    document.getElementById('variant').value = localMatch.variant || '';
    document.getElementById('category').value = localMatch.category || '';
    document.getElementById('location').value = localMatch.location || '';
    document.getElementById('unit').value = localMatch.unit || 'szt';
    document.getElementById('minStock').value = localMatch.minStock ?? 1;
    status.textContent = `1/5 Znaleziono w Twoim Firebase: "${localMatch.name}"!`;
    status.className = "text-xs text-emerald-600 mt-1 font-medium";
    return;
  }

  const similarLocal = code.length >= 6
    ? state.products.find(p => p.barcode && p.barcode.startsWith(code.slice(0, 6)))
    : null;

  const applyProduct = async (name, rawCats, defaultCatFallback = '') => {
    if (name) document.getElementById('name').value = name;
    const mappedCat = mapCategoryFromOff(rawCats, name, state.categories) || defaultCatFallback;
    if (mappedCat) {
      const catSelect = document.getElementById('category');
      const exists = Array.from(catSelect.options).some(opt => opt.value.toLowerCase() === mappedCat.toLowerCase());
      if (!exists) {
        await push(ref(db, 'categories'), { name: mappedCat });
        const opt = document.createElement('option');
        opt.value = mappedCat;
        opt.textContent = mappedCat;
        catSelect.appendChild(opt);
      }
      catSelect.value = mappedCat;
    }
  };

  const sources = [
    { label: 'Open Food Facts', url: `https://world.openfoodfacts.org/api/v2/product/${code}.json`, fallbackCat: '' },
    { label: 'Open Beauty Facts', url: `https://world.openbeautyfacts.org/api/v2/product/${code}.json`, fallbackCat: 'Kosmetyki' },
    { label: 'Open Pet Food Facts', url: `https://world.openpetfoodfacts.org/api/v2/product/${code}.json`, fallbackCat: 'Dla zwierząt' },
    { label: 'Open Products Facts', url: `https://world.openproductsfacts.org/api/v2/product/${code}.json`, fallbackCat: '' }
  ];

  for (let i = 0; i < sources.length; i++) {
    const src = sources[i];
    status.textContent = `${i + 2}/5 Szukam w ${src.label}...`;
    status.className = "text-xs text-slate-500 mt-1";
    try {
      const res = await fetch(src.url);
      const json = await res.json();
      if (json.status === 1 && json.product) {
        const prodName = json.product.product_name_pl || json.product.product_name || '';
        await applyProduct(prodName, json.product.categories, src.fallbackCat);
        status.textContent = `Znaleziono w ${src.label}!` + (similarLocal ? ` (Podobny w bazie: ${similarLocal.name})` : '');
        status.className = "text-xs text-emerald-600 mt-1 font-medium";
        return;
      }
    } catch {}
  }

  let msg = `Nie znaleziono w żadnej z 5 baz. <a href="https://www.google.com/search?q=${encodeURIComponent(code)}" target="_blank" class="underline text-blue-600 font-semibold">Szukaj "${escapeHtml(code)}" w Google →</a>`;
  if (similarLocal) msg = `Podobny kod w Twojej bazie: <b>${escapeHtml(similarLocal.name)}</b>. ` + msg;
  status.innerHTML = msg;
  status.className = "text-xs text-amber-700 mt-1";
}

export async function scanBarcodeFromFile(event) {
  const file = event.target.files?.[0];
  const status = document.getElementById('offStatus');
  if (!file) return;
  stopScanner();
  const angles = [0, 180, 90, 270];
  let foundCode = null;
  for (const angle of angles) {
    status.textContent = angle === 0 ? "Odczytuję kod ze zdjęcia..." : `Obracam zdjęcie (${angle}°) i szukam kodu...`;
    status.className = "text-xs text-slate-500 mt-1";
    try {
      const testFile = angle === 0 ? file : await rotateImageFile(file, angle);
      const fileScanner = new Html5Qrcode("fileReaderTemp");
      const decodedText = await fileScanner.scanFile(testFile, false);
      fileScanner.clear();
      if (decodedText) {
        foundCode = decodedText;
        break;
      }
    } catch {}
  }
  if (foundCode) {
    document.getElementById('barcode').value = foundCode;
    status.textContent = `Odczytano kod: ${foundCode}`;
    status.className = "text-xs text-emerald-600 mt-1";
    lookupOpenFoodFacts();
  } else {
    status.textContent = "Nie udało się odczytać kodu (spróbuj wykadrować sam kod kreskowy).";
    status.className = "text-xs text-red-600 mt-1";
  }
  event.target.value = '';
}

export function startScanner() {
  document.getElementById('scannerContainer').classList.remove('hidden');
  html5QrCode = new Html5Qrcode("reader");
  html5QrCode.start(
    { facingMode: "environment" },
    { fps: 10, qrbox: { width: 250, height: 150 } },
    (decodedText) => {
      document.getElementById('barcode').value = decodedText;
      stopScanner();
      lookupOpenFoodFacts();
    },
    () => {}
  ).catch(() => {
    document.getElementById('offStatus').textContent = "Brak dostępu do kamery (wymagane HTTPS).";
  });
}

export function stopScanner() {
  if (html5QrCode && html5QrCode.isScanning) {
    html5QrCode.stop().then(() => {
      document.getElementById('scannerContainer').classList.add('hidden');
    }).catch(() => {});
  } else {
    document.getElementById('scannerContainer').classList.add('hidden');
  }
}
