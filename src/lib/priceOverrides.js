import {
  collection,
  deleteField,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { db } from './firebase';
import { adminUpdateBugReport, submitBugReport } from './bugReports';

const PRICE_REPORT_PREFIX = '[Price] ';

export function isPriceReport(report) {
  return Boolean(
    report &&
      report.category === 'cards' &&
      typeof report.title === 'string' &&
      report.title.startsWith(PRICE_REPORT_PREFIX)
  );
}

export function parsePriceReportCardId(report) {
  if (!isPriceReport(report)) return '';
  return report.title.match(/^\[Price\]\s+([^\s·]+)/)?.[1] ?? '';
}

// Shared per-user listener tracking which cardIds currently have an open/in-progress price report.
// Automatically clears as soon as an admin resolves or dismisses the report.
let trackedUid = null;
let trackedOpenIds = new Set();
let trackedUnsub = null;
const openReportListeners = new Set();

function ensureUserPriceReportSub(uid) {
  if (trackedUid === uid && trackedUnsub) return;
  if (trackedUnsub) {
    trackedUnsub();
    trackedUnsub = null;
  }
  trackedUid = uid || null;
  trackedOpenIds = new Set();
  if (!db || !uid) {
    openReportListeners.forEach((fn) => fn(trackedOpenIds));
    return;
  }
  trackedUnsub = onSnapshot(
    query(collection(db, 'bugReports'), where('uid', '==', uid)),
    (snap) => {
      const next = new Set();
      for (const d of snap.docs) {
        const data = d.data();
        if (!isPriceReport(data)) continue;
        if (data.status === 'open' || data.status === 'in_progress') {
          const cid = parsePriceReportCardId(data);
          if (cid) next.add(cid);
        }
      }
      trackedOpenIds = next;
      openReportListeners.forEach((fn) => fn(trackedOpenIds));
    },
    () => {
      trackedOpenIds = new Set();
      openReportListeners.forEach((fn) => fn(trackedOpenIds));
    }
  );
}

export function subscribeUserOpenPriceReportIds(uid, cb) {
  if (!uid) {
    cb(new Set());
    return () => {};
  }
  ensureUserPriceReportSub(uid);
  cb(trackedOpenIds);
  openReportListeners.add(cb);
  return () => {
    openReportListeners.delete(cb);
  };
}

export async function submitPriceReport({ uid, username, card, priceInfo }) {
  if (!uid || !card?.id) throw new Error('Sign in to report a price issue.');
  const title = `${PRICE_REPORT_PREFIX}${card.id} · ${card.name || card.baseId || ''}`.trim().slice(0, 100);
  const parts = [
    `Card: ${card.name || 'Unknown'} (${card.id})`,
    priceInfo?.productId
      ? `Current TCGplayer link: https://www.tcgplayer.com/product/${priceInfo.productId}`
      : 'Current TCGplayer link: None matched',
    priceInfo
      ? `Current prices: Market ${priceInfo.market ?? '—'} / Low ${priceInfo.low ?? '—'}`
      : 'Current prices: Missing'
  ];
  return submitBugReport({
    uid,
    username: username || 'Player',
    category: 'cards',
    title,
    description: parts.join('\n')
  });
}

export async function adminResolvePriceReports({ reports, status = 'resolved', adminNote = '', adminUid }) {
  for (const r of reports || []) {
    await adminUpdateBugReport({
      id: r.id,
      status,
      adminNote,
      notifyReporter: false,
      reporterUid: r.uid,
      title: r.title || 'Price report',
      adminUid
    });
  }
}

export const priceOverridesDocRef = () => (db ? doc(db, 'config', 'priceOverrides') : null);

// Extract a numeric TCGplayer product ID from a full URL ("https://www.tcgplayer.com/product/564821/...")
// or a plain number ("564821"). Returns a positive integer or null.
export function parseTcgplayerProductId(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const fromUrl = s.match(/tcgplayer\.com\/product\/(\d+)/i);
  const digits = fromUrl ? fromUrl[1] : /^\d+$/.test(s) ? s : null;
  if (!digits) return null;
  const n = Number(digits);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function normalizeOverridesMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [cardId, val] of Object.entries(raw)) {
    const pid = parseTcgplayerProductId(val?.productId ?? val);
    if (!pid) continue;
    const market = Number(val?.market);
    const low = Number(val?.low);
    out[cardId] = {
      productId: pid,
      market: Number.isFinite(market) && market > 0 ? Math.round(market * 100) / 100 : null,
      low: Number.isFinite(low) && low > 0 ? Math.round(low * 100) / 100 : null,
      note: typeof val?.note === 'string' ? val.note.slice(0, 120) : '',
      updatedAtMs: typeof val?.updatedAtMs === 'number' ? val.updatedAtMs : 0
    };
  }
  return out;
}

