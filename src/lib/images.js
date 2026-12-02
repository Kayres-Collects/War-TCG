const BASE = import.meta.env.BASE_URL;

// Must match thumbName() in scripts/build-thumbs.mjs
export const thumbUrl = (img) =>
  img ? `${BASE}thumbs/${img.split('/').pop().split('?')[0].replace(/\.\w+$/, '.webp')}` : '';

export const proxyUrl = (img, width) =>
  img ? `https://wsrv.nl/?url=${encodeURIComponent(img)}&w=${width}&output=webp&q=80` : '';
