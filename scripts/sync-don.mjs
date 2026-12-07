// Fetches all English One Piece TCG DON!! cards from TCGCSV (with exact TCGplayer productId & art)
// and merges them into public/data/cards.json with category: 'DON!!'.
import fs from 'node:fs/promises';
import path from 'node:path';

const CATEGORY_ID = 68;
const BASE_URL = `https://tcgcsv.com/tcgplayer/${CATEGORY_ID}`;
const USER_AGENT = 'War-TCG/1.0.0 (https://github.com/Kayres-Collects/War-TCG)';
const CARDS_FILE = path.resolve('public/data/cards.json');
const PACKS_FILE = path.resolve('public/data/packs.json');
const CONCURRENCY = 6;
const RETRIES = 3;

const SEALED_SKIP_RE = /\b(sleeve|deck box|playmat|pack|booster|case|display|bundle|tin|binder|set of \d+|card set|box set)\b/i;

async function fetchJson(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.json();
    } catch (err) {
      if (attempt >= RETRIES) throw err;
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
}

function normalizeSetCode(raw) {
  if (!raw) return '';
  const m = String(raw).toUpperCase().match(/\b(OP|ST|EB|PRB|SD)-?(\d{2})\b/);
  return m ? `${m[1]}${m[2]}` : '';
}

function getExt(product, key) {
  return product.extendedData?.find((e) => e.name === key)?.value ?? '';
}

// Group sibling finishes (Regular / Foil / Gold / Special Foil) of the same DON!! artwork together.
function buildDonGroup(name, setCode) {
  const core = String(name || '')
    .toLowerCase()
    .replace(/\((gold|silver|foil|special foil|textured foil|parallel|alternate art|alt art|aa|full art|pirate foil|jolly roger foil)\)/gi, '')
    .replace(/^don!!\s*card\s*/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const prefix = (setCode || 'promo').toLowerCase();
  return `${prefix}:${core || 'standard'}`;
}

function buildPackLookup(packs) {
  const bySetCode = new Map();
  let promoPackId = '569901';
  for (const p of packs) {
    if (p.id === '569901' || /promotion/i.test(p.title || '')) promoPackId = p.id;
    const code = normalizeSetCode(p.label) || normalizeSetCode(p.title);
    if (code && !bySetCode.has(code)) bySetCode.set(code, p.id);
  }
  return { bySetCode, promoPackId };
}

export async function fetchDonCards(packs) {
  const { bySetCode, promoPackId } = buildPackLookup(packs);

  console.log('Fetching TCGCSV groups for DON!! cards...');
  const { results: groups = [] } = await fetchJson(`${BASE_URL}/groups`);
  const found = [];
  const seenProd = new Set();
  let next = 0;
  let fetched = 0;

  async function worker() {
    while (next < groups.length) {
      const g = groups[next++];
      try {
        const { results = [] } = await fetchJson(`${BASE_URL}/${g.groupId}/products`);
        const setCode = normalizeSetCode(g.abbreviation) || normalizeSetCode(g.name);
        const packId = (setCode && bySetCode.get(setCode)) || promoPackId;

        for (const p of results) {
          if (!p?.productId || seenProd.has(p.productId)) continue;
          const cardType = getExt(p, 'CardType').trim();
          const rarity = getExt(p, 'Rarity').trim();
          const name = String(p.name || '').trim();
          const isDon = /^don!!$/i.test(cardType) || /^don!!$/i.test(rarity) || /^don!!\s*card/i.test(name);
          if (!isDon) continue;
          if (SEALED_SKIP_RE.test(name)) continue;

          seenProd.add(p.productId);
          const id = `DON-${p.productId}`;
          const effect = getExt(p, 'Description').trim() || 'Your Turn +1000';
          const img = `https://tcgplayer-cdn.tcgplayer.com/product/${p.productId}_400w.jpg`;

          found.push({
            uid: `${id}__${packId}`,
            id,
            baseId: 'DON!!',
            isAlt: false,
            packId,
            name,
            rarity: 'DON!!',
            category: 'DON!!',
            colors: [],
            cost: null,
            power: null,
            counter: null,
            attributes: [],
            types: setCode ? [setCode] : ['Promo'],
            effect,
            trigger: '',
            img,
            productId: p.productId,
            donGroup: buildDonGroup(name, setCode)
          });
        }
      } catch (err) {
        console.warn(`\nSkipping group ${g.groupId} (${g.name}): ${err.message}`);
      }
      fetched++;
      process.stdout.write(`\rScanned ${fetched}/${groups.length} groups (${found.length} DON!! found)`);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log(`\nFound ${found.length} English DON!! cards.`);

  found.sort(
    (a, b) =>
      (a.types[0] || '').localeCompare(b.types[0] || '', undefined, { numeric: true }) ||
      a.name.localeCompare(b.name, undefined, { numeric: true }) ||
      a.productId - b.productId
  );

  return found;
}

async function run() {
  const [cards, packs] = await Promise.all([
    fs.readFile(CARDS_FILE, 'utf8').then(JSON.parse),
    fs.readFile(PACKS_FILE, 'utf8').then(JSON.parse)
  ]);

  const nonDon = cards.filter((c) => c.category !== 'DON!!');
  const donCards = await fetchDonCards(packs);
  const merged = [...nonDon, ...donCards];

  await fs.writeFile(CARDS_FILE, JSON.stringify(merged));
  const bytes = Buffer.byteLength(JSON.stringify(merged));
  console.log(
    `Saved ${merged.length} total cards (${nonDon.length} standard + ${donCards.length} DON!!, ${(bytes / 1024 / 1024).toFixed(2)} MB) to public/data/cards.json`
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
