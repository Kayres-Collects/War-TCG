// Browser-side port of scripts/lib/remove-watermark.mjs.
// Removes Bandai's semi-transparent "SAMPLE" watermark from official 600x838
// (and proportional high-res, e.g. 868x1213) card PNGs/JPGs directly in the browser.

const W = 600;
const H = 838;
const N = W * H;
const MX0 = 44;
const MY0 = 342;
const MW = 512;
const MH = 154;
const BX0 = MX0 + 10;
const BX1 = MX0 + MW - 11;
const BY0 = MY0 + 10;
const BY1 = MY0 + MH - 11;
const WHITE = 251.76374288152084;

// Precomputed bilateral filter LUTs (R=2, sigmaColor=30, sigmaSpace^2=2.25)
const R = 2;
const SPATIAL_W = new Float32Array(25);
for (let dy = -R; dy <= R; dy++) {
  for (let dx = -R; dx <= R; dx++) {
    SPATIAL_W[(dy + R) * 5 + (dx + R)] = Math.exp(-(dx * dx + dy * dy) / 4.5);
  }
}
const SC2 = 2 * 30 * 30;
const RANGE_LUT = new Float32Array(1024);
for (let d = 0; d < RANGE_LUT.length; d++) {
  RANGE_LUT[d] = Math.exp(-(d * d) / SC2);
}

let cachedModelPromise = null;

function loadImageElement(src, { crossOrigin = false } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image.'));
    img.src = src;
  });
}

export async function loadWatermarkModel() {
  if (cachedModelPromise) return cachedModelPromise;

  cachedModelPromise = (async () => {
    const base = import.meta.env.BASE_URL || '/';
    const maskUrl = `${base.endsWith('/') ? base : `${base}/`}data/watermark-mask.png`;
    const maskImg = await loadImageElement(maskUrl);

    if (maskImg.naturalWidth !== MW || maskImg.naturalHeight !== MH) {
      throw new Error(`Unexpected watermark mask size ${maskImg.naturalWidth}x${maskImg.naturalHeight}`);
    }

    const canvas = document.createElement('canvas');
    canvas.width = MW;
    canvas.height = MH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(maskImg, 0, 0);
    const { data } = ctx.getImageData(0, 0, MW, MH);

    const A = new Float32Array(N);
    const seam = new Uint8Array(N);
    const core = new Uint8Array(N);
    const coreIdxList = [];
    const activeIdxList = [];

    for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) {
        const i = (MY0 + y) * W + (MX0 + x);
        const o = (y * MW + x) * 4;
        const a = data[o] / 255;
        const s = data[o + 1] > 127 ? 1 : 0;
        const c = data[o + 2] > 127 ? 1 : 0;
        A[i] = a;
        seam[i] = s;
        core[i] = c;
        if (c) coreIdxList.push(i);
      }
    }

    // Sparse boundary pairs (core pixel vs nearby clean pixel outside mask) for self-verification
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];
    const pairP = [];
    const pairQ = [];
    for (let y = BY0; y <= BY1; y++) {
      for (let x = BX0; x <= BX1; x++) {
        const p = y * W + x;
        if (!core[p]) continue;
        for (const [dx, dy] of dirs) {
          let s = 1;
          while (s < 6 && A[(y + dy * s) * W + x + dx * s] > 0.02) s++;
          if (s > 3 || s >= 6) continue;
          const qx = x + dx * (s + 2);
          const qy = y + dy * (s + 2);
          const q = qy * W + qx;
          if (A[q] > 0.02 || A[(qy + dy) * W + qx + dx] > 0.02) continue;
          pairP.push(p);
          pairQ.push(q);
        }
      }
    }

    for (let y = BY0 - 2; y <= BY1 + 2; y++) {
      for (let x = BX0 - 2; x <= BX1 + 2; x++) {
        const i = y * W + x;
        if (A[i] > 0 || seam[i]) activeIdxList.push(i);
      }
    }

    const seamIdxList = [];
    for (let y = BY0 - 8; y <= BY1 + 8; y++) {
      for (let x = BX0 - 8; x <= BX1 + 8; x++) {
        const i = y * W + x;
        if (seam[i]) seamIdxList.push(i);
      }
    }

    return {
      A,
      seam,
      coreIdx: Int32Array.from(coreIdxList),
      pairP: Int32Array.from(pairP),
      pairQ: Int32Array.from(pairQ),
      activeIdx: Int32Array.from(activeIdxList),
      seamIdx: Int32Array.from(seamIdxList)
    };
  })().catch((err) => {
    cachedModelPromise = null;
    throw err;
  });

  return cachedModelPromise;
}

