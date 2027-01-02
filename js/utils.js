export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getDaysDiff(dateStr) {
  if (!dateStr) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + 'T00:00:00');
  if (isNaN(target.getTime())) return null;
  return Math.round((target - today) / (1000 * 60 * 60 * 24));
}

export function formatExpiryBadge(dateStr) {
  const diff = getDaysDiff(dateStr);
  if (diff === null) return '';
  if (diff < 0) {
    return `<span class="text-[11px] font-bold bg-red-100 text-red-700 px-1.5 py-0.5 rounded">Po terminie (${Math.abs(diff)} dni)</span>`;
  }
  if (diff === 0) {
    return `<span class="text-[11px] font-bold bg-red-100 text-red-700 px-1.5 py-0.5 rounded">Dziś!</span>`;
  }
  if (diff <= 7) {
    return `<span class="text-[11px] font-bold bg-orange-100 text-orange-800 px-1.5 py-0.5 rounded">Za ${diff} dni</span>`;
  }
  return `<span class="text-[11px] bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded font-medium">${diff} dni</span>`;
}

export function rotateImageFile(file, angleDeg) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const rad = (angleDeg * Math.PI) / 180;
      const swap = angleDeg === 90 || angleDeg === 270;
      canvas.width = swap ? img.height : img.width;
      canvas.height = swap ? img.width : img.height;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(rad);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      URL.revokeObjectURL(url);
      canvas.toBlob(blob => {
        if (!blob) return reject(new Error('Rotate error'));
        resolve(new File([blob], 'rotated.jpg', { type: 'image/jpeg' }));
      }, 'image/jpeg', 0.92);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image load error'));
    };
    img.src = url;
  });
}

export function mapCategoryFromOff(tagsStr, nameStr, categoriesList) {
  const text = `${tagsStr || ''} ${nameStr || ''}`.toLowerCase();
  const rules = [
    { cat: 'Nabiał', keys: ['milk', 'mleko', 'jogurt', 'ser', 'cheese', 'twaróg', 'masło', 'butter', 'śmietana', 'kefir', 'dairy'] },
    { cat: 'Warzywa/Owoce', keys: ['pomidor', 'jabłk', 'banan', 'marchew', 'ziemniak', 'cebula', 'ogórek', 'fruit', 'vegetable', 'warzyw', 'owoc'] },
    { cat: 'Pieczywo', keys: ['chleb', 'bułk', 'bread', 'bagietk', 'tost', 'pieczyw'] },
    { cat: 'Sypkie/Makarony', keys: ['makaron', 'pasta', 'ryż', 'rice', 'kasza', 'mąka', 'flour', 'płatki', 'cukier', 'sugar'] },
    { cat: 'Konserwy/Słoiki', keys: ['groszek', 'kukurydz', 'fasol', 'konserw', 'słoik', 'dżem', 'jam', 'passat', 'tuńczyk'] },
    { cat: 'Napoje', keys: ['woda', 'water', 'sok', 'juice', 'napój', 'cola', 'kawa', 'coffee', 'herbata', 'tea'] },
    { cat: 'Słodycze', keys: ['czekolad', 'chocolate', 'ciastk', 'baton', 'żelki', 'cukierek', 'sweet'] },
    { cat: 'Mięso/Ryby', keys: ['kurczak', 'szynk', 'kiełbas', 'mięso', 'meat', 'ryba', 'fish', 'łosoś', 'indyk'] },
    { cat: 'Przyprawy/Sos', keys: ['sól', 'pieprz', 'przypraw', 'sos', 'ketchup', 'majonez', 'musztard', 'olej', 'oliwa'] },
    { cat: 'Mrożonki', keys: ['mrożon', 'frozen', 'lody', 'ice cream', 'frytki'] },
    { cat: 'Chemia/Inne', keys: ['proszek', 'płyn', 'mydło', 'szampon', 'papier', 'pasta do zębów', 'chemia'] }
  ];

  for (const r of rules) {
    if (r.keys.some(k => text.includes(k))) {
      const found = (categoriesList || []).find(c => c.name.toLowerCase() === r.cat.toLowerCase());
      if (found) return found.name;
    }
  }
  return '';
}

export function extractDateFromText(text) {
  if (!text) return null;
  const clean = text.replace(/[,;:]/g, '.').replace(/\s+/g, ' ').trim();

  let m = clean.match(/\b(20\d{2})[./\- ](\d{1,2})[./\- ](\d{1,2})\b/);
  if (m) {
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  m = clean.match(/\b(\d{1,2})[./\- ](\d{1,2})[./\- ](20\d{2})\b/);
  if (m) {
    const d = Number(m[1]), mo = Number(m[2]), y = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  m = clean.match(/\b(\d{1,2})[./\- ](\d{1,2})[./\- ](\d{2})\b/);
  if (m) {
    const d = Number(m[1]), mo = Number(m[2]), y = 2000 + Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 2024 && y <= 2045) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return null;
}
