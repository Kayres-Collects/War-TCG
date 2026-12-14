// Client-side visual card scanner engine (WCS2).
// Lazy-loads public/data/scan-index.bin and matches camera frames or uploaded photos against all 5,300+ cards in ~10 ms.
// Combines glare-masked luma/chroma with log-luminance Root-HOG edge orientations and exact masked Stage-2 reranking
// so glossy sleeves, SR/SEC foils, rainbow holo sheen, and uneven lighting still lock reliably.

const MAGIC = 0x57435332; // "WCS2"
const SW = 32;
const SH = 40;
const W = 8;
const H = 10;
const CW = 4;
const CH = 5;
const LUMA_LEN = W * H; // 80
const CHROMA_LEN = CW * CH; // 20
const HOG_BINS = 4;
const HOG_LEN = CW * CH * HOG_BINS; // 80
const DIM = LUMA_LEN + CHROMA_LEN * 2 + HOG_LEN; // 200
const RG_OFF = LUMA_LEN; // 80
const BY_OFF = LUMA_LEN + CHROMA_LEN; // 100
const HOG_OFF = LUMA_LEN + CHROMA_LEN * 2; // 120

const RERANK_K = 36;

let indexPromise = null;

// Lazily fetch and parse the precomputed binary visual index once per session.
export function loadScanIndex() {
  if (!indexPromise) {
    indexPromise = (async () => {
      const scanV = import.meta.env.VITE_SCAN_INDEX_HASH ? `?v=${import.meta.env.VITE_SCAN_INDEX_HASH}` : '';
      const res = await fetch(`${import.meta.env.BASE_URL}data/scan-index.bin${scanV}`);
      if (!res.ok) throw new Error('Couldn’t load card scanner index.');
      const buf = await res.arrayBuffer();
      return parseScanIndexBuffer(buf);
    })().catch((err) => {
      indexPromise = null;
      throw err;
    });
  }
  return indexPromise;
}

export function parseScanIndexBuffer(buf, byteOffset = 0, byteLength = buf.byteLength) {
  const header = new DataView(buf, byteOffset, 16);
  if (header.getUint32(0, true) !== MAGIC) throw new Error('Invalid scanner index format.');
  const count = header.getUint32(4, true);
  const dim = header.getUint32(8, true);
  const idsLen = header.getUint32(12, true);
  if (dim !== DIM) throw new Error('Scanner index dimension mismatch.');

  const idsBytes = new Uint8Array(buf, byteOffset + 16, idsLen);
  const ids = JSON.parse(new TextDecoder().decode(idsBytes));
  const vecOffset = 16 + Math.ceil(idsLen / 4) * 4;
  if (vecOffset + count * DIM > byteLength) throw new Error('Truncated scanner index.');
  const vecs = new Int8Array(buf, byteOffset + vecOffset, count * DIM);

  // Precompute exact inverse L2 norms for each sub-block so Stage-1 cosine similarity stays fast and exact.
  const invY = new Float32Array(count);
  const invRG = new Float32Array(count);
  const invBY = new Float32Array(count);
  const invHOG = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const base = i * DIM;
    let sy = 0;
    for (let k = 0; k < LUMA_LEN; k++) {
      const v = vecs[base + k];
      sy += v * v;
    }
    invY[i] = sy > 0 ? 1 / Math.sqrt(sy) : 0;

    let srg = 0;
    const rgBase = base + RG_OFF;
    for (let k = 0; k < CHROMA_LEN; k++) {
      const v = vecs[rgBase + k];
      srg += v * v;
    }
    invRG[i] = srg > 0 ? 1 / Math.sqrt(srg) : 0;

    let sby = 0;
    const byBase = base + BY_OFF;
    for (let k = 0; k < CHROMA_LEN; k++) {
      const v = vecs[byBase + k];
      sby += v * v;
    }
    invBY[i] = sby > 0 ? 1 / Math.sqrt(sby) : 0;

    let shog = 0;
    const hogBase = base + HOG_OFF;
    for (let k = 0; k < HOG_LEN; k++) {
      const v = vecs[hogBase + k];
      shog += v * v;
    }
    invHOG[i] = shog > 0 ? 1 / Math.sqrt(shog) : 0;
  }

  return { count, ids, vecs, invY, invRG, invBY, invHOG };
}

