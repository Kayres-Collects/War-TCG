#!/usr/bin/env node
// Fetches Bandai's official English Banned/Restricted & Block Number Update pages
// and writes a structured public/data/banlist.json for Deck Builder, Deck View, and Card Details.
import fs from 'node:fs/promises';
import path from 'node:path';

const RESTRICTION_URL = 'https://en.onepiece-cardgame.com/rules/restriction/';
const BLOCK_UPDATES_URL = 'https://en.onepiece-cardgame.com/rules/blockicon-card/';
const OUT_FILE = path.resolve('public/data/banlist.json');

const CARD_ID_RE = /\b((?:OP|EB|ST|PRB)\d{2}-\d{3}|P-\d{3})\b/g;

function htmlToLines(html) {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n');
  return cleaned
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

function extractIds(lines) {
  const out = [];
  const seen = new Set();
  for (const line of lines) {
    for (const m of line.matchAll(CARD_ID_RE)) {
      const id = m[1].toUpperCase();
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  return out;
}

function parseRestrictions(html) {
  const lines = htmlToLines(html);
  const activeStart = lines.findIndex((l) => /^Cards with Active Restrictions$/i.test(l));
  const slice = activeStart >= 0 ? lines.slice(activeStart) : lines;

  const bannedIdx = slice.findIndex((l) => /^Banned Cards$/i.test(l));
  const restrictedIdx = slice.findIndex((l, i) => i > bannedIdx && /^Restricted Cards$/i.test(l));
  const pairIdx = slice.findIndex((l, i) => i > Math.max(bannedIdx, restrictedIdx) && /^Banned Pair Cards$/i.test(l));
  const endIdx = slice.findIndex(
    (l, i) =>
      i > Math.max(bannedIdx, restrictedIdx, pairIdx) &&
      (/^(?:Banned\/Restricted Cards effective|History of Banned|VIEW ALL NEWS)/i.test(l))
  );

  const stop = endIdx > 0 ? endIdx : slice.length;
  const bannedLines =
    bannedIdx >= 0 ? slice.slice(bannedIdx + 1, restrictedIdx > bannedIdx ? restrictedIdx : pairIdx > bannedIdx ? pairIdx : stop) : [];
  const restrictedLines =
    restrictedIdx >= 0 ? slice.slice(restrictedIdx + 1, pairIdx > restrictedIdx ? pairIdx : stop) : [];
  const pairLines = pairIdx >= 0 ? slice.slice(pairIdx + 1, stop) : [];

  const banned = extractIds(bannedLines);
  const restricted = extractIds(restrictedLines);

  // Pair section lists alternating Card A, Card B bullets in order.
  const pairTokens = [];
  for (const line of pairLines) {
    for (const m of line.matchAll(CARD_ID_RE)) {
      pairTokens.push(m[1].toUpperCase());
    }
  }
  const bannedPairs = [];
  const pairSeen = new Set();
  for (let i = 0; i + 1 < pairTokens.length; i += 2) {
    const a = pairTokens[i];
    const b = pairTokens[i + 1];
    if (!a || !b || a === b) continue;
    const key = [a, b].sort().join('|');
    if (pairSeen.has(key)) continue;
    pairSeen.add(key);
    bannedPairs.push([a, b]);
  }

  // Extract latest update date from top of page (e.g. "November 27, 2026")
  const dateLine = lines.find((l) => /^(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}$/.test(l)) || '';

  return { restrictionUpdated: dateLine, banned, restricted, bannedPairs };
}

const CIRCLED_TO_NUM = { '①': 1, '②': 2, '③': 3, '④': 4, '⑤': 5, '⑥': 6, '⑦': 7, '⑧': 8, '⑨': 9 };

function parseBlockNum(heading) {
  for (const [sym, n] of Object.entries(CIRCLED_TO_NUM)) {
    if (heading.includes(sym)) return n;
  }
  const m = heading.match(/Block Number\s*(\d+)/i);
  return m ? Number(m[1]) : null;
}

function parseBlockExceptions(html) {
  const lines = htmlToLines(html);
  const dateLine = lines.find((l) => /^(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}$/.test(l)) || '';

  const blockX = [];
  const blockXSeen = new Set();
  const blockOverrides = {}; // baseId -> upgraded numeric block (e.g. 4)
  const updatedBlockReprints = [];
  const reprintSeen = new Set();

  let mode = null; // 'blockX' | 'override' | 'reprint' | null
  let overrideBlock = null;

  for (const line of lines) {
    if (/^Cards Generally Permitted in Standard Regulation$/i.test(line)) {
      mode = 'blockX';
      overrideBlock = null;
      continue;
    }
    if (/^Cards Eligible for Use Under Block Number/i.test(line)) {
      mode = 'override';
      overrideBlock = parseBlockNum(line) || 4;
      continue;
    }
    if (/^Updated Block Number and cards that have been reprinted$/i.test(line)) {
      mode = 'reprint';
      overrideBlock = null;
      continue;
    }
    if (/^(?:RELATED PAGE|VIEW ALL NEWS|Introduction of the Block Number System$)/i.test(line)) {
      if (mode) mode = null;
      continue;
    }

    if (!mode) continue;
    for (const m of line.matchAll(CARD_ID_RE)) {
      const id = m[1].toUpperCase();
      if (mode === 'blockX' && !blockXSeen.has(id)) {
        blockXSeen.add(id);
        blockX.push(id);
      } else if (mode === 'override' && overrideBlock) {
        blockOverrides[id] = Math.max(blockOverrides[id] || 0, overrideBlock);
      } else if (mode === 'reprint' && !reprintSeen.has(id)) {
        reprintSeen.add(id);
        updatedBlockReprints.push(id);
      }
    }
  }

  return { blockUpdated: dateLine, blockX, blockOverrides, updatedBlockReprints };
}

// Bandai rotates 1 block out of Standard Regulation every April 1 starting April 1, 2026 (Block 1 -> Block 2+).
function computeMinStandardBlock(now = new Date()) {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth(); // 0-indexed (3 = April)
  const rotationYear = m >= 3 ? y : y - 1;
  if (rotationYear < 2026) return 1;
  return 2 + (rotationYear - 2026);
}

async function run() {
  console.log('Fetching official Bandai restriction & block rotation lists...');
  const [res1, res2] = await Promise.all([
    fetch(RESTRICTION_URL, { headers: { 'User-Agent': 'war-tcg-sync' } }),
    fetch(BLOCK_UPDATES_URL, { headers: { 'User-Agent': 'war-tcg-sync' } })
  ]);
  if (!res1.ok) throw new Error(`Restriction page HTTP ${res1.status}`);
  if (!res2.ok) throw new Error(`Block updates page HTTP ${res2.status}`);

  const [html1, html2] = await Promise.all([res1.text(), res2.text()]);
  const restr = parseRestrictions(html1);
  const blocks = parseBlockExceptions(html2);

  if (restr.banned.length === 0 && restr.bannedPairs.length === 0) {
    throw new Error('Parsed 0 banned cards and 0 banned pairs — Bandai page layout may have changed.');
  }
  if (blocks.blockX.length === 0) {
    throw new Error('Parsed 0 Block X exceptions — Bandai blockicon-card layout may have changed.');
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    minStandardBlock: computeMinStandardBlock(),
    restrictionUpdated: restr.restrictionUpdated,
    blockUpdated: blocks.blockUpdated,
    banned: restr.banned,
    restricted: restr.restricted,
    bannedPairs: restr.bannedPairs,
    blockX: blocks.blockX,
    blockOverrides: blocks.blockOverrides,
    updatedBlockReprints: blocks.updatedBlockReprints
  };

  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.writeFile(OUT_FILE, JSON.stringify(payload, null, 2) + '\n', 'utf8');

  console.log(
    `Saved public/data/banlist.json: minStandardBlock=${payload.minStandardBlock}, ` +
      `${payload.banned.length} banned, ${payload.restricted.length} restricted, ${payload.bannedPairs.length} banned pairs, ` +
      `${payload.blockX.length} Block X, ${Object.keys(payload.blockOverrides).length} Block ④ overrides, ` +
      `${payload.updatedBlockReprints.length} updated-block reprints.`
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
