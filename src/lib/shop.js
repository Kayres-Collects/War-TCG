import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { db } from './firebase';
import { tsToMs } from './bounty';

export const CARDS_PER_SHEET = 9;
export const DEFAULT_SHOP_SETTINGS = {
  paper: 0,
  pouches: 0,
  ink: 'high', // 'high' | 'medium' | 'low' (informational only; does not block orders)
  pricePerSheet: 3,
  ordersClosed: false
};

export const INK_LEVELS = [
  { id: 'high', label: 'High', cls: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/35' },
  { id: 'medium', label: 'Medium', cls: 'bg-amber-400/15 text-amber-300 ring-amber-400/35' },
  { id: 'low', label: 'Low', cls: 'bg-blood-500/15 text-blood-300 ring-blood-500/35' }
];

export const ORDER_STATUS = {
  pending: { label: 'Pending', cls: 'bg-amber-400/15 text-amber-300 ring-amber-400/35' },
  printing: { label: 'Printing', cls: 'bg-sky-500/15 text-sky-300 ring-sky-500/35' },
  ready: { label: 'Ready', cls: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/35' },
  completed: { label: 'Completed', cls: 'bg-zinc-500/20 text-zinc-200 ring-white/15' },
  cancelled: { label: 'Cancelled', cls: 'bg-blood-500/15 text-blood-300 ring-blood-500/35' }
};

export const shopDocRef = () => doc(db, 'shop', 'proxy');
export const proxyOrdersRef = () => collection(db, 'proxyOrders');
export const shopProxiesRef = () => collection(db, 'shopProxies');

export function sheetsForCards(totalCards) {
  const n = Math.max(0, Math.floor(Number(totalCards) || 0));
  return n > 0 ? Math.ceil(n / CARDS_PER_SHEET) : 0;
}

export function availableSheetsFrom(settings) {
  const paper = Math.max(0, Math.floor(Number(settings?.paper) || 0));
  const pouches = Math.max(0, Math.floor(Number(settings?.pouches) || 0));
  return Math.min(paper, pouches);
}

export function normalizeShopSettings(raw) {
  const paper = Math.max(0, Math.floor(Number(raw?.paper) || 0));
  const pouches = Math.max(0, Math.floor(Number(raw?.pouches) || 0));
  const ink = ['high', 'medium', 'low'].includes(raw?.ink) ? raw.ink : 'high';
  const rawPrice = Number(raw?.pricePerSheet);
  const pricePerSheet = Number.isFinite(rawPrice) && rawPrice >= 0 ? Number(rawPrice.toFixed(2)) : 3;
  const ordersClosed = Boolean(raw?.ordersClosed);
  return { paper, pouches, ink, pricePerSheet, ordersClosed };
}

export function formatMoney(n) {
  const val = Number(n) || 0;
  return Number.isInteger(val) ? `$${val}` : `$${val.toFixed(2)}`;
}

// Compress a custom uploaded proxy image into a crisp print-ready JPEG data URL (< 350 KB)
// so each image fits comfortably in its own Firestore subcollection document (Spark free plan).
export async function compressProxyImage(file) {
  if (!file || !file.type?.startsWith('image/')) {
    throw new Error('Please pick a valid image file (PNG, JPG, or WEBP).');
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Couldn’t read that image file.'));
      el.src = url;
    });
    const maxW = 750;
    const maxH = 1050;
    const scale = Math.min(1, maxW / (img.naturalWidth || maxW), maxH / (img.naturalHeight || maxH));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    if (dataUrl.length > 360_000) dataUrl = canvas.toDataURL('image/jpeg', 0.74);
    if (dataUrl.length > 520_000) dataUrl = canvas.toDataURL('image/jpeg', 0.6);
    if (dataUrl.length > 650_000) {
      throw new Error('That image is still too large after compression. Try a smaller file.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function subscribeShopSettings(cb) {
  return onSnapshot(
    shopDocRef(),
    (snap) => cb({ exists: snap.exists(), ...normalizeShopSettings(snap.exists() ? snap.data() : DEFAULT_SHOP_SETTINGS) }),
    () => cb({ exists: false, ...DEFAULT_SHOP_SETTINGS })
  );
}

export function subscribeMyProxyOrders(uid, cb) {
  if (!uid) {
    cb([]);
    return () => {};
  }
  return onSnapshot(
    query(proxyOrdersRef(), where('uid', '==', uid)),
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data({ serverTimestamps: 'estimate' });
          return { id: d.id, ...data, createdMs: tsToMs(data.createdAt) };
        })
        .sort((a, b) => b.createdMs - a.createdMs);
      cb(list);
    },
    () => cb([])
  );
}

