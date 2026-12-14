import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch
} from 'firebase/firestore';
import { db } from './firebase';
import {
  buildReferenceVectorFromImageUrl,
  decodeScanVec,
  encodeScanVec,
  isBlankDescriptor,
  quantizeDescriptor,
  vectorCosineSimilarity
} from './cardScanner';
import { tsToMs } from './bounty';

// ---- 1. Local On-Device Scanner Learning (private per device, zero abuse risk) ----

const LOCAL_KEY = 'war-tcg:scanner-learned-v1';
const MAX_SAMPLES_PER_CARD = 4;
const MAX_LOCAL_SAMPLES = 300;
const DEDUPE_COSINE = 0.965;

const localListeners = new Set();

function notifyLocal(list) {
  localListeners.forEach((fn) => fn(list));
}

export function loadLocalScanSamples() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((s) => s?.id && typeof s.vec === 'string' && s.vec.length > 0);
  } catch {
    return [];
  }
}

function persistLocalSamples(list) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
  } catch {
    // Storage quota or private browsing — trim oldest half and retry once.
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(list.slice(-Math.floor(list.length / 2))));
    } catch {
      // Ignore if storage is completely unavailable.
    }
  }
  notifyLocal(list);
}

export function subscribeLocalScanSamples(cb) {
  cb(loadLocalScanSamples());
  localListeners.add(cb);
  return () => localListeners.delete(cb);
}

export function decodeLocalScanEntries(samples = loadLocalScanSamples()) {
  const out = [];
  for (const s of samples) {
    const vec = decodeScanVec(s.vec);
    if (vec) out.push({ id: s.id, vec, isLocal: true });
  }
  return out;
}

// Save a real-world camera frame's 200-byte WCS2 fingerprint locally for a user-corrected card.
// Returns { saved: boolean, reason?: string, totalForCard: number }.
export function saveLocalScanSample({ card, desc }) {
  if (!card?.id || !desc) return { saved: false, reason: 'missing_frame', totalForCard: 0 };
  if (isBlankDescriptor(desc) || (desc.glareRatio ?? 0) > 0.55) {
    return { saved: false, reason: 'low_quality', totalForCard: 0 };
  }
  const vec = quantizeDescriptor(desc);
  if (!vec) return { saved: false, reason: 'encode_failed', totalForCard: 0 };
  const encoded = encodeScanVec(vec);
  if (!encoded) return { saved: false, reason: 'encode_failed', totalForCard: 0 };

  const current = loadLocalScanSamples();
  const sameCard = current.filter((s) => s.id === card.id);

  // Skip if we already learned a virtually identical angle/lighting of this exact card.
  for (const prev of sameCard) {
    const prevVec = decodeScanVec(prev.vec);
    if (prevVec && vectorCosineSimilarity(vec, prevVec) >= DEDUPE_COSINE) {
      return { saved: true, reason: 'already_known', totalForCard: sameCard.length };
    }
  }

  let next = [...current];
  // Enforce per-card cap (drop oldest sample for this card if at limit).
  if (sameCard.length >= MAX_SAMPLES_PER_CARD) {
    let oldestIdx = -1;
    let oldestAt = Infinity;
    for (let i = 0; i < next.length; i++) {
      if (next[i].id === card.id && (next[i].savedAt || 0) < oldestAt) {
        oldestAt = next[i].savedAt || 0;
        oldestIdx = i;
      }
    }
    if (oldestIdx >= 0) next.splice(oldestIdx, 1);
  }

  next.push({
    id: card.id,
    baseId: card.baseId || card.id.split('_')[0],
    name: String(card.name || card.id).slice(0, 80),
    vec: encoded,
    savedAt: Date.now()
  });

  // Enforce global cap (drop oldest overall).
  if (next.length > MAX_LOCAL_SAMPLES) {
    next = next.slice(next.length - MAX_LOCAL_SAMPLES);
  }

  persistLocalSamples(next);
  const totalForCard = next.filter((s) => s.id === card.id).length;
  return { saved: true, totalForCard };
}

export function removeLocalSamplesForCard(cardId) {
  const next = loadLocalScanSamples().filter((s) => s.id !== cardId);
  persistLocalSamples(next);
  return next;
}

export function clearAllLocalScanSamples() {
  persistLocalSamples([]);
  return [];
}

// ---- 2. Admin-Curated Live Scanner Fingerprints (Firestore: scanSamples) ----

export const scanSamplesRef = () => (db ? collection(db, 'scanSamples') : null);