let tinyCanvas = null;
let tinyCtx = null;

function getTinyCtx() {
  if (!tinyCanvas) {
    tinyCanvas = document.createElement('canvas');
    tinyCanvas.width = SW;
    tinyCanvas.height = SH;
    tinyCtx = tinyCanvas.getContext('2d', { willReadFrequently: true });
  }
  return tinyCtx;
}

// Weighted zero-mean unit-L2 normalization over clean (non-glare) cells.
function normalizeWeighted(values, weights) {
  const n = values.length;
  let wSum = 0;
  let meanNum = 0;
  for (let i = 0; i < n; i++) {
    const w = weights[i];
    wSum += w;
    meanNum += w * values[i];
  }
  const mean = wSum > 1e-6 ? meanNum / wSum : 0;

  let varNum = 0;
  let normSq = 0;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const w = weights[i];
    const d = values[i] - mean;
    const wd = w * d;
    out[i] = wd;
    normSq += wd * wd;
    varNum += w * d * d;
  }
  const std = wSum > 1e-6 ? Math.sqrt(varNum / wSum) : 0;
  if (normSq > 1e-6) {
    const inv = 1 / Math.sqrt(normSq);
    for (let i = 0; i < n; i++) out[i] *= inv;
  }
  return { vec: out, std };
}

// Compute exact weighted Pearson correlation between raw query values and an Int8 reference block
// restricted strictly to the clean non-glare weights (eliminates specular glare attenuation).
function weightedPearson(qVals, weights, refVecs, refOffset, len) {
  let wSum = 0;
  let qMeanNum = 0;
  let rMeanNum = 0;
  for (let k = 0; k < len; k++) {
    const w = weights[k];
    if (w <= 0.001) continue;
    wSum += w;
    qMeanNum += w * qVals[k];
    rMeanNum += w * refVecs[refOffset + k];
  }
  if (wSum < 1e-4) return 0;
  const qMean = qMeanNum / wSum;
  const rMean = rMeanNum / wSum;

  let dot = 0;
  let qSq = 0;
  let rSq = 0;
  for (let k = 0; k < len; k++) {
    const w = weights[k];
    if (w <= 0.001) continue;
    const dq = qVals[k] - qMean;
    const dr = refVecs[refOffset + k] - rMean;
    dot += w * dq * dr;
    qSq += w * dq * dq;
    rSq += w * dr * dr;
  }
  const denom = Math.sqrt(qSq * rSq);
  return denom > 1e-6 ? dot / denom : 0;
}

