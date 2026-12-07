// Precomputes compact visual fingerprints for every card thumbnail in public/thumbs/
// and writes public/data/scan-index.bin for fast, offline-capable client-side card scanning.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const CARDS_FILE = path.resolve('public/data/cards.json');
const THUMBS_DIR = path.resolve('public/thumbs');
const OUT_FILE = path.resolve('public/data/scan-index.bin');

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
const CROP_INSET = 0.05; // Ignore outer 5% border/sleeve frame
const CONCURRENCY = 16;

const thumbName = (imgUrl) => imgUrl.split('/').pop().split('?')[0].replace(/\.\w+$/, '.webp');

function normalizeIntoInt8(values, out, offset, scale) {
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

// Compute the exact same 200-dim WCS2 descriptor from a 32x40 RGB buffer (3840 bytes) that the browser computes.
// Layout: [80 luma (8x10), 20 RG (4x5), 20 BY (4x5), 80 log-luma Root-HOG edge orientations (4x5x4)].
export function computeDescriptorFromRgb32x40(rgb) {
  const luma = new Float32Array(LUMA_LEN);
  const rg = new Float32Array(CHROMA_LEN);
  const by = new Float32Array(CHROMA_LEN);
  const logY = new Float32Array(SW * SH);

  for (let y = 0; y < SH; y++) {
    const rowOff = y * SW;
    const by8 = y >> 2; // 0..9
    const cy4 = y >> 3; // 0..4
    for (let x = 0; x < SW; x++) {
      const p = (rowOff + x) * 3;
      const r = rgb[p];
      const g = rgb[p + 1];
      const b = rgb[p + 2];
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

  // 4-bin unsigned gradient orientation histogram on log-luminance (illumination & foil-color invariant).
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

  // Root-HOG with gentle per-cell normalization so shadowed/glared regions still preserve local edge ratios.
  for (let c = 0; c < CHROMA_LEN; c++) {
    const base = c * HOG_BINS;
    const sum = hog[base] + hog[base + 1] + hog[base + 2] + hog[base + 3];
    const denom = Math.sqrt(sum + 1.5);
    for (let b = 0; b < HOG_BINS; b++) {
      hog[base + b] = Math.sqrt(hog[base + b]) / denom;
    }
  }

  const vec = new Int8Array(DIM);
  normalizeIntoInt8(luma, vec, 0, 260);
  normalizeIntoInt8(rg, vec, LUMA_LEN, 190);
  normalizeIntoInt8(by, vec, LUMA_LEN + CHROMA_LEN, 190);
  normalizeIntoInt8(hog, vec, LUMA_LEN + CHROMA_LEN * 2, 260);
  return vec;
}

async function fingerprintFile(filePath) {
  const meta = await sharp(filePath).metadata();
  const sw = meta.width || 240;
  const sh = meta.height || 335;
  const left = Math.round(sw * CROP_INSET);
  const top = Math.round(sh * CROP_INSET);
  const width = Math.max(16, sw - left * 2);
  const height = Math.max(20, sh - top * 2);

  const { data } = await sharp(filePath)
    .extract({ left, top, width, height })
    .resize(SW, SH, { fit: 'fill', kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  return computeDescriptorFromRgb32x40(data);
}

async function run() {
  const cards = JSON.parse(await fs.readFile(CARDS_FILE, 'utf8'));

  // Deduplicate by card id (cards.json can repeat the same id across reprint/bundle packs with identical art).
  const uniqueCards = [];
  const seen = new Set();
  for (const c of cards) {
    if (!c.id || !c.img || seen.has(c.id)) continue;
    seen.add(c.id);
    uniqueCards.push({ id: c.id, file: path.join(THUMBS_DIR, thumbName(c.img)) });
  }

  const results = new Array(uniqueCards.length);
  let next = 0;
  let done = 0;
  let missing = 0;

  async function worker() {
    while (next < uniqueCards.length) {
      const i = next++;
      const item = uniqueCards[i];
      try {
        results[i] = { id: item.id, vec: await fingerprintFile(item.file) };
      } catch {
        missing++;
        results[i] = null;
      }
      done++;
      if (done % 250 === 0 || done === uniqueCards.length) {
        process.stdout.write(`\rIndexed ${done}/${uniqueCards.length} cards (${missing} missing)`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  const valid = results.filter(Boolean);
  const ids = valid.map((r) => r.id);
  const idsBuf = Buffer.from(JSON.stringify(ids), 'utf8');
  const paddedIdsLen = Math.ceil(idsBuf.length / 4) * 4;

  const header = Buffer.alloc(16);
  header.writeUInt32LE(MAGIC, 0);
  header.writeUInt32LE(valid.length, 4);
  header.writeUInt32LE(DIM, 8);
  header.writeUInt32LE(idsBuf.length, 12);

  const vecBuf = Buffer.alloc(valid.length * DIM);
  for (let i = 0; i < valid.length; i++) {
    vecBuf.set(new Uint8Array(valid[i].vec.buffer, valid[i].vec.byteOffset, DIM), i * DIM);
  }

  const padBuf = Buffer.alloc(paddedIdsLen - idsBuf.length);
  const out = Buffer.concat([header, idsBuf, padBuf, vecBuf]);
  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.writeFile(OUT_FILE, out);

  console.log(`\nWrote ${valid.length} card fingerprints (${(out.length / 1024).toFixed(1)} KB) to public/data/scan-index.bin`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
