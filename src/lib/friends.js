import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc
} from 'firebase/firestore';
import { db } from './firebase';
import { pairKey } from './bounty';
import { isValidCode, normalizeCode, randomCode } from './share';

export const friendLink = (code) => `${location.origin}${import.meta.env.BASE_URL}?f=${code}`;

// Ensures the signed-in user has a permanent 6-character friend code reserved in `friendCodes/{code}`
// and mirrored onto `users/{uid}.friendCode`. Safe to call repeatedly.
export async function ensureFriendCode(uid, existingCode = null) {
  if (!uid) return null;
  if (existingCode && isValidCode(existingCode)) return existingCode;

  for (let attempt = 0; attempt < 6; attempt++) {
    const code = randomCode();
    try {
      const assigned = await runTransaction(db, async (tx) => {
        const userRef = doc(db, 'users', uid);
        const codeRef = doc(db, 'friendCodes', code);
        const [userSnap, codeSnap] = await Promise.all([tx.get(userRef), tx.get(codeRef)]);
        if (!userSnap.exists()) return null;
        const current = userSnap.data()?.friendCode;
        if (current && isValidCode(current)) return current;
        if (codeSnap.exists()) return false;
        tx.set(codeRef, { uid });
        tx.update(userRef, { friendCode: code });
        return code;
      });
      if (assigned === false) continue;
      return assigned;
    } catch (err) {
      if (attempt === 5) throw err;
    }
  }
  return null;
}

// Look up a player by their 6-character friend code.
export async function lookupFriendCode(rawCode) {
  const code = normalizeCode(rawCode);
  if (!isValidCode(code)) throw new Error('Enter a valid 6-character friend code.');
  const codeSnap = await getDoc(doc(db, 'friendCodes', code));
  if (!codeSnap.exists()) throw new Error('No player found with that friend code.');
  const targetUid = codeSnap.data()?.uid;
  if (!targetUid) throw new Error('No player found with that friend code.');
  const userSnap = await getDoc(doc(db, 'users', targetUid));
  if (!userSnap.exists()) throw new Error('That player account no longer exists.');
  const d = userSnap.data();
  return {
    uid: targetUid,
    username: d.username || 'Player',
    photoURL: d.photoURL || null,
    berries: Number(d.berries ?? 0),
    friendCode: d.friendCode || code
  };
}

// Send a friend request (or auto-accept if they already requested you).
export async function sendFriendRequest({ myUid, targetUid }) {
  if (!myUid || !targetUid) throw new Error('Invalid player.');
  if (myUid === targetUid) throw new Error('That’s your own friend code!');

  const id = pairKey(myUid, targetUid);
  const ref = doc(db, 'friendships', id);
  const snap = await getDoc(ref);

  if (snap.exists()) {
    const data = snap.data();
    if (data.status === 'accepted') return 'already_friends';
    if (data.status === 'pending') {
      if (data.requester === myUid) return 'already_sent';
      // They already sent us a request — accept it right away!
      await updateDoc(ref, { status: 'accepted', updatedAt: serverTimestamp() });
      return 'accepted';
    }
  }

  const uids = myUid < targetUid ? [myUid, targetUid] : [targetUid, myUid];
  await setDoc(ref, {
    uids,
    status: 'pending',
    requester: myUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return 'sent';
}

export function acceptFriendRequest(myUid, otherUid) {
  return updateDoc(doc(db, 'friendships', pairKey(myUid, otherUid)), {
    status: 'accepted',
    updatedAt: serverTimestamp()
  });
}

// Works for canceling a sent request, declining an incoming request, or removing an existing friend.
export function removeFriendship(myUid, otherUid) {
  return deleteDoc(doc(db, 'friendships', pairKey(myUid, otherUid)));
}

// Push a direct invite (game, shared inventory, shared deck, or inventory request) to a confirmed friend's inbox.
export function sendFriendInvite({ toUid, fromUid, fromName, kind, code = '', title, subtitle = '' }) {
  return addDoc(collection(db, 'users', toUid, 'invites'), {
    kind,
    fromUid,
    fromName,
    code: String(code || '').slice(0, 12),
    title: String(title || '').trim().slice(0, 80),
    subtitle: String(subtitle || '').trim().slice(0, 140),
    read: false,
    createdAt: serverTimestamp()
  });
}

export async function sendFriendInvites({ toUids, fromUid, fromName, kind, code = '', title, subtitle = '' }) {
  const unique = [...new Set((toUids ?? []).filter((u) => u && u !== fromUid))];
  const results = await Promise.allSettled(
    unique.map((toUid) => sendFriendInvite({ toUid, fromUid, fromName, kind, code, title, subtitle }))
  );
  const sent = results.filter((r) => r.status === 'fulfilled').length;
  if (!sent && unique.length) {
    const firstErr = results.find((r) => r.status === 'rejected')?.reason;
    throw firstErr || new Error('Could not send invite.');
  }
  return sent;
}
