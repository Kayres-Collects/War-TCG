import { useCallback, useEffect, useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../auth/context';
import { today } from '../lib/inventory';

const ms = (t) => (t?.toMillis ? t.toMillis() : typeof t === 'number' ? t : 0);

// Syncs the signed-in player's local match logs and hidden leader preferences.
export function useMatchLogs() {
  const { status, user } = useAuth();
  const uid = status === 'signedIn' ? user?.uid : null;
  const [logsState, setLogsState] = useState({ uid: null, loaded: false, list: [], error: null });
  const [hiddenState, setHiddenState] = useState({ uid: null, list: [] });

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(collection(db, 'users', uid, 'matchLogs'), orderBy('createdAt', 'desc')),
      (snap) =>
        setLogsState({
          uid,
          loaded: true,
          error: null,
          list: snap.docs.map((d) => {
            const data = d.data({ serverTimestamps: 'estimate' });
            return {
              id: d.id,
              leader: data.leader,
              leaderArt: data.leaderArt ?? null,
              deckId: data.deckId ?? null,
              deckName: data.deckName ?? '',
              oppLeader: data.oppLeader,
              result: data.result,
              turnOrder: data.turnOrder ?? '',
              note: data.note ?? '',
              playedAt: data.playedAt ?? '',
              createdMs: ms(data.createdAt)
            };
          })
        }),
      (err) => setLogsState({ uid, loaded: true, list: [], error: err.code || 'error' })
    );
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      collection(db, 'users', uid, 'hiddenLeaders'),
      (snap) => setHiddenState({ uid, list: snap.docs.map((d) => d.id) }),
      () => setHiddenState({ uid, list: [] })
    );
  }, [uid]);

  const logs = useMemo(() => (logsState.uid === uid ? logsState.list : []), [logsState, uid]);
  const hiddenSet = useMemo(() => new Set(hiddenState.uid === uid ? hiddenState.list : []), [hiddenState, uid]);

  const logMatch = useCallback(
    async ({ leader, leaderArt = null, deckId = null, deckName = '', oppLeader, result, turnOrder = '', note = '', playedAt = today() }) => {
      await addDoc(collection(db, 'users', uid, 'matchLogs'), {
        leader,
        leaderArt: leaderArt || null,
        deckId: deckId || null,
        deckName: deckName.trim().slice(0, 40),
        oppLeader,
        result,
        turnOrder,
        note: note.trim().slice(0, 120),
        playedAt: (playedAt || today()).slice(0, 10),
        createdAt: serverTimestamp()
      });
      // If the player logs a fresh game with a previously hidden leader, bring its stats back automatically.
      if (hiddenSet.has(leader)) {
        await deleteDoc(doc(db, 'users', uid, 'hiddenLeaders', leader)).catch(() => {});
      }
    },
    [uid, hiddenSet]
  );

  const deleteMatch = useCallback((id) => deleteDoc(doc(db, 'users', uid, 'matchLogs', id)), [uid]);

  const hideLeader = useCallback(
    (leaderId) => setDoc(doc(db, 'users', uid, 'hiddenLeaders', leaderId), { hiddenAt: serverTimestamp() }),
    [uid]
  );

  const unhideLeader = useCallback((leaderId) => deleteDoc(doc(db, 'users', uid, 'hiddenLeaders', leaderId)), [uid]);

  return {
    loaded: logsState.uid === uid && logsState.loaded,
    logs,
    hiddenSet,
    error: logsState.uid === uid ? logsState.error : null,
    logMatch,
    deleteMatch,
    hideLeader,
    unhideLeader
  };
}
