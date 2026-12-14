import { useEffect, useMemo, useState } from 'react';
import { subscribeCustomCards } from '../lib/customCards';
import { subscribeLeakedCards, subscribeLeakedGroups } from '../lib/leakedCards';
import { useSettings } from '../lib/settings';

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

// Map OPTCG set codes (OP, EB, PRB, ST) onto a chronological release timeline so the newest sets
// always surface first, scaling automatically as future sets (OP19+, EB06+, PRB03+, ST37+) sync.
function setCodeReleaseScore(prefix, num) {
  if (prefix === 'OP') return num;
  if (prefix === 'EB') {
    const known = { 1: 6.5, 2: 10.5, 3: 13.5, 4: 14.5, 5: 17.5 };
    return known[num] ?? 17.5 + (num - 5) * 3;
  }
  if (prefix === 'PRB') {
    const known = { 1: 8.5, 2: 12.5 };
    return known[num] ?? 12.5 + (num - 2) * 4;
  }
  if (prefix === 'ST') {
    if (num <= 4) return 0.5 + num * 0.01;
    if (num <= 6) return 2.1 + num * 0.01;
    if (num === 7) return 3.1;
    if (num <= 9) return 4.1 + num * 0.01;
    if (num === 10) return 5.1;
    if (num <= 13) return 6.1 + num * 0.01;
    if (num === 14) return 7.1;
    if (num <= 20) return 8.2 + num * 0.01;
    if (num === 21) return 10.1;
    if (num <= 28) return 11.2 + num * 0.01;
    if (num === 29) return 14.1;
    if (num <= 36) return 17.1 + (num - 30) * 0.01;
    if (num <= 38) return 18.1 + (num - 36) * 0.01;
    return 19.1 + (num - 38) * 0.1;
  }
  return -1;
}

function packReleaseScore(packId, cardId = '') {
  const n = Number(packId);
  if (n >= 569101 && n < 569200) return setCodeReleaseScore('OP', n - 569100);
  if (n >= 569201 && n < 569300) return setCodeReleaseScore('EB', n - 569200);
  if (n >= 569301 && n < 569400) return setCodeReleaseScore('PRB', n - 569300);
  if (n >= 569001 && n < 569100) return setCodeReleaseScore('ST', n - 569000);
  if (n === 569901) return -1; // Promotion cards
  if (n === 569801) return -2; // Other product cards
  const m = String(cardId || '').match(/^(OP|EB|PRB|ST)(\d+)/i);
  if (m) return setCodeReleaseScore(m[1].toUpperCase(), Number(m[2]));
  if (Number.isFinite(n) && n > 569000) return 100; // Future unknown pack series
  return -1.5;
}

function promoNumber(card) {
  const m = String(card.baseId || card.id || '').match(/^P-(\d+)/i);
  return m ? Number(m[1]) : 0;
}

function sortCardsNewestFirst(list) {
  if (list.length <= 1) return list;
  const decorated = list.map((card, idx) => ({
    card,
    idx,
    score: packReleaseScore(card.packId, card.baseId || card.id)
  }));
  decorated.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    // Inside Promotion cards, show higher/newer promo numbers (P-161 -> P-001) first.
    if (a.card.packId === '569901' && b.card.packId === '569901') {
      const pa = promoNumber(a.card);
      const pb = promoNumber(b.card);
      if (pb !== pa) return pb - pa;
    }
    return a.idx - b.idx;
  });
  return decorated.map((d) => d.card);
}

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

export function mergeCardsWithCustom(baseCards, customCards, leakedCards, { hideLeaked = false } = {}) {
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

  // Flip the official/custom catalog so the newest sets always appear first.
  const orderedCatalog = sortCardsNewestFirst(merged);

  if (hideLeaked || !leakedCards?.length) return orderedCatalog;

  // Include temporary leaked cards ONLY if no official (or custom) card with the same ID exists yet.
  // Once an official set releases and `npm run sync-cards` runs, the official card automatically replaces the leak.
  const activeLeaks = [];
  for (const c of leakedCards) {
    if (!placed.has(c.id)) {
      activeLeaks.push(c);
      placed.add(c.id);
    }
  }

  // Surface active leaked cards at the very top, ahead of the newest released sets.
  return activeLeaks.length ? [...activeLeaks, ...orderedCatalog] : orderedCatalog;
}

export function useCardDb({ includeHiddenLeaks = false } = {}) {
  const { hideLeakedCards } = useSettings();
  const hideLeaked = hideLeakedCards && !includeHiddenLeaks;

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
    () => mergeCardsWithCustom(base.cards, customCards, leakedCards, { hideLeaked }),
    [base.cards, customCards, leakedCards, hideLeaked]
  );

  // Order packs newest-first and prepend active leak groups (unless leaked cards are hidden).
  const packs = useMemo(() => {
    const sortedBase = [...base.packs].sort((a, b) => packReleaseScore(b.id) - packReleaseScore(a.id));
    if (hideLeaked || !leakedGroups.length) return sortedBase;
    const leakPacks = leakedGroups
      .filter((g) => g.setCode)
      .map((g) => ({
        id: `leak:${g.id}`,
        label: g.setCode,
        title: 'Leaked Set'
      }));
    return leakPacks.length ? [...leakPacks, ...sortedBase] : sortedBase;
  }, [base.packs, leakedGroups, hideLeaked]);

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
