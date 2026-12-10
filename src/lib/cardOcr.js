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
  'Double Attack',
  'On Block',
  'On Play',
  'On K.O.',
  'Your Turn',
  'Counter',
  'Main',
  'Blocker',
  'Banish',
  'Rush'
];

// Color-grouped pill keyword sets — every OPTCG flag pill color maps to a tiny closed vocabulary!
const PILL_KEYWORDS_BY_COLOR = {
  orange: ['Blocker', 'Rush', 'Banish', 'Double Attack'],
  pink: ['Once Per Turn'],
  red: ['Counter', 'Main'],
  blue: [
    'On Play',
    'When Attacking',
    'Activate: Main',
    'Your Turn',
    "Opponent's Turn",
    'On K.O.',
    'On Block',
    'End of Your Turn',
    "On Your Opponent's Attack"
  ],
  black: ['DON!! x1', 'DON!! x2', 'DON!! x3', 'DON!! -1', 'DON!! -2', 'DON!! -3']
};

const FUZZY_KEYWORDS = [
  { canonical: 'Activate: Main', maxDist: 3 },
  { canonical: "On Your Opponent's Attack", maxDist: 4 },
  { canonical: 'End of Your Turn', maxDist: 3 },
  { canonical: 'When Attacking', maxDist: 3 },
  { canonical: 'Once Per Turn', maxDist: 3 },
  { canonical: "Opponent's Turn", maxDist: 3 },
  { canonical: 'Double Attack', maxDist: 3 },
  { canonical: 'Your Turn', maxDist: 2 },
  { canonical: 'On Block', maxDist: 2 },
  { canonical: 'On Play', maxDist: 2 },
  { canonical: 'On K.O.', maxDist: 2 },
  { canonical: 'Blocker', maxDist: 2 },
  { canonical: 'Counter', maxDist: 2 },
  { canonical: 'Banish', maxDist: 2 },
  { canonical: 'Main', maxDist: 1 },
  { canonical: 'Rush', maxDist: 1 }
];

