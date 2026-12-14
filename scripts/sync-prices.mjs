// Fetches daily One Piece TCG prices from TCGCSV (a free nightly mirror of TCGplayer)
// and writes a compact public/data/prices.json keyed by card id from public/data/cards.json.
import fs from 'node:fs/promises';
import path from 'node:path';

const CATEGORY_ID = 68; // One Piece Card Game on TCGplayer / TCGCSV
const BASE_URL = `https://tcgcsv.com/tcgplayer/${CATEGORY_ID}`;
const USER_AGENT = 'War-TCG/1.0.0 (https://github.com/Kayres-Collects/War-TCG)';
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'war-tcg';
const OVERRIDES_URL = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/config/priceOverrides`;
const CUSTOM_CARDS_URL = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/config/customCards`;
const CARDS_FILE = path.resolve('public/data/cards.json');
const PACKS_FILE = path.resolve('public/data/packs.json');
const OUT_FILE = path.resolve('public/data/prices.json');
const CONCURRENCY = 6;
const RETRIES = 3;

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

// Load admin-pinned cardId → TCGplayer productId overrides from public Firestore config/priceOverrides.
async function fetchPriceOverrides() {
  const overrides = new Map();
  try {
    const res = await fetch(OVERRIDES_URL, { headers: { 'User-Agent': USER_AGENT } });
    if (res.status === 404) {
      console.log('No admin price overrides configured yet.');
      return overrides;
    }
    if (!res.ok) {
      console.warn(`Could not read Firestore priceOverrides (HTTP ${res.status}); continuing with auto-matching.`);
      return overrides;
    }
    const doc = await res.json();
    const mapFields = doc?.fields?.overrides?.mapValue?.fields || {};
    for (const [cardId, val] of Object.entries(mapFields)) {
      const f = val?.mapValue?.fields;
      const rawPid =
        f?.productId?.integerValue ??
        f?.productId?.doubleValue ??
        f?.productId?.stringValue ??
        val?.integerValue ??
        val?.doubleValue ??
        val?.stringValue;
      const pid = Number(rawPid);
      if (Number.isSafeInteger(pid) && pid > 0) {
        overrides.set(cardId, pid);
      }
    }
    console.log(`Loaded ${overrides.size} admin TCGplayer product overrides from Firestore.`);
  } catch (err) {
    console.warn(`Skipping Firestore priceOverrides fetch: ${err.message}`);
  }
  return overrides;
}

// Load admin-added custom cards from public Firestore config/customCards so daily sync prices them too.
async function fetchCustomCards() {
  const custom = [];
  try {
    const res = await fetch(CUSTOM_CARDS_URL, { headers: { 'User-Agent': USER_AGENT } });
    if (res.status === 404) return custom;
    if (!res.ok) {
      console.warn(`Could not read Firestore customCards (HTTP ${res.status}); skipping custom card pricing.`);
      return custom;
    }
    const doc = await res.json();
    const mapFields = doc?.fields?.cards?.mapValue?.fields || {};
    for (const [cardId, val] of Object.entries(mapFields)) {
      const f = val?.mapValue?.fields;
      if (!f) continue;
      const id = f.id?.stringValue || cardId;
      const baseId = f.baseId?.stringValue || id.split('_')[0];
      const rawPid = f.productId?.integerValue ?? f.productId?.doubleValue ?? f.productId?.stringValue;
      const pid = Number(rawPid);
      custom.push({
        id,
        baseId,
        name: f.name?.stringValue || id,
        isAlt: Boolean(f.isAlt?.booleanValue),
        packId: 'custom',
        rarity: f.rarity?.stringValue || 'P',
        productId: Number.isSafeInteger(pid) && pid > 0 ? pid : null
      });
    }
    if (custom.length) console.log(`Loaded ${custom.length} admin custom cards from Firestore.`);
  } catch (err) {
    console.warn(`Skipping Firestore customCards fetch: ${err.message}`);
  }
  return custom;
}

