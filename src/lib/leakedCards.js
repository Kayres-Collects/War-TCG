import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch
} from 'firebase/firestore';
import { db } from './firebase';
import { sanitizeCardId, tcgplayerImageUrl } from './customCards';
import { parseTcgplayerProductId } from './priceOverrides';

export const leakedGroupsRef = () => (db ? collection(db, 'leakedGroups') : null);
export const leakedCardsRef = () => (db ? collection(db, 'leakedCards') : null);

function parseOptionalInt(val) {
  if (val === '' || val === null || val === undefined) return null;
  const n = Number(val);
  return Number.isFinite(n) ? Math.round(n) : null;
}

export function normalizeLeakedCard(idKey, raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || idKey || '').trim();
  const name = String(raw.name || '').trim();
  if (!id || !name) return null;

  const category = String(raw.category || 'Character').trim() || 'Character';
  const isDon = category === 'DON!!';
  const baseId = isDon ? 'DON!!' : String(raw.baseId || id.split('_')[0]).trim().toUpperCase();
  const productId = parseTcgplayerProductId(raw.productId);
  const img = String(raw.img || '').trim() || tcgplayerImageUrl(productId);
  const leakGroupId = raw.leakGroupId ? String(raw.leakGroupId).trim() : '';
  const leakGroupName = String(raw.leakGroupName || '').trim().slice(0, 60);
  const leakSetCode = String(raw.leakSetCode || '').trim().toUpperCase().slice(0, 16);

  const types = Array.isArray(raw.types)
    ? raw.types.map((t) => String(t).trim()).filter(Boolean)
    : [];
  const colors = Array.isArray(raw.colors)
    ? raw.colors.map((c) => String(c).trim()).filter(Boolean)
    : [];
  const attributes = Array.isArray(raw.attributes)
    ? raw.attributes.map((a) => String(a).trim()).filter(Boolean)
    : [];

  return {
    uid: `${id}__leaked`,
    id,
    baseId,
    isAlt: isDon ? false : Boolean(raw.isAlt),
    packId: leakGroupId ? `leak:${leakGroupId}` : 'leaked',
    name: name.slice(0, 120),
    rarity: isDon ? 'DON!!' : String(raw.rarity || 'L').trim().slice(0, 20),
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
    isLeaked: true,
    leakGroupId,
    leakGroupName,
    leakSetCode,
    updatedAtMs: typeof raw.updatedAtMs === 'number' ? raw.updatedAtMs : 0
  };
}

export function subscribeLeakedGroups(cb) {
  const ref = leakedGroupsRef();
  if (!ref) {
    cb([]);
    return () => {};
  }
  return onSnapshot(
    query(ref, orderBy('createdAt', 'desc')),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }))),
    () => cb([])
  );
}

export function subscribeLeakedCards(cb) {
  const ref = leakedCardsRef();
  if (!ref) {
    cb([]);
    return () => {};
  }
  return onSnapshot(
    ref,
    (snap) => {
      const list = [];
      for (const d of snap.docs) {
        const card = normalizeLeakedCard(d.id, d.data());
        if (card) list.push(card);
      }
      list.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0) || a.id.localeCompare(b.id));
      cb(list);
    },
    () => cb([])
  );
}

export async function adminCreateLeakGroup({ name, setCode = '', note = '', adminUid }) {
  const ref = leakedGroupsRef();
  if (!ref) throw new Error('Firebase is not configured.');
  const cleanName = String(name || '').trim().slice(0, 60);
  if (!cleanName) throw new Error('Enter a name for this leak group (e.g. OP14 Leaks).');
  const cleanCode = String(setCode || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16);

  const created = await addDoc(ref, {
    name: cleanName,
    setCode: cleanCode,
    note: String(note || '').trim().slice(0, 180),
    createdBy: adminUid || null,
    createdAt: serverTimestamp()
  });

  await addDoc(collection(db, 'adminLogs'), {
    action: 'leaked_card',
    targetUid: null,
    targetName: cleanName,
    detail: `Created leak group${cleanCode ? ` (${cleanCode})` : ''}`,
    actorUid: adminUid || null,
    at: serverTimestamp()
  });
  return created.id;
}

export async function adminUpdateLeakGroup(groupId, patch) {
  const payload = { ...patch, updatedAt: serverTimestamp() };
  if (payload.name !== undefined) payload.name = String(payload.name).trim().slice(0, 60);
  if (payload.setCode !== undefined) {
    payload.setCode = String(payload.setCode).trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16);
  }
  if (payload.note !== undefined) payload.note = String(payload.note).trim().slice(0, 180);
  await updateDoc(doc(db, 'leakedGroups', groupId), payload);
}

