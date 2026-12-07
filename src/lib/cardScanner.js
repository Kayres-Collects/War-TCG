// Client-side visual card scanner engine.
// Lazy-loads public/data/scan-index.bin and matches camera frames or uploaded photos against all 5,000+ cards in <10 ms.

const MAGIC = 0x57435331; // "WCS1"
const W = 8;
const H = 10;
const CW = 4;
const CH = 5;
const LUMA_LEN = W * H; // 80
const CHROMA_LEN = CW * CH; // 20
const DIM = LUMA_LEN + CHROMA_LEN * 2; // 120

const WEIGHT_Y = 0.58;
const WEIGHT_RG = 0.21;
const WEIGHT_BY = 0.21;

let indexPromise = null;

// Lazily fetch and parse the precomputed binary visual index once per session.
export function loadScanIndex() {
  if (!indexPromise) {
    indexPromise = (async () => {
      const scanV = import.meta.env.VITE_SCAN_INDEX_HASH ? `?v=${import.meta.env.VITE_SCAN_INDEX_HASH}` : '';
      const res = await fetch(`${import.meta.env.BASE_URL}data/scan-index.bin${scanV}`);
      if (!res.ok) throw new Error('Couldn’t load card scanner index.');
      const buf = await res.arrayBuffer();
      const header = new DataView(buf, 0, 16);
      if (header.getUint32(0, true) !== MAGIC) throw new Error('Invalid scanner index format.');
      const count = header.getUint32(4, true);
      const dim = header.getUint32(8, true);
      const idsLen = header.getUint32(12, true);
      if (dim !== DIM) throw new Error('Scanner index dimension mismatch.');

      const idsBytes = new Uint8Array(buf, 16, idsLen);
      const ids = JSON.parse(new TextDecoder().decode(idsBytes));
      const vecOffset = 16 + Math.ceil(idsLen / 4) * 4;
      const vecs = new Int8Array(buf, vecOffset, count * DIM);

      // Precompute exact inverse L2 norms for each sub-block so quantized cosine similarity stays exact.
      const invY = new Float32Array(count);
      const invRG = new Float32Array(count);
      const invBY = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const base = i * DIM;
        let sy = 0;
        for (let k = 0; k < LUMA_LEN; k++) {
          const v = vecs[base + k];
          sy += v * v;
        }
        invY[i] = sy > 0 ? WEIGHT_Y / Math.sqrt(sy) : 0;

        let srg = 0;
        const rgBase = base + LUMA_LEN;
        for (let k = 0; k < CHROMA_LEN; k++) {
          const v = vecs[rgBase + k];
          srg += v * v;
        }
        invRG[i] = srg > 0 ? WEIGHT_RG / Math.sqrt(srg) : 0;

        let sby = 0;
        const byBase = rgBase + CHROMA_LEN;
        for (let k = 0; k < CHROMA_LEN; k++) {
          const v = vecs[byBase + k];
          sby += v * v;
        }
        invBY[i] = sby > 0 ? WEIGHT_BY / Math.sqrt(sby) : 0;
      }

      return { count, ids, vecs, invY, invRG, invBY };
    })().catch((err) => {
      indexPromise = null;
      throw err;
    });
  }
  return indexPromise;
}

let tinyCanvas = null;
let tinyCtx = null;

function getTinyCtx() {
  if (!tinyCanvas) {
    tinyCanvas = document.createElement('canvas');
    tinyCanvas.width = W;
    tinyCanvas.height = H;
    tinyCtx = tinyCanvas.getContext('2d', { willReadFrequently: true });
  }
  return tinyCtx;
}

function normalizeUnit(values) {
  const n = values.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += values[i];
  const mean = sum / n;
  let normSq = 0;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const d = values[i] - mean;
    out[i] = d;
    normSq += d * d;
  }
  const std = Math.sqrt(normSq / n);
  if (normSq > 1e-6) {
    const inv = 1 / Math.sqrt(normSq);
    for (let i = 0; i < n; i++) out[i] *= inv;
  }
  return { vec: out, std };
}

