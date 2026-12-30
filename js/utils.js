export function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, m => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[m]));
}

export function rotateImageFile(file, degrees) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (degrees === 90 || degrees === 270) {
        canvas.width = img.height;
        canvas.height = img.width;
      } else {
        canvas.width = img.width;
        canvas.height = img.height;
      }
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((degrees * Math.PI) / 180);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error("Błąd konwersji obrazu"));
        resolve(new File([blob], file.name, { type: "image/jpeg" }));
      }, "image/jpeg", 0.92);
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

export function mapCategoryFromOff(rawCategories, productName, categories = []) {
  const text = `${rawCategories || ''} ${productName || ''}`.toLowerCase();
  const rules = [
    { cat: 'Konserwy', keywords: ['konserw', 'canned', 'puszk', 'tinned', 'marynowan', 'zalewi'] },
    { cat: 'Nabiał', keywords: ['mleko', 'milk', 'ser ', 'cheese', 'jogurt', 'yogurt', 'kefir', 'śmietan', 'masło', 'butter', 'dairy', 'nabiał'] },
    { cat: 'Mięso', keywords: ['mięso', 'meat', 'kurczak', 'wołow', 'wieprz', 'szynka', 'kiełbas', 'drób', 'indyk', 'ryba', 'tuńczyk'] },
    { cat: 'Napoje', keywords: ['sok', 'juice', 'napój', 'beverage', 'drink', 'woda', 'water', 'cola', 'herbata', 'kawa', 'tea', 'coffee'] },
    { cat: 'Sypkie', keywords: ['makaron', 'pasta', 'ryż', 'rice', 'kasza', 'mąka', 'flour', 'cukier', 'sugar', 'płatki', 'cereal'] },
    { cat: 'Pieczywo', keywords: ['chleb', 'bread', 'bułk', 'pieczywo', 'bakery', 'tost'] },
    { cat: 'Warzywa', keywords: ['warzyw', 'vegetable', 'groszek', 'kukurydz', 'fasol', 'pomidor', 'ogórek', 'marchew'] },
    { cat: 'Owoce', keywords: ['owoc', 'fruit', 'jabłk', 'banan', 'pomarańcz', 'truskaw'] },
    { cat: 'Kosmetyki', keywords: ['szampon', 'krem', 'żel pod', 'dezodorant', 'pasta do', 'kosmet', 'beauty', 'perfum'] },
    { cat: 'Dla zwierząt', keywords: ['karma', 'pies', 'kot', 'pet', 'dog', 'cat'] },
    { cat: 'Chemia', keywords: ['chemia', 'detergent', 'płyn do', 'proszek do', 'mydło', 'soap', 'clean'] }
  ];

  for (const c of categories) {
    if (text.includes(c.name.toLowerCase())) return c.name;
  }
  for (const r of rules) {
    if (r.keywords.some(kw => text.includes(kw))) {
      const exists = categories.find(c => c.name.toLowerCase() === r.cat.toLowerCase());
      return exists ? exists.name : r.cat;
    }
  }
  return '';
}

export function extractDateFromText(text) {
  if (!text) return '';
  const normalized = text
    .replace(/[OoQq]/g, '0')
    .replace(/[Il|]/g, '1')
    .replace(/[Ss]/g, '5')
    .replace(/[Bb]/g, '8')
    .replace(/[Zz]/g, '2')
    .replace(/,/g, '.')
    .replace(/\s+/g, ' ');

  const isValidDate = (d, m, y) => {
    const dn = Number(d), mn = Number(m), yn = Number(y);
    return yn >= 2020 && yn <= 2045 && mn >= 1 && mn <= 12 && dn >= 1 && dn <= 31;
  };

  let m = normalized.match(/(20\d{2})\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})/);
  if (m && isValidDate(m[3], m[2], m[1])) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }

  m = normalized.match(/(\d{1,2})\s*[.\-\/ ]\s*(\d{1,2})\s*[.\-\/ ]\s*(20\d{2}|\d{2})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    if (isValidDate(m[1], m[2], y)) {
      return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
  }

  m = normalized.match(/(\d{1,2})\s*[.\-\/ ]\s*(20\d{2})/);
  if (m && isValidDate(1, m[1], m[2])) {
    const mo = Number(m[1]), y = Number(m[2]);
    const lastDay = new Date(y, mo, 0).getDate();
    return `${y}-${String(mo).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  }

  return '';
}