// Extract glare-masked WCS2 descriptor directly from a 32x40 RGB/RGBA buffer.
export function extractDescriptorFromPixels(pixels, stride = 4) {
  const nPix = SW * SH;
  const logY = new Float32Array(nPix);
  const pixW = new Float32Array(nPix);

  const lumaNum = new Float32Array(LUMA_LEN);
  const lumaDen = new Float32Array(LUMA_LEN);
  const rgNum = new Float32Array(CHROMA_LEN);
  const byNum = new Float32Array(CHROMA_LEN);
  const chromaDen = new Float32Array(CHROMA_LEN);

  let glarePix = 0;

  for (let y = 0; y < SH; y++) {
    const rowOff = y * SW;
    const by8 = y >> 2;
    const cy4 = y >> 3;
    for (let x = 0; x < SW; x++) {
      const idx = rowOff + x;
      const p = idx * stride;
      const r = pixels[p];
      const g = pixels[p + 1];
      const b = pixels[p + 2];
      const yVal = 0.299 * r + 0.587 * g + 0.114 * b;
      logY[idx] = Math.log(1 + yVal / 12);

      // Detect blown-out white specular glare, washed foil highlights, and channel-clipped rainbow/gold foil sheen.
      const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
      const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
      const sat = maxC - minC;
      let glare = 0;
      if (minC > 198) {
        glare = (minC - 198) / 40;
        if (glare > 1) glare = 1;
      }
      if (yVal > 220 && sat < 54) {
        const g2 = Math.min(1, (yVal - 220) / 28) * Math.min(1, (54 - sat) / 36);
        if (g2 > glare) glare = g2;
      }
      if (maxC > 246 && yVal > 210) {
        const g3 = Math.min(1, (maxC - 246) / 9) * Math.min(1, (yVal - 210) / 35) * 0.6;
        if (g3 > glare) glare = g3;
      }

      const pw = glare > 0 ? Math.max(0.02, 1 - glare * 0.98) : 1;
      pixW[idx] = pw;
      if (glare > 0.45) glarePix++;

      const lIdx = by8 * W + (x >> 2);
      lumaNum[lIdx] += pw * yVal;
      lumaDen[lIdx] += pw;

      const cIdx = cy4 * CW + (x >> 3);
      rgNum[cIdx] += pw * (r - g);
      byNum[cIdx] += pw * (b - 0.5 * (r + g));
      chromaDen[cIdx] += pw;
    }
  }

  const glareRatio = glarePix / nPix;
  // Guard against white-background cards: if >65% of pixels look bright-white, soften masking so we still have signal.
  const softenMask = glareRatio > 0.65;

  const lumaRaw = new Float32Array(LUMA_LEN);
  const wY = new Float32Array(LUMA_LEN);
  for (let i = 0; i < LUMA_LEN; i++) {
    lumaRaw[i] = lumaDen[i] > 1e-4 ? lumaNum[i] / lumaDen[i] : 240;
    const cleanFrac = lumaDen[i] / 16;
    wY[i] = softenMask ? Math.max(0.25, cleanFrac) : cleanFrac < 0.2 ? 0.02 : cleanFrac * cleanFrac;
  }

  const rgRaw = new Float32Array(CHROMA_LEN);
  const byRaw = new Float32Array(CHROMA_LEN);
  const wC = new Float32Array(CHROMA_LEN);
  const wHOG = new Float32Array(HOG_LEN);
  for (let i = 0; i < CHROMA_LEN; i++) {
    const den = chromaDen[i];
    rgRaw[i] = den > 1e-4 ? rgNum[i] / den : 0;
    byRaw[i] = den > 1e-4 ? byNum[i] / den : 0;
    const cleanFrac = den / 64;
    const wc = softenMask ? Math.max(0.25, cleanFrac) : cleanFrac < 0.2 ? 0.02 : cleanFrac * cleanFrac;
    wC[i] = wc;
    const base = i * HOG_BINS;
    wHOG[base] = wc;
    wHOG[base + 1] = wc;
    wHOG[base + 2] = wc;
    wHOG[base + 3] = wc;
  }

  // 4-bin unsigned gradient orientation histogram on log-luminance.
  // Multiplying magnitude by neighbor non-glare weight suppresses fake sharp edges around glare blobs.
  const hogRaw = new Float32Array(HOG_LEN);
  const INV_PI_4 = 4 / Math.PI;
  let edgeSum = 0;
  for (let y = 1; y < SH - 1; y++) {
    const row = y * SW;
    const cellRow = (y >> 3) * CW;
    for (let x = 1; x < SW - 1; x++) {
      const idx = row + x;
      const gx = logY[idx + 1] - logY[idx - 1];
      const gy = logY[idx + SW] - logY[idx - SW];
      let mag = Math.hypot(gx, gy);
      edgeSum += mag;
      if (mag < 1e-4) continue;
      if (!softenMask) {
        const mw = Math.min(pixW[idx], pixW[idx - 1], pixW[idx + 1], pixW[idx - SW], pixW[idx + SW]);
        mag *= mw;
        if (mag < 1e-4) continue;
      }
      let angle = Math.atan2(gy, gx);
      if (angle < 0) angle += Math.PI;
      const binF = angle * INV_PI_4;
      const b0 = Math.floor(binF) & 3;
      const b1 = (b0 + 1) & 3;
      const frac = binF - Math.floor(binF);
      const base = (cellRow + (x >> 3)) * HOG_BINS;
      hogRaw[base + b0] += mag * (1 - frac);
      hogRaw[base + b1] += mag * frac;
    }
  }
  const meanEdge = edgeSum / ((SW - 2) * (SH - 2));

  for (let c = 0; c < CHROMA_LEN; c++) {
    const base = c * HOG_BINS;
    const sum = hogRaw[base] + hogRaw[base + 1] + hogRaw[base + 2] + hogRaw[base + 3];
    const denom = Math.sqrt(sum + 1.5);
    for (let b = 0; b < HOG_BINS; b++) {
      hogRaw[base + b] = Math.sqrt(hogRaw[base + b]) / denom;
    }
  }

  const yNorm = normalizeWeighted(lumaRaw, wY);
  const rgNorm = normalizeWeighted(rgRaw, wC);
  const byNorm = normalizeWeighted(byRaw, wC);
  const hogNorm = normalizeWeighted(hogRaw, wHOG);

  return {
    y: yNorm.vec,
    rg: rgNorm.vec,
    by: byNorm.vec,
    hog: hogNorm.vec,
    lumaRaw,
    rgRaw,
    byRaw,
    hogRaw,
    wY,
    wC,
    wHOG,
    glareRatio,
    meanEdge,
    contrast: yNorm.std
  };
}

