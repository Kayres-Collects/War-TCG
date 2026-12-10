// 100% in-browser OPTCG card OCR & layout reader (lazy-loaded only when an admin clicks "Auto-read card").
// Crops each standard One Piece TCG card zone (Category, Name, Types, ID/Rarity, Cost/Life, Power,
// Attribute, vertical Counter, Effect/Trigger, and Color Hexagon) for high accuracy with zero API keys.

const COLOR_HEX_WEDGE_ANGLES = [-30, 30, 90, 150, -150, -90];
const VALID_RARITIES = ['SEC', 'SR', 'UC', 'SP', 'TR', 'L', 'R', 'C', 'P'];
const VALID_ATTRIBUTES = ['Strike', 'Slash', 'Ranged', 'Special', 'Wisdom'];

// Common OPTCG effect badge keywords to restore clean [Brackets] after OCR strips colored pill boxes.
const BRACKET_KEYWORDS = [
  'Activate: Main',
  'On Your Opponent’s Attack',
  "On Your Opponent's Attack",
  'End of Your Turn',
  'When Attacking',
  'Once Per Turn',
  "Opponent's Turn",
  'On Block',
  'On Play',
  'On K.O.',
  'Your Turn',
  'Counter',
  'Main',
  'Blocker',
  'Double Attack',
  'Banish',
  'Rush'
];

let workerPromise = null;
let progressCb = null;

async function getOcrWorker(onProgress) {
  progressCb = onProgress;
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('eng', 1, {
        logger: (m) => {
          if (progressCb && m.status === 'loading tesseract core') {
            progressCb(Math.round((m.progress || 0) * 15), 'Loading OCR engine…');
          } else if (progressCb && m.status === 'loading language traineddata') {
            progressCb(15 + Math.round((m.progress || 0) * 20), 'Downloading English text model…');
          }
        }
      });
      return worker;
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(
        new Error(
          'Could not read pixels from this image URL (CORS blocked). Upload the image file directly to use Auto-read.'
        )
      );
    img.src = src;
  });
}

function rgbToHsv(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

function classifyOptcgColor(r, g, b) {
  const { h, s, v } = rgbToHsv(r, g, b);
  if (v < 0.11) return null; // pure black background / inactive hexagon wedge
  if (s < 0.16) {
    // Charcoal/grey lit wedge or black card frame
    if (v >= 0.13 && v <= 0.42) return 'Black';
    return null;
  }
  if (v < 0.17) return null;
  if (h >= 340 || h < 20) return 'Red';
  if (h >= 38 && h < 76) return 'Yellow';
  if (h >= 125 && h < 178) return 'Green';
  if (h >= 178 && h < 245) return 'Blue';
  if (h >= 255 && h < 332) return 'Purple';
  // Warm orange-yellow fallback
  if (h >= 20 && h < 38) return v > 0.55 ? 'Yellow' : 'Red';
  return null;
}

function sampleRectRgb(ctx, w, h, xFrac, yFrac, radiusPx = 2) {
  const cx = Math.round(xFrac * w);
  const cy = Math.round(yFrac * h);
  const x0 = Math.max(0, cx - radiusPx);
  const y0 = Math.max(0, cy - radiusPx);
  const rw = Math.min(w - x0, radiusPx * 2 + 1);
  const rh = Math.min(h - y0, radiusPx * 2 + 1);
  if (rw <= 0 || rh <= 0) return [0, 0, 0];
  const { data } = ctx.getImageData(x0, y0, rw, rh);
  let R = 0;
  let G = 0;
  let B = 0;
  const n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    R += data[i];
    G += data[i + 1];
    B += data[i + 2];
  }
  return [R / n, G / n, B / n];
}