function hasMatchingWatermark(rgba, model) {
  const { coreIdx, pairP, pairQ } = model;
  const n = coreIdx.length;
  let below135 = 0;
  let pureWhite = 0;

  for (let k = 0; k < n; k++) {
    const o = coreIdx[k] * 4;
    const r = rgba[o];
    const g = rgba[o + 1];
    const b = rgba[o + 2];
    const m = r < g ? (r < b ? r : b) : g < b ? g : b;
    if (m < 135) below135++;
    if (r >= 253 && g >= 253 && b >= 253) pureWhite++;
  }

  if (below135 / n >= 0.015) return false;
  if (pureWhite / n >= 0.65) return false;

  let stepSum = 0;
  let stepN = 0;
  for (let k = 0; k < pairP.length; k += 4) {
    const po = pairP[k] * 4;
    const qo = pairQ[k] * 4;
    const li = (rgba[po] + rgba[po + 1] + rgba[po + 2]) / 3;
    const lo = (rgba[qo] + rgba[qo + 1] + rgba[qo + 2]) / 3;
    stepSum += li - lo;
    stepN++;
  }

  return stepN > 0 && stepSum / stepN > 25;
}

function compressCanvasForFirestore(srcCanvas) {
  const tw = 300;
  const th = 419;
  const out = document.createElement('canvas');
  out.width = tw;
  out.height = th;
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(srcCanvas, 0, 0, tw, th);

  let dataUrl = out.toDataURL('image/webp', 0.8);
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = out.toDataURL('image/jpeg', 0.8);
  }
  if (dataUrl.length > 90000) {
    dataUrl = out.toDataURL('image/jpeg', 0.65);
  }
  return dataUrl;
}

/**
 * Runs Bandai's semi-transparent "SAMPLE" watermark remover on a File, Blob, data URL, or image URL.
 *
 * @param {File|Blob|string} source
 * @param {{ force?: boolean }} [options]
 * @returns {Promise<{
 *   cleaned: boolean,
 *   matched: boolean,
 *   forced: boolean,
 *   reason?: string,
 *   hiResDataUrl?: string,
 *   compressedDataUrl?: string,
 *   originalDimensions?: { width: number, height: number }
 * }>}
 */
