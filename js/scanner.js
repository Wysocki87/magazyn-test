import { state } from './state.js';
import { rotateImageFile, mapCategoryFromOff } from './utils.js';

let videoStream = null;

function findLocalProductByBarcode(code) {
  if (!code) return null;
  const clean = code.trim();
  const matches = state.products.filter(p => (p.barcode || '').trim() === clean);
  if (matches.length === 0) return null;
  matches.sort((a, b) => (b.addedDate || '').localeCompare(a.addedDate || ''));
  return matches[0];
}

function applyProductDataToModal(p, sourceLabel) {
  document.getElementById('name').value = p.name || '';
  if (p.variant !== undefined) document.getElementById('variant').value = p.variant || '';
  if (p.category) document.getElementById('category').value = p.category;
  if (p.location) document.getElementById('location').value = p.location;
  if (p.unit) document.getElementById('unit').value = p.unit;
  if (p.minStock !== undefined) document.getElementById('minStock').value = p.minStock;
  document.getElementById('offStatus').textContent = sourceLabel;
}

export async function lookupOpenFoodFacts() {
  const code = document.getElementById('barcode').value.trim();
  const status = document.getElementById('offStatus');
  if (!code) return;

  status.textContent = 'Szukam w Twoim magazynie...';
  const localHit = findLocalProductByBarcode(code);
  if (localHit) {
    applyProductDataToModal(localHit, `Znaleziono w Twoim magazynie: ${localHit.name}`);
    return;
  }

  status.textContent = 'Brak w magazynie. Szukam w bazach Open Food Facts...';
  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v0/product/${code}.json`);
    const data = await res.json();
    if (data.status === 1 && data.product) {
      const p = data.product;
      const name = p.product_name_pl || p.product_name || '';
      document.getElementById('name').value = name;
      document.getElementById('category').value = mapCategoryFromOff(p.categories || '', name, state.categories);
      status.textContent = 'Znaleziono w Open Food Facts!';
      return;
    }

    const res2 = await fetch(`https://world.openproductsfacts.org/api/v0/product/${code}.json`);
    const data2 = await res2.json();
    if (data2.status === 1 && data2.product) {
      const p = data2.product;
      document.getElementById('name').value = p.product_name_pl || p.product_name || '';
      status.textContent = 'Znaleziono w Open Products Facts!';
      return;
    }

    status.textContent = 'Nie znaleziono produktu. Wpisz nazwę ręcznie (kolejny raz podpowie z magazynu).';
  } catch {
    status.textContent = 'Błąd połączenia z bazą zewnętrzną.';
  }
}

export async function scanBarcodeFromFile(event) {
  const file = event.target.files?.[0];
  const status = document.getElementById('offStatus');
  if (!file) return;

  stopScanner();
  status.textContent = 'Odczytuję kod ze zdjęcia...';

  const angles = [0, 180, 90, 270];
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
    document.getElementById('barcode').value = foundCode;
    status.textContent = `Odczytano kod: ${foundCode}`;
    lookupOpenFoodFacts();
  } else {
    status.textContent = 'Nie wykryto kodu na zdjęciu.';
  }
  event.target.value = '';
}

export async function startScanner() {
  const status = document.getElementById('offStatus');
  const container = document.getElementById('scannerContainer');
  const reader = document.getElementById('reader');

  stopScanner();

  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      status.textContent = 'Twoja przeglądarka nie obsługuje podglądu kamery (wymagane HTTPS).';
      return;
    }

    videoStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    });

    reader.innerHTML = '';
    const video = document.createElement('video');
    video.id = 'barcodeVideoPreview';
    video.srcObject = videoStream;
    video.setAttribute('playsinline', 'true'); // wymagane na iOS Safari
    video.muted = true;
    video.className = 'w-full h-56 sm:h-64 object-cover bg-black rounded-lg';
    reader.appendChild(video);

    container.classList.remove('hidden');
    await video.play();
    status.textContent = 'Wyceluj w kod kreskowy i naciśnij „Zrób zdjęcie (migawka)”.';
  } catch (err) {
    stopScanner();
    status.textContent = 'Brak dostępu do kamery: ' + err.message;
  }
}

export async function captureBarcodeSnapshot() {
  const video = document.getElementById('barcodeVideoPreview');
  const status = document.getElementById('offStatus');
  if (!video || !video.videoWidth) {
    status.textContent = 'Kamera nie jest jeszcze gotowa.';
    return;
  }

  status.textContent = 'Analizuję zrobioną klatkę...';

  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);

  canvas.toBlob(async (blob) => {
    if (!blob) {
      status.textContent = 'Nie udało się pobrać klatki z kamery.';
      return;
    }

    const file = new File([blob], 'snapshot.jpg', { type: 'image/jpeg' });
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
      document.getElementById('barcode').value = foundCode;
      status.textContent = `Odczytano kod: ${foundCode}`;
      stopScanner();
      lookupOpenFoodFacts();
    } else {
      status.textContent = 'Nie rozpoznano kodu na klatce. Ustaw kod bliżej/ostrzej i kliknij migawkę ponownie.';
    }
  }, 'image/jpeg', 0.92);
}

export function stopScanner() {
  if (videoStream) {
    videoStream.getTracks().forEach(t => t.stop());
    videoStream = null;
  }
  const reader = document.getElementById('reader');
  if (reader) reader.innerHTML = '';
  const container = document.getElementById('scannerContainer');
  if (container) container.classList.add('hidden');
}