// Normalize set codes like "OP-01" / "ST-13" / "OP14-EB04" / "PRB-01" → "OP01" / "ST13" / "OP14" / "PRB01".
function normalizeSetCode(raw) {
  if (!raw) return '';
  const m = raw.toUpperCase().match(/\b(OP|ST|EB|PRB|SD)-?(\d{2})\b/);
  return m ? `${m[1]}${m[2]}` : '';
}

function classifyGroup(group) {
  const abbr = (group.abbreviation || '').toUpperCase();
  const name = group.name || '';
  const setCode = normalizeSetCode(abbr) || normalizeSetCode(name);
  const isEventVariant = /release event|pre-?release|tournament|championship|promo|anniversary|revision/i.test(name) || /\bRE\b/.test(abbr);
  return { groupId: group.groupId, name, abbr, setCode, isEventVariant };
}

function getExt(product, key) {
  return product.extendedData?.find((e) => e.name === key)?.value ?? '';
}

const CARD_NUM_RE = /\b([A-Z]{1,4}\d{0,2}-\d{3})\b/i;

function extractCardNumber(product) {
  const num = getExt(product, 'Number').trim().toUpperCase();
  if (CARD_NUM_RE.test(num)) return num.match(CARD_NUM_RE)[1].toUpperCase();
  const fromName = (product.name || '').match(CARD_NUM_RE);
  return fromName ? fromName[1].toUpperCase() : '';
}

function classifyProduct(product, groupInfo, priceRows) {
  const name = product.name || '';
  const rarity = getExt(product, 'Rarity').trim().toUpperCase();

  // Extract Normal and Foil price rows (preferring rows that actually have a market or low price).
  const usable = (priceRows || []).filter((p) => p.marketPrice != null || p.lowPrice != null);
  const normal = usable.find((p) => /normal/i.test(p.subTypeName)) ?? usable[0] ?? null;
  const foil = usable.find((p) => /foil|holo/i.test(p.subTypeName)) ?? null;
  const primary = normal ?? foil;

  const isManga = /\bmanga\b|super alternate art/i.test(name);
  const isSp = rarity === 'SP' || /\(\s*SP\s*\)|\bSP\b/i.test(name);
  const isTr = rarity === 'TR' || /treasure rare|\(\s*TR\s*\)/i.test(name);
  const isWanted = /wanted poster/i.test(name);
  const isBoxTopper = /box topper/i.test(name);
  const isPreRelease =
    groupInfo.isEventVariant ||
    /pre-?release|release event|winner|finalist|top \d+|championship|treasure cup|store tournament|regional|judge|serialized|participation/i.test(name);
  const isParallel =
    isManga ||
    isSp ||
    isTr ||
    isWanted ||
    isBoxTopper ||
    /\(parallel\)|\(alternate art\)|\(alt art\)|\(aa\)|\(gold\)|\(silver\)|\(anniversary\)|\(full art\)|\(jolly roger foil\)|\(pirate foil\)|\(textured foil\)/i.test(name);
  const isRegular = !isParallel && !isPreRelease;

  return {
    productId: product.productId,
    name,
    rarity,
    number: extractCardNumber(product),
    group: groupInfo,
    isRegular,
    isParallel,
    isManga,
    isSp,
    isTr,
    isWanted,
    isBoxTopper,
    isPreRelease,
    market: primary?.marketPrice ?? null,
    low: primary?.lowPrice ?? null,
    foilMarket: foil && foil !== primary ? foil.marketPrice ?? null : null,
    foilLow: foil && foil !== primary ? foil.lowPrice ?? null : null
  };
}

function roundPrice(v) {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
}