export function subscribeAllProxyOrders(cb) {
  return onSnapshot(
    query(proxyOrdersRef(), orderBy('createdAt', 'desc')),
    (snap) =>
      cb(
        snap.docs.map((d) => {
          const data = d.data({ serverTimestamps: 'estimate' });
          return { id: d.id, ...data, createdMs: tsToMs(data.createdAt) };
        })
      ),
    () => cb([])
  );
}

export function subscribeShopProxies(cb) {
  return onSnapshot(
    query(shopProxiesRef(), orderBy('createdAt', 'desc')),
    (snap) =>
      cb(
        snap.docs.map((d) => {
          const data = d.data({ serverTimestamps: 'estimate' });
          return {
            id: d.id,
            ...data,
            quantity: Math.max(0, Math.floor(Number(data.quantity) || 0)),
            price: Math.max(0, Number(data.price) || 0),
            acceptingOrders: data.acceptingOrders !== false,
            createdMs: tsToMs(data.createdAt)
          };
        })
      ),
    () => cb([])
  );
}

export async function fetchOrderImages(orderId) {
  const snap = await getDocs(collection(db, 'proxyOrders', orderId, 'images'));
  return Object.fromEntries(snap.docs.map((d) => [d.id, d.data().dataUrl]));
}

const CARD_ID_SRC = '[A-Z]{1,4}\\d{0,2}-\\d{2,4}(?:_[A-Za-z0-9]+)?';
const INLINE_PAIR_RE = new RegExp(`(\\d+)\\s*[x×]\\s*(${CARD_ID_SRC})`, 'gi');
const QTY_X_ANY_RE = /^\s*(\d+)\s*[x×]\s*(.+?)\s*$/i;
const QTY_SPACE_ID_RE = new RegExp(`^\\s*(\\d+)\\s+(${CARD_ID_SRC})(?:\\s+(.*))?$`, 'i');
const ID_THEN_QTY_RE = new RegExp(`^\\s*(${CARD_ID_SRC})(?:\\s*[x×]\\s*(\\d+)|\\s+(\\d+))\\s*$`, 'i');
const BARE_ID_RE = new RegExp(`^\\s*(${CARD_ID_SRC})\\s*$`, 'i');
const LEADING_ID_RE = new RegExp(`^(${CARD_ID_SRC})(?:\\s+(.*))?$`, 'i');

function normalizeCardId(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/_P(\d+)$/, '_p$1')
    .replace(/_R(\d+)$/, '_r$1');
}

function lookupCard(cardIndex, cardId) {
  if (!cardIndex || !cardId) return null;
  return cardIndex.byId?.get(cardId) ?? cardIndex.byBase?.get(cardId.split('_')[0])?.find((c) => !c.isAlt) ?? null;
}