// Extract glare-masked WCS2 descriptor from a rectangular crop of a video/image/canvas source.
export function extractDescriptor(source, sx, sy, sw, sh) {
  const ctx = getTinyCtx();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, SW, SH);
  const rgba = ctx.getImageData(0, 0, SW, SH).data;
  return extractDescriptorFromPixels(rgba, 4);
}

// Compute distance (0 = identical, >0.35 = clearly different scene/card) between two descriptors.
// Blends edge structure (60%) + luma (40%) so shifting foil glare on a stationary card doesn't look like motion.
export function descriptorDiff(a, b) {
  if (!a || !b) return 1;
  let dotY = 0;
  for (let i = 0; i < LUMA_LEN; i++) dotY += a.y[i] * b.y[i];
  let dotH = 0;
  if (a.hog && b.hog) {
    for (let i = 0; i < HOG_LEN; i++) dotH += a.hog[i] * b.hog[i];
    return Math.max(0, 1 - (0.4 * dotY + 0.6 * dotH));
  }
  return Math.max(0, 1 - dotY);
}

// Adaptive channel weights: clean cards balance luma + chroma + edges; glared/foil frames shift weight to ink edges.
function channelWeights(glareRatio) {
  const t = Math.max(0, Math.min(1, (glareRatio - 0.03) / 0.22));
  return {
    y: 0.34 - 0.1 * t, // 0.34 -> 0.24
    rg: 0.14 - 0.06 * t, // 0.14 -> 0.08
    by: 0.14 - 0.06 * t, // 0.14 -> 0.08
    hog: 0.38 + 0.22 * t // 0.38 -> 0.60
  };
}

// Reject smooth empty surfaces (blank desk, mat, wall, hand) and frames overwhelmingly washed out by glare.
export function isBlankDescriptor(desc) {
  if (!desc) return true;
  if (desc.contrast < 15) return true;
  if (desc.meanEdge < 0.085) return true;
  if (desc.glareRatio > 0.62) return true;
  return false;
}