function packEntry(prod, keepIdIfUnpriced = false) {
  if (!prod) return null;
  const m = roundPrice(prod.market);
  const l = roundPrice(prod.low);
  if (m === null && l === null) return keepIdIfUnpriced ? { id: prod.productId } : null;
  const out = { id: prod.productId };
  if (m !== null) out.m = m;
  if (l !== null) out.l = l;
  const fm = roundPrice(prod.foilMarket);
  const fl = roundPrice(prod.foilLow);
  if (fm !== null && fm !== m) out.f = fm;
  if (fl !== null && fl !== l) out.fl = fl;
  return out;
}

// Order alt-art products in a booster set to mirror Bandai's _p1, _p2, ... convention:
// Standard Alternate Art / Parallel first, Wanted / Special next, Manga / Super Alt last.
function altOrder(p) {
  if (p.isManga) return 4;
  if (p.isWanted) return 3;
  if (p.isSp || p.isTr) return 2;
  if (p.isBoxTopper) return 1;
  return 0;
}

function pickBestCandidate(card, packSetCode, isPromoPack, candidates, packAltIndex) {
  const priced = candidates.filter((c) => c.market !== null || c.low !== null);
  const pool = priced.length ? priced : candidates;
  if (!pool.length) return null;

  const sameSet = packSetCode
    ? pool.filter((c) => c.group.setCode === packSetCode && !c.group.isEventVariant)
    : [];
  const sameSetAny = packSetCode ? pool.filter((c) => c.group.setCode === packSetCode) : [];
  const promoPool = pool.filter((c) => c.isPreRelease || !c.group.setCode);

  if (!card.isAlt) {
    // 1) Regular printing in the card's home set
    const regHome = sameSet.find((c) => c.isRegular);
    if (regHome) return regHome;
    // 2) For promo/other packs, prefer non-parallel promo product
    if (isPromoPack) {
      const regPromo = promoPool.find((c) => !c.isParallel) ?? promoPool[0];
      if (regPromo) return regPromo;
    }
    // 3) Regular printing in any set (lowest market price if multiple)
    const regAny = pool.filter((c) => c.isRegular).sort((a, b) => (a.market ?? 9e9) - (b.market ?? 9e9));
    if (regAny.length) return regAny[0];
    // 4) Non-parallel in same set or any set
    return sameSet.find((c) => !c.isParallel) ?? sameSetAny[0] ?? pool[0];
  }

  // ---- Alt / Special / Reprint printings ----
  const isReprintId = /_r\d+$/i.test(card.id);
  const scoped = sameSet.length ? sameSet : sameSetAny.length ? sameSetAny : isPromoPack && promoPool.length ? promoPool : pool;

  if (card.rarity === 'Special') {
    const sps = scoped.filter((c) => c.isSp || c.isWanted).sort((a, b) => (a.market ?? 0) - (b.market ?? 0));
    if (sps.length) return sps[Math.min(packAltIndex, sps.length - 1)];
  }
  if (card.rarity === 'TreasureRare') {
    const tr = scoped.find((c) => c.isTr) ?? pool.find((c) => c.isTr);
    if (tr) return tr;
  }

  if (isReprintId) {
    // PRB-01 / PRB-02 reprints: non-manga reprint/regular/foil versions in the reprint pack
    const reprints = scoped
      .filter((c) => !c.isManga && !c.isSp)
      .sort((a, b) => Number(a.isParallel) - Number(b.isParallel) || (a.market ?? 0) - (b.market ?? 0));
    if (reprints.length) return reprints[Math.min(packAltIndex, reprints.length - 1)];
  }

  if (isPromoPack) {
    const promos = (promoPool.length ? promoPool : pool).sort((a, b) => (a.market ?? 0) - (b.market ?? 0));
    return promos[Math.min(packAltIndex, promos.length - 1)];
  }

  const allAlts = scoped.filter((c) => c.isParallel);
  const nonSpecialAlts = allAlts.filter((c) => !c.isSp && !c.isWanted && !c.isTr);
  const alts = (nonSpecialAlts.length ? nonSpecialAlts : allAlts).sort(
    (a, b) => altOrder(a) - altOrder(b) || (a.market ?? 0) - (b.market ?? 0)
  );
  if (alts.length) return alts[Math.min(packAltIndex, alts.length - 1)];

  // Fallback: any product in the card's pack, else any parallel across sets
  if (sameSet.length) return sameSet[Math.min(packAltIndex, sameSet.length - 1)];
  const anyAlts = pool.filter((c) => c.isParallel).sort((a, b) => altOrder(a) - altOrder(b) || (a.market ?? 0) - (b.market ?? 0));
  return anyAlts[Math.min(packAltIndex, anyAlts.length - 1)] ?? pool[0];
}