// Parse pasted deck/proxy lists like "4xOP01-001", "4Xop01-001", "4 OP01-001", "OP01-001 x4",
// or freeform "2x Custom Don" and return merged entries + total card count for pricing.
export function parseProxyList(text, cardIndex = null) {
  const merged = new Map();
  const ignoredLines = [];

  const pushEntry = (rawQty, rawId, rawName) => {
    const qty = Math.max(0, Math.floor(Number(rawQty) || 0));
    if (qty <= 0) return;
    const cardId = rawId ? normalizeCardId(rawId) : '';
    const card = cardId ? lookupCard(cardIndex, cardId) : null;
    const cleanName = (card?.name || String(rawName || '').trim() || cardId || 'Proxy card').slice(0, 80);
    const key = cardId ? `id:${cardId}` : `name:${cleanName.toLowerCase()}`;
    const existing = merged.get(key);
    if (existing) {
      existing.qty = Math.min(99, existing.qty + qty);
    } else {
      merged.set(key, {
        cardId,
        card,
        name: cleanName,
        qty: Math.min(99, qty)
      });
    }
  };

  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('//') || line.startsWith('#')) continue;

    // Handle one or multiple "#xOP01-001" tokens on the same line (e.g. OPTCGSim pastes).
    const inlineMatches = [...line.matchAll(INLINE_PAIR_RE)];
    if (inlineMatches.length >= 2) {
      for (const m of inlineMatches) pushEntry(m[1], m[2], '');
      continue;
    }

    const mQtyX = line.match(QTY_X_ANY_RE);
    if (mQtyX) {
      const rest = mQtyX[2].trim();
      const mId = rest.match(LEADING_ID_RE);
      if (mId) pushEntry(mQtyX[1], mId[1], mId[2] || '');
      else pushEntry(mQtyX[1], '', rest);
      continue;
    }

    const mQtySpace = line.match(QTY_SPACE_ID_RE);
    if (mQtySpace) {
      pushEntry(mQtySpace[1], mQtySpace[2], mQtySpace[3] || '');
      continue;
    }

    const mIdQty = line.match(ID_THEN_QTY_RE);
    if (mIdQty) {
      pushEntry(mIdQty[2] || mIdQty[3], mIdQty[1], '');
      continue;
    }

    const mBare = line.match(BARE_ID_RE);
    if (mBare) {
      pushEntry(1, mBare[1], '');
      continue;
    }

    ignoredLines.push(line);
  }

  const entries = [...merged.values()];
  const totalCards = entries.reduce((sum, e) => sum + e.qty, 0);
  return { entries, totalCards, ignoredLines };
}

export function orderHasTxtList(order) {
  if (order?.orderType === 'catalog') return false;
  return (order?.items ?? []).some((it) => it.kind !== 'custom' && it.kind !== 'catalog');
}

export function formatOrderListTxt(order) {
  const listItems = (order?.items ?? []).filter((it) => it.kind !== 'custom');
  const customItems = (order?.items ?? []).filter((it) => it.kind === 'custom');
  const lines = listItems.map((it) => `${it.qty}x${it.cardId || it.name}`);
  if (customItems.length) {
    if (lines.length) lines.push('');
    lines.push('# Custom art images (download separately in Admin Panel):');
    customItems.forEach((it) => lines.push(`# ${it.qty}x ${it.name}`));
  }
  return `${lines.join('\n')}\n`;
}

// Atomically validate stock, decrement paper & pouches, and create the proxy order + custom image docs.
export async function submitProxyOrder({ uid, username, items, note = '' }) {
  if (!uid) throw new Error('Sign in to place a proxy order.');
  if (!items?.length) throw new Error('Add at least one card to your order.');

  const cleanItems = items.map((it, idx) => {
    const kind = it.kind === 'custom' ? 'custom' : it.kind === 'list' ? 'list' : 'db';
    return {
      itemId: it.itemId || `item_${idx + 1}`,
      kind,
      cardId: kind !== 'custom' ? String(it.cardId || '').slice(0, 40) : '',
      name: String(it.name || it.cardId || 'Custom proxy').trim().slice(0, 80) || 'Custom proxy',
      qty: Math.max(1, Math.min(99, Math.floor(Number(it.qty) || 1)))
    };
  });

  if (cleanItems.length > 100) {
    throw new Error('Orders can have at most 100 unique card lines. Please split into two orders.');
  }

  const totalCards = cleanItems.reduce((n, it) => n + it.qty, 0);
  if (totalCards > 900) {
    throw new Error('Orders are limited to 900 total cards (100 sheets) at a time.');
  }
  const sheets = sheetsForCards(totalCards);
  if (sheets <= 0) throw new Error('Add at least one card to your order.');

  const orderRef = doc(proxyOrdersRef());

  // 1. Atomically check live stock, deduct paper & pouches, and write the order doc.
  const summary = await runTransaction(db, async (tx) => {
    const shopSnap = await tx.get(shopDocRef());
    const settings = normalizeShopSettings(shopSnap.exists() ? shopSnap.data() : DEFAULT_SHOP_SETTINGS);
    if (settings.ordersClosed) {
      throw new Error('Not taking proxy orders at this time. Please check back later!');
    }
    const avail = availableSheetsFrom(settings);
    if (avail <= 0) {
      throw new Error('The proxy shop is currently out of stock. Check back soon!');
    }
    if (sheets > avail) {
      throw new Error(
        `Not enough materials in stock for ${sheets} ${sheets === 1 ? 'sheet' : 'sheets'}. Only ${avail} ${avail === 1 ? 'sheet' : 'sheets'} (up to ${avail * CARDS_PER_SHEET} cards) available right now.`
      );
    }

    const totalPrice = Number((sheets * settings.pricePerSheet).toFixed(2));
    tx.update(shopDocRef(), {
      paper: settings.paper - sheets,
      pouches: settings.pouches - sheets,
      lastOrderId: orderRef.id,
      updatedAt: serverTimestamp()
    });

    tx.set(orderRef, {
      uid,
      username: String(username || 'Player').slice(0, 40),
      items: cleanItems,
      totalCards,
      sheets,
      pricePerSheet: settings.pricePerSheet,
      totalPrice,
      note: String(note || '').trim().slice(0, 300),
      status: 'pending',
      materialsDeducted: true,
      materialsRestocked: false,
      adminNote: '',
      createdAt: serverTimestamp()
    });

    return { orderId: orderRef.id, sheets, totalCards, totalPrice };
  });

  // 2. Upload any custom proxy images to proxyOrders/{orderId}/images/{itemId}.
  const customUploads = items.filter((it) => it.kind === 'custom' && it.dataUrl);
  if (customUploads.length) {
    const batch = writeBatch(db);
    for (let i = 0; i < customUploads.length; i++) {
      const it = customUploads[i];
      const match = cleanItems.find((c) => c.itemId === it.itemId);
      if (!match) continue;
      batch.set(doc(db, 'proxyOrders', orderRef.id, 'images', match.itemId), {
        dataUrl: it.dataUrl,
        name: match.name
      });
    }
    await batch.commit();
  }

  return summary;
}

