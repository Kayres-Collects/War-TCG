import { collection, deleteField, doc, onSnapshot, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { parseTcgplayerProductId } from './priceOverrides';
import { parseOptionalBlock } from './regulation';

export const customCardsDocRef = () => (db ? doc(db, 'config', 'customCards') : null);

export function tcgplayerImageUrl(productId) {
  const pid = parseTcgplayerProductId(productId);
  return pid ? `https://tcgplayer-cdn.tcgplayer.com/product/${pid}_400w.jpg` : '';
}

export function sanitizeCardId(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 40);
}

// Suggest the next free custom printing ID for a base card (e.g. ST21-003 -> ST21-003_c1).
export function nextCustomPrintingId(baseId, existingIds, isDon = false, productId = null) {
  const taken = existingIds instanceof Set ? existingIds : new Set(existingIds || []);
  if (isDon) {
    const pid = parseTcgplayerProductId(productId);
    if (pid && !taken.has(`DON-${pid}`)) return `DON-${pid}`;
    for (let n = 1; n < 999; n++) {
      const cand = `DON-C${n}`;
      if (!taken.has(cand)) return cand;
    }
    return `DON-C${Date.now()}`;
  }
  const cleanBase = sanitizeCardId(baseId).split('_')[0];
  if (!cleanBase) return '';
  if (!taken.has(cleanBase)) return cleanBase;
  for (let n = 1; n < 99; n++) {
    const cand = `${cleanBase}_c${n}`;
    if (!taken.has(cand)) return cand;
  }
  return `${cleanBase}_c${Date.now() % 10000}`;
}

function parseOptionalInt(val) {
  if (val === '' || val === null || val === undefined) return null;
  const n = Number(val);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function parseOptionalPrice(val) {
  if (val === '' || val === null || val === undefined) return null;
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

export function normalizeCustomCard(idKey, raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || idKey || '').trim();
  const name = String(raw.name || '').trim();
  if (!id || !name) return null;

  const category = String(raw.category || 'Character').trim() || 'Character';
  const isDon = category === 'DON!!';
  const baseId = isDon ? 'DON!!' : String(raw.baseId || id.split('_')[0]).trim().toUpperCase();
  const productId = parseTcgplayerProductId(raw.productId);
  const img = String(raw.img || '').trim() || tcgplayerImageUrl(productId);
  const promoLabel = String(raw.promoLabel || '').trim().slice(0, 80);

  const rawTypes = Array.isArray(raw.types)
    ? raw.types.map((t) => String(t).trim()).filter(Boolean)
    : [];
  const types =
    promoLabel && !rawTypes.some((t) => t.toLowerCase() === promoLabel.toLowerCase())
      ? [...rawTypes, promoLabel]
      : rawTypes;

  const colors = Array.isArray(raw.colors)
    ? raw.colors.map((c) => String(c).trim()).filter(Boolean)
    : [];
  const attributes = Array.isArray(raw.attributes)
    ? raw.attributes.map((a) => String(a).trim()).filter(Boolean)
    : [];

  return {
    uid: `${id}__custom`,
    id,
    baseId,
    isAlt: isDon ? false : Boolean(raw.isAlt),
    packId: 'custom',
    name: name.slice(0, 120),
    rarity: isDon ? 'DON!!' : String(raw.rarity || 'P').trim().slice(0, 20),
    block: isDon ? null : parseOptionalBlock(raw.block),
    category,
    colors: isDon ? [] : colors,
    cost: isDon ? null : parseOptionalInt(raw.cost),
    power: isDon ? null : parseOptionalInt(raw.power),
    counter: isDon ? null : parseOptionalInt(raw.counter),
    attributes: isDon ? [] : attributes,
    types,
    effect: String(raw.effect ?? (isDon ? 'Your Turn +1000' : '')).slice(0, 1200),
    trigger: isDon ? '' : String(raw.trigger || '').slice(0, 400),
    img,
    productId: productId || null,
    donGroup: isDon
      ? String(raw.donGroup || `custom:${name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`).slice(0, 80)
      : undefined,
    promoLabel,
    market: parseOptionalPrice(raw.market),
    low: parseOptionalPrice(raw.low),
    isCustom: true,
    updatedAtMs: typeof raw.updatedAtMs === 'number' ? raw.updatedAtMs : 0
  };
}

export function normalizeCustomCardsMap(rawMap) {
  const list = [];
  if (!rawMap || typeof rawMap !== 'object') return list;
  for (const [key, val] of Object.entries(rawMap)) {
    const card = normalizeCustomCard(key, val);
    if (card) list.push(card);
  }
  return list.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
}

export function subscribeCustomCards(cb) {
  const ref = customCardsDocRef();
  if (!ref) {
    cb([]);
    return () => {};
  }
  return onSnapshot(
    ref,
    (snap) => cb(snap.exists() ? normalizeCustomCardsMap(snap.data()?.cards) : []),
    () => cb([])
  );
}

// Resize & compress an uploaded card photo to 300x419 (63:88 ratio) WebP data URL (~18-25 KB)
// so brand-new promos without an online image can still be stored cleanly in Firestore.
export function compressCardPhoto(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('No image selected.'));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        URL.revokeObjectURL(url);
        const tw = 300;
        const th = 419;
        const targetRatio = tw / th;
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        const srcRatio = srcW / srcH;

        let sx = 0;
        let sy = 0;
        let sw = srcW;
        let sh = srcH;
        if (srcRatio > targetRatio) {
          sw = srcH * targetRatio;
          sx = (srcW - sw) / 2;
        } else if (srcRatio < targetRatio) {
          sh = srcW / targetRatio;
          sy = (srcH - sh) / 2;
        }

        const canvas = document.createElement('canvas');
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, tw, th);

        let dataUrl = canvas.toDataURL('image/webp', 0.8);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        }
        if (dataUrl.length > 90000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        }
        resolve(dataUrl);
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that image file.'));
    };
    img.src = url;
  });
}

