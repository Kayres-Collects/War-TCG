import { useCallback, useEffect, useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../auth/context';

export function useDecks() {
  const { status, user } = useAuth();
  const uid = status === 'signedIn' ? user?.uid : null;
  const [state, setState] = useState({ uid: null, loaded: false, decks: [] });

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(collection(db, 'users', uid, 'decks'), orderBy('updatedAt', 'desc')),
      (snap) =>
        setState({
          uid,
          loaded: true,
          decks: snap.docs.map((d) => {
            const data = d.data({ serverTimestamps: 'estimate' });
            return { id: d.id, name: data.name, leader: data.leader, leaderArt: data.leaderArt ?? null, cards: data.cards ?? {}, updatedAt: data.updatedAt?.toDate() ?? null };
          })
        }),
      () => setState({ uid, loaded: true, decks: [] })
    );
  }, [uid]);

  const decks = useMemo(() => (state.uid === uid ? state.decks : []), [state, uid]);

  const createDeck = useCallback(
    async ({ name, leader, leaderArt = null, cards = {} }) => {
      const ref = await addDoc(collection(db, 'users', uid, 'decks'), {
        name: name.trim().slice(0, 40) || 'New deck',
        leader,
        leaderArt,
        cards,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      return ref.id;
    },
    [uid]
  );

  const saveDeck = useCallback(
    (id, { name, leader, leaderArt = null, cards }) =>
      updateDoc(doc(db, 'users', uid, 'decks', id), {
        name: name.trim().slice(0, 40) || 'Untitled deck',
        leader,
        leaderArt,
        cards: Object.fromEntries(Object.entries(cards).filter(([, q]) => q > 0)),
        updatedAt: serverTimestamp()
      }),
    [uid]
  );

  const deleteDeck = useCallback((id) => deleteDoc(doc(db, 'users', uid, 'decks', id)), [uid]);

  return { loaded: state.uid === uid && state.loaded, decks, createDeck, saveDeck, deleteDeck };
}