function detectCardColors(img) {
  const w = 240;
  const h = Math.round((img.naturalHeight / img.naturalWidth) * w) || 335;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const votes = new Map();
  const addVote = (col, weight = 1) => {
    if (!col) return;
    votes.set(col, (votes.get(col) || 0) + weight);
  };

  // 1) Sample the 6 wedges of the bottom-left OPTCG color hexagon.
  const cx = 0.072;
  const cy = 0.946;
  const rx = 0.026;
  const ry = 0.019;
  for (const deg of COLOR_HEX_WEDGE_ANGLES) {
    const rad = (deg * Math.PI) / 180;
    const [r, g, b] = sampleRectRgb(ctx, w, h, cx + Math.cos(rad) * rx, cy + Math.sin(rad) * ry, 2);
    addVote(classifyOptcgColor(r, g, b), 2);
  }

  // 2) Cross-check left & right side borders + bottom bar (very reliable for mono & dual colors).
  const borderPoints = [
    [0.018, 0.22],
    [0.018, 0.72],
    [0.982, 0.22],
    [0.982, 0.72],
    [0.24, 0.975],
    [0.72, 0.975]
  ];
  for (const [bx, by] of borderPoints) {
    const [r, g, b] = sampleRectRgb(ctx, w, h, bx, by, 2);
    addVote(classifyOptcgColor(r, g, b), 1.5);
  }

  const ranked = [...votes.entries()].sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return [];

  // Keep up to 2 colors (OPTCG cards are mono or dual color).
  // A second color must have meaningful support relative to the primary color (avoiding art bleed).
  const topScore = ranked[0][1];
  const colors = [ranked[0][0]];
  if (ranked.length >= 2 && ranked[1][1] >= Math.max(3, topScore * 0.35)) {
    colors.push(ranked[1][0]);
  }
  return colors;
}

function detectAttributeByColor(img) {
  const w = 240;
  const h = Math.round((img.naturalHeight / img.naturalWidth) * w) || 335;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const [r, g, b] = sampleRectRgb(ctx, w, h, 0.918, 0.046, 5);
  const { h: hue, s, v } = rgbToHsv(r, g, b);
  if (s < 0.14 || v < 0.3) return null;
  if (hue >= 35 && hue < 72) return 'Strike';
  if (hue >= 175 && hue < 235) return 'Slash';
  if (hue >= 110 && hue < 175) return 'Wisdom';
  if (hue >= 265 && hue < 335) return 'Special';
  if (hue >= 335 || hue < 35) return 'Ranged';
  return null;
}

// Crop a normalized zone onto an upscaled high-contrast canvas for Tesseract.
function cropZone(img, { x, y, w, h, scale = 3, rotateDeg = 0, invert = false, contrast = 1.45, binarize = null }) {
  const sw = Math.max(1, Math.round(img.naturalWidth * w));
  const sh = Math.max(1, Math.round(img.naturalHeight * h));
  const sx = Math.max(0, Math.round(img.naturalWidth * x));
  const sy = Math.max(0, Math.round(img.naturalHeight * y));

  // Ensure crisp OCR glyph height (~300px+ wide crops for small strips) without blowing up huge uploads.
  const effectiveScale = Math.max(1, Math.min(scale, 900 / Math.max(sw, sh)));
  const dw = Math.max(16, Math.round(sw * effectiveScale));
  const dh = Math.max(16, Math.round(sh * effectiveScale));
  const pad = 14;

  const canvas = document.createElement('canvas');
  const rotated = Math.abs(rotateDeg) === 90;
  canvas.width = (rotated ? dh : dw) + pad * 2;
  canvas.height = (rotated ? dw : dh) + pad * 2;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  if (rotateDeg) ctx.rotate((rotateDeg * Math.PI) / 180);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();

  // Grayscale + contrast stretch + optional invert/threshold (skip padding border).
  const imgData = ctx.getImageData(pad, pad, canvas.width - pad * 2, canvas.height - pad * 2);
  const d = imgData.data;

  // Compute auto-invert luminance if invert === 'auto'
  let doInvert = invert === true;
  if (invert === 'auto') {
    let lumSum = 0;
    for (let i = 0; i < d.length; i += 4) {
      lumSum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    }
    const avgLum = lumSum / (d.length / 4);
    doInvert = avgLum < 128;
  }

  for (let i = 0; i < d.length; i += 4) {
    let gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (doInvert) gray = 255 - gray;
    gray = (gray - 128) * contrast + 128;
    if (binarize != null) gray = gray >= binarize ? 255 : 0;
    const clamped = Math.max(0, Math.min(255, Math.round(gray)));
    d[i] = clamped;
    d[i + 1] = clamped;
    d[i + 2] = clamped;
    d[i + 3] = 255;
  }
  ctx.putImageData(imgData, pad, pad);
  return canvas;
}