// Score one descriptor against the full card index (Stage-1 fast scan + Stage-2 masked Pearson & channel-agreement rerank).
export function scoreDescriptor(index, desc, topK = 6) {
  const { count, ids, vecs, invY, invRG, invBY, invHOG } = index;
  const qY = desc.y;
  const qRG = desc.rg;
  const qBY = desc.by;
  const qHOG = desc.hog;
  const wt = channelWeights(desc.glareRatio);
  const wY = wt.y;
  const wRG = wt.rg;
  const wBY = wt.by;
  const wHOG = wt.hog;

  const k1 = Math.max(topK, RERANK_K + 12);
  const topScores = new Float32Array(k1).fill(-2);
  const topIdx = new Int32Array(k1).fill(-1);

  for (let i = 0; i < count; i++) {
    const base = i * DIM;
    let dotY = 0;
    for (let k = 0; k < LUMA_LEN; k++) dotY += qY[k] * vecs[base + k];

    const rgBase = base + RG_OFF;
    let dotRG = 0;
    for (let k = 0; k < CHROMA_LEN; k++) dotRG += qRG[k] * vecs[rgBase + k];

    const byBase = base + BY_OFF;
    let dotBY = 0;
    for (let k = 0; k < CHROMA_LEN; k++) dotBY += qBY[k] * vecs[byBase + k];

    const hogBase = base + HOG_OFF;
    let dotHOG = 0;
    for (let k = 0; k < HOG_LEN; k++) dotHOG += qHOG[k] * vecs[hogBase + k];

    const score =
      dotY * invY[i] * wY +
      dotRG * invRG[i] * wRG +
      dotBY * invBY[i] * wBY +
      dotHOG * invHOG[i] * wHOG;

    if (score > topScores[k1 - 1]) {
      let pos = k1 - 1;
      while (pos > 0 && score > topScores[pos - 1]) {
        topScores[pos] = topScores[pos - 1];
        topIdx[pos] = topIdx[pos - 1];
        pos--;
      }
      topScores[pos] = score;
      topIdx[pos] = i;
    }
  }

  // Stage 2: Masked Pearson rerank + luma/edge agreement check over top candidates.
  // Empty backgrounds (wood grain, playmats, lights, hands) often match only 1 channel while failing the other.
  // Deduplicate by card ID so cards with multiple reference samples (official + admin foil + local override)
  // keep their strongest score without crowding out #2 or skewing separation margin.
  const bestById = new Map();
  const sources = index.sources;
  const useMaskedRerank = desc.glareRatio > 0.025;
  for (let j = 0; j < k1; j++) {
    const idx = topIdx[j];
    if (idx < 0) continue;
    const base = idx * DIM;
    let pY;
    let pHOG;
    let finalScore = topScores[j];

    if (useMaskedRerank) {
      pY = weightedPearson(desc.lumaRaw, desc.wY, vecs, base, LUMA_LEN);
      const pRG = weightedPearson(desc.rgRaw, desc.wC, vecs, base + RG_OFF, CHROMA_LEN);
      const pBY = weightedPearson(desc.byRaw, desc.wC, vecs, base + BY_OFF, CHROMA_LEN);
      pHOG = weightedPearson(desc.hogRaw, desc.wHOG, vecs, base + HOG_OFF, HOG_LEN);
      finalScore = pY * wY + pRG * wRG + pBY * wBY + pHOG * wHOG;
    } else {
      let dY = 0;
      for (let k = 0; k < LUMA_LEN; k++) dY += qY[k] * vecs[base + k];
      pY = dY * invY[idx];
      let dH = 0;
      const hogBase = base + HOG_OFF;
      for (let k = 0; k < HOG_LEN; k++) dH += qHOG[k] * vecs[hogBase + k];
      pHOG = dH * invHOG[idx];
    }

    const isLocalSample = sources && sources[idx] === 1;
    // Penalize single-channel fluke matches; local user samples require slightly stricter channel agreement
    // so a noisy/glared override can never accidentally hijack unrelated cards.
    if (isLocalSample) {
      if (pY < 0.44 || pHOG < 0.50) {
        finalScore *= 0.72;
      }
    } else if (pY < 0.36 || pHOG < 0.44) {
      finalScore *= 0.78;
    }

    const id = ids[idx];
    const prev = bestById.get(id);
    if (prev === undefined || finalScore > prev) {
      bestById.set(id, finalScore);
    }
  }

  return [...bestById.entries()]
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

// Evaluate 3 nested crop insets around the card guide box so slight distance/zoom differences still lock cleanly.
export function matchRegion(index, source, rect, { insets = [0.05, 0.09, 0.015], topK = 6 } = {}) {
  const bestById = new Map();
  let primaryDesc = null;

  for (let i = 0; i < insets.length; i++) {
    const inset = insets[i];
    const sx = rect.x + rect.w * inset;
    const sy = rect.y + rect.h * inset;
    const sw = rect.w * (1 - inset * 2);
    const sh = rect.h * (1 - inset * 2);
    const desc = extractDescriptor(source, sx, sy, sw, sh);
    if (i === 0) primaryDesc = desc;
    // Skip blank/smooth/washed-out scenes (empty desk, playmat, ceiling light, covered camera)
    if (isBlankDescriptor(desc)) continue;

    const hits = scoreDescriptor(index, desc, topK);
    for (const h of hits) {
      const prev = bestById.get(h.id);
      if (prev === undefined || h.score > prev) bestById.set(h.id, h.score);
    }
  }

  const top = [...bestById.entries()]
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  const best = top[0] ?? null;
  const second = top[1] ?? null;
  const margin = best && second ? best.score - second.score : best ? best.score : 0;

  return {
    best,
    top,
    margin,
    desc: primaryDesc,
    glareRatio: primaryDesc?.glareRatio ?? 0,
    isBlank: isBlankDescriptor(primaryDesc)
  };
}

// Compute the exact source-video rectangle corresponding to a centered 63:88 card guide overlay
// inside a full-bleed `object-cover` <video> element.
export function computeVideoGuideRect(videoEl, guideEl) {
  const vw = videoEl.videoWidth;
  const vh = videoEl.videoHeight;
  const vr = videoEl.getBoundingClientRect();
  const gr = guideEl.getBoundingClientRect();
  if (!vw || !vh || !vr.width || !vr.height || !gr.width || !gr.height) return null;

  // object-cover scales the video uniformly to cover vr.width x vr.height and centers the overflow.
  const scale = Math.max(vr.width / vw, vr.height / vh);
  const renderedW = vw * scale;
  const renderedH = vh * scale;
  const offsetX = (renderedW - vr.width) / 2;
  const offsetY = (renderedH - vr.height) / 2;

  const x = (gr.left - vr.left + offsetX) / scale;
  const y = (gr.top - vr.top + offsetY) / scale;
  const w = gr.width / scale;
  const h = gr.height / scale;

  return {
    x: Math.max(0, x),
    y: Math.max(0, y),
    w: Math.min(vw - Math.max(0, x), w),
    h: Math.min(vh - Math.max(0, y), h)
  };
}

function quantizeIntoInt8(values, out, offset, scale) {
  const n = values.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += values[i];
  const mean = sum / n;
  let normSq = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i] - mean;
    normSq += d * d;
  }
  const inv = normSq > 1e-6 ? scale / Math.sqrt(normSq) : 0;
  for (let i = 0; i < n; i++) {
    const q = Math.round((values[i] - mean) * inv);
    out[offset + i] = q > 127 ? 127 : q < -127 ? -127 : q;
  }
}

