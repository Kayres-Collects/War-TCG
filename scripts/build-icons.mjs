// Generates the in-app logo, favicon, and PWA/home-screen icons from brand/logo.png,
// optional test-branch icons into public/test-icons/ from brand/logo-test.png,
// and theme-matched in-app logos into public/theme-icons/ from brand/themes/*.png.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const OUT = path.resolve('public');
const BG = '#0a0a0b';

const background = (size, accentStop = '#3a0a0e') =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <defs><radialGradient id="g" cx="0.5" cy="0.4" r="0.7">
      <stop offset="0" stop-color="${accentStop}"/><stop offset="1" stop-color="${BG}"/>
    </radialGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
  </svg>`);

// If a source logo has no alpha channel (e.g. black-background JPEG), flood-fill transparency
// inward from the outer border through near-black pixels so interior dark shading stays intact.
async function loadTransparentSource(srcPath) {
  const meta = await sharp(srcPath).metadata();
  if (meta.hasAlpha) return sharp(srcPath).png().toBuffer();

  const { data, info } = await sharp(srcPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const isBg = (idx) => {
    const p = idx * 4;
    return data[p] <= 20 && data[p + 1] <= 20 && data[p + 2] <= 20;
  };

  const push = (x, y) => {
    const idx = y * w + x;
    if (visited[idx] || !isBg(idx)) return;
    visited[idx] = 1;
    queue[tail++] = idx;
  };

  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    data[idx * 4 + 3] = 0;
    if (x > 0) push(x - 1, y);
    if (x + 1 < w) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y + 1 < h) push(x, y + 1);
  }

  // Soften 1px dark fringe right next to newly transparent background pixels.
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (visited[idx]) continue;
      if (visited[idx - 1] || visited[idx + 1] || visited[idx - w] || visited[idx + w]) {
        const p = idx * 4;
        const maxC = Math.max(data[p], data[p + 1], data[p + 2]);
        if (maxC < 42) {
          data[p + 3] = Math.round((maxC / 42) * 255);
        }
      }
    }
  }

  return sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

async function renderLogoPng(srcPath, size) {
  const transparentPng = await loadTransparentSource(srcPath);
  return sharp(transparentPng)
    .trim()
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
}

async function buildIconSet(srcPath, outDir, accentStop) {
  await fs.mkdir(outDir, { recursive: true });
  const transparentPng = await loadTransparentSource(srcPath);

  const logoAt = (size) =>
    sharp(transparentPng)
      .trim()
      .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();

  const icon = async (file, size, logoScale) => {
    const logo = await logoAt(Math.round(size * logoScale));
    await sharp(background(size, accentStop))
      .composite([{ input: logo, gravity: 'center' }])
      .png()
      .toFile(path.join(outDir, file));
  };

  await sharp(await logoAt(160)).webp({ quality: 90 }).toFile(path.join(outDir, 'logo.webp'));
  await sharp(await logoAt(64)).png().toFile(path.join(outDir, 'favicon.png'));
  await icon('pwa-192x192.png', 192, 0.84);
  await icon('pwa-512x512.png', 512, 0.84);
  await icon('maskable-512x512.png', 512, 0.66); // keep inside the maskable safe zone
  await icon('apple-touch-icon.png', 180, 0.8);
}

await buildIconSet(path.resolve('brand/logo.png'), OUT, '#3a0a0e');
console.log('Live icons written to public/');

const testSrc = path.resolve('brand/logo-test.png');
try {
  await fs.access(testSrc);
  await buildIconSet(testSrc, path.join(OUT, 'test-icons'), '#3a2b06');
  console.log('Test icons written to public/test-icons/');
} catch {
  // Optional test logo not present
}

const themesDir = path.resolve('brand/themes');
try {
  const entries = (await fs.readdir(themesDir)).filter((f) => /\.(png|webp|jpe?g)$/i.test(f));
  if (entries.length) {
    const themeOut = path.join(OUT, 'theme-icons');
    await fs.mkdir(themeOut, { recursive: true });
    for (const file of entries) {
      const name = path.parse(file).name.toLowerCase();
      const pngBuf = await renderLogoPng(path.join(themesDir, file), 160);
      await sharp(pngBuf).webp({ quality: 92 }).toFile(path.join(themeOut, `${name}.webp`));
    }
    console.log(`Theme logos (${entries.length}) written to public/theme-icons/`);
  }
} catch {
  // Optional theme logos directory not present
}