let cachedAdminSamples = null;
let cachedAt = 0;
const SAMPLE_CACHE_MS = 5 * 60 * 1000;

export function decodeAdminScanEntries(samples = []) {
  const out = [];
  for (const s of samples) {
    const vec = decodeScanVec(s?.vec);
    if (s?.cardId && vec) out.push({ id: s.cardId, vec, isLocal: false });
  }
  return out;
}

export async function fetchAdminScanSamples({ force = false } = {}) {
  const ref = scanSamplesRef();
  if (!ref) return [];
  if (!force && cachedAdminSamples && Date.now() - cachedAt < SAMPLE_CACHE_MS) {
    return cachedAdminSamples;
  }
  try {
    const snap = await getDocs(ref);
    const list = snap.docs
      .map((d) => {
        const data = d.data();
        return { id: d.id, ...data, createdMs: tsToMs(data.createdAt) };
      })
      .filter((s) => s.cardId && typeof s.vec === 'string');
    cachedAdminSamples = list;
    cachedAt = Date.now();
    return list;
  } catch {
    return cachedAdminSamples ?? [];
  }
}

export function subscribeAdminScanSamples(cb) {
  const ref = scanSamplesRef();
  if (!ref) {
    cb([]);
    return () => {};
  }
  return onSnapshot(
    query(ref, orderBy('createdAt', 'desc')),
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data({ serverTimestamps: 'estimate' });
          return { id: d.id, ...data, createdMs: tsToMs(data.createdAt) };
        })
        .filter((s) => s.cardId && typeof s.vec === 'string');
      cachedAdminSamples = list;
      cachedAt = Date.now();
      cb(list);
    },
    () => cb([])
  );
}

// One-tap admin indexing: extracts the 200-byte WCS2 vector from a card's artwork or uploaded real-world photo
// and publishes it live to Firestore scanSamples so every player's scanner recognizes it immediately.
export async function adminIndexCardForScanner({
  card,
  imgUrl = null,
  kind = 'catalog', // 'catalog' (1 deterministic doc per card) | 'foil_sample' (multiple real-world photos allowed)
  note = '',
  adminUid
}) {
  if (!db) throw new Error('Firebase is not configured.');
  if (!card?.id) throw new Error('Card ID is required.');
  const src = imgUrl || card.img;
  if (!src) throw new Error('Card has no artwork image to index.');

  const vec = await buildReferenceVectorFromImageUrl(src);
  const encoded = encodeScanVec(vec);
  if (!encoded) throw new Error('Failed to encode visual fingerprint.');

  const payload = {
    cardId: card.id,
    baseId: card.baseId || card.id.split('_')[0],
    cardName: String(card.name || card.id).slice(0, 120),
    vec: encoded,
    kind: kind === 'foil_sample' ? 'foil_sample' : 'catalog',
    note: String(note || '').trim().slice(0, 140),
    createdBy: adminUid || null,
    createdAt: serverTimestamp()
  };

  let sampleId;
  if (payload.kind === 'catalog') {
    // Deterministic doc ID for catalog/leaked cards so re-indexing updates in place without duplicates.
    sampleId = `cat_${card.id.replace(/[^A-Za-z0-9_-]/g, '_')}`;
    await setDoc(doc(db, 'scanSamples', sampleId), payload);
  } else {
    const created = await addDoc(collection(db, 'scanSamples'), payload);
    sampleId = created.id;
  }

  cachedAdminSamples = null;
  await addDoc(collection(db, 'adminLogs'), {
    action: 'scan_sample',
    targetUid: null,
    targetName: card.id,
    detail:
      payload.kind === 'foil_sample'
        ? `Added real-world scanner sample for "${payload.cardName}"${payload.note ? ` (${payload.note})` : ''}`
        : `Indexed "${payload.cardName}" (${card.id}) for Card Scanner`,
    actorUid: adminUid || null,
    at: serverTimestamp()
  });

  return { id: sampleId, ...payload };
}

