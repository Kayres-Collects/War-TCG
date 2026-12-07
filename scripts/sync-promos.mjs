// Imports missing English promo cards (missing P-### cards + Dash Pack, Pirates Party, and Welcome Pack printings)
// from TCGCSV Group 17675 (One Piece Promotion Cards) and merges them idempotently into public/data/cards.json.
import fs from 'node:fs/promises';
import path from 'node:path';

const CATEGORY_ID = 68;
const PROMO_GROUP_ID = 17675;
const PROMO_PACK_ID = '569901'; // Official "Promotion card" pack in packs.json
const USER_AGENT = 'War-TCG/1.0.0 (https://github.com/Kayres-Collects/War-TCG)';
const CARDS_FILE = path.resolve('public/data/cards.json');
const CARD_NUM_RE = /^([A-Z]{1,4}\d{0,2}-\d{3})$/i;
const TARGET_PROMO_RE = /dash\s*pack|pirate.?s?\s*party|welcome\s*pack/i;
const VALID_COLORS = new Set(['Red', 'Green', 'Blue', 'Purple', 'Black', 'Yellow']);

function getExt(product, key) {
  return product.extendedData?.find((e) => e.name === key)?.value ?? '';
}

function stripHtml(raw) {
  return String(raw || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+\n/g, '\n')
    .trim();
}

function parseIntOrNull(raw) {
  const s = String(raw ?? '').trim();
  if (!s || s === '-') return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function extractPromoTag(name) {
  const matches = [...String(name || '').matchAll(/\(([^)]+)\)/g)].map((m) => m[1].trim());
  const picked = matches.find((t) => !/^\d+$/.test(t) && !/^alternate art|parallel|reprint$/i.test(t));
  return picked || '';
}

function cleanCardName(rawName, baseId) {
  let s = String(rawName || '').trim();
  // Strip trailing " - P-038 (...)" or " (Event Pack ...)" or " [Winner]"
  s = s.replace(/\s*\[[^\]]+\]\s*/g, ' ');
  s = s.replace(/\s*\([^)]+\)\s*/g, ' ');
  if (baseId) {
    s = s.replace(new RegExp(`\\s*-\\s*${baseId.replace(/[-]/g, '\\-')}\\b`, 'i'), '');
  }
  return s.replace(/\s+/g, ' ').trim();
}

function parseTcgDescription(rawDesc) {
  const clean = stripHtml(rawDesc);
  const triggerIdx = clean.search(/\[Trigger\]/i);
  if (triggerIdx >= 0) {
    return {
      effect: clean.slice(0, triggerIdx).trim(),
      trigger: clean.slice(triggerIdx).trim()
    };
  }
  return { effect: clean, trigger: '' };
}

function normalizeCategory(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'leader') return 'Leader';
  if (s === 'event') return 'Event';
  if (s === 'stage') return 'Stage';
  return 'Character';
}

function parseColors(raw) {
  return String(raw || '')
    .split(/[;/,\s]+/)
    .map((c) => c.trim())
    .map((c) => (c ? c[0].toUpperCase() + c.slice(1).toLowerCase() : ''))
    .filter((c) => VALID_COLORS.has(c));
}

