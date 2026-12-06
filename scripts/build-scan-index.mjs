// Precomputes compact visual fingerprints for every card thumbnail in public/thumbs/
// and writes public/data/scan-index.bin for fast, offline-capable client-side card scanning.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const CARDS_FILE = path.resolve('public/data/cards.json');
const THUMBS_DIR = path.resolve('public/thumbs');
const OUT_FILE = path.resolve('public/data/scan-index.bin');

const MAGIC = 0x57435331; // "WCS1"
const W = 8;
const H = 10;
const CW = 4;
const CH = 5;
const LUMA_LEN = W * H; // 80
const CHROMA_LEN = CW * CH; // 20
const DIM = LUMA_LEN + CHROMA_LEN * 2; // 120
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

// Compute the exact same 120-dim descriptor from an 8x10 RGB buffer (240 bytes) that the browser computes.
export function computeDescriptorFromRgb8x10(rgb) {
  const luma = new Float32Array(LUMA_LEN);
  const rg = new Float32Array(CHROMA_LEN);
  const by = new Float32Array(CHROMA_LEN);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 3;
      const r = rgb[idx];
      const g = rgb[idx + 1];
      const b = rgb[idx + 2];
      luma[y * W + x] = 0.299 * r + 0.587 * g + 0.114 * b;

      const cIdx = (y >> 1) * CW + (x >> 1);
      rg[cIdx] += r - g;
      by[cIdx] += b - 0.5 * (r + g);
    }
  }

  for (let i = 0; i < CHROMA_LEN; i++) {
    rg[i] *= 0.25;
    by[i] *= 0.25;
  }

  const vec = new Int8Array(DIM);
  normalizeIntoInt8(luma, vec, 0, 260);
  normalizeIntoInt8(rg, vec, LUMA_LEN, 190);
  normalizeIntoInt8(by, vec, LUMA_LEN + CHROMA_LEN, 190);
  return vec;
}

async function fingerprintFile(filePath) {
  const meta = await sharp(filePath).metadata();
  const sw = meta.width || 240;
  const sh = meta.height || 335;
  const left = Math.round(sw * CROP_INSET);
  const top = Math.round(sh * CROP_INSET);
  const width = Math.max(8, sw - left * 2);
  const height = Math.max(10, sh - top * 2);

  const { data } = await sharp(filePath)
    .extract({ left, top, width, height })
    .resize(W, H, { fit: 'fill', kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  return computeDescriptorFromRgb8x10(data);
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