export async function adminSaveCustomCard({ card, adminUid, isEdit = false }) {
  const ref = customCardsDocRef();
  if (!ref) throw new Error('Firebase is not configured.');

  const cleanId = sanitizeCardId(card?.id);
  if (!cleanId) throw new Error('Enter a valid card ID (letters, numbers, dashes, or underscores).');
  const name = String(card?.name || '').trim();
  if (!name) throw new Error('Enter a card name.');

  const normalized = normalizeCustomCard(cleanId, { ...card, id: cleanId, updatedAtMs: Date.now() });
  if (!normalized) throw new Error('Card details are incomplete.');
  if (!normalized.img) throw new Error('Provide a TCGplayer URL/ID, an image URL, or upload a card photo.');

  // Firestore field paths reject dots in keys; sanitizeCardId already strips dots.
  const stored = {
    id: normalized.id,
    baseId: normalized.baseId,
    isAlt: normalized.isAlt,
    name: normalized.name,
    rarity: normalized.rarity,
    block: normalized.block,
    category: normalized.category,
    colors: normalized.colors,
    cost: normalized.cost,
    power: normalized.power,
    counter: normalized.counter,
    attributes: normalized.attributes,
    types: normalized.types,
    effect: normalized.effect,
    trigger: normalized.trigger,
    img: normalized.img,
    productId: normalized.productId,
    promoLabel: normalized.promoLabel,
    market: normalized.market,
    low: normalized.low,
    updatedAtMs: normalized.updatedAtMs
  };
  if (normalized.donGroup) stored.donGroup = normalized.donGroup;

  await setDoc(
    ref,
    {
      cards: { [cleanId]: stored },
      updatedAt: serverTimestamp(),
      updatedBy: adminUid || ''
    },
    { merge: true }
  );

  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'adminLogs')), {
    adminUid: adminUid || '',
    action: 'custom_card',
    targetUid: null,
    targetName: `${normalized.id} · ${normalized.name}`,
    detail: `${isEdit ? 'Updated' : 'Added'} custom card${normalized.promoLabel ? ` (${normalized.promoLabel})` : ''}${normalized.productId ? ` · TCGplayer #${normalized.productId}` : ''}`,
    at: serverTimestamp()
  });
  await batch.commit();
  return normalized;
}

export async function adminDeleteCustomCard({ cardId, cardName = '', adminUid }) {
  const ref = customCardsDocRef();
  if (!ref) throw new Error('Firebase is not configured.');
  const cleanId = sanitizeCardId(cardId);
  if (!cleanId) return;

  await updateDoc(ref, {
    [`cards.${cleanId}`]: deleteField(),
    updatedAt: serverTimestamp(),
    updatedBy: adminUid || ''
  });

  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'adminLogs')), {
    adminUid: adminUid || '',
    action: 'custom_card',
    targetUid: null,
    targetName: cardName ? `${cleanId} · ${cardName}` : cleanId,
    detail: 'Removed custom card from database',
    at: serverTimestamp()
  });
  await batch.commit();
}
