import { useEffect, useMemo, useState } from 'react';
import { subscribeCustomCards } from '../lib/customCards';

const BASE = import.meta.env.BASE_URL;
const CARDS_V = import.meta.env.VITE_CARDS_HASH ? `?v=${import.meta.env.VITE_CARDS_HASH}` : '';
const PACKS_V = import.meta.env.VITE_PACKS_HASH ? `?v=${import.meta.env.VITE_PACKS_HASH}` : '';

// One shared request for cards.json + packs.json and one shared Firestore listener for admin-added custom cards.
let dbPromise;
const loadDb = () => {
  dbPromise ??= Promise.all([
    fetch(`${BASE}data/cards.json${CARDS_V}`).then((res) => {
      if (!res.ok) throw new Error('Run `npm run sync-cards` to download the card database.');
      return res.json();
    }),
    fetch(`${BASE}data/packs.json${PACKS_V}`)
      .then((res) => (res.ok ? res.json() : []))
      .catch(() => [])
  ]).then(([cards, packs]) => ({ cards, packs }));
  dbPromise.catch(() => {
    dbPromise = undefined;
  });
  return dbPromise;
};

let currentCustom = [];
let customUnsub = null;
const customListeners = new Set();

function ensureCustomSub() {
  if (customUnsub) return;
  customUnsub = subscribeCustomCards((list) => {
    currentCustom = list || [];
    customListeners.forEach((fn) => fn(currentCustom));
  });
}

function mergeCardsWithCustom(baseCards, customCards) {
  if (!customCards?.length) return baseCards;
  const customById = new Map(customCards.map((c) => [c.id, c]));
  const merged = [];
  const placed = new Set();

  for (const c of baseCards) {
    const override = customById.get(c.id);
    if (override) {
      if (!placed.has(override.id)) {
        merged.push(override);
        placed.add(override.id);
      }
    } else {
      merged.push(c);
    }
  }

  // Append newly added custom cards that didn't replace an existing printing.
  for (const c of customCards) {
    if (!placed.has(c.id)) {
      merged.push(c);
      placed.add(c.id);
    }
  }
  return merged;
}

export function useCardDb() {
  const [base, setBase] = useState({ cards: [], packs: [], loading: true, error: null });
  const [customCards, setCustomCards] = useState(currentCustom);

  useEffect(() => {
    let active = true;
    loadDb()
      .then(({ cards, packs }) => active && setBase({ cards, packs, loading: false, error: null }))
      .catch((err) => active && setBase({ cards: [], packs: [], loading: false, error: err.message }));

    ensureCustomSub();
    const onCustom = (list) => active && setCustomCards(list);
    customListeners.add(onCustom);
    return () => {
      active = false;
      customListeners.delete(onCustom);
    };
  }, []);

  const cards = useMemo(() => mergeCardsWithCustom(base.cards, customCards), [base.cards, customCards]);

  return {
    cards,
    baseCards: base.cards,
    customCards,
    packs: base.packs,
    loading: base.loading,
    error: base.error
  };
}