function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 8) return 99;
  const dp = new Uint8Array(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function classifyPillPixel(r, g, b) {
  const { h, s, v } = rgbToHsv(r, g, b);
  if (v <= 0.24 && s <= 0.4) return 'black';
  if (s < 0.34 || v < 0.28 || v > 0.96) return null;
  if (h >= 16 && h <= 46) return 'orange';
  if (h >= 305 && h <= 350) return 'pink';
  if (h > 350 || h < 16) return 'red';
  if (h >= 182 && h <= 245) return 'blue';
  return null;
}

function snapPillKeyword(raw, color, aspect) {
  const list = PILL_KEYWORDS_BY_COLOR[color];
  if (!list) return raw;
  // Pink pill is exclusively [Once Per Turn] in OPTCG.
  if (list.length === 1) return list[0];

  const clean = raw
    .toLowerCase()
    .replace(/1/g, 'l')
    .replace(/0/g, 'o')
    .replace(/[^a-z0-9x\-: ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // For black DON!! pills, extract xN / -N directly if readable.
  if (color === 'black') {
    const donMatch = raw.toUpperCase().match(/([X×*]|[-−–])\s*([1-9])/);
    if (donMatch) {
      const op = /[-−–]/.test(donMatch[1]) ? '-' : 'x';
      return `DON!! ${op}${donMatch[2]}`;
    }
  }

  let best = list[0];
  let bestScore = Infinity;
  for (const cand of list) {
    const norm = cand.toLowerCase().replace(/[^a-z0-9x\-: ]/g, '');
    const distScore = clean ? editDistance(clean, norm) / Math.max(norm.length, 1) : 1;
    // Aspect-ratio tie-breaker (e.g. Rush vs Blocker vs Double Attack)
    const expAspect = Math.max(1.8, cand.length * 0.52);
    const aspectPenalty = Math.abs(aspect - expAspect) * 0.09;
    const score = distScore + aspectPenalty;
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

// Detect colored & black OPTCG keyword flag pills in the effect box, OCR each pill individually
// against its color's closed keyword list, then erase the noisy colored pills and stamp clean
// black-on-white sans-serif text in their exact positions so Tesseract reads the full effect smoothly!
async function recognizeEffectWithPills(worker, img, { x, y, w, h, scale = 3.5, contrast = 1.45 }) {
  const sw = Math.max(1, Math.round(img.naturalWidth * w));
  const sh = Math.max(1, Math.round(img.naturalHeight * h));
  const sx = Math.max(0, Math.round(img.naturalWidth * x));
  const sy = Math.max(0, Math.round(img.naturalHeight * y));

  const effectiveScale = Math.max(1.5, Math.min(scale, 1100 / Math.max(sw, sh)));
  const dw = Math.max(32, Math.round(sw * effectiveScale));
  const dh = Math.max(24, Math.round(sh * effectiveScale));
  const pad = 16;

  const canvas = document.createElement('canvas');
  canvas.width = dw + pad * 2;
  canvas.height = dh + pad * 2;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, pad, pad, dw, dh);

  const imgData = ctx.getImageData(pad, pad, dw, dh);
  const d = imgData.data;

  // Build per-color pill masks on a 2x-downsampled grid.
  const mw = Math.max(16, Math.floor(dw / 2));
  const mh = Math.max(12, Math.floor(dh / 2));
  const masks = {
    orange: new Uint8Array(mw * mh),
    pink: new Uint8Array(mw * mh),
    red: new Uint8Array(mw * mh),
    blue: new Uint8Array(mw * mh),
    black: new Uint8Array(mw * mh)
  };

  for (let my = 0; my < mh; my++) {
    const py = my * 2;
    for (let mx = 0; mx < mw; mx++) {
      const px = mx * 2;
      const idx = (py * dw + px) * 4;
      const col = classifyPillPixel(d[idx], d[idx + 1], d[idx + 2]);
      if (col) masks[col][my * mw + mx] = 1;
    }
  }

  const dilate = (src, radiusX, radiusY) => {
    const out = new Uint8Array(mw * mh);
    for (let y0 = 0; y0 < mh; y0++) {
      for (let x0 = 0; x0 < mw; x0++) {
        if (!src[y0 * mw + x0]) continue;
        const xMin = Math.max(0, x0 - radiusX);
        const xMax = Math.min(mw - 1, x0 + radiusX);
        const yMin = Math.max(0, y0 - radiusY);
        const yMax = Math.min(mh - 1, y0 + radiusY);
        for (let yy = yMin; yy <= yMax; yy++) {
          const row = yy * mw;
          for (let xx = xMin; xx <= xMax; xx++) out[row + xx] = 1;
        }
      }
    }
    return out;
  };

  const boxes = [];
  const minH = Math.max(7, Math.round(mh * 0.075));
  const maxH = Math.max(minH + 4, Math.round(mh * 0.28));
  const minW = Math.max(16, Math.round(minH * 1.6));
  const maxW = Math.round(mw * 0.6);

  for (const [col, raw] of Object.entries(masks)) {
    const rx = col === 'black' ? Math.max(2, Math.round(mw * 0.01)) : Math.max(3, Math.round(mw * 0.016));
    const mask = dilate(raw, rx, 1);
    const visited = new Uint8Array(mw * mh);
    const queue = new Int32Array(mw * mh);

    for (let i = 0; i < mw * mh; i++) {
      if (!mask[i] || visited[i]) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = i;
      visited[i] = 1;
      let x0 = mw;
      let y0 = mh;
      let x1 = 0;
      let y1 = 0;
      let hits = 0;
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % mw;
        const cy = (cur - cx) / mw;
        if (cx < x0) x0 = cx;
        if (cx > x1) x1 = cx;
        if (cy < y0) y0 = cy;
        if (cy > y1) y1 = cy;
        if (raw[cur]) {
          hits++;
          const idx = (cy * 2 * dw + cx * 2) * 4;
          rSum += d[idx];
          gSum += d[idx + 1];
          bSum += d[idx + 2];
        }
        if (cx > 0 && mask[cur - 1] && !visited[cur - 1]) {
          visited[cur - 1] = 1;
          queue[tail++] = cur - 1;
        }
        if (cx + 1 < mw && mask[cur + 1] && !visited[cur + 1]) {
          visited[cur + 1] = 1;
          queue[tail++] = cur + 1;
        }
        if (cy > 0 && mask[cur - mw] && !visited[cur - mw]) {
          visited[cur - mw] = 1;
          queue[tail++] = cur - mw;
        }
        if (cy + 1 < mh && mask[cur + mw] && !visited[cur + mw]) {
          visited[cur + mw] = 1;
          queue[tail++] = cur + mw;
        }
      }

      const bw = x1 - x0 + 1;
      const bh = y1 - y0 + 1;
      if (bh < minH || bh > maxH || bw < minW || bw > maxW) continue;
      const fillRatio = hits / (bw * bh);
      if (fillRatio < (col === 'black' ? 0.36 : 0.24)) continue;

      // Extra frame verification for black DON!! pills so normal black text lines never false-trigger:
      // a true black pill has solid black pixels along both its top and bottom horizontal edges.
      if (col === 'black') {
        let topDark = 0;
        let botDark = 0;
        const topRow = Math.min(mh - 1, y0 + 1) * mw;
        const botRow = Math.max(0, y1 - 1) * mw;
        for (let xx = x0; xx <= x1; xx++) {
          if (raw[topRow + xx]) topDark++;
          if (raw[botRow + xx]) botDark++;
        }
        if (topDark / bw < 0.55 || botDark / bw < 0.55) continue;
      }

      boxes.push({
        col,
        x0: Math.max(0, x0 * 2 - 2),
        y0: Math.max(0, y0 * 2 - 2),
        x1: Math.min(dw - 1, x1 * 2 + 2),
        y1: Math.min(dh - 1, y1 * 2 + 2),
        fill: [rSum / hits, gSum / hits, bSum / hits],
        aspect: bw / bh
      });
    }
  }

  // Step A: Read each detected pill individually with fill-distance contrast and snap to its color's keyword list.
  const resolvedPills = [];
  for (const box of boxes) {
    let keyword;
    if (PILL_KEYWORDS_BY_COLOR[box.col]?.length === 1) {
      // Pink pill is always [Once Per Turn] — zero OCR needed!
      keyword = PILL_KEYWORDS_BY_COLOR[box.col][0];
    } else {
      const pw = box.x1 - box.x0 + 1;
      const ph = box.y1 - box.y0 + 1;
      const pillPad = 14;
      const pCanvas = document.createElement('canvas');
      pCanvas.width = pw + pillPad * 2;
      pCanvas.height = ph + pillPad * 2;
      const pCtx = pCanvas.getContext('2d', { willReadFrequently: true });
      pCtx.fillStyle = '#ffffff';
      pCtx.fillRect(0, 0, pCanvas.width, pCanvas.height);

      const pData = pCtx.createImageData(pw, ph);
      const pd = pData.data;
      const [fr, fg, fb] = box.fill;
      for (let py = 0; py < ph; py++) {
        for (let px = 0; px < pw; px++) {
          const srcIdx = ((box.y0 + py) * dw + (box.x0 + px)) * 4;
          const r = d[srcIdx];
          const g = d[srcIdx + 1];
          const b = d[srcIdx + 2];
          const dFill = Math.hypot(r - fr, g - fg, b - fb);
          const dWhite = Math.hypot(255 - r, 255 - g, 255 - b);
          const score = dFill / (dFill + dWhite + 1); // 1 = white letter, 0 = colored/black pill fill
          let v = Math.round(Math.max(0, Math.min(255, ((1 - score) * 255 - 128) * 2.2 + 128)));
          if (v > 180) v = 255;
          const dstIdx = (py * pw + px) * 4;
          pd[dstIdx] = v;
          pd[dstIdx + 1] = v;
          pd[dstIdx + 2] = v;
          pd[dstIdx + 3] = 255;
        }
      }
      pCtx.putImageData(pData, pillPad, pillPad);
      const pillRaw = await recognizeCanvas(worker, pCanvas, { psm: 7 });
      keyword = snapPillKeyword(pillRaw, box.col, box.aspect);
    }
    resolvedPills.push({ ...box, keyword });
  }

  // Step B: Convert the main effect box to clean high-contrast grayscale.
  for (let p = 0; p < dw * dh; p++) {
    const idx = p * 4;
    const lum = 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];
    const clamped = Math.max(0, Math.min(255, Math.round((lum - 128) * contrast + 128)));
    d[idx] = clamped;
    d[idx + 1] = clamped;
    d[idx + 2] = clamped;
    d[idx + 3] = 255;
  }
  ctx.putImageData(imgData, pad, pad);

  // Step C: Wipe each noisy colored/black pill rectangle to pure white and stamp its clean
  // resolved keyword in crisp black sans-serif right in place so Tesseract reads the full sentence cleanly!
  for (const pill of resolvedPills) {
    const px = pad + pill.x0;
    const py = pad + pill.y0;
    const pw = pill.x1 - pill.x0 + 1;
    const ph = pill.y1 - pill.y0 + 1;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px - 2, py - 2, pw + 4, ph + 4);

    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontPx = Math.max(12, Math.round(ph * 0.72));
    ctx.font = `600 ${fontPx}px Arial, Helvetica, sans-serif`;
    ctx.fillText(pill.keyword, px + pw / 2, py + ph / 2 + 1, Math.max(12, pw - 2));
  }

  return recognizeCanvas(worker, canvas, { psm: 6, minConfidence: 52 });
}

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

// Check whether the effect zone actually contains a light translucent OPTCG text box
// (vanilla cards have raw card art here instead of a text box, which causes Tesseract to hallucinate random letters).
function hasLightEffectBox(img, topFrac = 0.6, bottomFrac = 0.81) {
  const w = 180;
  const h = Math.round((img.naturalHeight / img.naturalWidth) * w) || 252;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const x0 = Math.round(w * 0.08);
  const x1 = Math.round(w * 0.92);
  const y0 = Math.max(0, Math.round(h * topFrac));
  const y1 = Math.min(h - 1, Math.round(h * bottomFrac));
  if (x1 <= x0 || y1 <= y0) return false;

  const { data } = ctx.getImageData(x0, y0, x1 - x0, y1 - y0);
  let lightNeutral = 0;
  const total = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const { s } = rgbToHsv(r, g, b);
    if (lum >= 145 && s <= 0.38) lightNeutral++;
  }
  return lightNeutral / total >= 0.34;
}

