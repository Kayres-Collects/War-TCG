// Official One Piece TCG regulation engine:
// - Block rotation (Standard Regulation vs. Extra Regulation)
// - Bandai Block X (Super Parallel / Manga) & Block ④ (PRB-02) official exceptions
// - Banned Cards, Restricted Cards (max 1), and Banned Pair Cards (applies to both Standard & Extra)

export const EMPTY_BANLIST = {
  updatedAt: null,
  minStandardBlock: 2,
  restrictionUpdated: '',
  blockUpdated: '',
  banned: [],
  restricted: [],
  bannedPairs: [],
  blockX: [],
  blockOverrides: {},
  updatedBlockReprints: []
};

export function normalizeBanlist(raw) {
  const data = raw && typeof raw === 'object' ? raw : EMPTY_BANLIST;
  const banned = Array.isArray(data.banned) ? data.banned.map((s) => String(s).toUpperCase()) : [];
  const restricted = Array.isArray(data.restricted) ? data.restricted.map((s) => String(s).toUpperCase()) : [];
  const bannedPairs = Array.isArray(data.bannedPairs)
    ? data.bannedPairs
        .filter((p) => Array.isArray(p) && p.length >= 2)
        .map(([a, b]) => [String(a).toUpperCase(), String(b).toUpperCase()])
    : [];
  const blockX = Array.isArray(data.blockX) ? data.blockX.map((s) => String(s).toUpperCase()) : [];
  const updatedBlockReprints = Array.isArray(data.updatedBlockReprints)
    ? data.updatedBlockReprints.map((s) => String(s).toUpperCase())
    : [];

  const blockOverrides = {};
  if (data.blockOverrides && typeof data.blockOverrides === 'object') {
    for (const [k, v] of Object.entries(data.blockOverrides)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 1) blockOverrides[String(k).toUpperCase()] = n;
    }
  }

  const pairMap = new Map();
  for (const [a, b] of bannedPairs) {
    if (!pairMap.has(a)) pairMap.set(a, []);
    if (!pairMap.has(b)) pairMap.set(b, []);
    if (!pairMap.get(a).includes(b)) pairMap.get(a).push(b);
    if (!pairMap.get(b).includes(a)) pairMap.get(b).push(a);
  }

  const minStandardBlock = Number.isFinite(Number(data.minStandardBlock)) ? Number(data.minStandardBlock) : 2;

  return {
    raw: data,
    updatedAt: data.updatedAt ?? null,
    restrictionUpdated: data.restrictionUpdated || '',
    blockUpdated: data.blockUpdated || '',
    minStandardBlock,
    banned,
    restricted,
    bannedPairs,
    bannedSet: new Set(banned),
    restrictedSet: new Set(restricted),
    pairMap,
    blockXSet: new Set(blockX),
    blockOverrides,
    reprintSet: new Set(updatedBlockReprints)
  };
}

// Fallback block inference for custom/promo entries that didn't come from punk-records with an explicit block number.
function inferBlockFromSetCode(baseId) {
  const m = String(baseId || '').match(/^(OP|EB|ST)(\d{2})-/i);
  if (!m) return null;
  const pre = m[1].toUpperCase();
  const n = Number(m[2]);
  if (pre === 'OP') {
    if (n <= 4) return 1;
    if (n <= 8) return 2;
    if (n <= 12) return 3;
    if (n <= 15) return 4;
    return 5;
  }
  if (pre === 'EB') {
    if (n === 1) return 2;
    if (n === 2) return 3;
    if (n <= 4) return 4;
    return 5;
  }
  if (pre === 'ST') {
    if (n <= 9) return 1;
    if (n <= 14) return 2;
    if (n <= 21) return 3;
    if (n <= 29) return 4;
    return 5;
  }
  return null;
}

export const BLOCK_OPTIONS = ['1', '2', '3', '4', '5', '6', 'X'];

export function parseOptionalBlock(val) {
  if (val === '' || val === null || val === undefined) return null;
  const s = String(val).trim().toUpperCase();
  if (!s) return null;
  if (s === 'X') return 'X';
  if (/^[1-9]$/.test(s)) return Number(s);
  return null;
}

export function cardBaseId(card) {
  if (!card) return '';
  return String(card.baseId || card.id || '').split('_')[0].toUpperCase();
}

