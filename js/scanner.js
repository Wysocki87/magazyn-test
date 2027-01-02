import { state } from './state.js';
import { rotateImageFile, mapCategoryFromOff } from './utils.js';

let videoStream = null;

export async function lookupOpenFoodFacts() {
  const code = document.getElementById('barcode').value.trim();
  const status = document.getElementById('offStatus');
  if (!code) {
    status.textContent = 'Wpisz lub zeskanuj kod kreskowy.';
    return;
  }

  const localMatch = state.products.find(p => (p.barcode || '').trim() === code);
  if (localMatch) {
    if (!document.getElementById('name').value) document.getElementById('name').value = localMatch.name || '';
    if (!document.getElementById('variant').value) document.getElementById('variant').value = localMatch.variant || '';
    if (localMatch.category) document.getElementById('category').value = localMatch.category;
    if (localMatch.location) document.getElementById('location').value = localMatch.location;
    if (localMatch.unit) document.getElementById('unit').value = localMatch.unit;
    status.textContent = 'Znaleziono w Twoim magazynie!';
    status.className = 'text-xs text-emerald-700 mt-1 font-medium';
    return;
  }

  status.textContent = 'Szukam w bazach Open Facts...';
  status.className = 'text-xs text-slate-500 mt-1';

  const endpoints = [
    `https://world.openfoodfacts.org/api/v0/product/${code}.json`,
    `https://world.openbeautyfacts.org/api/v0/product/${code}.json`,
    `https://world.openpetfoodfacts.org/api/v0/product/${code}.json`,
    `https://world.openproductsfacts.org/api/v0/product/${code}.json`
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url);
      const data = await res.json();
      if (data && data.status === 1 && data.product) {
        const p = data.product;
        const pName = p.product_name_pl || p.product_name || '';
        const pQty = p.quantity || '';
        if (pName && !document.getElementById('name').value) {
          document.getElementById('name').value = pName;
        }
        if (pQty && !document.getElementById('variant').value) {
          document.getElementById('variant').value = pQty;
        }
        const mappedCat = mapCategoryFromOff(p.categories || '', pName, state.categories);
        if (mappedCat) document.getElementById('category').value = mappedCat;

        status.textContent = `Znaleziono: ${pName || code}`;
        status.className = 'text-xs text-emerald-700 mt-1 font-medium';
        return;
      }
    } catch {}
  }

  status.textContent = 'Nie znaleziono produktu w bazach. Wpisz dane ręcznie.';
  status.className = 'text-xs text-amber-700 mt-1';
}

export async function startScanner() {
  stopScanner();
  const wrap = document.getElementById('scannerContainer');
  const reader = document.getElementById('reader');
  const status = document.getElementById('offStatus');

  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      status.textContent = 'Brak obsługi kamery w przeglądarce (wymagane HTTPS).';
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
    video.setAttribute('playsinline', 'true');
    video.muted = true;
    video.className = 'w-full h-56 object-cover bg-black rounded-lg';
    reader.appendChild(video);

    wrap.classList.remove('hidden');
    await video.play();
  } catch (err) {
    stopScanner();
    status.textContent = 'Brak dostępu do kamery: ' + err.message;
  }
}

export function captureBarcodeSnapshot() {
  const video = document.getElementById('barcodeVideoPreview');
  const status = document.getElementById('offStatus');
  if (!video || !video.videoWidth) return;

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
      stopScanner();
      lookupOpenFoodFacts();
    } else {
      status.textContent = 'Nie rozpoznano kodu. Ustaw bliżej/ostrzej i zrób zdjęcie ponownie.';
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
  const wrap = document.getElementById('scannerContainer');
  if (wrap) wrap.classList.add('hidden');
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
    lookupOpenFoodFacts();
  } else {
    status.textContent = 'Nie znaleziono kodu kreskowego na zdjęciu.';
  }
  event.target.value = '';
}
