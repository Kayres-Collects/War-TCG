export const EMPTY_FILTER = { keywords: [], colors: [], categories: [], alts: false, don: 'off', leaked: false };

export const COLOR_NAMES = ['Red', 'Green', 'Blue', 'Purple', 'Black', 'Yellow'];
export const CATEGORY_NAMES = ['Leader', 'Character', 'Event', 'Stage'];

const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const SET_CODE = /^[a-z]{1,3}\d{1,3}$/; // op18, st01, eb02, prb02
const CARD_ID = /^[a-z]{1,3}-?\d{1,3}-\d{1,3}/; // op18-001

export const countActive = (f) =>
  f.keywords.length +
  f.colors.length +
  f.categories.length +
  (f.alts ? 1 : 0) +
  (f.don && f.don !== 'off' ? 1 : 0) +
  (f.leaked ? 1 : 0);

export const isEmptyFilter = (f) => countActive(f) === 0;

// "OP14-EB04" -> ["op14", "eb04"], "OP-01" -> ["op01"]
const setCodes = (label) => (label.match(/[A-Za-z]+-?\d+/g) ?? []).map(squash);

// packId -> set codes, so reprints count toward the set they were printed in.
export const buildPackLabels = (packs) =>
  Object.fromEntries(packs.filter((p) => p.label).map((p) => [p.id, setCodes(p.label)]));

const setOf = (card) => squash(card.id.split('-')[0]);

function matchesKeyword(card, raw, packLabels) {
  const kw = raw.trim().toLowerCase();
  const code = squash(kw);
  if ((kw === 'leaked' || kw === 'leak' || kw === 'leaks') && card.isLeaked) return true;
  if (CARD_ID.test(kw)) return squash(card.id).startsWith(code);
  if (
    SET_CODE.test(code) &&
    (setOf(card) === code ||
      (card.leakSetCode && squash(card.leakSetCode) === code) ||
      packLabels[card.packId]?.includes(code) ||
      card.types.some((t) => squash(t) === code))
  ) {
    return true;
  }
  return (
    card.category.toLowerCase() === kw ||
    card.colors.some((c) => c.toLowerCase() === kw) ||
    squash(card.rarity) === code ||
    card.attributes.some((a) => a.toLowerCase() === kw) ||
    card.types.some((t) => t.toLowerCase().includes(kw)) ||
    (card.leakGroupName && card.leakGroupName.toLowerCase().includes(kw)) ||
    card.name.toLowerCase().includes(kw)
  );
}

// Set codes are OR'd together ("op17" + "op18" = either set); every other keyword must match (AND).
export function matchesFilter(card, f, packLabels) {
  if (f.leaked && !card.isLeaked) return false;
  const donMode = f.don || 'off';
  const isDon = card.category === 'DON!!';
  if (donMode === 'only' && !isDon) return false;
  if (donMode === 'off' && isDon) return false;

  if (!isDon) {
    if (!f.alts && card.isAlt) return false;
    if (f.categories.length && !f.categories.includes(card.category)) return false;
    if (f.colors.length && !f.colors.some((c) => card.colors.includes(c))) return false;
  }
  if (!f.keywords.length) return true;

  const setKeywords = f.keywords.filter((k) => SET_CODE.test(squash(k)));
  if (setKeywords.length && !setKeywords.some((k) => matchesKeyword(card, k, packLabels))) return false;
  return f.keywords
    .filter((k) => !setKeywords.includes(k))
    .every((k) => matchesKeyword(card, k, packLabels));
}

export function matchesSearch(card, q) {
  if (!q) return true;
  return (
    card.name.toLowerCase().includes(q) ||
    card.id.toLowerCase().includes(q) ||
    card.baseId.toLowerCase().includes(q) ||
    (card.isLeaked && ('leaked'.includes(q) || (card.leakGroupName || '').toLowerCase().includes(q))) ||
    card.types.some((t) => t.toLowerCase().includes(q)) ||
    card.effect.toLowerCase().includes(q)
  );
}

// Suggestion list for the keyword box: sets, traits, types, attributes.
export function buildSuggestions(cards, packs) {
  const traitCounts = new Map();
  for (const c of cards) {
    if (c.category === 'DON!!') continue;
    for (const t of c.types) traitCounts.set(t, (traitCounts.get(t) ?? 0) + 1);
  }

  const sets = new Map();
  for (const p of packs) {
    for (const code of setCodes(p.label ?? '')) {
      const label = code.toUpperCase();
      if (!sets.has(label)) sets.set(label, { value: label, label, hint: p.title, kind: 'Set' });
    }
  }
  const traits = [...traitCounts]
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => ({ value: t, label: t, hint: `${n} cards`, kind: 'Trait' }));
  const categories = CATEGORY_NAMES.map((c) => ({ value: c, label: c, hint: 'Card type', kind: 'Type' }));
  const attributes = ['Strike', 'Slash', 'Ranged', 'Special', 'Wisdom'].map((a) => ({
    value: a,
    label: a,
    hint: 'Attribute',
    kind: 'Attribute'
  }));
  return [...sets.values(), ...categories, ...attributes, ...traits];
}

export function suggest(index, text, exclude, limit = 6) {
  const q = text.trim().toLowerCase();
  if (!q) return [];
  const sq = squash(q);
  const taken = new Set(exclude.map((k) => k.toLowerCase()));
  const scored = [];
  for (const s of index) {
    if (taken.has(s.value.toLowerCase())) continue;
    const label = s.label.toLowerCase();
    const hintWords = s.kind === 'Set' && q.length >= 3 ? s.hint.toLowerCase().split(/\s+/) : [];
    let score = -1;
    if (label === q || squash(label) === sq) score = 0;
    else if (label.startsWith(q) || squash(label).startsWith(sq)) score = 1;
    else if (label.includes(q) || hintWords.some((w) => w.startsWith(q))) score = 2;
    if (score >= 0) scored.push([score, s]);
    if (scored.length > 200) break;
  }
  return scored.sort((a, b) => a[0] - b[0]).slice(0, limit).map(([, s]) => s);
}

// Inventory/shared-inventory rows: filters apply to the linked card; search also checks the row's own text.
export function matchesItem(item, card, q, f, packLabels) {
  const invCheck = { ...f, alts: false, don: f.don === 'only' ? 'only' : 'off' };
  const invFilter = { ...f, alts: true, don: f.don === 'only' ? 'only' : 'include' };
  if (!isEmptyFilter(invCheck) && (!card || !matchesFilter(card, invFilter, packLabels))) return false;
  if (!q) return true;
  return (
    (card && matchesSearch(card, q)) ||
    item.name.toLowerCase().includes(q) ||
    (item.card || '').toLowerCase().includes(q) ||
    item.num.toLowerCase().includes(q)
  );
}