function buildReferenceVectorFromImage(imgEl) {
  const ctx = getTinyCtx();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const sw = imgEl.naturalWidth || imgEl.width;
  const sh = imgEl.naturalHeight || imgEl.height;
  const insetX = sw * 0.05;
  const insetY = sh * 0.05;
  ctx.drawImage(imgEl, insetX, insetY, sw - insetX * 2, sh - insetY * 2, 0, 0, SW, SH);
  const rgba = ctx.getImageData(0, 0, SW, SH).data;

  const luma = new Float32Array(LUMA_LEN);
  const rg = new Float32Array(CHROMA_LEN);
  const by = new Float32Array(CHROMA_LEN);
  const logY = new Float32Array(SW * SH);

  for (let y = 0; y < SH; y++) {
    const rowOff = y * SW;
    const by8 = y >> 2;
    const cy4 = y >> 3;
    for (let x = 0; x < SW; x++) {
      const p = (rowOff + x) * 4;
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      const yVal = 0.299 * r + 0.587 * g + 0.114 * b;
      logY[rowOff + x] = Math.log(1 + yVal / 12);
      luma[by8 * W + (x >> 2)] += yVal;
      const cIdx = cy4 * CW + (x >> 3);
      rg[cIdx] += r - g;
      by[cIdx] += b - 0.5 * (r + g);
    }
  }
  for (let i = 0; i < LUMA_LEN; i++) luma[i] /= 16;
  for (let i = 0; i < CHROMA_LEN; i++) {
    rg[i] /= 64;
    by[i] /= 64;
  }

  const hog = new Float32Array(HOG_LEN);
  const INV_PI_4 = 4 / Math.PI;
  for (let y = 1; y < SH - 1; y++) {
    const row = y * SW;
    const cellRow = (y >> 3) * CW;
    for (let x = 1; x < SW - 1; x++) {
      const gx = logY[row + x + 1] - logY[row + x - 1];
      const gy = logY[row + SW + x] - logY[row - SW + x];
      const mag = Math.hypot(gx, gy);
      if (mag < 1e-4) continue;
      let angle = Math.atan2(gy, gx);
      if (angle < 0) angle += Math.PI;
      const binF = angle * INV_PI_4;
      const b0 = Math.floor(binF) & 3;
      const b1 = (b0 + 1) & 3;
      const frac = binF - Math.floor(binF);
      const base = (cellRow + (x >> 3)) * HOG_BINS;
      hog[base + b0] += mag * (1 - frac);
      hog[base + b1] += mag * frac;
    }
  }
  for (let c = 0; c < CHROMA_LEN; c++) {
    const base = c * HOG_BINS;
    const sum = hog[base] + hog[base + 1] + hog[base + 2] + hog[base + 3];
    const denom = Math.sqrt(sum + 1.5);
    for (let b = 0; b < HOG_BINS; b++) {
      hog[base + b] = Math.sqrt(hog[base + b]) / denom;
    }
  }

  const vec = new Int8Array(DIM);
  quantizeIntoInt8(luma, vec, 0, 260);
  quantizeIntoInt8(rg, vec, RG_OFF, 190);
  quantizeIntoInt8(by, vec, BY_OFF, 190);
  quantizeIntoInt8(hog, vec, HOG_OFF, 260);
  return vec;
}