async function recognizeCanvas(worker, canvas, { psm = '7', whitelist = '', minConfidence = 0 } = {}) {
  await worker.setParameters({
    tessedit_pageseg_mode: String(psm),
    tessedit_char_whitelist: whitelist
  });
  const { data } = await worker.recognize(canvas);
  if (minConfidence > 0 && Array.isArray(data?.lines) && data.lines.length) {
    const cleanLines = [];
    for (const line of data.lines) {
      const words = (line.words || [])
        .filter((w) => {
          const txt = (w.text || '').trim();
          if (!txt) return false;
          // Drop low-confidence art hallucinations and tiny stray symbol noise
          if ((w.confidence ?? 0) < minConfidence && txt.length <= 2) return false;
          if ((w.confidence ?? 0) < minConfidence - 12) return false;
          if (/^[^A-Za-z0-9[\]{}()+\-.,:'"!?]+$/.test(txt)) return false;
          return true;
        })
        .map((w) => w.text.trim());
      if (words.length) cleanLines.push(words.join(' '));
    }
    return cleanLines.join('\n').trim();
  }
  if (minConfidence > 0 && (data?.confidence ?? 100) < minConfidence - 15) return '';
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

// Repair minor OCR misreads on OPTCG flag tokens (e.g. "Blovker" -> "[Blocker]", "On P1ay" -> "[On Play]").
function repairFuzzyKeywords(text) {
  // Check sliding windows of 1..4 tokens at start of lines or after sentence boundaries / brackets.
  const lines = text.split('\n');
  const fixedLines = lines.map((line) => {
    const tokens = line.split(/(\s+)/); // keep whitespace separators
    const wordIndices = [];
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i] && !/^\s+$/.test(tokens[i])) wordIndices.push(i);
    }

    for (let wi = 0; wi < wordIndices.length; wi++) {
      const startTok = tokens[wordIndices[wi]];
      if (!startTok || startTok.startsWith('[')) continue;

      let matched = false;
      for (const { canonical, maxDist } of FUZZY_KEYWORDS) {
        const kwWords = canonical.split(' ').length;
        if (wi + kwWords > wordIndices.length) continue;

        const sliceStart = wordIndices[wi];
        const sliceEnd = wordIndices[wi + kwWords - 1];
        const rawPhrase = tokens.slice(sliceStart, sliceEnd + 1).join('');
        // Strip leading/trailing punctuation artifacts left by pill borders
        const leadMatch = rawPhrase.match(/^([^A-Za-z0-9]*)(.*?)([^A-Za-z0-9.!]*)$/);
        const core = (leadMatch?.[2] || rawPhrase).trim();
        const trail = leadMatch?.[3] || '';
        if (core.length < 3) continue;

        const normCore = core.toLowerCase().replace(/1/g, 'l').replace(/0/g, 'o');
        const normCanon = canonical.toLowerCase();
        // Require a reasonable length match & avoid false positives on regular words like "main" mid-sentence
        const atFlagPos =
          wi === 0 ||
          tokens[wordIndices[wi - 1]].endsWith(']') ||
          /[.:]$/.test(tokens[wordIndices[wi - 1]]) ||
          /\bgain\b|\bgains\b|\bhas\b|\bhave\b/i.test(tokens[wordIndices[wi - 1]]);
        if (!atFlagPos && kwWords === 1 && canonical.length <= 5) continue;

        const dist = editDistance(normCore, normCanon);
        if (dist <= maxDist) {
          tokens[sliceStart] = `[${canonical}]${trail}`;
          for (let k = sliceStart + 1; k <= sliceEnd; k++) tokens[k] = '';
          wi += kwWords - 1;
          matched = true;
          break;
        }
      }
      if (matched) continue;
    }
    return tokens.join('').replace(/[ \t]{2,}/g, ' ').trim();
  });
  return fixedLines.join('\n');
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

  // Normalize common OCR typos on DON!! badges before fuzzy keyword pass
  text = text.replace(/\b[DO0][O0]N[!|1l]{0,2}\s*[xX×*]\s*(\d)\b/g, '[DON!! x$1]');
  text = text.replace(/\b[DO0][O0]N[!|1l]{0,2}\s*[-−–]\s*(\d)\b/g, 'DON!! -$1');

  // Restore exact [Brackets] around known OPTCG badge keywords when OCR drops the pill outline.
  for (const kw of BRACKET_KEYWORDS) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(`(?<!\\[)\\b${escaped}\\b(?!\\])`, 'g'), `[${kw}]`);
  }

  // Fuzzy repair for single/double-character flag misreads (e.g. Blovker -> [Blocker], On P1ay -> [On Play])
  text = repairFuzzyKeywords(text);

  text = text.replace(/\+\s*(\d{4})\s*power/gi, '+$1 power');
  text = text.replace(/-\s*(\d{4})\s*power/gi, '-$1 power');
  return text.trim();
}