export async function adminSaveShopSettings({ paper, pouches, ink, pricePerSheet, ordersClosed = false, adminUid }) {
  const clean = normalizeShopSettings({ paper, pouches, ink, pricePerSheet, ordersClosed });
  const batch = writeBatch(db);
  batch.set(
    shopDocRef(),
    {
      ...clean,
      updatedAt: serverTimestamp(),
      updatedBy: adminUid || ''
    },
    { merge: true }
  );
  batch.set(doc(collection(db, 'adminLogs')), {
    adminUid: adminUid || '',
    action: 'shop_inventory',
    targetUid: null,
    targetName: 'Proxy Shop',
    detail: `Paper ${clean.paper}, Pouches ${clean.pouches}, Ink ${clean.ink}, ${formatMoney(clean.pricePerSheet)}/sheet${clean.ordersClosed ? ', Orders PAUSED' : ''}`,
    at: serverTimestamp()
  });
  await batch.commit();
}

export async function adminUpdateProxyOrder({
  order,
  status,
  adminNote,
  restock = false,
  notifyCustomer = false,
  adminUid
}) {
  const cleanNote = String(adminNote || '').trim().slice(0, 300);
  const isCatalog = order.orderType === 'catalog' || Boolean(order.catalogDeducted);
  const shouldRestockSheets = !isCatalog && restock && order.materialsDeducted && !order.materialsRestocked && (order.sheets || 0) > 0;
  const shouldRestockCatalog = isCatalog && restock && order.catalogDeducted && !order.materialsRestocked && (order.items?.length || 0) > 0;
  const shouldRestock = shouldRestockSheets || shouldRestockCatalog;

  await runTransaction(db, async (tx) => {
    const orderRef = doc(db, 'proxyOrders', order.id);
    let shopData = null;
    const catalogSnaps = [];

    if (shouldRestockSheets) {
      const shopSnap = await tx.get(shopDocRef());
      shopData = normalizeShopSettings(shopSnap.exists() ? shopSnap.data() : DEFAULT_SHOP_SETTINGS);
    } else if (shouldRestockCatalog) {
      for (const it of order.items ?? []) {
        if (!it.proxyId) continue;
        const pRef = doc(db, 'shopProxies', it.proxyId);
        const pSnap = await tx.get(pRef);
        if (pSnap.exists()) {
          catalogSnaps.push({ ref: pRef, curQty: Math.max(0, Math.floor(Number(pSnap.data().quantity) || 0)), qty: Math.max(1, Math.floor(Number(it.qty) || 1)) });
        }
      }
    }

    tx.update(orderRef, {
      status,
      adminNote: cleanNote,
      materialsRestocked: order.materialsRestocked || shouldRestock,
      updatedAt: serverTimestamp(),
      updatedBy: adminUid || ''
    });

    if (shouldRestockSheets && shopData) {
      tx.set(
        shopDocRef(),
        {
          paper: shopData.paper + order.sheets,
          pouches: shopData.pouches + order.sheets,
          updatedAt: serverTimestamp(),
          updatedBy: adminUid || ''
        },
        { merge: true }
      );
    } else if (shouldRestockCatalog) {
      for (const entry of catalogSnaps) {
        tx.update(entry.ref, {
          quantity: entry.curQty + entry.qty,
          updatedAt: serverTimestamp(),
          updatedBy: adminUid || ''
        });
      }
    }
  });

  const batch = writeBatch(db);
  if (notifyCustomer && order.uid) {
    const label = ORDER_STATUS[status]?.label ?? status;
    batch.set(doc(collection(db, 'users', order.uid, 'notifications')), {
      title: `Proxy order: ${label}`,
      body: cleanNote || `Your ${order.totalCards}-card proxy order (${formatMoney(order.totalPrice)}) is now ${label.toLowerCase()}.`,
      kind: 'announcement',
      read: false,
      createdAt: serverTimestamp()
    });
  }
  batch.set(doc(collection(db, 'adminLogs')), {
    adminUid: adminUid || '',
    action: 'proxy_order',
    targetUid: order.uid || null,
    targetName: order.username || 'Player',
    detail: isCatalog
      ? `Shop proxy order (${order.totalCards} cards) → ${ORDER_STATUS[status]?.label ?? status}${shouldRestock ? ' + restocked' : ''}`
      : `Proxy order (${order.totalCards} cards, ${order.sheets} sh) → ${ORDER_STATUS[status]?.label ?? status}${shouldRestock ? ' + restocked' : ''}`,
    at: serverTimestamp()
  });
  await batch.commit();
}

