import { state } from './state.js';
import { extractDateFromText } from './utils.js';

function ensureCropModal() {
  let modal = document.getElementById('dateCropModal');
  if (modal) return modal;

  modal = document.createElement('div');
  modal.id = 'dateCropModal';
  modal.className = 'fixed inset-0 bg-black/80 hidden z-[60] flex items-center justify-center p-2 sm:p-4';
  modal.innerHTML = `
    <div class="bg-white rounded-xl w-full max-w-lg max-h-[94vh] flex flex-col p-3.5 sm:p-4 shadow-2xl space-y-3">
      <div class="flex justify-between items-center gap-2">
        <h3 class="text-sm sm:text-base font-bold text-slate-800">
          <i class="fa-solid fa-crop-simple mr-1.5 text-emerald-600"></i>Zaznacz datę na zdjęciu
        </h3>
        <button type="button" id="dateCropCloseBtn" class="text-slate-400 hover:text-slate-700 text-xl leading-none">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <p class="text-[11px] text-slate-500">
        Przeciągnij palcem lub myszką po zdjęciu, aby zaznaczyć ramką samą datę ważności.
      </p>

      <div class="relative flex-1 min-h-[220px] max-h-[60vh] overflow-hidden bg-slate-900 rounded-lg flex items-center justify-center select-none touch-none">
        <canvas id="dateCropCanvas" class="max-w-full max-h-[60vh] cursor-crosshair block touch-none"></canvas>
      </div>

      <div class="flex flex-wrap gap-2">
        <button type="button" id="dateCropScanBtn" class="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white py-2 px-3 rounded-lg font-bold text-xs sm:text-sm">
          <i class="fa-solid fa-magnifying-glass mr-1"></i>Skanuj zaznaczony fragment
        </button>
        <button type="button" id="dateCropFullBtn" class="bg-slate-200 hover:bg-slate-300 text-slate-800 py-2 px-3 rounded-lg font-semibold text-xs sm:text-sm">
          Całe zdjęcie
        </button>
        <button type="button" id="dateCropCancelBtn" class="bg-red-100 hover:bg-red-200 text-red-700 py-2 px-3 rounded-lg font-semibold text-xs sm:text-sm">
          Anuluj
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  return modal;
}

function openDateCropper(file) {
  return new Promise((resolve, reject) => {
    const modal = ensureCropModal();
    const canvas = document.getElementById('dateCropCanvas');
    const ctx = canvas.getContext('2d');
    const scanBtn = document.getElementById('dateCropScanBtn');
    const fullBtn = document.getElementById('dateCropFullBtn');
    const cancelBtn = document.getElementById('dateCropCancelBtn');
    const closeBtn = document.getElementById('dateCropCloseBtn');

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    let sel = null;
    let isDrawing = false;
    let startX = 0;
    let startY = 0;

    const cleanup = () => {
      modal.classList.add('hidden');
      canvas.onpointerdown = null;
      canvas.onpointermove = null;
      canvas.onpointerup = null;
      canvas.onpointercancel = null;
      scanBtn.onclick = null;
      fullBtn.onclick = null;
      cancelBtn.onclick = null;
      closeBtn.onclick = null;
      URL.revokeObjectURL(objectUrl);
    };

    const drawScene = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      if (sel && Math.abs(sel.w) > 5 && Math.abs(sel.h) > 5) {
        const x = sel.w < 0 ? sel.x + sel.w : sel.x;
        const y = sel.h < 0 ? sel.y + sel.h : sel.y;
        const w = Math.abs(sel.w);
        const h = Math.abs(sel.h);

        // Przyciemnienie obszaru poza zaznaczeniem
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.fillRect(0, 0, canvas.width, y);
        ctx.fillRect(0, y + h, canvas.width, canvas.height - (y + h));
        ctx.fillRect(0, y, x, h);
        ctx.fillRect(x + w, y, canvas.width - (x + w), h);

        // Wyraźna ramka
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = Math.max(2, Math.round(canvas.width / 220));
        ctx.strokeRect(x, y, w, h);
      }
    };

    const getCanvasPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      return {
        x: Math.max(0, Math.min(canvas.width, (e.clientX - rect.left) * scaleX)),
        y: Math.max(0, Math.min(canvas.height, (e.clientY - rect.top) * scaleY))
      };
    };

    img.onload = () => {
      const maxDim = 1200;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      drawScene();
      modal.classList.remove('hidden');

      canvas.onpointerdown = (e) => {
        e.preventDefault();
        canvas.setPointerCapture(e.pointerId);
        const pos = getCanvasPos(e);
        startX = pos.x;
        startY = pos.y;
        sel = { x: startX, y: startY, w: 0, h: 0 };
        isDrawing = true;
        drawScene();
      };

      canvas.onpointermove = (e) => {
        if (!isDrawing) return;
        e.preventDefault();
        const pos = getCanvasPos(e);
        sel = { x: startX, y: startY, w: pos.x - startX, h: pos.y - startY };
        drawScene();
      };

      const finishDraw = (e) => {
        if (!isDrawing) return;
        isDrawing = false;
        try { canvas.releasePointerCapture(e.pointerId); } catch {}
        drawScene();
      };

      canvas.onpointerup = finishDraw;
      canvas.onpointercancel = finishDraw;

      scanBtn.onclick = () => {
        if (!sel || Math.abs(sel.w) < 10 || Math.abs(sel.h) < 10) {
          cleanup();
          resolve(file);
          return;
        }
        const x = sel.w < 0 ? sel.x + sel.w : sel.x;
        const y = sel.h < 0 ? sel.y + sel.h : sel.y;
        const w = Math.abs(sel.w);
        const h = Math.abs(sel.h);

        // Przelicz współrzędne na oryginalną rozdzielczość zdjęcia
        const srcX = (x / canvas.width) * img.width;
        const srcY = (y / canvas.height) * img.height;
        const srcW = (w / canvas.width) * img.width;
        const srcH = (h / canvas.height) * img.height;

        const outCanvas = document.createElement('canvas');
        outCanvas.width = Math.max(1, Math.round(srcW));
        outCanvas.height = Math.max(1, Math.round(srcH));
        outCanvas.getContext('2d').drawImage(img, srcX, srcY, srcW, srcH, 0, 0, outCanvas.width, outCanvas.height);

        outCanvas.toBlob((blob) => {
          cleanup();
          if (!blob) return reject(new Error('Błąd wycinania fragmentu obrazu.'));
          resolve(blob);
        }, 'image/png');
      };

      fullBtn.onclick = () => {
        cleanup();
        resolve(file);
      };

      cancelBtn.onclick = closeBtn.onclick = () => {
        cleanup();
        resolve(null);
      };
    };

    img.onerror = () => {
      cleanup();
      reject(new Error('Nie udało się wczytać zdjęcia.'));
    };

    img.src = objectUrl;
  });
}

function preprocessImageForDateOcr(sourceBlob) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(sourceBlob);
    img.onload = () => {
      // Małe wycinki powiększamy dla lepszego odczytu cyfr przez Tesseract
      const targetMax = 1400;
      const maxSide = Math.max(img.width, img.height);
      const scale = maxSide < 500 ? Math.min(3, targetMax / maxSide) : Math.min(1, targetMax / maxSide);
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);

      const imgData = ctx.getImageData(0, 0, w, h);
      const d = imgData.data;

      let sum = 0;
      for (let i = 0; i < d.length; i += 4) {
        sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      }
      const avg = sum / (d.length / 4);
      const threshold = avg * 0.78;

      const bw = new Uint8Array(w * h);
      for (let i = 0, p = 0; i < d.length; i += 4, p++) {
        const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        bw[p] = gray < threshold ? 0 : 255;
      }

      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const p = y * w + x;
          const isDarkNear =
            bw[p] === 0 ||
            bw[p - 1] === 0 || bw[p + 1] === 0 ||
            bw[p - w] === 0 || bw[p + w] === 0;
          const val = isDarkNear ? 0 : 255;
          const idx = p * 4;
          d[idx] = d[idx + 1] = d[idx + 2] = val;
          d[idx + 3] = 255;
        }
      }

      ctx.putImageData(imgData, 0, 0);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error("Błąd przetwarzania obrazu"));
        resolve(blob);
      }, 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Błąd wczytywania wycinka."));
    };
    img.src = url;
  });
}

export async function ocrDateFromFile(fileOrBlob) {
  try {
    const processedBlob = await preprocessImageForDateOcr(fileOrBlob);
    const res1 = await Tesseract.recognize(processedBlob, 'eng', {
      tessedit_char_whitelist: '0123456789./- ',
      tessedit_pageseg_mode: '6'
    });
    const d1 = extractDateFromText(res1.data.text || '');
    if (d1) return d1;
  } catch {}

  const res2 = await Tesseract.recognize(fileOrBlob, 'eng');
  return extractDateFromText(res2.data.text || '');
}

export async function scanExpiryDateForModal(event) {
  const file = event.target.files?.[0];
  const status = document.getElementById('expiryOcrStatus');
  if (!file) return;
  event.target.value = '';

  try {
    const croppedBlob = await openDateCropper(file);
    if (!croppedBlob) return; // Użytkownik anulował

    status.textContent = 'Odczytuję datę...';
    status.className = 'text-[10px] text-slate-500 mt-0.5';
    status.classList.remove('hidden');

    const dateStr = await ocrDateFromFile(croppedBlob);
    if (dateStr) {
      document.getElementById('expiryDate').value = dateStr;
      status.textContent = `Odczytano: ${dateStr}`;
      status.className = 'text-[10px] text-emerald-700 mt-0.5 font-medium';
    } else {
      status.textContent = 'Nie wykryto daty. Spróbuj zaznaczyć ją ciaśniej.';
      status.className = 'text-[10px] text-amber-700 mt-0.5';
    }
  } catch (err) {
    status.textContent = 'Błąd OCR: ' + err.message;
    status.className = 'text-[10px] text-red-600 mt-0.5';
    status.classList.remove('hidden');
  }
}

export async function scanReceiptItemExpiryFile(event, idx, renderReceiptItemsCb) {
  const file = event.target.files?.[0];
  const item = state.parsedReceiptItems[idx];
  if (!file || !item) return;
  event.target.value = '';

  try {
    const croppedBlob = await openDateCropper(file);
    if (!croppedBlob) return; // Użytkownik anulował

    item.scanNote = 'Odczytuję datę ważności...';
    renderReceiptItemsCb();

    const dateStr = await ocrDateFromFile(croppedBlob);
    if (dateStr) {
      item.expiryDate = dateStr;
      item.scanNote = `Odczytano datę: ${dateStr}`;
    } else {
      item.scanNote = 'Nie rozpoznano daty w zaznaczonym fragmencie.';
    }
  } catch {
    item.scanNote = 'Błąd odczytu daty.';
  }
  renderReceiptItemsCb();
}