export async function removeCardWatermark(source, { force = false } = {}) {
  const model = await loadWatermarkModel();

  let objectUrl = null;
  let img;
  try {
    if (source instanceof Blob) {
      objectUrl = URL.createObjectURL(source);
      img = await loadImageElement(objectUrl);
    } else if (typeof source === 'string' && source.trim()) {
      const trimmed = source.trim();
      const isRemote = /^https?:\/\//i.test(trimmed);
      img = await loadImageElement(trimmed, { crossOrigin: isRemote });
    } else {
      throw new Error('No image provided.');
    }
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }

  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;
  const originalDimensions = { width: origW, height: origH };

  if (!origW || !origH) {
    return { cleaned: false, matched: false, forced: false, reason: 'Could not read image dimensions.', originalDimensions };
  }

  const ratioDiff = Math.abs(origW / origH - W / H);
  if (!force && origW < 300) {
    return {
      cleaned: false,
      matched: false,
      forced: false,
      reason: `Image is too low-res (${origW}×${origH}). Upload the original card image (600×838 or higher) for clean removal.`,
      originalDimensions
    };
  }
  if (!force && ratioDiff > 0.03) {
    return {
      cleaned: false,
      matched: false,
      forced: false,
      reason: `Aspect ratio (${origW}×${origH}) does not match standard Bandai card art (600×838). You can still try Force remove.`,
      originalDimensions
    };
  }

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, W, H);

  let imageData;
  try {
    imageData = ctx.getImageData(0, 0, W, H);
  } catch {
    throw new Error('External image host blocked pixel access (CORS). Download the image file and upload it directly instead.');
  }

  const rgba = imageData.data;
  const matched = hasMatchingWatermark(rgba, model);

  if (!matched && !force) {
    return {
      cleaned: false,
      matched: false,
      forced: false,
      reason: 'No standard semi-transparent Bandai "SAMPLE" watermark detected (card may already be clean, opaque-era, or cropped/shifted).',
      originalDimensions
    };
  }

  const { A, seamIdx, activeIdx } = model;
  const f = new Float32Array(N * 3);

  const bandStart = (BY0 - 12) * W;
  const bandEnd = (BY1 + 12) * W;
  for (let i = bandStart; i < bandEnd; i++) {
    const a = A[i];
    const o4 = i * 4;
    const o3 = i * 3;
    if (a > 0) {
      const inv = 1 / (1 - a);
      const aw = a * WHITE;
      f[o3] = (rgba[o4] - aw) * inv;
      f[o3 + 1] = (rgba[o4 + 1] - aw) * inv;
      f[o3 + 2] = (rgba[o4 + 2] - aw) * inv;
    } else {
      f[o3] = rgba[o4];
      f[o3 + 1] = rgba[o4 + 1];
      f[o3 + 2] = rgba[o4 + 2];
    }
  }

  // Inpaint thin 1-2px letter-edge seam from surrounding already-inverted pixels
  const known = new Uint8Array(N);
  known.fill(1, bandStart, bandEnd);
  for (let k = 0; k < seamIdx.length; k++) known[seamIdx[k]] = 0;

  let remaining = seamIdx;
  for (let pass = 0; pass < 8 && remaining.length > 0; pass++) {
    const updIdx = [];
    const updR = [];
    const updG = [];
    const updB = [];
    const nextRem = [];

    for (let k = 0; k < remaining.length; k++) {
      const i = remaining[k];
      let s0 = 0;
      let s1 = 0;
      let s2 = 0;
      let ws = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const j = i + dy * W + dx;
          if (!known[j]) continue;
          const w = 1 / (dx * dx + dy * dy);
          const jo = j * 3;
          s0 += w * f[jo];
          s1 += w * f[jo + 1];
          s2 += w * f[jo + 2];
          ws += w;
        }
      }
      if (ws > 0.6) {
        updIdx.push(i);
        updR.push(s0 / ws);
        updG.push(s1 / ws);
        updB.push(s2 / ws);
      } else {
        nextRem.push(i);
      }
    }

    if (updIdx.length === 0) break;
    for (let k = 0; k < updIdx.length; k++) {
      const i = updIdx[k];
      const o3 = i * 3;
      f[o3] = updR[k];
      f[o3 + 1] = updG[k];
      f[o3 + 2] = updB[k];
      known[i] = 1;
    }
    remaining = nextRem;
  }

  // Edge-preserving bilateral denoise inside watermark pixels only
  for (let k = 0; k < activeIdx.length; k++) {
    const i = activeIdx[k];
    const io4 = i * 4;
    const io3 = i * 3;
    for (let ch = 0; ch < 3; ch++) {
      const v0 = f[io3 + ch];
      let s = 0;
      let ws = 0;
      let swIdx = 0;
      for (let dy = -R; dy <= R; dy++) {
        const row = i + dy * W;
        for (let dx = -R; dx <= R; dx++) {
          const v = f[(row + dx) * 3 + ch];
          const ad = Math.abs(v - v0) | 0;
          const rw = ad < 1024 ? RANGE_LUT[ad] : 0;
          const w = SPATIAL_W[swIdx++] * rw;
          s += w * v;
          ws += w;
        }
      }
      const val = Math.round(s / ws);
      rgba[io4 + ch] = val < 0 ? 0 : val > 255 ? 255 : val;
    }
    rgba[io4 + 3] = 255;
  }

  ctx.putImageData(imageData, 0, 0);
  const hiResDataUrl = canvas.toDataURL('image/png');
  const compressedDataUrl = compressCanvasForFirestore(canvas);

  return {
    cleaned: true,
    matched,
    forced: !matched && force,
    hiResDataUrl,
    compressedDataUrl,
    originalDimensions
  };
}
