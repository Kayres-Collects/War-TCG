// Downloads card art once and saves small WebP thumbnails into public/thumbs/,
// so the app serves images from GitHub Pages instead of the slow/blocked origin.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const CARDS_FILE = path.resolve('public/data/cards.json');
const OUT_DIR = path.resolve('public/thumbs');
const WIDTH = 240;
const QUALITY = 60;
const CONCURRENCY = 12;
const RETRIES = 3;

export const thumbName = (imgUrl) =>
  imgUrl.split('/').pop().split('?')[0].replace(/\.\w+$/, '.webp');

async function download(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'war-tcg-thumbs' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      if (attempt >= RETRIES) throw err;
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
}

async function run() {
  const cards = JSON.parse(await fs.readFile(CARDS_FILE, 'utf8'));
  await fs.mkdir(OUT_DIR, { recursive: true });

  const existing = new Set(await fs.readdir(OUT_DIR));
  const urls = [...new Set(cards.map((c) => c.img).filter(Boolean))];
  const todo = urls.filter((u) => !existing.has(thumbName(u)));

  console.log(`${urls.length} images, ${urls.length - todo.length} cached, ${todo.length} to build`);

  let done = 0;
  let failed = 0;
  let next = 0;

  async function worker() {
    while (next < todo.length) {
      const url = todo[next++];
      try {
        const input = await download(url);
        await sharp(input)
          .flatten({ background: '#000' })
          .resize({ width: WIDTH })
          .webp({ quality: QUALITY, effort: 6 })
          .toFile(path.join(OUT_DIR, thumbName(url)));
      } catch (err) {
        failed++;
        console.warn(`\nFailed ${url}: ${err.message}`);
      }
      done++;
      process.stdout.write(`\rBuilt ${done}/${todo.length} (${failed} failed)`);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log(`\nDone. Thumbnails saved to public/thumbs/`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