export async function adminBatchIndexCardsForScanner(cardsList = [], { adminUid, onProgress } = {}) {
  if (!db || !cardsList.length) return { indexed: 0, failed: 0 };
  let indexed = 0;
  let failed = 0;
  const targets = cardsList.filter((c) => c?.id && c?.img);
  const batch = writeBatch(db);
  const succeeded = [];

  for (let i = 0; i < targets.length; i++) {
    const c = targets[i];
    onProgress?.(i + 1, targets.length, c);
    try {
      const vec = await buildReferenceVectorFromImageUrl(c.img);
      const encoded = encodeScanVec(vec);
      if (!encoded) {
        failed++;
        continue;
      }
      const docId = `cat_${c.id.replace(/[^A-Za-z0-9_-]/g, '_')}`;
      batch.set(doc(db, 'scanSamples', docId), {
        cardId: c.id,
        baseId: c.baseId || c.id.split('_')[0],
        cardName: String(c.name || c.id).slice(0, 120),
        vec: encoded,
        kind: 'catalog',
        note: c.isLeaked ? 'Leaked card' : 'Custom card',
        createdBy: adminUid || null,
        createdAt: serverTimestamp()
      });
      succeeded.push(c.id);
      indexed++;
    } catch {
      failed++;
    }
  }

  if (indexed > 0) {
    batch.set(doc(collection(db, 'adminLogs')), {
      action: 'scan_sample',
      targetUid: null,
      targetName: 'Scanner Index',
      detail: `Batch-indexed ${indexed} ${indexed === 1 ? 'card' : 'cards'} for Card Scanner`,
      actorUid: adminUid || null,
      at: serverTimestamp()
    });
    await batch.commit();
    cachedAdminSamples = null;
  }

  return { indexed, failed, ids: succeeded };
}

export async function adminDeleteScanSample(sampleId, { cardId = '', cardName = '', adminUid } = {}) {
  if (!db || !sampleId) return;
  await deleteDoc(doc(db, 'scanSamples', sampleId));
  cachedAdminSamples = null;
  await addDoc(collection(db, 'adminLogs'), {
    action: 'scan_sample',
    targetUid: null,
    targetName: cardId || sampleId,
    detail: `Removed scanner sample${cardName ? ` for "${cardName}"` : ''}`,
    actorUid: adminUid || null,
    at: serverTimestamp()
  });
}

// ---- 3. Player Misscan Telemetry Pings (Firestore: scanMistakes, Admin-read only) ----

const recentPings = new Map(); // `${guessedId}->${correctId}` -> timestamp ms

export async function reportScanMistake({
  guessedCard,
  correctCard,
  score = 0,
  glareRatio = 0,
  mode = 'lookup',
  user,
  profile
}) {
  if (!db || !user?.uid || !profile?.username || !correctCard?.id) return false;
  const guessedId = String(guessedCard?.id || '').slice(0, 40);
  const correctId = String(correctCard.id).slice(0, 40);
  if (!correctId || guessedId === correctId) return false;

  // Avoid accidental double-pings if a user taps twice within 15s.
  const key = `${guessedId}->${correctId}`;
  const now = Date.now();
  if (now - (recentPings.get(key) || 0) < 15_000) return false;
  recentPings.set(key, now);

  try {
    await addDoc(collection(db, 'scanMistakes'), {
      guessedId,
      guessedName: String(guessedCard?.name || guessedId || 'Unknown').slice(0, 120),
      correctId,
      correctName: String(correctCard.name || correctId).slice(0, 120),
      score: Number.isFinite(score) ? Number(score.toFixed(3)) : 0,
      glareRatio: Number.isFinite(glareRatio) ? Number(glareRatio.toFixed(3)) : 0,
      mode: mode === 'bulk' ? 'bulk' : 'lookup',
      uid: user.uid,
      username: String(profile.username).slice(0, 40),
      createdAt: serverTimestamp()
    });
    return true;
  } catch {
    return false;
  }
}

export function subscribeScanMistakes(cb) {
  if (!db) {
    cb([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(db, 'scanMistakes'), orderBy('createdAt', 'desc'), limit(250)),
    (snap) => {
      cb(
        snap.docs.map((d) => {
          const data = d.data({ serverTimestamps: 'estimate' });
          return { id: d.id, ...data, createdMs: tsToMs(data.createdAt) };
        })
      );
    },
    () => cb([])
  );
}

export async function adminDismissScanMistakesForCard(correctId, mistakes = []) {
  if (!db || !correctId) return;
  const targets = mistakes.filter((m) => m.correctId === correctId);
  if (!targets.length) return;
  const CHUNK = 400;
  for (let i = 0; i < targets.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const m of targets.slice(i, i + CHUNK)) {
      batch.delete(doc(db, 'scanMistakes', m.id));
    }
    await batch.commit();
  }
}

export async function adminClearAllScanMistakes(mistakes = []) {
  if (!db || !mistakes.length) return;
  const CHUNK = 400;
  for (let i = 0; i < mistakes.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const m of mistakes.slice(i, i + CHUNK)) {
      batch.delete(doc(db, 'scanMistakes', m.id));
    }
    await batch.commit();
  }
}