export function getCardBlockInfo(card, reg) {
  if (!card || card.category === 'DON!!') return null;
  const r = reg?.bannedSet ? reg : normalizeBanlist(reg);
  const base = cardBaseId(card);

  let printed = parseOptionalBlock(card.block);
  if (printed === 1 && /^OP05-/i.test(base)) printed = 2;
  if (card.isLeaked) {
    if (printed == null) return null;
  } else if (printed == null) {
    printed = inferBlockFromSetCode(base);
  }

  const isBlockX = printed === 'X' || r.blockXSet.has(base);
  if (isBlockX) {
    return {
      printedBlock: printed ?? 'X',
      effectiveBlock: 'X',
      label: 'Block X',
      shortLabel: 'BX',
      isBlockX: true,
      isUpgraded: printed != null && printed !== 'X',
      rotated: false,
      standardLegalBlock: true
    };
  }

  const overrideBlock = r.blockOverrides[base] ?? null;
  if (overrideBlock && (typeof printed !== 'number' || overrideBlock > printed)) {
    const rotated = overrideBlock < r.minStandardBlock;
    return {
      printedBlock: printed ?? 1,
      effectiveBlock: overrideBlock,
      label: printed ? `Block ${printed} → ${overrideBlock}` : `Block ${overrideBlock}`,
      shortLabel: printed ? `B${printed}→${overrideBlock}` : `B${overrideBlock}`,
      isBlockX: false,
      isUpgraded: true,
      rotated,
      standardLegalBlock: !rotated
    };
  }

  if (r.reprintSet.has(base)) {
    const eff = typeof printed === 'number' && printed >= r.minStandardBlock ? printed : r.minStandardBlock;
    return {
      printedBlock: printed,
      effectiveBlock: eff,
      label: printed && printed < r.minStandardBlock ? `Block ${printed} (Reprint)` : `Block ${eff}`,
      shortLabel: printed && printed < r.minStandardBlock ? `B${printed}★` : `B${eff}`,
      isBlockX: false,
      isUpgraded: Boolean(printed && printed < r.minStandardBlock),
      rotated: false,
      standardLegalBlock: true
    };
  }

  if (typeof printed === 'number') {
    const rotated = printed < r.minStandardBlock;
    return {
      printedBlock: printed,
      effectiveBlock: printed,
      label: `Block ${printed}`,
      shortLabel: `B${printed}`,
      isBlockX: false,
      isUpgraded: false,
      rotated,
      standardLegalBlock: !rotated
    };
  }

  return null;
}

export function getCardRestriction(card, reg) {
  if (!card || card.category === 'DON!!') return { status: 'legal', pairWith: [] };
  const r = reg?.bannedSet ? reg : normalizeBanlist(reg);
  const base = cardBaseId(card);
  if (!base) return { status: 'legal', pairWith: [] };
  if (r.bannedSet.has(base)) return { status: 'banned', pairWith: [] };
  if (r.restrictedSet.has(base)) return { status: 'restricted', pairWith: [] };
  const pairs = r.pairMap.get(base);
  if (pairs?.length) return { status: 'pair', pairWith: pairs };
  return { status: 'legal', pairWith: [] };
}

