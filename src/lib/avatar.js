// Loads, crops, and compresses an uploaded image into a compact square data URL suitable for Firestore `photoURL`.
const MAX_CHARS = 120_000;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Couldn’t read that image. Try a JPG, PNG, or WebP file.'));
    };
    img.src = url;
  });
}

// Loads a picked File into an object URL and reads its natural dimensions for the interactive crop/zoom editor.
export function loadAvatarPreview(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('No image selected.'));
    if (!file.type || !file.type.startsWith('image/')) {
      return reject(new Error('Please choose an image file (JPG, PNG, or WebP).'));
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      if (!width || !height) {
        URL.revokeObjectURL(url);
        return reject(new Error('That image appears to be empty.'));
      }
      resolve({ url, width, height, file, revoke: () => URL.revokeObjectURL(url) });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Couldn’t read that image. Try a JPG, PNG, or WebP file.'));
    };
    img.src = url;
  });
}

function renderSquare(source, sw, sh, size, quality, crop = null) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image processing isn’t supported in this browser.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const maxSide = Math.min(sw, sh);
  const side = crop ? Math.max(1, Math.min(maxSide, crop.side)) : maxSide;
  const sx = crop ? Math.max(0, Math.min(sw - side, crop.sx)) : (sw - side) / 2;
  const sy = crop ? Math.max(0, Math.min(sh - side, crop.sy)) : (sh - side) / 2;
  ctx.drawImage(source, sx, sy, side, side, 0, 0, size, size);

  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp')) return webp;
  return canvas.toDataURL('image/jpeg', quality);
}

export async function compressAvatarFile(file, crop = null) {
  if (!file) throw new Error('No image selected.');
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }

  let source;
  let sw;
  let sh;
  let closeBitmap = null;

  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file);
      source = bmp;
      sw = bmp.width;
      sh = bmp.height;
      closeBitmap = () => bmp.close?.();
    } catch {
      const img = await loadImage(file);
      source = img;
      sw = img.naturalWidth || img.width;
      sh = img.naturalHeight || img.height;
    }
  } else {
    const img = await loadImage(file);
    source = img;
    sw = img.naturalWidth || img.width;
    sh = img.naturalHeight || img.height;
  }

  try {
    if (!sw || !sh) throw new Error('That image appears to be empty.');
    let dataUrl = renderSquare(source, sw, sh, 256, 0.82, crop);
    if (dataUrl.length > MAX_CHARS) {
      dataUrl = renderSquare(source, sw, sh, 192, 0.72, crop);
    }
    if (dataUrl.length > MAX_CHARS) {
      dataUrl = renderSquare(source, sw, sh, 160, 0.65, crop);
    }
    if (dataUrl.length > MAX_CHARS) {
      throw new Error('Image is still too large after compressing. Try a smaller photo.');
    }
    return dataUrl;
  } finally {
    closeBitmap?.();
  }
}

const MAX_PROOF_CHARS = 175_000;

function renderFitted(source, sw, sh, maxSide, quality) {
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image processing isn’t supported in this browser.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp')) return webp;
  return canvas.toDataURL('image/jpeg', quality);
}

// Compresses an uploaded photo proof (e.g. bounty claim screenshot/table photo) preserving aspect ratio.
export async function compressProofImage(file) {
  if (!file) throw new Error('No image selected.');
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }

  let source;
  let sw;
  let sh;
  let closeBitmap = null;

  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file);
      source = bmp;
      sw = bmp.width;
      sh = bmp.height;
      closeBitmap = () => bmp.close?.();
    } catch {
      const img = await loadImage(file);
      source = img;
      sw = img.naturalWidth || img.width;
      sh = img.naturalHeight || img.height;
    }
  } else {
    const img = await loadImage(file);
    source = img;
    sw = img.naturalWidth || img.width;
    sh = img.naturalHeight || img.height;
  }

  try {
    if (!sw || !sh) throw new Error('That image appears to be empty.');
    const attempts = [
      [760, 0.78],
      [640, 0.68],
      [520, 0.58],
      [420, 0.5]
    ];
    for (const [maxSide, q] of attempts) {
      const dataUrl = renderFitted(source, sw, sh, maxSide, q);
      if (dataUrl.length <= MAX_PROOF_CHARS) return dataUrl;
    }
    throw new Error('Photo is still too large after compressing. Try a smaller image.');
  } finally {
    closeBitmap?.();
  }
}