export async function adminSaveLeakedCard({ card, adminUid, isEdit = false, previousId = null }) {
  if (!db) throw new Error('Firebase is not configured.');
  const cleanId = sanitizeCardId(card?.id);
  const cleanName = String(card?.name || '').trim().slice(0, 120);
  if (!cleanId) throw new Error('Card ID is required (e.g. OP14-001).');
  if (!cleanName) throw new Error('Card Name is required.');

  const category = String(card?.category || 'Character').trim() || 'Character';
  const isDon = category === 'DON!!';
  const baseId = isDon ? 'DON!!' : sanitizeCardId(card?.baseId || cleanId.split('_')[0]);
  const productId = parseTcgplayerProductId(card?.productId);
  const img = String(card?.img || '').trim() || tcgplayerImageUrl(productId);
  if (!img) throw new Error('Upload a leaked card image or paste an image URL.');
  if (img.startsWith('data:') && img.length > 250_000) {
    throw new Error('Uploaded image is too large. Please try another file.');
  }

  const record = {
    id: cleanId,
    baseId,
    name: cleanName,
    isAlt: isDon ? false : Boolean(card?.isAlt),
    category,
    rarity: isDon ? 'DON!!' : String(card?.rarity || 'C').trim().slice(0, 20),
    colors: isDon ? [] : (Array.isArray(card?.colors) ? card.colors : []),
    cost: isDon ? null : parseOptionalInt(card?.cost),
    power: isDon ? null : parseOptionalInt(card?.power),
    counter: isDon ? null : parseOptionalInt(card?.counter),
    attributes: isDon ? [] : (Array.isArray(card?.attributes) ? card.attributes : []),
    types: Array.isArray(card?.types) ? card.types.map((t) => String(t).trim()).filter(Boolean) : [],
    effect: String(card?.effect ?? (isDon ? 'Your Turn +1000' : '')).slice(0, 1200),
    trigger: isDon ? '' : String(card?.trigger || '').slice(0, 400),
    img,
    productId: productId || null,
    leakGroupId: String(card?.leakGroupId || '').trim(),
    leakGroupName: String(card?.leakGroupName || '').trim().slice(0, 60),
    leakSetCode: String(card?.leakSetCode || '').trim().toUpperCase().slice(0, 16),
    updatedAtMs: Date.now(),
    updatedAt: serverTimestamp(),
    updatedBy: adminUid || null
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'leakedCards', cleanId), record);
  if (isEdit && previousId && previousId !== cleanId) {
    batch.delete(doc(db, 'leakedCards', previousId));
  }
  batch.set(doc(collection(db, 'adminLogs')), {
    action: 'leaked_card',
    targetUid: null,
    targetName: cleanId,
    detail: `${isEdit ? 'Updated' : 'Added'} leaked card "${cleanName}"${record.leakGroupName ? ` (${record.leakGroupName})` : ''}`,
    actorUid: adminUid || null,
    at: serverTimestamp()
  });
  await batch.commit();
  return normalizeLeakedCard(cleanId, record);
}

export async function adminDeleteLeakedCard(cardId, { name = '', adminUid } = {}) {
  if (!db || !cardId) return;
  await deleteDoc(doc(db, 'leakedCards', cardId));
  await addDoc(collection(db, 'adminLogs'), {
    action: 'leaked_card',
    targetUid: null,
    targetName: cardId,
    detail: `Deleted leaked card${name ? ` "${name}"` : ''}`,
    actorUid: adminUid || null,
    at: serverTimestamp()
  });
}

// Atomically delete a leak group AND every leaked card inside it (chunked for large sets).
export async function adminDeleteLeakGroup(groupId, cardsInGroup = [], { groupName = 'Leak group', adminUid } = {}) {
  if (!db || !groupId) return;
  const targets = [...cardsInGroup];
  const CHUNK = 400;
  for (let i = 0; i < targets.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const c of targets.slice(i, i + CHUNK)) {
      batch.delete(doc(db, 'leakedCards', c.id));
    }
    await batch.commit();
  }
  const finalBatch = writeBatch(db);
  finalBatch.delete(doc(db, 'leakedGroups', groupId));
  finalBatch.set(doc(collection(db, 'adminLogs')), {
    action: 'leaked_card',
    targetUid: null,
    targetName: groupName,
    detail: `Deleted leak group & ${targets.length} leaked ${targets.length === 1 ? 'card' : 'cards'}`,
    actorUid: adminUid || null,
    at: serverTimestamp()
  });
  await finalBatch.commit();
}

export async function adminDeleteLeakedCardsBatch(cardsToDelete = [], { label = 'official cleanup', adminUid } = {}) {
  if (!db || !cardsToDelete.length) return;
  const CHUNK = 400;
  for (let i = 0; i < cardsToDelete.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const c of cardsToDelete.slice(i, i + CHUNK)) {
      batch.delete(doc(db, 'leakedCards', c.id));
    }
    await batch.commit();
  }
  await addDoc(collection(db, 'adminLogs'), {
    action: 'leaked_card',
    targetUid: null,
    targetName: 'Leaked Cards',
    detail: `Cleaned up ${cardsToDelete.length} leaked ${cardsToDelete.length === 1 ? 'card' : 'cards'} (${label})`,
    actorUid: adminUid || null,
    at: serverTimestamp()
  });
}
