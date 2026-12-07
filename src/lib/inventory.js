import { parseCsv, toCsv } from './csv.js';

export const VARIANTS = ['Normal', 'Foil'];
export const CONDITIONS = [
  { name: 'Near Mint', short: 'NM' },
  { name: 'Lightly Played', short: 'LP' },
  { name: 'Moderately Played', short: 'MP' },
  { name: 'Heavily Played', short: 'HP' },
  { name: 'Damaged', short: 'DMG' }
];
// Firestore documents max out at 1 MB; each entry is ~120 bytes, so stay comfortably below that.
export const MAX_ITEMS_PER_SECTION = 7000;

export const conditionShort = (name) =>
  CONDITIONS.find((c) => c.name === name)?.short ?? (name || 'NM').slice(0, 3).toUpperCase();

export function normalizeCondition(raw) {
  const v = (raw ?? '').trim().toLowerCase();
  if (!v) return 'Near Mint';
  return CONDITIONS.find((c) => c.name.toLowerCase() === v || c.short.toLowerCase() === v)?.name ?? raw.trim();
}

export const normalizeVariant = (raw) => (/foil|holo/i.test(raw ?? '') ? 'Foil' : 'Normal');

// One inventory entry per card printing + variant + condition + grade.
export function itemKey(item) {
  return [item.card || item.num || item.name, item.variant, conditionShort(item.cond), item.grade || '']
    .join('__')
    .replace(/[^A-Za-z0-9_-]/g, '_');
}

// Items are stored as small JSON strings inside a section's `items` map. Keeping each entry a single
// string (instead of a nested map) keeps Firestore's per-document index entries low for big drawers.
export function encodeItem(item) {
  const out = { c: item.card || null, n: item.num || '', nm: item.name || '', v: item.variant, cd: item.cond, q: item.qty };
  if (item.grade) out.g = item.grade;
  if (item.price) out.p = item.price;
  if (item.cost) out.pc = item.cost;
  if (item.added) out.a = item.added;
  if (item.notes) out.no = item.notes;
  return JSON.stringify(out);
}

export function decodeItem(key, raw) {
  try {
    const o = JSON.parse(raw);
    return {
      key,
      card: o.c || null,
      num: o.n || '',
      name: o.nm || '',
      variant: o.v || 'Normal',
      cond: o.cd || 'Near Mint',
      grade: o.g || '',
      qty: Number(o.q) || 0,
      price: Number(o.p) || 0,
      cost: Number(o.pc) || 0,
      added: o.a || '',
      notes: o.no || ''
    };
  } catch {
    return null;
  }
}

export const today = () => new Date().toISOString().slice(0, 10);

export const money = (n) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n || 0);

// Lookup tables over the card database.
export function buildCardIndex(cards) {
  const byId = new Map();
  const byBase = new Map();
  const byDonGroup = new Map();
  for (const c of cards) {
    if (!byId.has(c.id)) byId.set(c.id, c);
    if (c.category === 'DON!!') {
      if (c.donGroup) {
        const list = byDonGroup.get(c.donGroup) ?? [];
        if (!list.some((x) => x.id === c.id)) list.push(c);
        byDonGroup.set(c.donGroup, list);
      }
      continue;
    }
    const list = byBase.get(c.baseId) ?? [];
    if (!list.some((x) => x.id === c.id)) list.push(c);
    byBase.set(c.baseId, list);
  }
  return { byId, byBase, byDonGroup };
}

const HEADERS = {
  section: ['portfolio name', 'portfolio', 'location', 'section', 'binder', 'folder', 'collection', 'list'],
  category: ['category', 'game', 'product line'],
  num: ['card number', 'number', 'card id', 'card no', 'card #', 'cardnumber', 'id'],
  name: ['product name', 'card name', 'name', 'simple name', 'title'],
  variant: ['variance', 'variant', 'printing', 'finish', 'foil'],
  cond: ['card condition', 'condition'],
  grade: ['grade'],
  qty: ['quantity', 'qty', 'count', 'total quantity', 'add to quantity', 'amount'],
  override: ['price override'],
  price: ['market price', 'tcg market price', 'price', 'value'],
  cost: ['average cost paid', 'cost paid', 'purchase price', 'cost'],
  added: ['date added', 'added', 'date'],
  notes: ['notes', 'note', 'comments']
};