function parseList(raw) {
  return String(raw || '')
    .split(/[;/]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function fetchMissingPromos(existingCards) {
  const res = await fetch(`https://tcgcsv.com/tcgplayer/${CATEGORY_ID}/${PROMO_GROUP_ID}/products`, {
    headers: { 'User-Agent': USER_AGENT }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching TCGCSV promo group ${PROMO_GROUP_ID}`);
  const { results = [] } = await res.json();

  const baseByNumber = new Map();
  const existingProductIds = new Set();
  for (const c of existingCards) {
    if (c.promoSource === 'tcgcsv-promo') continue;
    if (c.productId) existingProductIds.add(c.productId);
    const num = (c.baseId || '').toUpperCase();
    if (!num || num === 'DON!!') continue;
    const prev = baseByNumber.get(num);
    if (!prev || (!c.isAlt && prev.isAlt)) {
      baseByNumber.set(num, c);
    }
  }

  const singles = results
    .filter((p) => p?.productId && p?.name)
    .map((p) => {
      const rawNum = getExt(p, 'Number').trim().toUpperCase();
      const num = CARD_NUM_RE.test(rawNum) ? rawNum : '';
      return { product: p, num };
    })
    .filter((x) => Boolean(x.num) && !existingProductIds.has(x.product.productId))
    .sort((a, b) => a.product.productId - b.product.productId);

  const added = [];
  const placedMissingBase = new Set();

  for (const { product: p, num } of singles) {
    const existingBase = baseByNumber.get(num);
    const isTargetedSeries = TARGET_PROMO_RE.test(p.name);

    // Case 1: Card number completely missing from punk-records (e.g. P-038, P-064, P-160).
    if (!existingBase) {
      const isFirst = !placedMissingBase.has(num);
      placedMissingBase.add(num);
      const id = isFirst ? num : `${num}_tcg${p.productId}`;
      const promoTag = extractPromoTag(p.name);
      const subtypes = parseList(getExt(p, 'Subtypes'));
      const types =
        promoTag && !subtypes.some((t) => t.toLowerCase() === promoTag.toLowerCase())
          ? [...subtypes, promoTag]
          : subtypes;
      const { effect, trigger } = parseTcgDescription(getExt(p, 'Description'));
      const rawRarity = getExt(p, 'Rarity').trim().toUpperCase();

      added.push({
        uid: `${id}__${PROMO_PACK_ID}`,
        id,
        baseId: num,
        isAlt: !isFirst,
        packId: PROMO_PACK_ID,
        name: cleanCardName(p.name, num) || p.name,
        rarity: rawRarity === 'PR' || !rawRarity ? 'P' : rawRarity,
        category: normalizeCategory(getExt(p, 'CardType')),
        colors: parseColors(getExt(p, 'Color')),
        cost: parseIntOrNull(getExt(p, 'Cost')),
        power: parseIntOrNull(getExt(p, 'Power')),
        counter: parseIntOrNull(getExt(p, 'Counterplus')),
        attributes: parseList(getExt(p, 'Attribute')),
        types,
        effect,
        trigger,
        img: `https://tcgplayer-cdn.tcgplayer.com/product/${p.productId}_400w.jpg`,
        productId: p.productId,
        promoSource: 'tcgcsv-promo'
      });
      continue;
    }

    // Case 2: Targeted store/event promo printing (Dash Pack / Pirates Party / Welcome Pack) of an existing non-P card.
    if (isTargetedSeries && !num.startsWith('P-')) {
      const id = `${num}_tcg${p.productId}`;
      const promoTag = extractPromoTag(p.name);
      const baseTypes = Array.isArray(existingBase.types) ? existingBase.types : [];
      const types =
        promoTag && !baseTypes.some((t) => t.toLowerCase() === promoTag.toLowerCase())
          ? [...baseTypes, promoTag]
          : [...baseTypes];

      added.push({
        uid: `${id}__${PROMO_PACK_ID}`,
        id,
        baseId: existingBase.baseId,
        isAlt: true,
        packId: PROMO_PACK_ID,
        name: existingBase.name,
        rarity: existingBase.rarity || 'P',
        category: existingBase.category || 'Character',
        colors: [...(existingBase.colors || [])],
        cost: existingBase.cost ?? null,
        power: existingBase.power ?? null,
        counter: existingBase.counter ?? null,
        attributes: [...(existingBase.attributes || [])],
        types,
        effect: existingBase.effect || '',
        trigger: existingBase.trigger || '',
        img: `https://tcgplayer-cdn.tcgplayer.com/product/${p.productId}_400w.jpg`,
        productId: p.productId,
        promoSource: 'tcgcsv-promo'
      });
    }
  }

  return added;
}

async function run() {
  const existing = JSON.parse(await fs.readFile(CARDS_FILE, 'utf8'));
  const kept = existing.filter((c) => c.promoSource !== 'tcgcsv-promo');
  const promos = await fetchMissingPromos(kept);

  // Place new promo cards before DON!! cards so standard/promo cards stay grouped cleanly.
  const nonDon = kept.filter((c) => c.category !== 'DON!!');
  const don = kept.filter((c) => c.category === 'DON!!');
  const merged = [...nonDon, ...promos, ...don];

  await fs.writeFile(CARDS_FILE, JSON.stringify(merged));
  const newBases = promos.filter((c) => !c.isAlt).length;
  const newAlts = promos.filter((c) => c.isAlt).length;
  console.log(
    `Synced ${promos.length} TCGCSV promo cards (${newBases} missing P-### base cards + ${newAlts} Dash/Pirates Party/Welcome Pack variants). Total cards: ${merged.length}`
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
