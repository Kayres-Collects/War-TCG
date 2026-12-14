import { evaluateDeckRegulation, getCardRestriction } from './regulation.js';

export const DECK_SIZE = 50;
export const MAX_COPIES = 4;
export const COLOR_DOT = {
  Red: 'bg-red-500',
  Green: 'bg-emerald-500',
  Blue: 'bg-sky-500',
  Purple: 'bg-purple-500',
  Black: 'bg-zinc-300',
  Yellow: 'bg-amber-400'
};

// Leader-specific deck rules written on the card ("Under the rules of this game, you cannot include…").
export function leaderRestrictions(leader) {
  const text = leader?.effect ?? '';
  const r = {};
  const cost = text.match(/cannot include cards with a cost of (\d+) or more/i);
  if (cost) r.maxCost = Number(cost[1]) - 1;
  const eventCost = text.match(/cannot include Events with a cost of (\d+) or more/i);
  if (eventCost) r.maxEventCost = Number(eventCost[1]) - 1;
  const onlyType = text.match(/can only include \{([^}]+)\} type cards/i);
  if (onlyType) r.onlyType = onlyType[1];
  return r;
}

export function describeRestrictions(r) {
  const out = [];
  if (r.maxCost !== undefined) out.push(`Cost ${r.maxCost} or less`);
  if (r.maxEventCost !== undefined) out.push(`Events cost ${r.maxEventCost} or less`);
  if (r.onlyType) out.push(`{${r.onlyType}} cards only`);
  return out;
}

export function isLegalFor(card, leader, restr = leaderRestrictions(leader)) {
  if (!card || !leader || card.category === 'Leader' || card.category === 'DON!!') return false;
  if (!card.colors.some((c) => leader.colors.includes(c))) return false;
  if (restr.maxCost !== undefined && (card.cost ?? 0) > restr.maxCost) return false;
  if (restr.maxEventCost !== undefined && card.category === 'Event' && (card.cost ?? 0) > restr.maxEventCost) return false;
  if (restr.onlyType && !card.types.includes(restr.onlyType)) return false;
  return true;
}

const UNLIMITED_COPIES_RE = /you (?:may|can) (?:have|include) any number of this card in your deck/i;
const SPECIAL_RULES_RE = /under the rules of this game/i;

export const hasUnlimitedCopies = (card) => UNLIMITED_COPIES_RE.test(card?.effect ?? '');

export const maxCopiesFor = (card, banlist = null) => {
  if (banlist && getCardRestriction(card, banlist).status === 'restricted') return 1;
  return hasUnlimitedCopies(card) ? DECK_SIZE : MAX_COPIES;
};

export const hasSpecialRules = (card) =>
  SPECIAL_RULES_RE.test(card?.effect ?? '') ||
  hasUnlimitedCopies(card) ||
  Object.keys(leaderRestrictions(card)).length > 0;

export const copiesOfBase = (cards, baseId, index) =>
  Object.entries(cards).reduce((n, [id, q]) => n + ((index.byId.get(id)?.baseId ?? id.split('_')[0]) === baseId ? q : 0), 0);

export const deckTotal = (cards) => Object.values(cards).reduce((n, q) => n + q, 0);

export function deckStats(deck, index, banlist = null) {
  const leader = index.byId.get(deck.leader) ?? null;
  const restr = leaderRestrictions(leader);
  const entries = Object.entries(deck.cards)
    .filter(([, q]) => q > 0)
    .map(([id, qty]) => ({ id, qty, card: index.byId.get(id) ?? null }));
  const total = entries.reduce((n, e) => n + e.qty, 0);
  const curve = Array(11).fill(0);
  const types = { Character: 0, Event: 0, Stage: 0 };
  const perBase = new Map();
  const baseLimit = new Map();
  let counters = 0;
  for (const e of entries) {
    if (!e.card) continue;
    curve[Math.min(10, e.card.cost ?? 0)] += e.qty;
    types[e.card.category] = (types[e.card.category] ?? 0) + e.qty;
    if (e.card.counter) counters += e.qty;
    perBase.set(e.card.baseId, (perBase.get(e.card.baseId) ?? 0) + e.qty);
    if (!baseLimit.has(e.card.baseId) || hasUnlimitedCopies(e.card)) {
      baseLimit.set(e.card.baseId, maxCopiesFor(e.card));
    }
  }
  const issues = [];
  if (!leader) issues.push('Leader not found in the card database.');
  if (total < DECK_SIZE) issues.push(`Add ${DECK_SIZE - total} more ${DECK_SIZE - total === 1 ? 'card' : 'cards'}.`);
  if (total > DECK_SIZE) issues.push(`Remove ${total - DECK_SIZE} ${total - DECK_SIZE === 1 ? 'card' : 'cards'}.`);
  for (const [base, n] of perBase) {
    const limit = baseLimit.get(base) ?? MAX_COPIES;
    if (n > limit) issues.push(`${base}: ${n} copies (max ${limit}).`);
  }
  const illegal = entries.filter((e) => leader && e.card && !isLegalFor(e.card, leader, restr));
  if (illegal.length) issues.push(`${illegal.length} ${illegal.length === 1 ? 'card doesn’t' : 'cards don’t'} fit this leader.`);
  const unknown = entries.filter((e) => !e.card).length;
  if (unknown) issues.push(`${unknown} unknown ${unknown === 1 ? 'card' : 'cards'}.`);
  const regulation = banlist ? evaluateDeckRegulation(deck, index, banlist) : null;
  if (regulation?.issues?.length) {
    issues.push(...regulation.issues);
  }
  return {
    leader,
    entries,
    total,
    curve,
    types,
    counters,
    issues,
    illegal: new Set(illegal.map((e) => e.id)),
    regulation,
    valid: !issues.length
  };
}

// "1xOP01-001" style list (leader first), the common format for sims and deck sites.
export function toDecklist(deck, index) {
  const lines = [`1x${deck.leader}`];
  const merged = new Map();
  for (const [id, q] of Object.entries(deck.cards)) {
    if (q <= 0) continue;
    const base = index.byId.get(id)?.baseId ?? id;
    merged.set(base, (merged.get(base) ?? 0) + q);
  }
  [...merged]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .forEach(([id, q]) => lines.push(`${q}x${id}`));
  return lines.join('\n');
}

const LINE_RE = /(\d+)\s*x?\s*([A-Z]{1,4}\d{0,2}-\d{3}(?:_[A-Za-z0-9]+)?)/i;

export function parseDecklist(text, index) {
  let leader = null;
  const cards = {};
  const unknown = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(LINE_RE);
    if (!m) continue;
    const qty = Number(m[1]);
    const raw = m[2].toUpperCase().replace(/_P(\d+)$/, '_p$1');
    const card = index.byId.get(raw) ?? index.byBase.get(raw.split('_')[0])?.find((c) => !c.isAlt) ?? null;
    if (!card) {
      unknown.push(m[2]);
      continue;
    }
    if (card.category === 'Leader' && !leader) {
      leader = card;
      continue;
    }
    if (card.category !== 'Leader') cards[card.id] = (cards[card.id] ?? 0) + qty;
  }
  return { leader, cards, unknown };
}
