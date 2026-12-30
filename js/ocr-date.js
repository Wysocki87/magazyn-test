import { state } from './state.js';
import { extractDateFromText } from './utils.js';

let lastOcrDebug = null; // { cropBlob, previewDataUrl, rawText, timestamp }

function ensureCropModal() {
  let modal = document.getElementById('dateCropModal');
  if (modal) return modal;

  modal = document.createElement('div');
  modal.id = 'dateCropModal';
  modal.className = 'fixed inset-0 bg-black/80 hidden z-[60] flex items-center justify-center p-2 sm:p-4';
  modal.innerHTML = `
    <div class="bg-white rounded-xl w-full max-w-lg max-h-[94vh] flex flex-col p-3.5 sm:p-4 shadow-2xl space-y-2.5">
      <div class="flex justify-between items-center gap-2">
        <h3 class="text-sm sm:text-base font-bold text-slate-800">
          <i class="fa-solid fa-crop-simple mr-1.5 text-emerald-600"></i>Zaznacz datę na zdjęciu
        </h3>
        <button type="button" id="dateCropCloseBtn" class="text-slate-400 hover:text-slate-700 text-xl leading-none">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <!-- Kontrolki Zoom -->
      <div class="flex items-center gap-2 bg-slate-100 px-2.5 py-1.5 rounded-lg">
        <button type="button" id="dateCropZoomOut" class="w-7 h-7 bg-white border border-slate-300 rounded font-bold text-sm hover:bg-slate-50">−</button>
        <input type="range" id="dateCropZoomRange" min="1" max="4" step="0.25" value="1" class="flex-1 accent-emerald-600" />
        <button type="button" id="dateCropZoomIn" class="w-7 h-7 bg-white border border-slate-300 rounded font-bold text-sm hover:bg-slate-50">+</button>
        <span id="dateCropZoomLabel" class="text-[11px] font-semibold text-slate-600 w-10 text-right">100%</span>
        <button type="button" id="dateCropZoomReset" class="text-[11px] text-emerald-700 font-semibold hover:underline">Reset</button>
      </div>

      <p class="text-[11px] text-slate-500">
        Narysuj ramkę wokół samej daty (bez numeru partii typu <b>L224</b>). Możesz ją przesuwać i zmieniać rozmiar.
      </p>

      <div id="dateCropScrollWrap" class="relative flex-1 min-h-[220px] max-h-[54vh] overflow-auto bg-slate-900 rounded-lg p-1 select-none">
        <div class="min-w-full min-h-full flex items-center justify-center">
          <canvas id="dateCropCanvas" class="cursor-crosshair block touch-none"></canvas>
        </div>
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

    const zoomRange = document.getElementById('dateCropZoomRange');
    const zoomIn = document.getElementById('dateCropZoomIn');
    const zoomOut = document.getElementById('dateCropZoomOut');
    const zoomReset = document.getElementById('dateCropZoomReset');
    const zoomLabel = document.getElementById('dateCropZoomLabel');
    const scrollWrap = document.getElementById('dateCropScrollWrap');

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    let sel = null;
    let action = null;
    let dragStart = { x: 0, y: 0 };
    let selStart = null;
    let baseDisplayW = 300;
    let baseDisplayH = 200;
    let zoom = 1;

    const applyZoom = (val) => {
      zoom = Math.max(1, Math.min(4, Number(val) || 1));
      zoomRange.value = String(zoom);
      zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
      canvas.style.width = `${Math.round(baseDisplayW * zoom)}px`;
      canvas.style.height = `${Math.round(baseDisplayH * zoom)}px`;
    };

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
      zoomRange.oninput = null;
      zoomIn.onclick = null;
      zoomOut.onclick = null;
      zoomReset.onclick = null;
      URL.revokeObjectURL(objectUrl);
    };

    const getHandleSize = () => Math.max(18, Math.round(canvas.width / (26 * zoom)));
    const getMinSize = () => Math.max(20, Math.round(canvas.width / 30));

    const hitTest = (px, py) => {
      if (!sel || sel.w < 5 || sel.h < 5) return 'new';
      const r = getHandleSize();
      const x1 = sel.x;
      const y1 = sel.y;
      const x2 = sel.x + sel.w;
      const y2 = sel.y + sel.h;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;

      const near = (ax, ay) => Math.abs(px - ax) <= r && Math.abs(py - ay) <= r;

      if (near(x1, y1)) return 'nw';
      if (near(x2, y1)) return 'ne';
      if (near(x2, y2)) return 'se';
      if (near(x1, y2)) return 'sw';
      if (near(mx, y1)) return 'n';
      if (near(x2, my)) return 'e';
      if (near(mx, y2)) return 's';
      if (near(x1, my)) return 'w';

      if (px > x1 && px < x2 && py > y1 && py < y2) return 'move';
      return 'new';
    };

    const drawScene = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      if (sel && sel.w > 2 && sel.h > 2) {
        const { x, y, w, h } = sel;

        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.fillRect(0, 0, canvas.width, y);
        ctx.fillRect(0, y + h, canvas.width, canvas.height - (y + h));
        ctx.fillRect(0, y, x, h);
        ctx.fillRect(x + w, y, canvas.width - (x + w), h);

        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = Math.max(2, Math.round(canvas.width / 220));
        ctx.strokeRect(x, y, w, h);

        const hs = Math.max(6, Math.round(canvas.width / 95));
        const handles = [
          [x, y], [x + w / 2, y], [x + w, y],
          [x + w, y + h / 2], [x + w, y + h],
          [x + w / 2, y + h], [x, y + h], [x, y + h / 2]
        ];
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#059669';
        ctx.lineWidth = 2;
        for (const [hx, hy] of handles) {
          ctx.beginPath();
          ctx.rect(hx - hs, hy - hs, hs * 2, hs * 2);
          ctx.fill();
          ctx.stroke();
        }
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
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));

      modal.classList.remove('hidden');

      const availW = Math.max(220, scrollWrap.clientWidth - 12);
      const availH = Math.max(200, Math.round(window.innerHeight * 0.50));
      const fitScale = Math.min(availW / canvas.width, availH / canvas.height, 1);
      baseDisplayW = Math.max(180, Math.round(canvas.width * fitScale));
      baseDisplayH = Math.max(120, Math.round(canvas.height * fitScale));
      applyZoom(1);
      drawScene();

      zoomRange.oninput = () => applyZoom(zoomRange.value);
      zoomIn.onclick = () => applyZoom(zoom + 0.5);
      zoomOut.onclick = () => applyZoom(zoom - 0.5);
      zoomReset.onclick = () => applyZoom(1);

      canvas.onpointerdown = (e) => {
        e.preventDefault();
        canvas.setPointerCapture(e.pointerId);
        const pos = getCanvasPos(e);
        dragStart = pos;
        action = hitTest(pos.x, pos.y);
        if (action === 'new') {
          sel = { x: pos.x, y: pos.y, w: 0, h: 0 };
        }
        selStart = { ...sel };
        drawScene();
      };

      canvas.onpointermove = (e) => {
        if (!action) return;
        e.preventDefault();
        const pos = getCanvasPos(e);
        const dx = pos.x - dragStart.x;
        const dy = pos.y - dragStart.y;
        const minS = getMinSize();

        if (action === 'new') {
          sel = {
            x: Math.min(dragStart.x, pos.x),
            y: Math.min(dragStart.y, pos.y),
            w: Math.abs(pos.x - dragStart.x),
            h: Math.abs(pos.y - dragStart.y)
          };
        } else if (action === 'move') {
          let nx = Math.max(0, Math.min(canvas.width - selStart.w, selStart.x + dx));
          let ny = Math.max(0, Math.min(canvas.height - selStart.h, selStart.y + dy));
          sel = { x: nx, y: ny, w: selStart.w, h: selStart.h };
        } else {
          let x1 = selStart.x;
          let y1 = selStart.y;
          let x2 = selStart.x + selStart.w;
          let y2 = selStart.y + selStart.h;

          if (action.includes('w')) x1 = Math.max(0, Math.min(x2 - minS, selStart.x + dx));
          if (action.includes('e')) x2 = Math.min(canvas.width, Math.max(x1 + minS, selStart.x + selStart.w + dx));
          if (action.includes('n')) y1 = Math.max(0, Math.min(y2 - minS, selStart.y + dy));
          if (action.includes('s')) y2 = Math.min(canvas.height, Math.max(y1 + minS, selStart.y + selStart.h + dy));

          sel = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
        }
        drawScene();
      };

      const finishDraw = (e) => {
        if (!action) return;
        action = null;
        try { canvas.releasePointerCapture(e.pointerId); } catch {}
        drawScene();
      };

      canvas.onpointerup = finishDraw;
      canvas.onpointercancel = finishDraw;

      scanBtn.onclick = () => {
        if (!sel || sel.w < 10 || sel.h < 10) {
          cleanup();
          resolve(file);
          return;
        }
        const srcX = (sel.x / canvas.width) * img.width;
        const srcY = (sel.y / canvas.height) * img.height;
        const srcW = (sel.w / canvas.width) * img.width;
        const srcH = (sel.h / canvas.height) * img.height;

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

function preprocessDotMatrix(sourceBlob, blurPx = 1.6, thresholdFactor = 0.78, dilatePasses = 1) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(sourceBlob);
    img.onload = () => {
      const targetMax = 1200;
      const maxSide = Math.max(img.width, img.height);
      const scale = maxSide < 500 ? Math.min(3, targetMax / maxSide) : Math.min(1, targetMax / maxSide);
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const pad = 28;

      const canvas = document.createElement('canvas');
      canvas.width = w + pad * 2;
      canvas.height = h + pad * 2;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
      ctx.drawImage(img, pad, pad, w, h);
      ctx.filter = 'none';

      const imgData = ctx.getImageData(pad, pad, w, h);
      const d = imgData.data;

      let sum = 0;
      for (let i = 0; i < d.length; i += 4) {
        sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      }
      const avg = sum / (d.length / 4);
      const threshold = avg * thresholdFactor;

      let bw = new Uint8Array(w * h);
      for (let i = 0, p = 0; i < d.length; i += 4, p++) {
        const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        bw[p] = gray < threshold ? 0 : 255;
      }

      for (let pass = 0; pass < dilatePasses; pass++) {
        const next = new Uint8Array(bw);
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const p = y * w + x;
            if (
              bw[p] === 0 ||
              bw[p - 1] === 0 || bw[p + 1] === 0 ||
              bw[p - w] === 0 || bw[p + w] === 0
            ) {
              next[p] = 0;
            }
          }
        }
        bw = next;
      }

      for (let p = 0; p < w * h; p++) {
        const val = bw[p];
        const idx = p * 4;
        d[idx] = d[idx + 1] = d[idx + 2] = val;
        d[idx + 3] = 255;
      }

      ctx.putImageData(imgData, pad, pad);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error('Błąd przetwarzania obrazu'));
        resolve({ blob, dataUrl: canvas.toDataURL('image/png') });
      }, 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Błąd wczytywania wycinka.'));
    };
    img.src = url;
  });
}

function showOcrPreview(dataUrl) {
  const img = document.getElementById('expiryOcrPreview');
  if (!img) return;
  if (dataUrl) {
    img.src = dataUrl;
    img.classList.remove('hidden');
  } else {
    img.classList.add('hidden');
  }
}

function setDebugBtnVisible(visible) {
  const btn = document.getElementById('expiryOcrDebugBtn');
  if (btn) btn.classList.toggle('hidden', !visible);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export async function shareOcrDebugReport() {
  if (!lastOcrDebug) return;

  const cropUrl = URL.createObjectURL(lastOcrDebug.cropBlob);
  try {
    const origImg = await loadImage(cropUrl);
    const procImg = lastOcrDebug.previewDataUrl ? await loadImage(lastOcrDebug.previewDataUrl) : null;

    const targetW = 760;
    const origH = Math.round((origImg.height / origImg.width) * targetW);
    const procH = procImg ? Math.round((procImg.height / procImg.width) * targetW) : 0;
    const headerH = 95;
    const pad = 20;

    const canvas = document.createElement('canvas');
    canvas.width = targetW + pad * 2;
    canvas.height = headerH + origH + (procImg ? procH + 50 : 0) + pad * 2;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Nagłówek z surowym wynikiem OCR
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`Raport OCR (${lastOcrDebug.timestamp})`, pad, 34);

    ctx.fillStyle = '#334155';
    ctx.font = '16px monospace';
    const rawLine = (lastOcrDebug.rawText || '(pusty wynik)').slice(0, 65);
    ctx.fillText(`Tesseract: ${rawLine}`, pad, 64);

    // Oryginalny wycinek
    let y = headerH;
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('1. Oryginalny wycinek:', pad, y - 8);
    ctx.drawImage(origImg, pad, y, targetW, origH);
    ctx.strokeStyle = '#cbd5e1';
    ctx.strokeRect(pad, y, targetW, origH);

    // Podgląd po przetworzeniu
    if (procImg) {
      y += origH + 40;
      ctx.fillStyle = '#475569';
      ctx.fillText('2. Obraz podany do Tesseracta:', pad, y - 8);
      ctx.drawImage(procImg, pad, y, targetW, procH);
      ctx.strokeStyle = '#cbd5e1';
      ctx.strokeRect(pad, y, targetW, procH);
    }

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const filename = `ocr-raport-${Date.now()}.png`;
      const file = new File([blob], filename, { type: 'image/png' });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: 'Raport nieudanego odczytu daty OCR',
            text: `Tekst z OCR: ${lastOcrDebug.rawText || '(brak)'}`
          });
          return;
        } catch {}
      }

      // Fallback: pobierz plik PNG
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(dlUrl);
    }, 'image/png');
  } finally {
    URL.revokeObjectURL(cropUrl);
  }
}

export async function ocrDateFromFile(fileOrBlob, showPreview = false) {
  const attempts = [
    { blur: 1.8, factor: 0.80, dilate: 1, psm: '7' },
    { blur: 1.2, factor: 0.75, dilate: 2, psm: '7' },
    { blur: 0,   factor: 0.72, dilate: 2, psm: '6' }
  ];

  let lastPreview = null;
  let lastRaw = '';
  for (const a of attempts) {
    try {
      const { blob, dataUrl } = await preprocessDotMatrix(fileOrBlob, a.blur, a.factor, a.dilate);
      lastPreview = dataUrl;
      if (showPreview) showOcrPreview(dataUrl);

      const res = await Tesseract.recognize(blob, 'eng', {
        tessedit_char_whitelist: '0123456789./- ',
        tessedit_pageseg_mode: a.psm
      });
      const text = (res.data.text || '').replace(/\s+/g, ' ').trim();
      if (text) lastRaw = text;
      const found = extractDateFromText(text);
      if (found) return { dateStr: found, raw: text, preview: dataUrl };
    } catch {}
  }

  try {
    const resRaw = await Tesseract.recognize(fileOrBlob, 'eng');
    const text = (resRaw.data.text || '').replace(/\s+/g, ' ').trim();
    if (text) lastRaw = text;
    return { dateStr: extractDateFromText(text), raw: lastRaw, preview: lastPreview };
  } catch {
    return { dateStr: null, raw: lastRaw, preview: lastPreview };
  }
}

export async function scanExpiryDateForModal(event) {
  const file = event.target.files?.[0];
  const status = document.getElementById('expiryOcrStatus');
  if (!file) return;
  event.target.value = '';

  setDebugBtnVisible(false);
  try {
    const croppedBlob = await openDateCropper(file);
    if (!croppedBlob) return;

    status.textContent = 'Odczytuję datę...';
    status.className = 'text-[10px] text-slate-500 mt-0.5';
    status.classList.remove('hidden');

    const { dateStr, raw, preview } = await ocrDateFromFile(croppedBlob, true);
    if (dateStr) {
      document.getElementById('expiryDate').value = dateStr;
      status.textContent = `Odczytano: ${dateStr}`;
      status.className = 'text-[10px] text-emerald-700 mt-0.5 font-medium';
      lastOcrDebug = null;
      setDebugBtnVisible(false);
    } else {
      lastOcrDebug = {
        cropBlob: croppedBlob,
        previewDataUrl: preview,
        rawText: raw || '',
        timestamp: new Date().toLocaleString('pl-PL')
      };
      status.textContent = raw
        ? `Nie wykryto daty (OCR widział: "${raw.slice(0, 24)}"). Zaznacz samą datę.`
        : 'Nie wykryto daty. Przybliż zdjęcie i zaznacz samą datę.';
      status.className = 'text-[10px] text-amber-700 mt-0.5';
      setDebugBtnVisible(true);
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
    if (!croppedBlob) return;

    item.scanNote = 'Odczytuję datę ważności...';
    renderReceiptItemsCb();

    const { dateStr } = await ocrDateFromFile(croppedBlob, false);
    if (dateStr) {
      item.expiryDate = dateStr;
      item.scanNote = `Odczytano datę: ${dateStr}`;
    } else {
      item.scanNote = 'Nie rozpoznano daty. Spróbuj przybliżyć i zaznaczyć ciaśniej.';
    }
  } catch {
    item.scanNote = 'Błąd odczytu daty.';
  }
  renderReceiptItemsCb();
}