export function evaluateDeckRegulation(deck, index, reg) {
  const r = reg?.bannedSet ? reg : normalizeBanlist(reg);
  const leader = deck?.leader ? index?.byId?.get(deck.leader) ?? null : null;
  const entries = Object.entries(deck?.cards || {})
    .filter(([, q]) => q > 0)
    .map(([id, qty]) => ({ id, qty, card: index?.byId?.get(id) ?? null }));

  const presentBaseIds = new Set();
  const baseInfo = new Map(); // baseId -> { baseId, name, card, qty, isLeader }
  const cardFlags = new Map(); // cardId -> 'banned' | 'restricted' | 'pair' | 'rotated'

  const recordCard = (card, qty, isLeader) => {
    if (!card) return;
    const base = cardBaseId(card);
    if (!base) return;
    presentBaseIds.add(base);
    const prev = baseInfo.get(base);
    if (prev) {
      prev.qty += qty;
      if (isLeader) prev.isLeader = true;
    } else {
      baseInfo.set(base, { baseId: base, name: card.name || base, card, qty, isLeader });
    }
  };

  if (leader) recordCard(leader, 1, true);
  for (const e of entries) recordCard(e.card, e.qty, false);

  const bannedCards = [];
  const restrictedViolations = [];
  const rotatedCards = [];
  const bannedBaseSet = new Set();
  const restrictedBaseSet = new Set();
  const pairBaseSet = new Set();
  const rotatedBaseSet = new Set();

  for (const info of baseInfo.values()) {
    const restr = getCardRestriction(info.card, r);
    const blockInfo = getCardBlockInfo(info.card, r);
    if (restr.status === 'banned') {
      bannedBaseSet.add(info.baseId);
      bannedCards.push({ baseId: info.baseId, name: info.name, isLeader: info.isLeader });
    } else if (restr.status === 'restricted' && info.qty > 1) {
      restrictedBaseSet.add(info.baseId);
      restrictedViolations.push({ baseId: info.baseId, name: info.name, qty: info.qty });
    }
    if (blockInfo?.rotated && restr.status !== 'banned') {
      rotatedBaseSet.add(info.baseId);
      rotatedCards.push({
        baseId: info.baseId,
        name: info.name,
        block: blockInfo.effectiveBlock,
        isLeader: info.isLeader
      });
    }
  }

  const bannedPairs = [];
  for (const [a, b] of r.bannedPairs) {
    if (presentBaseIds.has(a) && presentBaseIds.has(b)) {
      pairBaseSet.add(a);
      pairBaseSet.add(b);
      const infoA = baseInfo.get(a);
      const infoB = baseInfo.get(b);
      bannedPairs.push({
        a: { baseId: a, name: infoA?.name || a },
        b: { baseId: b, name: infoB?.name || b }
      });
    }
  }

  // Assign highest-severity flag per concrete card ID in the deck (including leader).
  const flagCard = (id, card) => {
    if (!id || !card) return;
    const base = cardBaseId(card);
    if (bannedBaseSet.has(base)) cardFlags.set(id, 'banned');
    else if (pairBaseSet.has(base)) cardFlags.set(id, 'pair');
    else if (restrictedBaseSet.has(base)) cardFlags.set(id, 'restricted');
    else if (rotatedBaseSet.has(base)) cardFlags.set(id, 'rotated');
  };
  if (leader) flagCard(leader.id, leader);
  for (const e of entries) flagCard(e.id, e.card);

  const hasBanConflict = bannedCards.length > 0 || restrictedViolations.length > 0 || bannedPairs.length > 0;
  const hasRotated = rotatedCards.length > 0;

  const issues = [];
  for (const c of bannedCards) {
    issues.push(`Banned: ${c.baseId} ${c.name} cannot be included in any deck.`);
  }
  for (const c of restrictedViolations) {
    issues.push(`Restricted: ${c.baseId} ${c.name} is limited to 1 copy (${c.qty} in deck).`);
  }
  for (const p of bannedPairs) {
    issues.push(`Banned Pair: ${p.a.baseId} ${p.a.name} + ${p.b.baseId} ${p.b.name} cannot be in the same deck.`);
  }

  const formatStatus = hasBanConflict ? 'illegal' : hasRotated ? 'extra_only' : 'standard';

  return {
    formatStatus, // 'standard' | 'extra_only' | 'illegal'
    standardLegal: !hasBanConflict && !hasRotated,
    extraLegal: !hasBanConflict,
    bannedCards,
    restrictedViolations,
    bannedPairs,
    rotatedCards,
    cardFlags,
    issues
  };
}

export function getDeckLegalBadge(stats, regulation) {
  const reg = regulation ?? stats?.regulation ?? null;
  if (reg) {
    const hasBanned = reg.bannedCards.length > 0;
    const hasPairs = reg.bannedPairs.length > 0;
    const hasRestr = reg.restrictedViolations.length > 0;
    if (hasBanned && hasPairs) {
      return { label: 'Banned + Pair Ban', shortLabel: 'Banned / Pair', tone: 'red', kind: 'banned' };
    }
    if (hasBanned) {
      return { label: 'Contains Banned Card', shortLabel: 'Banned Card', tone: 'red', kind: 'banned' };
    }
    if (hasPairs) {
      return { label: 'Banned Pair Conflict', shortLabel: 'Banned Pair', tone: 'orange', kind: 'pair' };
    }
    if (hasRestr) {
      return { label: 'Restricted Limit Exceeded', shortLabel: 'Limit 1 Exceeded', tone: 'red', kind: 'restricted' };
    }
  }
  if (!stats?.valid) {
    const incomplete = (stats?.total ?? 0) < 50 && (stats?.issues?.length ?? 0) === 1;
    return {
      label: incomplete ? 'Incomplete Deck' : 'Not Legal',
      shortLabel: incomplete ? 'Incomplete' : 'Not Legal',
      tone: 'zinc',
      kind: 'incomplete'
    };
  }
  if (reg?.formatStatus === 'extra_only') {
    return { label: 'Extra Format Only', shortLabel: 'Extra Only', tone: 'amber', kind: 'extra_only' };
  }
  return { label: 'Standard Legal', shortLabel: 'Standard Legal', tone: 'emerald', kind: 'standard' };
}