// Extract normalized (Y, RG, BY) descriptor from a rectangular crop of a video/image/canvas source.
export function extractDescriptor(source, sx, sy, sw, sh) {
  const ctx = getTinyCtx();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, W, H);
  const rgba = ctx.getImageData(0, 0, W, H).data;

  const lumaRaw = new Float32Array(LUMA_LEN);
  const rgRaw = new Float32Array(CHROMA_LEN);
  const byRaw = new Float32Array(CHROMA_LEN);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4;
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      lumaRaw[y * W + x] = 0.299 * r + 0.587 * g + 0.114 * b;
      const cIdx = (y >> 1) * CW + (x >> 1);
      rgRaw[cIdx] += r - g;
      byRaw[cIdx] += b - 0.5 * (r + g);
    }
  }
  for (let i = 0; i < CHROMA_LEN; i++) {
    rgRaw[i] *= 0.25;
    byRaw[i] *= 0.25;
  }

  const yNorm = normalizeUnit(lumaRaw);
  const rgNorm = normalizeUnit(rgRaw);
  const byNorm = normalizeUnit(byRaw);

  return {
    y: yNorm.vec,
    rg: rgNorm.vec,
    by: byNorm.vec,
    contrast: yNorm.std
  };
}

// Compute distance (0 = identical, >0.35 = clearly different scene/card) between two luma descriptors.
export function descriptorDiff(a, b) {
  if (!a || !b) return 1;
  let dot = 0;
  for (let i = 0; i < LUMA_LEN; i++) dot += a.y[i] * b.y[i];
  return Math.max(0, 1 - dot);
}

// Score one descriptor against the full card index and return the top K matches.
function scoreDescriptor(index, desc, topK = 6) {
  const { count, ids, vecs, invY, invRG, invBY } = index;
  const qY = desc.y;
  const qRG = desc.rg;
  const qBY = desc.by;

  const topScores = new Float32Array(topK).fill(-2);
  const topIdx = new Int32Array(topK).fill(-1);

  for (let i = 0; i < count; i++) {
    const base = i * DIM;
    let dotY = 0;
    for (let k = 0; k < LUMA_LEN; k++) dotY += qY[k] * vecs[base + k];

    const rgBase = base + LUMA_LEN;
    let dotRG = 0;
    for (let k = 0; k < CHROMA_LEN; k++) dotRG += qRG[k] * vecs[rgBase + k];

    const byBase = rgBase + CHROMA_LEN;
    let dotBY = 0;
    for (let k = 0; k < CHROMA_LEN; k++) dotBY += qBY[k] * vecs[byBase + k];

    const score = dotY * invY[i] + dotRG * invRG[i] + dotBY * invBY[i];
    if (score > topScores[topK - 1]) {
      let pos = topK - 1;
      while (pos > 0 && score > topScores[pos - 1]) {
        topScores[pos] = topScores[pos - 1];
        topIdx[pos] = topIdx[pos - 1];
        pos--;
      }
      topScores[pos] = score;
      topIdx[pos] = i;
    }
  }

  const results = [];
  for (let j = 0; j < topK; j++) {
    if (topIdx[j] >= 0) results.push({ id: ids[topIdx[j]], score: topScores[j] });
  }
  return results;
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
    // Skip near-uniform/blank scenes (tabletop, covered camera)
    if (desc.contrast < 14) continue;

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
    isBlank: !primaryDesc || primaryDesc.contrast < 14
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

  const x = ((gr.left - vr.left) + offsetX) / scale;
  const y = ((gr.top - vr.top) + offsetY) / scale;
  const w = gr.width / scale;
  const h = gr.height / scale;

  return {
    x: Math.max(0, x),
    y: Math.max(0, y),
    w: Math.min(vw - Math.max(0, x), w),
    h: Math.min(vh - Math.max(0, y), h)
  };
}