// Locally stretch pixel contrast (min..max -> 0..255) on a grayscale canvas so small bottom-right glyphs pop cleanly.
function stretchCanvasContrast(canvas, pad = 14) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const w = canvas.width - pad * 2;
  const h = canvas.height - pad * 2;
  if (w <= 0 || h <= 0) return canvas;
  const imgData = ctx.getImageData(pad, pad, w, h);
  const d = imgData.data;
  let lo = 255;
  let hi = 0;
  for (let i = 0; i < d.length; i += 4) {
    const v = d[i];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    let v = ((d[i] - lo) / span) * 255;
    v = (v - 128) * 1.45 + 128;
    const c = Math.max(0, Math.min(255, Math.round(v)));
    d[i] = c;
    d[i + 1] = c;
    d[i + 2] = c;
    d[i + 3] = 255;
  }
  ctx.putImageData(imgData, pad, pad);
  return canvas;
}

function parseRarityToken(raw) {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean) return '';
  // Direct exact matches first (longest to shortest)
  for (const r of VALID_RARITIES) {
    if (clean === r) return r;
  }
  // Common single-box OCR confusions
  if (clean.includes('SEC') || clean === '5EC' || clean === 'SEO') return 'SEC';
  if (clean.includes('SR') || clean === '5R' || clean === 'SB') return 'SR';
  if (clean.includes('UC') || clean === 'U0' || clean === 'UG' || clean === 'VO') return 'UC';
  if (clean.includes('SP') || clean === '5P') return 'SP';
  if (clean.includes('TR')) return 'TR';
  if (clean === 'I' || clean === '1') return 'L';
  if (clean === '0' || clean === 'O' || clean === 'G') return 'C';
  for (const r of VALID_RARITIES) {
    if (clean.includes(r)) return r;
  }
  return '';
}