export function subscribePriceOverrides(cb) {
  const ref = priceOverridesDocRef();
  if (!ref) {
    cb({});
    return () => {};
  }
  return onSnapshot(
    ref,
    (snap) => cb(snap.exists() ? normalizeOverridesMap(snap.data()?.overrides) : {}),
    () => cb({})
  );
}

export async function adminSavePriceOverride({ cardId, cardName = '', productId, market = null, low = null, note = '', adminUid }) {
  const ref = priceOverridesDocRef();
  if (!ref) throw new Error('Firebase is not configured.');
  const cleanId = String(cardId || '').trim();
  const pid = parseTcgplayerProductId(productId);
  if (!cleanId) throw new Error('Pick a card first.');
  if (!pid) throw new Error('Enter a valid TCGplayer product URL or numeric product ID.');

  const m = market !== '' && market !== null && market !== undefined ? Number(market) : null;
  const l = low !== '' && low !== null && low !== undefined ? Number(low) : null;
  const entry = {
    productId: pid,
    market: Number.isFinite(m) && m > 0 ? Math.round(m * 100) / 100 : null,
    low: Number.isFinite(l) && l > 0 ? Math.round(l * 100) / 100 : null,
    note: String(note || '').trim().slice(0, 120),
    updatedAtMs: Date.now()
  };

  await setDoc(
    ref,
    {
      overrides: { [cleanId]: entry },
      updatedAt: serverTimestamp(),
      updatedBy: adminUid || ''
    },
    { merge: true }
  );

  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'adminLogs')), {
    adminUid: adminUid || '',
    action: 'price_override',
    targetUid: null,
    targetName: cardName ? `${cleanId} · ${cardName}` : cleanId,
    detail: `Pinned to TCGplayer #${pid}${entry.note ? ` (${entry.note})` : ''}`,
    at: serverTimestamp()
  });
  await batch.commit();
  return entry;
}

export async function adminRemovePriceOverride({ cardId, cardName = '', adminUid }) {
  const ref = priceOverridesDocRef();
  if (!ref) throw new Error('Firebase is not configured.');
  const cleanId = String(cardId || '').trim();
  if (!cleanId) return;

  await updateDoc(ref, {
    [`overrides.${cleanId}`]: deleteField(),
    updatedAt: serverTimestamp(),
    updatedBy: adminUid || ''
  });

  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'adminLogs')), {
    adminUid: adminUid || '',
    action: 'price_override',
    targetUid: null,
    targetName: cardName ? `${cleanId} · ${cardName}` : cleanId,
    detail: 'Removed TCGplayer override (back to auto-match)',
    at: serverTimestamp()
  });
  await batch.commit();
}

export async function adminClearSyncedTempPrices({ cardIds, adminUid }) {
  const ref = priceOverridesDocRef();
  if (!ref || !cardIds?.length) return;
  const patch = {
    updatedAt: serverTimestamp(),
    updatedBy: adminUid || ''
  };
  for (const cid of cardIds) {
    const cleanId = String(cid || '').trim();
    if (!cleanId) continue;
    patch[`overrides.${cleanId}.market`] = null;
    patch[`overrides.${cleanId}.low`] = null;
  }
  await updateDoc(ref, patch);
}