function loadCorsImage(imgUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load card image'));
    img.src = imgUrl.startsWith('data:')
      ? imgUrl
      : `https://wsrv.nl/?url=${encodeURIComponent(imgUrl)}&w=240&output=webp&q=85`;
  });
}

const customVecCache = new Map(); // `${id}|${img}` -> Int8Array(DIM)

// Quantize a live camera frame descriptor (from extractDescriptor / matchRegion) into a 200-byte Int8 WCS2 vector.
export function quantizeDescriptor(desc) {
  if (!desc?.lumaRaw || !desc?.rgRaw || !desc?.byRaw || !desc?.hogRaw) return null;
  const vec = new Int8Array(DIM);
  quantizeIntoInt8(desc.lumaRaw, vec, 0, 260);
  quantizeIntoInt8(desc.rgRaw, vec, RG_OFF, 190);
  quantizeIntoInt8(desc.byRaw, vec, BY_OFF, 190);
  quantizeIntoInt8(desc.hogRaw, vec, HOG_OFF, 260);
  return vec;
}

export function encodeScanVec(vec) {
  if (!(vec instanceof Int8Array) || vec.length !== DIM) return '';
  const bytes = new Uint8Array(vec.buffer, vec.byteOffset, vec.byteLength);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function decodeScanVec(b64) {
  if (typeof b64 !== 'string' || !b64) return null;
  try {
    const bin = atob(b64);
    if (bin.length !== DIM) return null;
    const out = new Int8Array(DIM);
    for (let i = 0; i < DIM; i++) {
      const u = bin.charCodeAt(i);
      out[i] = u > 127 ? u - 256 : u;
    }
    return out;
  } catch {
    return null;
  }
}

export function vectorCosineSimilarity(a, b) {
  if (!a || !b || a.length !== DIM || b.length !== DIM) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < DIM; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na * nb);
  return denom > 1e-6 ? dot / denom : 0;
}

// Compute a 200-byte WCS2 reference vector directly from any uploaded photo (data URL / blob URL) or remote card URL.
export async function buildReferenceVectorFromImageUrl(imgUrl) {
  if (!imgUrl) throw new Error('Card has no image to index.');
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load card image for scanner indexing.'));
    if (imgUrl.startsWith('data:') || imgUrl.startsWith('blob:')) {
      el.src = imgUrl;
    } else {
      el.src = `https://wsrv.nl/?url=${encodeURIComponent(imgUrl)}&w=240&output=webp&q=85`;
    }
  });
  return buildReferenceVectorFromImage(img);
}