// Detect whether the lower portion of the effect box has the dark Trigger bar (with yellow Trigger tab).
function findTriggerBarY(img) {
  const w = 240;
  const h = Math.round((img.naturalHeight / img.naturalWidth) * w) || 335;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const yStart = Math.round(h * 0.7);
  const yEnd = Math.round(h * 0.825);
  let bestStart = -1;
  let runLen = 0;

  for (let py = yStart; py < yEnd; py++) {
    // Check left tab (yellow: x = 0.07..0.15) and dark bar (x = 0.30..0.85)
    const [yr, yg, yb] = sampleRectRgb(ctx, w, h, 0.11, py / h, 1);
    const { h: yh, s: ys, v: yv } = rgbToHsv(yr, yg, yb);
    const isYellowTab = yh >= 38 && yh <= 72 && ys > 0.35 && yv > 0.55;

    const [dr, dg, db] = sampleRectRgb(ctx, w, h, 0.58, py / h, 2);
    const darkLum = 0.299 * dr + 0.587 * dg + 0.114 * db;
    const isDarkBar = darkLum < 55;

    if (isYellowTab && isDarkBar) {
      if (bestStart === -1) bestStart = py;
      runLen++;
    } else if (runLen >= 4) {
      break;
    } else {
      bestStart = -1;
      runLen = 0;
    }
  }

  if (bestStart !== -1 && runLen >= 4) {
    return { topFrac: Math.max(0.68, (bestStart - 2) / h), bottomFrac: Math.min(0.835, (bestStart + runLen + 14) / h) };
  }
  return null;
}

async function recognizeCanvas(worker, canvas, { psm = '7', whitelist = '' } = {}) {
  await worker.setParameters({
    tessedit_pageseg_mode: String(psm),
    tessedit_char_whitelist: whitelist
  });
  const { data } = await worker.recognize(canvas);
  return (data?.text || '').trim();
}

function parseCategory(raw) {
  const clean = raw.toUpperCase().replace(/[^A-Z]/g, '');
  if (!clean) return null;
  if (clean.includes('LEAD') || clean.includes('EADE')) return 'Leader';
  if (clean.includes('CHAR') || clean.includes('ARAC')) return 'Character';
  if (clean.includes('EVEN') || clean.includes('VENT')) return 'Event';
  if (clean.includes('STAG') || clean.includes('TAGE')) return 'Stage';
  if (clean.includes('DON')) return 'DON!!';
  return null;
}

function fixDigits(str) {
  return str
    .replace(/[OoQD]/g, '0')
    .replace(/[Il|!]/g, '1')
    .replace(/Z/g, '2')
    .replace(/S/g, '5')
    .replace(/B/g, '8');
}

function parseCardIdAndRarity(raw, category) {
  const upper = raw.toUpperCase();
  let id = '';
  let rarity = '';

  // Match OP14-001, EB05-002, ST36-001, PRB02-001 (tolerating O/0 or I/1 swaps in the digits)
  const setMatch = upper.match(/\b([0O]P|EB|ST|PRB)\s*[-–—]?\s*([0-9OIL|SB]{2})\s*[-–—]?\s*([0-9OIL|SB]{3})\b/);
  if (setMatch) {
    const prefix = setMatch[1].replace(/^0/, 'O');
    const setNum = fixDigits(setMatch[2]);
    const cardNum = fixDigits(setMatch[3]);
    if (/^\d{2}$/.test(setNum) && /^\d{3}$/.test(cardNum)) {
      id = `${prefix}${setNum}-${cardNum}`;
    }
    const tail = upper.slice((setMatch.index || 0) + setMatch[0].length);
    for (const r of VALID_RARITIES) {
      if (new RegExp(`\\b${r}\\b`).test(tail)) {
        rarity = r;
        break;
      }
    }
  } else {
    const promoMatch = upper.match(/\bP\s*[-–—]\s*([0-9OIL|SB]{3})\b/);
    if (promoMatch) {
      const cardNum = fixDigits(promoMatch[1]);
      if (/^\d{3}$/.test(cardNum)) {
        id = `P-${cardNum}`;
        rarity = 'P';
      }
    }
  }

  if (!rarity && category === 'Leader') rarity = 'L';
  return { id, rarity };
}

function parsePower(raw) {
  const digits = fixDigits(raw).replace(/[^0-9]/g, '');
  if (!digits) return '';
  let num = Number(digits);
  if (!Number.isFinite(num)) return '';
  // Handle occasional missing trailing zero (e.g. 500 -> 5000) or extra leading digit
  if (num >= 1 && num <= 15) num *= 1000;
  else if (num >= 100 && num <= 1500 && num % 100 === 0) num *= 10;
  if (num >= 0 && num <= 15000 && num % 1000 === 0) return String(num);
  return '';
}

