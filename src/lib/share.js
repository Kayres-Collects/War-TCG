import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where
} from 'firebase/firestore';
import { db } from './firebase';

// No 0/O or 1/I so codes are easy to read out loud.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
export const SHARE_HOURS = [1, 6, 24];

export const normalizeCode = (raw) => (raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
export const isValidCode = (code) => new RegExp(`^[${ALPHABET}]{${CODE_LENGTH}}$`).test(code);

export const randomCode = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('');
};

export const shareLink = (code) => `${location.origin}${import.meta.env.BASE_URL}?s=${code}`;

const fail = (code, message) => Object.assign(new Error(message), { code });

export async function createShare({ uid, username, sectionIds, hours }) {
  cleanupExpiredShares(uid).catch(() => {});
  const expiresAt = Timestamp.fromMillis(Date.now() + hours * 3600_000);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    try {
      // Rules forbid updates, so landing on a taken code fails and we just try another.
      await setDoc(doc(db, 'shares', code), {
        owner: uid,
        ownerName: username,
        sectionIds,
        expiresAt,
        createdAt: serverTimestamp()
      });
      return code;
    } catch (err) {
      if (err.code !== 'permission-denied' || attempt === 4) throw err;
    }
  }
}

export const stopShare = (code) => deleteDoc(doc(db, 'shares', code));

// Free-plan housekeeping (Firestore TTL needs the Blaze plan): each time the owner opens the app, delete
// their expired share codes and any friend grants that point at codes that no longer exist.
export async function cleanupExpiredShares(uid) {
  const [shares, grants] = await Promise.all([
    getDocs(query(collection(db, 'shares'), where('owner', '==', uid))),
    getDocs(collection(db, 'users', uid, 'grants'))
  ]);
  const now = Date.now();
  const expired = shares.docs.filter((d) => d.data().expiresAt.toMillis() <= now);
  const live = new Set(shares.docs.filter((d) => d.data().expiresAt.toMillis() > now).map((d) => d.id));
  const staleGrants = grants.docs.filter((g) => !live.has(g.data().code));
  // Ignore individual failures (e.g. a doc another open tab already removed).
  await Promise.allSettled([...expired, ...staleGrants].map((d) => deleteDoc(d.ref)));
  return { shares: expired.length, grants: staleGrants.length };
}

// Looks up a code and records that this user redeemed it (which unlocks reading the shared sections).
export async function openShare(code, me) {
  const snap = await getDoc(doc(db, 'shares', code)).catch(() => null);
  if (!snap?.exists()) throw fail('share/not-found', 'That code doesn’t exist or was stopped.');
  const share = { code, ...snap.data() };
  if (share.expiresAt.toMillis() <= Date.now()) throw fail('share/expired', 'That share has expired.');
  if (share.owner !== me) {
    await setDoc(doc(db, 'users', share.owner, 'grants', me), { code, at: serverTimestamp() });
  }
  return share;
}

export function sendInterest({ ownerUid, code, fromUid, fromName, items }) {
  return addDoc(collection(db, 'users', ownerUid, 'requests'), {
    fromUid,
    fromName,
    code,
    items,
    read: false,
    createdAt: serverTimestamp()
  });
}

export function timeLeft(ms) {
  if (ms <= 0) return 'expired';
  const m = Math.ceil(ms / 60_000);
  if (m < 60) return `${m}m left`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m left`;
}

export function timeAgo(value) {
  if (!value) return 'just now';
  const date =
    value instanceof Date
      ? value
      : typeof value === 'number'
        ? new Date(value)
        : typeof value?.toDate === 'function'
          ? value.toDate()
          : new Date(value);
  const ms = date.getTime();
  if (!Number.isFinite(ms)) return 'just now';
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// A scanned QR holds an invite link (…?s=CODE or …?g=CODE); a bare code works too.
export function codeFromScan(text, param) {
  try {
    const v = new URL(text).searchParams.get(param);
    if (v) return normalizeCode(v);
  } catch {
    // not a link
  }
  return normalizeCode(text);
}
