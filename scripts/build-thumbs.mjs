// Downloads card art once and saves small WebP thumbnails into public/thumbs/,
// so the app serves images from GitHub Pages instead of the slow/blocked origin.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { cleanWatermarkBuffer, loadWatermarkModel } from './lib/remove-watermark.mjs';

const CARDS_FILE = path.resolve('public/data/cards.json');
const OUT_DIR = path.resolve('public/thumbs');
const WIDTH = 240;
const QUALITY = 60;
const CONCURRENCY = 10;
const RETRIES = 3;
const REBUILD_WATERMARKS = process.argv.includes('--rebuild-watermarks');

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
  await loadWatermarkModel();

  const existing = new Set(await fs.readdir(OUT_DIR));
  const urls = [...new Set(cards.map((c) => c.img).filter(Boolean))];
  const todo = REBUILD_WATERMARKS
    ? urls.filter((u) => !existing.has(thumbName(u)) || u.includes('onepiece-cardgame.com'))
    : urls.filter((u) => !existing.has(thumbName(u)));

  console.log(
    REBUILD_WATERMARKS
      ? `${urls.length} images, rebuilding/checking ${todo.length} Bandai thumbnails for SAMPLE watermark removal`
      : `${urls.length} images, ${urls.length - todo.length} cached, ${todo.length} to build`,
  );

  let done = 0;
  let cleanedCount = 0;
  let untouchedCount = 0;
  let failed = 0;
  let next = 0;

  async function worker() {
    while (next < todo.length) {
      const url = todo[next++];
      const outName = thumbName(url);
      const alreadyExists = existing.has(outName);
      try {
        const input = await download(url);
        const isBandai = url.includes('onepiece-cardgame.com');
        const cleaned = isBandai ? await cleanWatermarkBuffer(input) : { cleaned: false };

        if (cleaned.cleaned) {
          cleanedCount++;
          await sharp(cleaned.data, {
            raw: { width: cleaned.width, height: cleaned.height, channels: cleaned.channels },
          })
            .resize({ width: WIDTH })
            .webp({ quality: QUALITY, effort: 6 })
            .toFile(path.join(OUT_DIR, outName));
        } else if (!alreadyExists) {
          untouchedCount++;
          await sharp(input)
            .flatten({ background: '#000' })
            .resize({ width: WIDTH })
            .webp({ quality: QUALITY, effort: 6 })
            .toFile(path.join(OUT_DIR, outName));
        } else {
          untouchedCount++;
        }
      } catch (err) {
        failed++;
        console.warn(`\nFailed ${url}: ${err.message}`);
      }
      done++;
      if (done % 10 === 0 || done === todo.length) {
        process.stdout.write(
          `\rProcessed ${done}/${todo.length} (cleaned: ${cleanedCount}, untouched: ${untouchedCount}, failed: ${failed})`,
        );
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log(`\nDone. Cleaned ${cleanedCount} thumbnails, left ${untouchedCount} untouched, ${failed} failed.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
