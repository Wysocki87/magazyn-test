import { state } from './state.js';
import { extractDateFromText } from './utils.js';

function preprocessImageForDateOcr(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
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
      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error("Błąd przetwarzania obrazu"));
        resolve(blob);
      }, 'image/png');
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

export async function ocrDateFromFile(file) {
  try {
    const processedBlob = await preprocessImageForDateOcr(file);
    const res1 = await Tesseract.recognize(processedBlob, 'eng', {
      tessedit_char_whitelist: '0123456789./- ',
      tessedit_pageseg_mode: '6'
    });
    const d1 = extractDateFromText(res1.data.text || '');
    if (d1) return d1;
  } catch {}

  const res2 = await Tesseract.recognize(file, 'eng');
  return extractDateFromText(res2.data.text || '');
}

export async function scanExpiryDateForModal(event) {
  const file = event.target.files?.[0];
  const status = document.getElementById('expiryOcrStatus');
  if (!file) return;
  status.textContent = 'Odczytuję datę...';
  status.className = 'text-[10px] text-slate-500 mt-0.5';
  status.classList.remove('hidden');
  try {
    const dateStr = await ocrDateFromFile(file);
    if (dateStr) {
      document.getElementById('expiryDate').value = dateStr;
      status.textContent = `Odczytano: ${dateStr}`;
      status.className = 'text-[10px] text-emerald-700 mt-0.5 font-medium';
    } else {
      status.textContent = 'Nie wykryto daty. Zbliż bardziej samą datę.';
      status.className = 'text-[10px] text-amber-700 mt-0.5';
    }
  } catch (err) {
    status.textContent = 'Błąd OCR: ' + err.message;
    status.className = 'text-[10px] text-red-600 mt-0.5';
  } finally {
    event.target.value = '';
  }
}

export async function scanReceiptItemExpiryFile(event, idx, renderReceiptItemsCb) {
  const file = event.target.files?.[0];
  const item = state.parsedReceiptItems[idx];
  if (!file || !item) return;
  item.scanNote = 'Odczytuję datę ważności...';
  renderReceiptItemsCb();
  try {
    const dateStr = await ocrDateFromFile(file);
    if (dateStr) {
      item.expiryDate = dateStr;
      item.scanNote = `Odczytano datę: ${dateStr}`;
    } else {
      item.scanNote = 'Nie rozpoznano daty na zdjęciu.';
    }
  } catch {
    item.scanNote = 'Błąd odczytu daty.';
  }
  renderReceiptItemsCb();
  event.target.value = '';
}
