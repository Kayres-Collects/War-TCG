// Resizes and center-crops an uploaded image into a compact square data URL suitable for Firestore `photoURL`.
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

function renderSquare(source, sw, sh, size, quality) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image processing isn’t supported in this browser.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const side = Math.min(sw, sh);
  const sx = (sw - side) / 2;
  const sy = (sh - side) / 2;
  ctx.drawImage(source, sx, sy, side, side, 0, 0, size, size);

  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp')) return webp;
  return canvas.toDataURL('image/jpeg', quality);
}

export async function compressAvatarFile(file) {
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
    let dataUrl = renderSquare(source, sw, sh, 256, 0.82);
    if (dataUrl.length > MAX_CHARS) {
      dataUrl = renderSquare(source, sw, sh, 192, 0.72);
    }
    if (dataUrl.length > MAX_CHARS) {
      dataUrl = renderSquare(source, sw, sh, 160, 0.65);
    }
    if (dataUrl.length > MAX_CHARS) {
      throw new Error('Image is still too large after compressing. Try a smaller photo.');
    }
    return dataUrl;
  } finally {
    closeBitmap?.();
  }
}