// Atomically validate per-proxy stock & acceptingOrders flag, decrement each proxy's quantity, and create a catalog proxy order.
export async function submitCatalogProxyOrder({ uid, username, items, note = '' }) {
  if (!uid) throw new Error('Sign in to place a proxy order.');
  if (!items?.length) throw new Error('Add at least one custom proxy to your order.');
  if (items.length > 50) throw new Error('Orders can have at most 50 different custom proxies at a time.');

  const orderRef = doc(proxyOrdersRef());

  return runTransaction(db, async (tx) => {
    const snaps = [];
    for (const it of items) {
      const ref = doc(db, 'shopProxies', it.proxyId);
      const snap = await tx.get(ref);
      snaps.push({ it, ref, snap });
    }

    const cleanItems = [];
    let totalCards = 0;
    let totalPrice = 0;

    for (let i = 0; i < snaps.length; i++) {
      const { it, ref, snap } = snaps[i];
      const qty = Math.max(1, Math.min(99, Math.floor(Number(it.qty) || 1)));
      if (!snap.exists()) {
        throw new Error(`"${it.name || 'Custom proxy'}" is no longer available in the shop.`);
      }
      const data = snap.data();
      if (data.acceptingOrders === false) {
        throw new Error(`"${data.name || it.name}" is not accepting orders right now.`);
      }
      const avail = Math.max(0, Math.floor(Number(data.quantity) || 0));
      if (avail < qty) {
        throw new Error(
          avail === 0
            ? `"${data.name || it.name}" is sold out.`
            : `Only ${avail} ${avail === 1 ? 'copy' : 'copies'} of "${data.name || it.name}" left in stock.`
        );
      }
      const unitPrice = Math.max(0, Number(Number(data.price || 0).toFixed(2)));
      tx.update(ref, {
        quantity: avail - qty,
        lastOrderId: orderRef.id,
        updatedAt: serverTimestamp()
      });

      cleanItems.push({
        itemId: it.itemId || `cat_${i + 1}`,
        kind: 'catalog',
        proxyId: snap.id,
        cardId: String(data.cardId || '').slice(0, 40),
        name: String(data.name || it.name || 'Custom proxy').slice(0, 80),
        unitPrice,
        qty
      });
      totalCards += qty;
      totalPrice += unitPrice * qty;
    }

    totalPrice = Number(totalPrice.toFixed(2));
    if (totalCards > 500) throw new Error('Orders are limited to 500 cards at a time.');

    tx.set(orderRef, {
      uid,
      username: String(username || 'Player').slice(0, 40),
      orderType: 'catalog',
      items: cleanItems,
      totalCards,
      sheets: 0,
      pricePerSheet: 0,
      totalPrice,
      note: String(note || '').trim().slice(0, 300),
      status: 'pending',
      materialsDeducted: false,
      catalogDeducted: true,
      materialsRestocked: false,
      adminNote: '',
      createdAt: serverTimestamp()
    });

    return { orderId: orderRef.id, orderType: 'catalog', sheets: 0, totalCards, totalPrice };
  });
}