async function run() {
  const [baseCards, packs, overrides, customCards] = await Promise.all([
    fs.readFile(CARDS_FILE, 'utf8').then(JSON.parse),
    fs.readFile(PACKS_FILE, 'utf8').then(JSON.parse),
    fetchPriceOverrides(),
    fetchCustomCards()
  ]);

  const seenCardIds = new Set(baseCards.map((c) => c.id));
  const cards = [...baseCards];
  for (const c of customCards) {
    if (!seenCardIds.has(c.id)) {
      cards.push(c);
      seenCardIds.add(c.id);
    }
  }

  const packMeta = new Map(
    packs.map((p) => [
      p.id,
      {
        label: p.label || '',
        setCode: normalizeSetCode(p.label) || normalizeSetCode(p.title),
        isPromo: p.id === '569901' || p.id === '569801' || /promo|other product/i.test(p.title || '')
      }
    ])
  );

  console.log('Fetching One Piece groups from TCGCSV...');
  const { results: rawGroups = [] } = await fetchJson(`${BASE_URL}/groups`);
  const groups = rawGroups.map(classifyGroup);
  console.log(`Found ${groups.length} TCGCSV groups. Downloading products & prices...`);

  const byNumber = new Map();
  const byProductId = new Map();
  let fetched = 0;
  let next = 0;

  async function worker() {
    while (next < groups.length) {
      const g = groups[next++];
      try {
        const [prodData, priceData] = await Promise.all([
          fetchJson(`${BASE_URL}/${g.groupId}/products`),
          fetchJson(`${BASE_URL}/${g.groupId}/prices`)
        ]);
        const priceByProd = new Map();
        for (const row of priceData.results || []) {
          const list = priceByProd.get(row.productId) ?? [];
          list.push(row);
          priceByProd.set(row.productId, list);
        }
        for (const prod of prodData.results || []) {
          const classified = classifyProduct(prod, g, priceByProd.get(prod.productId));
          byProductId.set(classified.productId, classified);
          if (!classified.number) continue;
          const list = byNumber.get(classified.number) ?? [];
          list.push(classified);
          byNumber.set(classified.number, list);
        }
      } catch (err) {
        console.warn(`\nSkipping group ${g.groupId} (${g.name}): ${err.message}`);
      }
      fetched++;
      process.stdout.write(`\rFetched ${fetched}/${groups.length} groups`);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log(`\nIndexed ${byProductId.size} products (${byNumber.size} unique card numbers) from TCGCSV.`);

  // Group alt cards per (packId, baseId) so multiple alts in the same set map in order (_p1, _p2, ...).
  const altBucketOrder = new Map();
  for (const c of cards) {
    if (!c.isAlt) continue;
    const key = `${c.packId}:${c.baseId}:${/_r\d+$/i.test(c.id) ? 'r' : 'p'}`;
    const list = altBucketOrder.get(key) ?? [];
    list.push(c.id);
    altBucketOrder.set(key, list);
  }
  for (const list of altBucketOrder.values()) {
    list.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }

  const prices = {};
  let matchedBase = 0;
  let totalBase = 0;
  let matchedAlt = 0;
  let totalAlt = 0;
  let matchedOverrides = 0;

  for (const card of cards) {
    if (prices[card.id]) continue;
    if (card.isAlt) totalAlt++;
    else totalBase++;

    const overridePid = overrides.get(card.id);
    const directPid = overridePid ?? (Number.isSafeInteger(card.productId) && card.productId > 0 ? card.productId : null);
    if (directPid) {
      const pinned = byProductId.get(directPid);
      const entry = pinned ? packEntry(pinned, true) : { id: directPid };
      if (!pinned && overridePid) {
        console.warn(`Override product #${directPid} for ${card.id} was not found in TCGCSV; keeping pinned link.`);
      }
      prices[card.id] = entry;
      if (overridePid) matchedOverrides++;
      if (card.isAlt) matchedAlt++;
      else matchedBase++;
      continue;
    }

    const candidates = byNumber.get(card.baseId.toUpperCase()) ?? [];
    const pm = packMeta.get(card.packId) ?? { setCode: '', isPromo: false };
    const bucketKey = `${card.packId}:${card.baseId}:${/_r\d+$/i.test(card.id) ? 'r' : 'p'}`;
    const altIdx = card.isAlt ? Math.max(0, (altBucketOrder.get(bucketKey) ?? []).indexOf(card.id)) : 0;

    const picked = pickBestCandidate(card, pm.setCode, pm.isPromo, candidates, altIdx);
    const entry = packEntry(picked);
    if (entry) {
      prices[card.id] = entry;
      if (card.isAlt) matchedAlt++;
      else matchedBase++;
    }
  }

  const utcDayKey = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
  };

  const readPreviousPrices = async () => {
    try {
      const raw = await fs.readFile(OUT_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      return {
        updatedAt: parsed?.updatedAt || null,
        prevUpdatedAt: parsed?.prevUpdatedAt || null,
        prices: parsed?.prices && typeof parsed.prices === 'object' ? parsed.prices : {}
      };
    } catch {
      return { updatedAt: null, prevUpdatedAt: null, prices: {} };
    }
  };

  const prevSnapshot = await readPreviousPrices();
  const nowIso = new Date().toISOString();
  const todayDay = utcDayKey(nowIso);
  const prevDay = utcDayKey(prevSnapshot.updatedAt);
  const sameDayRerun = Boolean(prevDay && prevDay === todayDay);

  let changedLowCount = 0;
  for (const [cardId, entry] of Object.entries(prices)) {
    const prevEntry = prevSnapshot.prices[cardId];
    if (!prevEntry) continue;
    const curLow = roundPrice(entry.l ?? entry.m);
    if (curLow === null) continue;
    // On a new calendar day, yesterday's low becomes `pl`.
    // On a same-day manual rerun, preserve yesterday's `pl` so day-over-day diffs aren't wiped out.
    const baselineLow = sameDayRerun
      ? roundPrice(prevEntry.pl)
      : roundPrice(prevEntry.l ?? prevEntry.m);
    if (baselineLow !== null && baselineLow !== curLow) {
      entry.pl = baselineLow;
      changedLowCount++;
    }
  }

  const output = {
    updatedAt: nowIso,
    prevUpdatedAt: sameDayRerun ? prevSnapshot.prevUpdatedAt : prevSnapshot.updatedAt,
    source: 'TCGplayer via TCGCSV',
    prices
  };

  await fs.writeFile(OUT_FILE, JSON.stringify(output));
  const stats = await fs.stat(OUT_FILE);
  const totalMatched = matchedBase + matchedAlt;
  console.log(
    `Matched ${totalMatched}/${totalBase + totalAlt} cards ` +
      `(base: ${matchedBase}/${totalBase}, alt/reprint: ${matchedAlt}/${totalAlt}, admin overrides: ${matchedOverrides}, low changes: ${changedLowCount}).`
  );
  console.log(`Saved ${(stats.size / 1024).toFixed(1)} KB to public/data/prices.json`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
