import { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../auth/context';

// Incoming "interested in your cards" requests for the signed-in player.
export function useShareRequests() {
  const { status, user } = useAuth();
  const uid = status === 'signedIn' ? user?.uid : null;
  const [state, setState] = useState({ uid: null, items: [] });

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(collection(db, 'users', uid, 'requests'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) =>
        setState({
          uid,
          items: snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              fromName: data.fromName,
              read: data.read,
              createdAt: data.createdAt?.toDate() ?? null,
              items: Array.isArray(data.items) ? data.items : []
            };
          })
        }),
      () => setState({ uid, items: [] })
    );
  }, [uid]);

  const requests = useMemo(() => (state.uid === uid ? state.items : []), [state, uid]);

  const markAllRead = useCallback(async () => {
    const unread = requests.filter((r) => !r.read);
    if (!unread.length) return;
    const batch = writeBatch(db);
    unread.forEach((r) => batch.update(doc(db, 'users', uid, 'requests', r.id), { read: true }));
    await batch.commit();
  }, [requests, uid]);

  const dismiss = useCallback((id) => deleteDoc(doc(db, 'users', uid, 'requests', id)), [uid]);
  const markRead = useCallback((id) => updateDoc(doc(db, 'users', uid, 'requests', id), { read: true }), [uid]);

  return { requests, unread: requests.filter((r) => !r.read).length, markAllRead, markRead, dismiss };
}
