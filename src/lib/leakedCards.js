import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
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
import { toDecklist } from './deck';
import { parseOptionalBlock } from './regulation';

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
    block: isDon ? null : parseOptionalBlock(card?.block),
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

// Remove any player decks whose leader is one of the deleted leaked leaders (unless an official/custom card
// with that same ID already exists) and send each affected player a copyable backup decklist notification.
export async function cleanupDecksForDeletedLeakedLeaders({
  deletedCards = [],
  protectedIdSet = null,
  cardIndex = null
} = {}) {
  const empty = { removedDecks: 0, notifiedUsers: 0, blockedDecks: 0 };
  if (!db || !deletedCards.length) return empty;

  const deletedLeaders = new Map();
  for (const c of deletedCards) {
    if (!c?.id || c.category !== 'Leader') continue;
    if (protectedIdSet?.has(c.id)) continue;
    deletedLeaders.set(c.id, c);
  }
  if (!deletedLeaders.size) return empty;

  let usersSnap;
  try {
    usersSnap = await getDocs(collection(db, 'users'));
  } catch {
    return empty;
  }

  const userIds = usersSnap.docs.map((d) => d.id);
  const affectedByUser = new Map();
  const READ_CONCURRENCY = 12;

  for (let i = 0; i < userIds.length; i += READ_CONCURRENCY) {
    const slice = userIds.slice(i, i + READ_CONCURRENCY);
    await Promise.all(
      slice.map(async (uid) => {
        try {
          const decksSnap = await getDocs(collection(db, 'users', uid, 'decks'));
          const hits = [];
          for (const d of decksSnap.docs) {
            const data = d.data();
            if (data?.leader && deletedLeaders.has(data.leader)) {
              hits.push({
                deckId: d.id,
                deck: data,
                leaderCard: deletedLeaders.get(data.leader)
              });
            }
          }
          if (hits.length) affectedByUser.set(uid, hits);
        } catch {
          // Skip unreadable user subcollection rather than failing the whole cleanup.
        }
      })
    );
  }

  if (!affectedByUser.size) return empty;

  const safeIndex = cardIndex || { byId: new Map(), byBase: new Map() };
  let removedDecks = 0;
  let blockedDecks = 0;
  const notifiedUsers = new Set();

  for (const [uid, items] of affectedByUser.entries()) {
    const CHUNK = 200; // 2 writes per deck (notification + delete) = max 400 ops per batch
    for (let i = 0; i < items.length; i += CHUNK) {
      const slice = items.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (const { deckId, deck, leaderCard } of slice) {
        const deckName = String(deck.name || 'Untitled Deck').trim();
        const leaderLabel = leaderCard?.name ? `${leaderCard.name} (${leaderCard.id})` : deck.leader;
        const cardsMap = deck.cards && typeof deck.cards === 'object' ? deck.cards : {};
        const cardCount = Object.values(cardsMap).reduce((n, q) => n + (Number(q) > 0 ? Number(q) : 0), 0);
        const decklist = toDecklist({ leader: deck.leader, cards: cardsMap }, safeIndex);

        batch.set(doc(collection(db, 'users', uid, 'notifications')), {
          kind: 'deck_removed',
          title: `Deck removed: ${deckName}`,
          body: `Your deck "${deckName}" (${cardCount} ${cardCount === 1 ? 'card' : 'cards'}) was removed because its leaked leader ${leaderLabel} was deleted. Copy your decklist below to save or re-import it later.`,
          deckName,
          leaderId: deck.leader,
          leaderName: leaderCard?.name || deck.leader,
          decklist,
          read: false,
          createdAt: serverTimestamp()
        });
        batch.delete(doc(db, 'users', uid, 'decks', deckId));
      }
      try {
        await batch.commit();
        removedDecks += slice.length;
        notifiedUsers.add(uid);
      } catch {
        blockedDecks += slice.length;
      }
    }
  }

  return { removedDecks, notifiedUsers: notifiedUsers.size, blockedDecks };
}