// Read the bottom-right Card ID (e.g. OP18-001, EB05-002, ST36-001, PRB02-001, P-161).
// Strictly cropped left of the white rarity box and above the bottom border, ALWAYS inverted (white-on-dark).
async function readBottomRightCardId(worker, img, category) {
  const passes = [
    { x: 0.725, y: 0.936, w: 0.148, h: 0.036, scale: 5, invert: true, contrast: 1.5 },
    { x: 0.742, y: 0.94, w: 0.132, h: 0.03, scale: 6, invert: true, contrast: 1.8, binarize: 155 }
  ];

  let partialSetCode = '';
  for (const rect of passes) {
    const canvas = stretchCanvasContrast(cropZone(img, rect));
    const raw = await recognizeCanvas(worker, canvas, {
      psm: 7,
      whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-'
    });
    const parsed = parseCardIdAndRarity(raw, category);
    if (parsed.id) return { id: parsed.id, setCode: parsed.id.split('-')[0] };

    // Capture set code prefix (e.g. OP19, EB06, ST37, PRB03) even if the 3-digit suffix was blurry.
    if (!partialSetCode) {
      const m = raw.toUpperCase().match(/\b([0O]P|EB|ST|PRB)\s*[-–—]?\s*([0-9OIL|SB]{2})\b/);
      if (m) {
        const prefix = m[1].replace(/^0/, 'O');
        const num = fixDigits(m[2]);
        if (/^\d{2}$/.test(num)) partialSetCode = `${prefix}${num}`;
      }
    }
  }
  return { id: '', setCode: partialSetCode };
}

