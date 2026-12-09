import { useEffect, useMemo, useState } from 'react';
import { subscribeCustomCards } from '../lib/customCards';
import { subscribeLeakedCards, subscribeLeakedGroups } from '../lib/leakedCards';

const BASE = import.meta.env.BASE_URL;
const CARDS_V = import.meta.env.VITE_CARDS_HASH ? `?v=${import.meta.env.VITE_CARDS_HASH}` : '';
const PACKS_V = import.meta.env.VITE_PACKS_HASH ? `?v=${import.meta.env.VITE_PACKS_HASH}` : '';

// One shared request for cards.json + packs.json and shared Firestore listeners for custom & leaked cards.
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

let currentLeaked = [];
let leakedUnsub = null;
const leakedListeners = new Set();

function ensureLeakedSub() {
  if (leakedUnsub) return;
  leakedUnsub = subscribeLeakedCards((list) => {
    currentLeaked = list || [];
    leakedListeners.forEach((fn) => fn(currentLeaked));
  });
}

let currentLeakGroups = [];
let leakGroupsUnsub = null;
const leakGroupsListeners = new Set();

function ensureLeakGroupsSub() {
  if (leakGroupsUnsub) return;
  leakGroupsUnsub = subscribeLeakedGroups((list) => {
    currentLeakGroups = list || [];
    leakGroupsListeners.forEach((fn) => fn(currentLeakGroups));
  });
}

function mergeCardsWithCustom(baseCards, customCards, leakedCards) {
  if (!customCards?.length && !leakedCards?.length) return baseCards;
  const customById = new Map((customCards || []).map((c) => [c.id, c]));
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
      placed.add(c.id);
    }
  }

  // Append newly added custom cards that didn't replace an existing printing.
  for (const c of customCards || []) {
    if (!placed.has(c.id)) {
      merged.push(c);
      placed.add(c.id);
    }
  }

  // Append temporary leaked cards ONLY if no official (or custom) card with the same ID exists yet.
  // Once an official set releases and `npm run sync-cards` runs, the official card automatically replaces the leak.
  const activeLeaks = [];
  for (const c of leakedCards || []) {
    if (!placed.has(c.id)) {
      activeLeaks.push(c);
      placed.add(c.id);
    }
  }

  // Surface active leaked cards at the top so players immediately see newly revealed upcoming cards.
  return activeLeaks.length ? [...activeLeaks, ...merged] : merged;
}

export function useCardDb() {
  const [base, setBase] = useState({ cards: [], packs: [], loading: true, error: null });
  const [customCards, setCustomCards] = useState(currentCustom);
  const [leakedCards, setLeakedCards] = useState(currentLeaked);
  const [leakedGroups, setLeakedGroups] = useState(currentLeakGroups);

  useEffect(() => {
    let active = true;
    loadDb()
      .then(({ cards, packs }) => active && setBase({ cards, packs, loading: false, error: null }))
      .catch((err) => active && setBase({ cards: [], packs: [], loading: false, error: err.message }));

    ensureCustomSub();
    ensureLeakedSub();
    ensureLeakGroupsSub();
    const onCustom = (list) => active && setCustomCards(list);
    const onLeaked = (list) => active && setLeakedCards(list);
    const onLeakGroups = (list) => active && setLeakedGroups(list);
    customListeners.add(onCustom);
    leakedListeners.add(onLeaked);
    leakGroupsListeners.add(onLeakGroups);
    return () => {
      active = false;
      customListeners.delete(onCustom);
      leakedListeners.delete(onLeaked);
      leakGroupsListeners.delete(onLeakGroups);
    };
  }, []);

  const cards = useMemo(
    () => mergeCardsWithCustom(base.cards, customCards, leakedCards),
    [base.cards, customCards, leakedCards]
  );

  // Add virtual pack entries for leak groups that have a setCode so filtering by e.g. "OP14" finds them.
  const packs = useMemo(() => {
    if (!leakedGroups.length) return base.packs;
    const leakPacks = leakedGroups
      .filter((g) => g.setCode)
      .map((g) => ({
        id: `leak:${g.id}`,
        label: g.setCode,
        title: `${g.name} (Leaked)`
      }));
    return leakPacks.length ? [...leakPacks, ...base.packs] : base.packs;
  }, [base.packs, leakedGroups]);

  return {
    cards,
    baseCards: base.cards,
    customCards,
    leakedCards,
    leakedGroups,
    packs,
    loading: base.loading,
    error: base.error
  };
}
