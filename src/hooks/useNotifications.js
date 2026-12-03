import { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../auth/context';
import { tsToMs } from '../lib/bounty';

// Live inbox of admin-pushed notifications (messages, event announcements, feature updates) for the signed-in user.
export function useNotifications() {
  const { status, user } = useAuth();
  const uid = status === 'signedIn' ? user?.uid : null;
  const [state, setState] = useState({ uid: null, list: [] });

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(collection(db, 'users', uid, 'notifications'), orderBy('createdAt', 'desc'), limit(40)),
      (snap) =>
        setState({
          uid,
          list: snap.docs.map((d) => {
            const data = d.data({ serverTimestamps: 'estimate' });
            return { id: d.id, ...data, createdMs: tsToMs(data.createdAt) };
          })
        }),
      () => setState({ uid, list: [] })
    );
  }, [uid]);

  const list = useMemo(() => (state.uid === uid ? state.list : []), [state, uid]);
  const unread = useMemo(() => list.filter((n) => !n.read).length, [list]);

  const markAllRead = useCallback(async () => {
    if (!uid) return;
    const pending = list.filter((n) => !n.read);
    if (!pending.length) return;
    const batch = writeBatch(db);
    for (const n of pending) batch.update(doc(db, 'users', uid, 'notifications', n.id), { read: true });
    await batch.commit();
  }, [uid, list]);

  const markRead = useCallback(
    (id) => (uid ? updateDoc(doc(db, 'users', uid, 'notifications', id), { read: true }) : Promise.resolve()),
    [uid]
  );

  const dismiss = useCallback(
    (id) => (uid ? deleteDoc(doc(db, 'users', uid, 'notifications', id)) : Promise.resolve()),
    [uid]
  );

  return { list, unread, markAllRead, markRead, dismiss };
}