// Merge extra { id, vec, isLocal? } vectors onto a base WCS2 index without mutating baseIndex.
export function mergeExtraVectorsIntoScanIndex(baseIndex, extras = []) {
  if (!baseIndex || !extras.length) return baseIndex;
  const valid = extras.filter((e) => e?.id && e?.vec instanceof Int8Array && e.vec.length === DIM);
  if (!valid.length) return baseIndex;

  const total = baseIndex.count + valid.length;
  const ids = [...baseIndex.ids, ...valid.map((b) => b.id)];
  const vecs = new Int8Array(total * DIM);
  vecs.set(baseIndex.vecs, 0);

  const invY = new Float32Array(total);
  const invRG = new Float32Array(total);
  const invBY = new Float32Array(total);
  const invHOG = new Float32Array(total);
  const sources = new Uint8Array(total);

  invY.set(baseIndex.invY, 0);
  invRG.set(baseIndex.invRG, 0);
  invBY.set(baseIndex.invBY, 0);
  invHOG.set(baseIndex.invHOG, 0);
  if (baseIndex.sources) sources.set(baseIndex.sources, 0);

  for (let i = 0; i < valid.length; i++) {
    const slot = baseIndex.count + i;
    const base = slot * DIM;
    const v = valid[i].vec;
    vecs.set(v, base);
    sources[slot] = valid[i].isLocal ? 1 : 0;

    let sy = 0;
    for (let k = 0; k < LUMA_LEN; k++) sy += v[k] * v[k];
    invY[slot] = sy > 0 ? 1 / Math.sqrt(sy) : 0;

    let srg = 0;
    for (let k = 0; k < CHROMA_LEN; k++) srg += v[RG_OFF + k] * v[RG_OFF + k];
    invRG[slot] = srg > 0 ? 1 / Math.sqrt(srg) : 0;

    let sby = 0;
    for (let k = 0; k < CHROMA_LEN; k++) sby += v[BY_OFF + k] * v[BY_OFF + k];
    invBY[slot] = sby > 0 ? 1 / Math.sqrt(sby) : 0;

    let shog = 0;
    for (let k = 0; k < HOG_LEN; k++) shog += v[HOG_OFF + k] * v[HOG_OFF + k];
    invHOG[slot] = shog > 0 ? 1 / Math.sqrt(shog) : 0;
  }

  return { count: total, ids, vecs, invY, invRG, invBY, invHOG, sources };
}

// Serialize baseIndex + extra admin vectors into a valid WCS2 scan-index.bin binary file.
export function exportScanIndexBinary(baseIndex, extras = []) {
  const merged = mergeExtraVectorsIntoScanIndex(baseIndex, extras);
  if (!merged) throw new Error('Scanner index is not loaded yet.');
  const idsBytes = new TextEncoder().encode(JSON.stringify(merged.ids));
  const paddedIdsLen = Math.ceil(idsBytes.length / 4) * 4;
  const totalBytes = 16 + paddedIdsLen + merged.count * DIM;
  const out = new Uint8Array(totalBytes);
  const view = new DataView(out.buffer);
  view.setUint32(0, MAGIC, true);
  view.setUint32(4, merged.count, true);
  view.setUint32(8, DIM, true);
  view.setUint32(12, idsBytes.length, true);
  out.set(idsBytes, 16);
  out.set(new Uint8Array(merged.vecs.buffer, merged.vecs.byteOffset, merged.count * DIM), 16 + paddedIdsLen);
  return out;
}

// Fingerprint any admin-added custom/leaked cards not yet baked into scan-index.bin or scanSamples and append them to the live index.
export async function extendScanIndexWithCustomCards(baseIndex, extraCards) {
  if (!baseIndex || !extraCards?.length) return baseIndex;
  const existing = new Set(baseIndex.ids);
  const extras = extraCards.filter((c) => c?.id && c?.img && !existing.has(c.id));
  if (!extras.length) return baseIndex;

  const built = [];
  await Promise.all(
    extras.map(async (c) => {
      const cacheKey = `${c.id}|${c.img}`;
      let vec = customVecCache.get(cacheKey);
      if (!vec) {
        try {
          const img = await loadCorsImage(c.img);
          vec = buildReferenceVectorFromImage(img);
          customVecCache.set(cacheKey, vec);
        } catch {
          return;
        }
      }
      built.push({ id: c.id, vec, isLocal: false });
    })
  );

  return mergeExtraVectorsIntoScanIndex(baseIndex, built);
}
