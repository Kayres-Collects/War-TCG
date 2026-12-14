// Removes Bandai's semi-transparent "SAMPLE" watermark from 600x838 official card PNGs
// (OP07+, EB02+, ST14+, PRB, and newer reprints/promos that share the exact same overlay).
// Self-verifies every image before touching pixels so opaque-era (OP01-OP05), shifted (OP06),
// or already-clean images are left 100% untouched.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MASK_PATH = path.resolve(__dirname, '../watermark-mask.png');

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

let cachedModel = null;

export async function loadWatermarkModel() {
  if (cachedModel) return cachedModel;

  const { data, info } = await sharp(MASK_PATH)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (info.width !== MW || info.height !== MH) {
    throw new Error(`Unexpected watermark mask size ${info.width}x${info.height}`);
  }

  const A = new Float32Array(N);
  const seam = new Uint8Array(N);
  const core = new Uint8Array(N);
  const coreIdxList = [];
  const activeIdxList = [];

  for (let y = 0; y < MH; y++) {
    for (let x = 0; x < MW; x++) {
      const i = (MY0 + y) * W + (MX0 + x);
      const o = (y * MW + x) * 3;
      const a = data[o] / 255;
      const s = data[o + 1] > 127 ? 1 : 0;
      const c = data[o + 2] > 127 ? 1 : 0;
      A[i] = a;
      seam[i] = s;
      core[i] = c;
      if (c) coreIdxList.push(i);
    }
  }

  // Build sparse boundary pairs (core pixel vs nearby clean pixel outside mask) for self-verification
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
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

  // Precompute seam pixel list for fast inpainting
  const seamIdxList = [];
  for (let y = BY0 - 8; y <= BY1 + 8; y++) {
    for (let x = BX0 - 8; x <= BX1 + 8; x++) {
      const i = y * W + x;
      if (seam[i]) seamIdxList.push(i);
    }
  }

  cachedModel = {
    A,
    seam,
    coreIdx: Int32Array.from(coreIdxList),
    pairP: Int32Array.from(pairP),
    pairQ: Int32Array.from(pairQ),
    activeIdx: Int32Array.from(activeIdxList),
    seamIdx: Int32Array.from(seamIdxList),
  };
  return cachedModel;
}

function hasMatchingWatermark(data, model) {
  const { coreIdx, pairP, pairQ } = model;
  const n = coreIdx.length;
  let below135 = 0;
  let pureWhite = 0;

  for (let k = 0; k < n; k++) {
    const o = coreIdx[k] * 3;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const m = r < g ? (r < b ? r : b) : g < b ? g : b;
    if (m < 135) below135++;
    if (r >= 253 && g >= 253 && b >= 253) pureWhite++;
  }

  if (below135 / n >= 0.015) return false;
  if (pureWhite / n >= 0.65) return false;

  let stepSum = 0;
  let stepN = 0;
  for (let k = 0; k < pairP.length; k += 4) {
    const po = pairP[k] * 3;
    const qo = pairQ[k] * 3;
    const li = (data[po] + data[po + 1] + data[po + 2]) / 3;
    const lo = (data[qo] + data[qo + 1] + data[qo + 2]) / 3;
    stepSum += li - lo;
    stepN++;
  }

  return stepN > 0 && stepSum / stepN > 25;
}

/**
 * Checks whether an image buffer has Bandai's semi-transparent "SAMPLE" watermark.
 * Supports 600x838 and proportional high-res Bandai scans (e.g. 868x1213) by normalizing to 600x838.
 * If matched, returns `{ cleaned: true, data, width: 600, height: 838, channels: 3 }`.
 * Otherwise returns `{ cleaned: false }`.
 */
export async function cleanWatermarkBuffer(inputBuffer) {
  const model = await loadWatermarkModel();
  const meta = await sharp(inputBuffer).metadata();
  if (!meta.width || !meta.height || meta.width < 500) {
    return { cleaned: false };
  }
  if (Math.abs(meta.width / meta.height - W / H) > 0.02) {
    return { cleaned: false };
  }

  let pipe = sharp(inputBuffer).flatten({ background: '#000' });
  if (meta.width !== W || meta.height !== H) {
    pipe = pipe.resize(W, H, { fit: 'fill' });
  }
  const { data, info } = await pipe
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (info.width !== W || info.height !== H || info.channels !== 3) {
    return { cleaned: false };
  }

  if (!hasMatchingWatermark(data, model)) {
    return { cleaned: false };
  }

  const { A, seamIdx, activeIdx } = model;
  const f = new Float32Array(N * 3);

  // Only need exact float values inside the padded watermark band; copy everywhere else
  const bandStart = (BY0 - 12) * W;
  const bandEnd = (BY1 + 12) * W;
  for (let i = bandStart; i < bandEnd; i++) {
    const a = A[i];
    const o = i * 3;
    if (a > 0) {
      const inv = 1 / (1 - a);
      const aw = a * WHITE;
      f[o] = (data[o] - aw) * inv;
      f[o + 1] = (data[o + 1] - aw) * inv;
      f[o + 2] = (data[o + 2] - aw) * inv;
    } else {
      f[o] = data[o];
      f[o + 1] = data[o + 1];
      f[o + 2] = data[o + 2];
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
      const o = i * 3;
      f[o] = updR[k];
      f[o + 1] = updG[k];
      f[o + 2] = updB[k];
      known[i] = 1;
    }
    remaining = nextRem;
  }

  // Edge-preserving bilateral denoise inside watermark pixels only (suppresses amplified 8-bit dithering)
  const out = Buffer.from(data);
  for (let k = 0; k < activeIdx.length; k++) {
    const i = activeIdx[k];
    const io = i * 3;
    for (let ch = 0; ch < 3; ch++) {
      const v0 = f[io + ch];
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
      out[io + ch] = val < 0 ? 0 : val > 255 ? 255 : val;
    }
  }

  return { cleaned: true, data: out, width: W, height: H, channels: 3 };
}
