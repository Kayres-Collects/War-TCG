import { useEffect, useState } from 'react';

const BASE = import.meta.env.BASE_URL;

// One shared request for the whole app (welcome screen + card browser).
let dbPromise;
const loadDb = () => {
  dbPromise ??= Promise.all([
    fetch(`${BASE}data/cards.json`).then((res) => {
      if (!res.ok) throw new Error('Run `npm run sync-cards` to download the card database.');
      return res.json();
    }),
    fetch(`${BASE}data/packs.json`)
      .then((res) => (res.ok ? res.json() : []))
      .catch(() => [])
  ]).then(([cards, packs]) => ({ cards, packs }));
  dbPromise.catch(() => {
    dbPromise = undefined;
  });
  return dbPromise;
};

export function useCardDb() {
  const [state, setState] = useState({ cards: [], packs: [], loading: true, error: null });

  useEffect(() => {
    let active = true;
    loadDb()
      .then(({ cards, packs }) => active && setState({ cards, packs, loading: false, error: null }))
      .catch((err) => active && setState({ cards: [], packs: [], loading: false, error: err.message }));
    return () => {
      active = false;
    };
  }, []);

  return state;
}
