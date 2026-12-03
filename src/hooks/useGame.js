import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../auth/context';

const ms = (t) => (t?.toMillis ? t.toMillis() : typeof t === 'number' ? t : 0);

// Live game doc + players + results for one game code.
export function useGame(code) {
  const [game, setGame] = useState({ code: null, data: undefined, error: null });
  const [players, setPlayers] = useState({ code: null, list: [] });
  const [results, setResults] = useState({ code: null, map: {} });
  const [actions, setActions] = useState({ code: null, list: [] });
  const [payouts, setPayouts] = useState({ code: null, map: {} });

  useEffect(
    () =>
      onSnapshot(
        doc(db, 'games', code),
        (snap) => setGame({ code, data: snap.exists() ? snap.data() : null, error: null }),
        (err) => setGame({ code, data: null, error: err.code })
      ),
    [code]
  );
  useEffect(
    () =>
      onSnapshot(
        collection(db, 'games', code, 'players'),
        (snap) =>
          setPlayers({
            code,
            list: snap.docs.map((d) => {
              const data = d.data({ serverTimestamps: 'estimate' });
              return { uid: d.id, name: data.name, decks: data.decks ?? [], movies: data.movies ?? [], joinedAt: ms(data.joinedAt) };
            })
          }),
        () => setPlayers({ code, list: [] })
      ),
    [code]
  );
  useEffect(
    () =>
      onSnapshot(
        collection(db, 'games', code, 'results'),
        (snap) =>
          setResults({
            code,
            map: Object.fromEntries(
              snap.docs.map((d) => {
                const data = d.data({ serverTimestamps: 'estimate' });
                return [d.id, { ...data, at: ms(data.at) }];
              })
            )
          }),
        () => setResults({ code, map: {} })
      ),
    [code]
  );

  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'games', code, 'actions'), orderBy('at', 'asc')),
        (snap) =>
          setActions({
            code,
            list: snap.docs.map((d) => {
              const data = d.data({ serverTimestamps: 'estimate' });
              return { id: d.id, ...data, at: ms(data.at) };
            })
          }),
        () => setActions({ code, list: [] })
      ),
    [code]
  );

  useEffect(
    () =>
      onSnapshot(
        collection(db, 'games', code, 'payouts'),
        (snap) =>
          setPayouts({
            code,
            map: Object.fromEntries(
              snap.docs.map((d) => {
                const data = d.data({ serverTimestamps: 'estimate' });
                return [d.id, { ...data, at: ms(data.at) }];
              })
            )
          }),
        () => setPayouts({ code, map: {} })
      ),
    [code]
  );

  return {
    payouts: payouts.code === code ? payouts.map : {},
    actions: useMemo(() => (actions.code === code ? actions.list : []), [actions, code]),
    loading: game.code !== code || game.data === undefined,
    game: game.code === code ? game.data : undefined,
    error: game.code === code ? game.error : null,
    players: useMemo(() => (players.code === code ? [...players.list].sort((a, b) => a.joinedAt - b.joinedAt) : []), [players, code]),
    results: results.code === code ? results.map : {}
  };
}

// Games I hosted or joined, newest first.
export function useMyGames() {
  const { status, user } = useAuth();
  const uid = status === 'signedIn' ? user?.uid : null;
  const [state, setState] = useState({ uid: null, list: [] });
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(collection(db, 'users', uid, 'games'), orderBy('joinedAt', 'desc')),
      (snap) => setState({ uid, list: snap.docs.map((d) => ({ code: d.id, role: d.data().role })) }),
      () => setState({ uid, list: [] })
    );
  }, [uid]);
  return state.uid === uid ? state.list : [];
}