// Read the tiny solid WHITE rarity box right next to the Card ID (x: 0.866..0.912, y: 0.936..0.972).
// Opposite polarity from Card ID: DARK bold letters on a solid WHITE rectangle -> NEVER inverted!
// Automatically detects the inner white rectangle and trims inward so dark outer borders vanish completely.
async function readBottomRightRarity(worker, img, category, cardId) {
  if (category === 'Leader') return 'L';
  if (category === 'DON!!') return 'DON!!';

  const sx = Math.max(0, Math.round(img.naturalWidth * 0.866));
  const sy = Math.max(0, Math.round(img.naturalHeight * 0.936));
  const sw = Math.max(4, Math.round(img.naturalWidth * 0.046));
  const sh = Math.max(4, Math.round(img.naturalHeight * 0.036));

  const scale = Math.max(2, Math.min(8, Math.round(240 / Math.max(sw, sh))));
  const dw = sw * scale;
  const dh = sh * scale;

  const work = document.createElement('canvas');
  work.width = dw;
  work.height = dh;
  const wCtx = work.getContext('2d', { willReadFrequently: true });
  wCtx.imageSmoothingEnabled = true;
  wCtx.imageSmoothingQuality = 'high';
  wCtx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);

  const { data } = wCtx.getImageData(0, 0, dw, dh);
  // Locate the bounding box of bright white pixels (the solid white rarity pill itself).
  let x0 = dw;
  let y0 = dh;
  let x1 = 0;
  let y1 = 0;
  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      const idx = (y * dw + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      if (lum > 165) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }

  // Fallback to full inner crop if white box detection didn't find a clean rectangle
  if (x1 <= x0 + 8 || y1 <= y0 + 8) {
    x0 = Math.round(dw * 0.12);
    y0 = Math.round(dh * 0.15);
    x1 = Math.round(dw * 0.88);
    y1 = Math.round(dh * 0.85);
  }

  // Trim slightly inward so the dark outer card frame around the white box is 100% gone.
  const insetX = Math.max(2, Math.round((x1 - x0) * 0.07));
  const insetY = Math.max(2, Math.round((y1 - y0) * 0.1));
  const tx = Math.min(dw - 4, x0 + insetX);
  const ty = Math.min(dh - 4, y0 + insetY);
  const tw = Math.max(6, x1 - x0 - insetX * 2);
  const th = Math.max(6, y1 - y0 - insetY * 2);

  const pad = 20;
  const out = document.createElement('canvas');
  out.width = tw + pad * 2;
  out.height = th + pad * 2;
  const oCtx = out.getContext('2d', { willReadFrequently: true });
  oCtx.fillStyle = '#ffffff';
  oCtx.fillRect(0, 0, out.width, out.height);
  oCtx.drawImage(work, tx, ty, tw, th, pad, pad, tw, th);

  // Convert to grayscale and stretch contrast cleanly (dark letter -> pure black, white box -> pure white)
  const oImg = oCtx.getImageData(pad, pad, tw, th);
  const od = oImg.data;
  for (let i = 0; i < od.length; i += 4) {
    const lum = Math.round(0.299 * od[i] + 0.587 * od[i + 1] + 0.114 * od[i + 2]);
    od[i] = lum;
    od[i + 1] = lum;
    od[i + 2] = lum;
    od[i + 3] = 255;
  }
  oCtx.putImageData(oImg, pad, pad);
  stretchCanvasContrast(out, pad);

  // Try single-word mode (SR, UC, SEC, SP, TR) first, then single-char mode (C, R, L, P).
  const rawWord = await recognizeCanvas(worker, out, { psm: 8, whitelist: 'CLPRSEUT' });
  let rarity = parseRarityToken(rawWord);
  if (!rarity) {
    const rawChar = await recognizeCanvas(worker, out, { psm: 10, whitelist: 'CLPRSEUT' });
    rarity = parseRarityToken(rawChar);
  }
  if (!rarity && cardId?.startsWith('P-')) rarity = 'P';
  return rarity;
}