function findColumns(header) {
  const h = header.map((x) => x.trim().toLowerCase());
  const cols = {};
  for (const [field, aliases] of Object.entries(HEADERS)) {
    let idx = -1;
    for (const a of aliases) {
      idx = h.findIndex((x) => x === a);
      if (idx < 0) idx = h.findIndex((x) => x.startsWith(a)); // "market price (as of 2026-12-02)"
      if (idx >= 0) break;
    }
    cols[field] = idx;
  }
  return cols;
}

const NUM_RE = /\b([A-Z]{1,3}\d{0,2}-\d{3})\b/i;
const ALT_RE = /alternate art|alt art|parallel|manga|\bsp\b|special|full art|treasure/i;
const num = (v) => {
  const n = parseFloat(String(v ?? '').replace(/[$,]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

// Parses an exported CSV (Collectr format, or any CSV with card number + quantity columns).
export function parseInventoryCsv(text, index) {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error('That file has no card rows.');
  const cols = findColumns(rows[0]);
  if (cols.num < 0 && cols.name < 0) {
    throw new Error('Couldn’t find a “Card Number” or “Name” column in that file.');
  }

  const get = (row, field) => (cols[field] >= 0 ? (row[cols[field]] ?? '').trim() : '');
  const merged = new Map();
  let otherGame = 0;
  let invalid = 0;

  for (const row of rows.slice(1)) {
    const category = get(row, 'category');
    if (category && !/one ?piece/i.test(category)) {
      otherGame++;
      continue;
    }
    const rawName = get(row, 'name');
    const number = (get(row, 'num') || rawName.match(NUM_RE)?.[1] || '').toUpperCase();
    const qty = cols.qty >= 0 ? Math.floor(num(get(row, 'qty'))) : 1;
    if ((!number && !rawName) || qty < 1) {
      invalid++;
      continue;
    }

    const printings = index.byBase.get(number) ?? [];
    let card = index.byId.get(number) ?? printings[0] ?? null;
    if (ALT_RE.test(rawName)) card = printings.find((c) => c.isAlt) ?? card;

    const override = num(get(row, 'override'));
    const grade = get(row, 'grade');
    const notes = get(row, 'notes').replace(/^[;\s]+$/, '');
    const item = {
      card: card?.id ?? null,
      num: number,
      name: card?.name ?? rawName.replace(/\s*\([^)]*\)\s*$/, ''),
      variant: normalizeVariant(get(row, 'variant')),
      cond: normalizeCondition(get(row, 'cond')),
      grade: /^ungraded$/i.test(grade) ? '' : grade,
      qty,
      price: override > 0 ? override : num(get(row, 'price')),
      cost: num(get(row, 'cost')),
      added: get(row, 'added').slice(0, 10) || today(),
      notes
    };
    const section = get(row, 'section');
    const id = `${section}\u0000${itemKey(item)}`;
    const prev = merged.get(id);
    if (prev) prev.item.qty += qty;
    else merged.set(id, { section, item });
  }

  const entries = [...merged.values()];
  return {
    entries,
    sections: [...new Set(entries.map((e) => e.section))],
    matched: entries.filter((e) => e.item.card).length,
    unmatched: entries.filter((e) => !e.item.card),
    otherGame,
    invalid,
    totalQty: entries.reduce((n, e) => n + e.item.qty, 0)
  };
}

const EXPORT_HEADER = [
  'Portfolio Name', 'Category', 'Set', 'Product Name', 'Card Number', 'Rarity', 'Variance', 'Grade',
  'Card Condition', 'Average Cost Paid', 'Quantity', 'Market Price', 'Price Override', 'Watchlist', 'Date Added', 'Notes'
];

// Same layout as the Collectr export, so files can be re-imported here or elsewhere.
export function inventoryToCsv(sections, index, packTitles) {
  const rows = [EXPORT_HEADER];
  for (const s of sections) {
    for (const it of s.items) {
      const card = it.card ? index.byId.get(it.card) : null;
      rows.push([
        s.name, 'One Piece', card ? packTitles[card.packId] ?? '' : '', it.name, it.num || card?.baseId || '',
        card?.rarity ?? '', it.variant, it.grade || 'Ungraded', it.cond, it.cost.toFixed(4), it.qty,
        it.price, 0, 'false', it.added, it.notes
      ]);
    }
  }
  return toCsv(rows);
}

// The card to *show* for a deck's leader: its chosen alt art (a card id like "ST13-001_p1")
// if that's a printing of the same leader; the deck itself always plays `leaderId`.
export function leaderDisplay(index, leaderId, art) {
  const base = index.byId.get(leaderId) ?? null;
  const alt = art ? index.byId.get(art) : null;
  return alt && base && alt.baseId === base.baseId ? alt : base;
}
