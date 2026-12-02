// Generates the in-app logo, favicon, and PWA/home-screen icons from brand/logo.png.
import path from 'node:path';
import sharp from 'sharp';

const SRC = path.resolve('brand/logo.png');
const OUT = path.resolve('public');
const BG = '#0a0a0b';

const background = (size) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <defs><radialGradient id="g" cx="0.5" cy="0.4" r="0.7">
      <stop offset="0" stop-color="#3a0a0e"/><stop offset="1" stop-color="${BG}"/>
    </radialGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
  </svg>`);

const logoAt = (size) =>
  sharp(SRC).trim().resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();

async function icon(file, size, logoScale) {
  const logo = await logoAt(Math.round(size * logoScale));
  await sharp(background(size)).composite([{ input: logo, gravity: 'center' }]).png().toFile(path.join(OUT, file));
}

await sharp(await logoAt(160)).webp({ quality: 90 }).toFile(path.join(OUT, 'logo.webp'));
await sharp(await logoAt(64)).png().toFile(path.join(OUT, 'favicon.png'));
await icon('pwa-192x192.png', 192, 0.84);
await icon('pwa-512x512.png', 512, 0.84);
await icon('maskable-512x512.png', 512, 0.66); // keep inside the maskable safe zone
await icon('apple-touch-icon.png', 180, 0.8);
console.log('Icons written to public/');
