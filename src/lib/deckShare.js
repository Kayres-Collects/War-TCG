import {
  Timestamp,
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
import { randomCode } from './share';

export const DECK_SHARE_HOURS = 24;
export const deckShareLink = (code) => `${location.origin}${import.meta.env.BASE_URL}?d=${code}`;

const fail = (code, message) => Object.assign(new Error(message), { code });

export async function createDeckShare({ uid, username, name, leader, leaderArt = null, cards = {} }) {
  cleanupExpiredDeckShares(uid).catch(() => {});
  const expiresAt = Timestamp.fromMillis(Date.now() + DECK_SHARE_HOURS * 3600_000);
  const cleanCards = Object.fromEntries(Object.entries(cards).filter(([, q]) => q > 0));
  const cleanName = (name || '').trim().slice(0, 40) || 'Shared deck';

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    try {
      await setDoc(doc(db, 'deckShares', code), {
        owner: uid,
        ownerName: username,
        name: cleanName,
        leader,
        leaderArt: leaderArt || null,
        cards: cleanCards,
        expiresAt,
        createdAt: serverTimestamp()
      });
      return { code, expiresAt: expiresAt.toMillis() };
    } catch (err) {
      if (err.code !== 'permission-denied' || attempt === 4) throw err;
    }
  }
}

export const stopDeckShare = (code) => deleteDoc(doc(db, 'deckShares', code));

export async function cleanupExpiredDeckShares(uid) {
  const snap = await getDocs(query(collection(db, 'deckShares'), where('owner', '==', uid)));
  const now = Date.now();
  const expired = snap.docs.filter((d) => d.data().expiresAt.toMillis() <= now);
  await Promise.allSettled(expired.map((d) => deleteDoc(d.ref)));
  return expired.length;
}

export async function openDeckShare(code) {
  const snap = await getDoc(doc(db, 'deckShares', code)).catch(() => null);
  if (!snap?.exists()) throw fail('deck-share/not-found', 'That deck code doesn’t exist or has already been viewed.');
  const share = { code, ...snap.data() };
  if (share.expiresAt.toMillis() <= Date.now()) {
    deleteDoc(doc(db, 'deckShares', code)).catch(() => {});
    throw fail('deck-share/expired', 'That deck share has expired.');
  }
  return share;
}