function cleanupLogSuffix(cleanup) {
  if (!cleanup?.removedDecks) return '';
  return ` · removed ${cleanup.removedDecks} ${cleanup.removedDecks === 1 ? 'deck' : 'decks'} & sent backup ${cleanup.removedDecks === 1 ? 'list' : 'lists'} to ${cleanup.notifiedUsers} ${cleanup.notifiedUsers === 1 ? 'player' : 'players'}`;
}

export async function adminDeleteLeakedCard(
  cardId,
  { name = '', category = '', card = null, protectedIdSet = null, cardIndex = null, adminUid } = {}
) {
  if (!db || !cardId) return { removedDecks: 0, notifiedUsers: 0, blockedDecks: 0 };
  const targetCard = card || { id: cardId, name, category };
  await deleteDoc(doc(db, 'leakedCards', cardId));
  const cleanup = await cleanupDecksForDeletedLeakedLeaders({
    deletedCards: [targetCard],
    protectedIdSet,
    cardIndex
  });
  await addDoc(collection(db, 'adminLogs'), {
    action: 'leaked_card',
    targetUid: null,
    targetName: cardId,
    detail: `Deleted leaked card${name ? ` "${name}"` : ''}${cleanupLogSuffix(cleanup)}`,
    actorUid: adminUid || null,
    at: serverTimestamp()
  });
  return cleanup;
}

// Atomically delete a leak group AND every leaked card inside it (chunked for large sets).
export async function adminDeleteLeakGroup(
  groupId,
  cardsInGroup = [],
  { groupName = 'Leak group', protectedIdSet = null, cardIndex = null, adminUid } = {}
) {
  if (!db || !groupId) return { removedDecks: 0, notifiedUsers: 0, blockedDecks: 0 };
  const targets = [...cardsInGroup];
  const CHUNK = 400;
  for (let i = 0; i < targets.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const c of targets.slice(i, i + CHUNK)) {
      batch.delete(doc(db, 'leakedCards', c.id));
    }
    await batch.commit();
  }
  const cleanup = await cleanupDecksForDeletedLeakedLeaders({
    deletedCards: targets,
    protectedIdSet,
    cardIndex
  });
  const finalBatch = writeBatch(db);
  finalBatch.delete(doc(db, 'leakedGroups', groupId));
  finalBatch.set(doc(collection(db, 'adminLogs')), {
    action: 'leaked_card',
    targetUid: null,
    targetName: groupName,
    detail: `Deleted leak group & ${targets.length} leaked ${targets.length === 1 ? 'card' : 'cards'}${cleanupLogSuffix(cleanup)}`,
    actorUid: adminUid || null,
    at: serverTimestamp()
  });
  await finalBatch.commit();
  return cleanup;
}

export async function adminDeleteLeakedCardsBatch(
  cardsToDelete = [],
  { label = 'official cleanup', protectedIdSet = null, cardIndex = null, adminUid } = {}
) {
  if (!db || !cardsToDelete.length) return { removedDecks: 0, notifiedUsers: 0, blockedDecks: 0 };
  const CHUNK = 400;
  for (let i = 0; i < cardsToDelete.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const c of cardsToDelete.slice(i, i + CHUNK)) {
      batch.delete(doc(db, 'leakedCards', c.id));
    }
    await batch.commit();
  }
  const cleanup = await cleanupDecksForDeletedLeakedLeaders({
    deletedCards: cardsToDelete,
    protectedIdSet,
    cardIndex
  });
  await addDoc(collection(db, 'adminLogs'), {
    action: 'leaked_card',
    targetUid: null,
    targetName: 'Leaked Cards',
    detail: `Cleaned up ${cardsToDelete.length} leaked ${cardsToDelete.length === 1 ? 'card' : 'cards'} (${label})${cleanupLogSuffix(cleanup)}`,
    actorUid: adminUid || null,
    at: serverTimestamp()
  });
  return cleanup;
}
