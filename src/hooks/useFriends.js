import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../auth/context';
import { tsToMs } from '../lib/bounty';

// Real-time friends list + incoming/outgoing friend requests + live friend profile snapshots (bounties, avatars, freeze).
export function useFriends() {
  const { status, user } = useAuth();
  const uid = status === 'signedIn' ? user?.uid : null;
  const [shipState, setShipState] = useState({ uid: null, loaded: false, rows: [] });
  const [profiles, setProfiles] = useState({});

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(collection(db, 'friendships'), where('uids', 'array-contains', uid)),
      (snap) => {
        const rows = snap.docs.map((d) => {
          const data = d.data({ serverTimestamps: 'estimate' });
          const otherUid = (data.uids ?? []).find((u) => u !== uid) ?? null;
          return {
            pairId: d.id,
            uid: otherUid,
            status: data.status,
            requester: data.requester,
            createdMs: tsToMs(data.createdAt),
            updatedMs: tsToMs(data.updatedAt)
          };
        });
        setShipState({ uid, loaded: true, rows: rows.filter((r) => Boolean(r.uid)) });
      },
      () => setShipState({ uid, loaded: true, rows: [] })
    );
  }, [uid]);

  const rows = useMemo(() => (shipState.uid === uid ? shipState.rows : []), [shipState, uid]);
  const loaded = Boolean(uid && shipState.uid === uid && shipState.loaded);
  const otherUidsKey = useMemo(
    () =>
      rows
        .map((r) => r.uid)
        .sort()
        .join(','),
    [rows]
  );

  // Live subscribe to each friend's/requester's public user profile so bounties and avatars stay fresh in real time.
  useEffect(() => {
    if (!uid || !otherUidsKey) return;
    const uids = otherUidsKey.split(',');
    const unsubs = uids.map((otherUid) =>
      onSnapshot(
        doc(db, 'users', otherUid),
        (snap) => {
          setProfiles((prev) => {
            if (!snap.exists()) {
              const next = { ...prev };
              delete next[otherUid];
              return next;
            }
            return { ...prev, [otherUid]: { id: snap.id, ...snap.data() } };
          });
        },
        () => {}
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [uid, otherUidsKey]);

  return useMemo(() => {
    const hydrate = (r) => {
      const p = profiles[r.uid];
      return {
        ...r,
        username: p?.username ?? 'Player',
        photoURL: p?.photoURL ?? null,
        berries: Number(p?.berries ?? 0),
        bountyFreeze: p?.bountyFreeze ?? null,
        friendCode: p?.friendCode ?? null,
        profileLoaded: Boolean(p)
      };
    };

    const hydrated = rows.map(hydrate);
    const friends = hydrated
      .filter((r) => r.status === 'accepted')
      .sort((a, b) => b.berries - a.berries || a.username.localeCompare(b.username));
    const incoming = hydrated
      .filter((r) => r.status === 'pending' && r.requester !== uid)
      .sort((a, b) => b.createdMs - a.createdMs);
    const outgoing = hydrated
      .filter((r) => r.status === 'pending' && r.requester === uid)
      .sort((a, b) => b.createdMs - a.createdMs);

    const byUid = new Map(hydrated.map((r) => [r.uid, r]));
    return {
      loaded,
      friends,
      incoming,
      outgoing,
      byUid,
      friendUids: new Set(friends.map((f) => f.uid))
    };
  }, [rows, profiles, uid, loaded]);
}
