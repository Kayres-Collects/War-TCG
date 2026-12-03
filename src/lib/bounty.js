import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch
} from 'firebase/firestore';
import { db } from './firebase';

export const STARTING_BOUNTY = 10;
export const LOSS_PERCENT = 5;

// Must match the math in firestore.rules (payouts).
export const lossFor = (bounty) => Math.max(1, Math.floor((bounty * LOSS_PERCENT) / 100));
export const afterLoss = (bounty) => Math.max(1, bounty - lossFor(bounty));
export const berries = (n) => `฿${Number(n || 0).toLocaleString()}`;

export const topBountiesQuery = () => query(collection(db, 'users'), orderBy('berries', 'desc'), limit(10));

// Pays out a confirmed bounty match exactly once: the winner takes the loser's whole bounty,
// the loser drops LOSS_PERCENT (never below ฿1). Safe to call from both players' phones.
export async function claimPayout(code, matchId) {
  const payoutRef = doc(db, 'games', code, 'payouts', matchId);
  return runTransaction(db, async (tx) => {
    if ((await tx.get(payoutRef)).exists()) return null;
    const result = (await tx.get(doc(db, 'games', code, 'results', matchId))).data();
    if (!result?.confirmed) return null;
    const winner = result.winner;
    const loser = winner === result.a ? result.b : result.a;
    const wRef = doc(db, 'users', winner);
    const lRef = doc(db, 'users', loser);
    const [w, l] = await Promise.all([tx.get(wRef), tx.get(lRef)]);
    const wb = w.data()?.berries ?? 0;
    const lb = l.data()?.berries ?? 0;
    const gain = lb;
    const loss = lossFor(lb);
    const lastPayout = { code, match: matchId };
    tx.set(payoutRef, { winner, loser, gain, loss, at: serverTimestamp() });
    tx.update(wRef, { berries: wb + gain, lastPayout });
    tx.update(lRef, { berries: afterLoss(lb), lastPayout });
    return { winner, loser, gain, loss };
  });
}

// ---- Bounty Board (honor system, approved by the admin) ----
export const bountiesRef = () => collection(db, 'bounties');
export const claimRef = (bountyId, uid) => doc(db, 'bounties', bountyId, 'claims', uid);

export const submitClaim = (bountyId, uid, name, note) =>
  setDoc(claimRef(bountyId, uid), { name, note: note.trim().slice(0, 300), status: 'pending', createdAt: serverTimestamp() });

export const withdrawClaim = (bountyId, uid) => deleteDoc(claimRef(bountyId, uid));

// Admin-only (enforced by rules).
export const isAdminUid = async (uid) => (await getDoc(doc(db, 'admins', uid)).catch(() => null))?.exists() ?? false;

export const postBounty = ({ leader, reward, note }) =>
  addDoc(bountiesRef(), { leader, reward, note: note.trim().slice(0, 200), active: true, createdAt: serverTimestamp() });

export const setBountyActive = (id, active) => updateDoc(doc(db, 'bounties', id), { active });
export const deleteBounty = (id) => deleteDoc(doc(db, 'bounties', id));

export async function decideClaim(bountyId, uid, approve, reward) {
  const batch = writeBatch(db);
  batch.update(claimRef(bountyId, uid), { status: approve ? 'approved' : 'denied', decidedAt: serverTimestamp() });
  if (approve) {
    const user = await getDoc(doc(db, 'users', uid));
    batch.update(doc(db, 'users', uid), { berries: (user.data()?.berries ?? 0) + reward });
  }
  await batch.commit();
}