function parseCostOrLife(raw, isLeader) {
  const digits = fixDigits(raw).replace(/[^0-9]/g, '');
  if (!digits) return '';
  // Take first 1–2 digit valid value
  const two = digits.slice(0, 2);
  const one = digits.slice(0, 1);
  const maxVal = isLeader ? 8 : 10;
  if (two.length === 2 && Number(two) <= maxVal) return String(Number(two));
  if (one && Number(one) <= maxVal) return String(Number(one));
  return '';
}

function parseAttribute(raw, colorFallback) {
  const clean = raw.toUpperCase().replace(/[^A-Z]/g, '');
  for (const attr of VALID_ATTRIBUTES) {
    if (clean.includes(attr.toUpperCase().slice(0, 4))) return attr;
  }
  return colorFallback || '';
}

function parseCounter(raw) {
  const digits = fixDigits(raw).replace(/[^0-9]/g, '');
  if (digits.includes('2000')) return '2000';
  if (digits.includes('1000')) return '1000';
  return '';
}

function cleanCardName(raw) {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/^[^A-Za-z0-9"'(]+/, '')
    .replace(/[^A-Za-z0-9"'!?.&)\- ]+$/, '')
    .trim();
}

function cleanTypes(raw) {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/[|\\]/g, '/')
    .split('/')
    .map((t) =>
      t
        .replace(/^[^A-Za-z0-9]+/, '')
        .replace(/[^A-Za-z0-9'’\- ]+$/, '')
        .trim()
    )
    .filter((t) => t.length >= 2)
    .join(', ');
}

function formatEffectText(raw) {
  let text = raw
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/([a-z,])\n([a-z])/g, '$1 $2')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\|\s*/g, '')
    .trim();

  // Restore [Brackets] around known OPTCG badge keywords when OCR drops the pill outline.
  for (const kw of BRACKET_KEYWORDS) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(`(?<!\\[)\\b${escaped}\\b(?!\\])`, 'g'), `[${kw}]`);
  }
  // Clean common DON!! OCR artifacts (DON!x1, DON! x2, etc.)
  text = text.replace(/\bDON[!|1l]{1,2}\s*[xX×]\s*(\d)\b/g, '[DON!! x$1]');
  text = text.replace(/\+\s*(\d{4})\s*power/gi, '+$1 power');
  text = text.replace(/-\s*(\d{4})\s*power/gi, '-$1 power');
  return text.trim();
}

