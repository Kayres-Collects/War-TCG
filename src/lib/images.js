const BASE = import.meta.env.BASE_URL;
const isInlineImage = (img) => typeof img === 'string' && (img.startsWith('data:') || img.startsWith('blob:'));

// Must match thumbName() in scripts/build-thumbs.mjs
export const thumbUrl = (img) => {
  if (!img || isInlineImage(img)) return '';
  return `${BASE}thumbs/${img.split('/').pop().split('?')[0].replace(/\.\w+$/, '.webp')}`;
};

export const proxyUrl = (img, width) => {
  if (!img) return '';
  if (isInlineImage(img)) return img;
  return `https://wsrv.nl/?url=${encodeURIComponent(img)}&w=${width}&output=webp&q=80`;
};