export async function readCardFromImage(imgSrc, onProgress = () => {}) {
  onProgress(5, 'Preparing image…');
  const img = await loadImageElement(imgSrc);
  const worker = await getOcrWorker(onProgress);

  onProgress(40, 'Detecting colors & layout…');
  const colors = detectCardColors(img);
  const attrColorFallback = detectAttributeByColor(img);

  // 1) Category pill
  onProgress(48, 'Reading category, set code & rarity…');
  const catCanvas = cropZone(img, { x: 0.3, y: 0.82, w: 0.4, h: 0.055, scale: 3, invert: 'auto', contrast: 1.6 });
  const catRaw = await recognizeCanvas(worker, catCanvas, { psm: 7, whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ ' });
  const category = parseCategory(catRaw) || 'Character';
  const isLeader = category === 'Leader';
  const isDon = category === 'DON!!';
  const hasCombatStats = isLeader || category === 'Character';

  // 2) Bottom-right Card ID (inverted white-on-dark) & Rarity box (non-inverted black-on-white)
  const { id, setCode } = await readBottomRightCardId(worker, img, category);
  const rarity = await readBottomRightRarity(worker, img, category, id);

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
      // Read effect text above the Trigger bar ONLY if an actual light text box exists above it
      if (triggerBar.topFrac > 0.635 && hasLightEffectBox(img, 0.6, triggerBar.topFrac)) {
        const effRaw = await recognizeEffectWithPills(worker, img, {
          x: 0.055,
          y: 0.6,
          w: 0.89,
          h: Math.max(0.06, triggerBar.topFrac - 0.6),
          scale: 3.5,
          contrast: 1.45
        });
        effect = formatEffectText(effRaw);
      }
      // Read Trigger text inside the dark bar (to the right of the yellow "Trigger" tab)
      const trigCanvas = cropZone(img, {
        x: 0.185,
        y: triggerBar.topFrac,
        w: 0.76,
        h: Math.max(0.055, triggerBar.bottomFrac - triggerBar.topFrac),
        scale: 3.5,
        invert: true,
        contrast: 1.55
      });
      const trigRaw = await recognizeCanvas(worker, trigCanvas, { psm: 6, minConfidence: 46 });
      const cleanedTrig = formatEffectText(trigRaw).replace(/^\[?Trigger\]?\s*/i, '').trim();
      if (cleanedTrig) trigger = `[Trigger] ${cleanedTrig}`;
    } else if (hasLightEffectBox(img, 0.6, 0.81)) {
      const effRaw = await recognizeEffectWithPills(worker, img, {
        x: 0.055,
        y: 0.6,
        w: 0.89,
        h: 0.22,
        scale: 3.5,
        contrast: 1.45
      });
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
    setCode,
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