export async function readCardFromImage(imgSrc, onProgress = () => {}) {
  onProgress(5, 'Preparing image…');
  const img = await loadImageElement(imgSrc);
  const worker = await getOcrWorker(onProgress);

  onProgress(40, 'Detecting colors & layout…');
  const colors = detectCardColors(img);
  const attrColorFallback = detectAttributeByColor(img);

  // 1) Category pill
  onProgress(48, 'Reading category & card ID…');
  const catCanvas = cropZone(img, { x: 0.3, y: 0.82, w: 0.4, h: 0.055, scale: 3, invert: 'auto', contrast: 1.6 });
  const catRaw = await recognizeCanvas(worker, catCanvas, { psm: 7, whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ ' });
  const category = parseCategory(catRaw) || 'Character';
  const isLeader = category === 'Leader';
  const isDon = category === 'DON!!';
  const hasCombatStats = isLeader || category === 'Character';

  // 2) Bottom-right Card ID + Rarity
  const idCanvas = cropZone(img, { x: 0.72, y: 0.928, w: 0.245, h: 0.054, scale: 4, invert: 'auto', contrast: 1.7 });
  const idRaw = await recognizeCanvas(worker, idCanvas, {
    psm: 7,
    whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789- '
  });
  const { id, rarity } = parseCardIdAndRarity(idRaw, category);

  // 3) Card Name
  onProgress(58, 'Reading name & traits…');
  const nameCanvas = cropZone(img, {
    x: 0.13,
    y: 0.86,
    w: isLeader ? 0.68 : 0.74,
    h: 0.068,
    scale: 3,
    invert: 'auto',
    contrast: 1.6
  });
  const nameRaw = await recognizeCanvas(worker, nameCanvas, { psm: 7 });
  const name = cleanCardName(nameRaw);

  // 4) Types / Traits
  let typesText = '';
  if (!isDon) {
    const typesCanvas = cropZone(img, {
      x: 0.14,
      y: 0.925,
      w: 0.63,
      h: 0.048,
      scale: 3.5,
      invert: 'auto',
      contrast: 1.65
    });
    const typesRaw = await recognizeCanvas(worker, typesCanvas, { psm: 7 });
    typesText = cleanTypes(typesRaw);
  }

  // 5) Cost or Life
  onProgress(68, 'Reading cost, power & counter…');
  let cost = '';
  if (!isDon) {
    const costRect = isLeader
      ? { x: 0.835, y: 0.835, w: 0.1, h: 0.072, scale: 4, invert: true, contrast: 1.8 }
      : { x: 0.025, y: 0.015, w: 0.13, h: 0.1, scale: 3.5, invert: true, contrast: 1.7 };
    const costCanvas = cropZone(img, costRect);
    const costRaw = await recognizeCanvas(worker, costCanvas, { psm: 7, whitelist: '0123456789' });
    cost = parseCostOrLife(costRaw, isLeader);
  }

  // 6) Power & Attribute
  let power = '';
  let attributes = [];
  if (hasCombatStats) {
    const powerCanvas = cropZone(img, {
      x: 0.62,
      y: 0.012,
      w: 0.25,
      h: 0.075,
      scale: 3.5,
      invert: 'auto',
      contrast: 1.7
    });
    const powerRaw = await recognizeCanvas(worker, powerCanvas, { psm: 7, whitelist: '0123456789' });
    power = parsePower(powerRaw);

    const attrCanvas = cropZone(img, {
      x: 0.865,
      y: 0.046,
      w: 0.115,
      h: 0.042,
      scale: 4,
      invert: 'auto',
      contrast: 1.7
    });
    const attrRaw = await recognizeCanvas(worker, attrCanvas, {
      psm: 7,
      whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
    });
    const attr = parseAttribute(attrRaw, attrColorFallback);
    if (attr) attributes = [attr];
  }

  // 7) Counter (vertical strip on the left side of Character cards)
  let counter = '';
  if (category === 'Character') {
    const counterCanvas = cropZone(img, {
      x: 0.024,
      y: 0.31,
      w: 0.072,
      h: 0.3,
      scale: 3.5,
      rotateDeg: 90,
      invert: 'auto',
      contrast: 1.65
    });
    const counterRaw = await recognizeCanvas(worker, counterCanvas, {
      psm: 7,
      whitelist: 'COUNTER+0123456789 '
    });
    counter = parseCounter(counterRaw);
  }

  // 8) Effect & Trigger Box
  onProgress(82, 'Reading effect & trigger text…');
  let effect = '';
  let trigger = '';
  if (!isDon) {
    const triggerBar = findTriggerBarY(img);
    if (triggerBar) {
      // Read effect text above the Trigger bar
      if (triggerBar.topFrac > 0.61) {
        const effCanvas = cropZone(img, {
          x: 0.055,
          y: 0.575,
          w: 0.89,
          h: Math.max(0.06, triggerBar.topFrac - 0.575),
          scale: 3,
          invert: 'auto',
          contrast: 1.45
        });
        const effRaw = await recognizeCanvas(worker, effCanvas, { psm: 6 });
        effect = formatEffectText(effRaw);
      }
      // Read Trigger text inside the dark bar (to the right of the yellow "Trigger" tab)
      const trigCanvas = cropZone(img, {
        x: 0.185,
        y: triggerBar.topFrac,
        w: 0.76,
        h: Math.max(0.055, triggerBar.bottomFrac - triggerBar.topFrac),
        scale: 3,
        invert: true,
        contrast: 1.55
      });
      const trigRaw = await recognizeCanvas(worker, trigCanvas, { psm: 6 });
      const cleanedTrig = formatEffectText(trigRaw).replace(/^\[?Trigger\]?\s*/i, '').trim();
      if (cleanedTrig) trigger = `[Trigger] ${cleanedTrig}`;
    } else {
      const effCanvas = cropZone(img, {
        x: 0.055,
        y: 0.575,
        w: 0.89,
        h: 0.245,
        scale: 3,
        invert: 'auto',
        contrast: 1.45
      });
      const effRaw = await recognizeCanvas(worker, effCanvas, { psm: 6 });
      const split = effRaw.split(/\bTrigger\b/i);
      effect = formatEffectText(split[0] || '');
      if (split.length > 1) {
        const trigBody = formatEffectText(split.slice(1).join(' '));
        if (trigBody) trigger = `[Trigger] ${trigBody}`;
      }
    }
  }

  onProgress(100, 'Done');

  return {
    id,
    name,
    category,
    rarity,
    colors: isDon ? [] : colors,
    cost,
    power,
    counter,
    attributes,
    typesText,
    effect,
    trigger
  };
}