// Admin CRUD for curated Shop Custom Proxies.
export async function adminCreateShopProxy({
  name,
  cardId = '',
  note = '',
  price = 0,
  quantity = 0,
  acceptingOrders = true,
  imageDataUrl,
  adminUid
}) {
  const cleanName = String(name || '').trim().slice(0, 80);
  if (!cleanName) throw new Error('Enter a name for this custom proxy.');
  if (!imageDataUrl) throw new Error('Upload a card art image first.');

  const cleanQty = Math.max(0, Math.floor(Number(quantity) || 0));
  const cleanPrice = Math.max(0, Number((Number(price) || 0).toFixed(2)));
  const ref = await addDoc(shopProxiesRef(), {
    name: cleanName,
    cardId: String(cardId || '').trim().slice(0, 40),
    note: String(note || '').trim().slice(0, 160),
    price: cleanPrice,
    quantity: cleanQty,
    acceptingOrders: Boolean(acceptingOrders),
    imageDataUrl,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    updatedBy: adminUid || ''
  });

  await addDoc(collection(db, 'adminLogs'), {
    adminUid: adminUid || '',
    action: 'shop_inventory',
    targetUid: null,
    targetName: cleanName,
    detail: `Added shop proxy (${formatMoney(cleanPrice)}, qty ${cleanQty}${acceptingOrders ? '' : ', paused'})`,
    at: serverTimestamp()
  });
  return ref.id;
}

export async function adminUpdateShopProxy(id, patch, { name = 'Custom proxy', logDetail = '', adminUid } = {}) {
  const payload = { ...patch, updatedAt: serverTimestamp(), updatedBy: adminUid || '' };
  if (payload.name !== undefined) payload.name = String(payload.name).trim().slice(0, 80);
  if (payload.cardId !== undefined) payload.cardId = String(payload.cardId).trim().slice(0, 40);
  if (payload.note !== undefined) payload.note = String(payload.note).trim().slice(0, 160);
  if (payload.quantity !== undefined) payload.quantity = Math.max(0, Math.floor(Number(payload.quantity) || 0));
  if (payload.price !== undefined) payload.price = Math.max(0, Number((Number(payload.price) || 0).toFixed(2)));
  if (payload.acceptingOrders !== undefined) payload.acceptingOrders = Boolean(payload.acceptingOrders);

  await updateDoc(doc(db, 'shopProxies', id), payload);
  if (logDetail) {
    await addDoc(collection(db, 'adminLogs'), {
      adminUid: adminUid || '',
      action: 'shop_inventory',
      targetUid: null,
      targetName: String(name || 'Custom proxy').slice(0, 60),
      detail: logDetail.slice(0, 180),
      at: serverTimestamp()
    });
  }
}

export async function adminDeleteShopProxy(id, { name = 'Custom proxy', adminUid } = {}) {
  await deleteDoc(doc(db, 'shopProxies', id));
  await addDoc(collection(db, 'adminLogs'), {
    adminUid: adminUid || '',
    action: 'shop_inventory',
    targetUid: null,
    targetName: String(name || 'Custom proxy').slice(0, 60),
    detail: 'Removed custom proxy from shop',
    at: serverTimestamp()
  });
}

export async function adminDeleteProxyOrder(orderId) {
  const imgs = await getDocs(collection(db, 'proxyOrders', orderId, 'images')).catch(() => null);
  const batch = writeBatch(db);
  imgs?.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, 'proxyOrders', orderId));
  await batch.commit();
}

export async function adminEnsureShopDoc(adminUid) {
  await setDoc(
    shopDocRef(),
    {
      ...DEFAULT_SHOP_SETTINGS,
      updatedAt: serverTimestamp(),
      updatedBy: adminUid || ''
    },
    { merge: true }
  );
}
