import fs from 'node:fs/promises';
import path from 'node:path';

const API_BASE = 'https://api.github.com/repos/buhbbl/punk-records/contents/english';
const RAW_BASE = 'https://raw.githubusercontent.com/buhbbl/punk-records/main/english';
const OUT_DIR = path.resolve('public/data');
const BATCH_SIZE = 8;

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'war-tcg-sync' }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

function toPackArray(raw) {
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.packs)) return raw.packs;
  if (raw && typeof raw === 'object') {
    return Object.entries(raw).map(([key, val]) =>
      typeof val === 'object' && val !== null ? { id: key, ...val } : { id: key }
    );
  }
  return [];
}

function toCardArray(raw) {
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.cards)) return raw.cards;
  if (raw && typeof raw === 'object') return Object.values(raw);
  return [];
}

async function findCardFiles() {
  const rootEntries = await fetchJson(API_BASE);
  const dirs = rootEntries.filter((e) => e.type === 'dir');

  // Check common card folders first (cards, json, data, etc.)
  const orderedDirs = [
    ...dirs.filter((d) => ['cards', 'json', 'data'].includes(d.name)),
    ...dirs.filter((d) => !['cards', 'json', 'data', 'index', 'images'].includes(d.name))
  ];

  for (const dir of orderedDirs) {
    const entries = await fetchJson(`${API_BASE}/${dir.name}`);
    const jsonFiles = entries.filter(
      (e) =>
        e.type === 'file' &&
        e.name.endsWith('.json') &&
        !['packs.json', 'manifest.json'].includes(e.name)
    );
    if (jsonFiles.length > 0) {
      console.log(`Found ${jsonFiles.length} card files in english/${dir.name}/`);
      return jsonFiles;
    }
  }

  // Fallback: card JSON files sitting directly in english/
  const rootCardFiles = rootEntries.filter(
    (e) =>
      e.type === 'file' &&
      e.name.endsWith('.json') &&
      !['packs.json', 'manifest.json'].includes(e.name)
  );
  if (rootCardFiles.length > 0) {
    console.log(`Found ${rootCardFiles.length} card files in english/`);
    return rootCardFiles;
  }

  throw new Error(
    `Could not locate card JSON files. Found folders: ${dirs.map((d) => d.name).join(', ')}`
  );
}

async function run() {
  console.log('Checking punk-records folder layout...');
  const cardFiles = await findCardFiles();

  console.log('Fetching English pack list...');
  const rawPacks = await fetchJson(`${RAW_BASE}/packs.json`);
  const packs = toPackArray(rawPacks);

  const allCards = [];
  const seen = new Set();

  for (let i = 0; i < cardFiles.length; i += BATCH_SIZE) {
    const batch = cardFiles.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map((file) => fetchJson(file.download_url))
    );

    results.forEach((res, idx) => {
      const file = batch[idx];
      if (res.status !== 'fulfilled') {
        console.warn(`\nSkipping ${file.name}: ${res.reason.message}`);
        return;
      }

      const fallbackPackId = file.name.replace(/^cards_/, '').replace(/\.json$/, '');
      const cardsInPack = toCardArray(res.value);

      for (const c of cardsInPack) {
        if (!c?.id) continue;
        const packId = c.pack_id || fallbackPackId;
        const uid = `${c.id}__${packId}`;
        if (seen.has(uid)) continue;
        seen.add(uid);

        const baseId = c.id.split('_')[0];
        const fallbackImg = c.img_url
          ? `https://en.onepiece-cardgame.com/${c.img_url.replace(/^(\.\.\/|\/)+/, '')}`
          : '';

        // Preserve printed block icon (1..N or 'X'). Bandai's online cardlist erroneously tags OP05-*
        // Characters as block 1 even though their printed block icon is 2; correct that known glitch.
        let block = c.block_number ?? null;
        if (typeof block === 'string') {
          const trimmed = block.trim().toUpperCase();
          block = trimmed === 'X' ? 'X' : /^\d+$/.test(trimmed) ? Number(trimmed) : null;
        }
        if (block === 1 && /^OP05-/i.test(baseId)) {
          block = 2;
        }

        allCards.push({
          uid,
          id: c.id,
          baseId,
          isAlt: c.id.includes('_'),
          packId,
          block,
          name: c.name || '',
          rarity: c.rarity || '',
          category: c.category || '',
          colors: c.colors || [],
          cost: c.cost ?? null,
          power: c.power ?? null,
          counter: c.counter ?? null,
          attributes: c.attributes || [],
          types: c.types || [],
          effect: c.effect || '',
          trigger: c.trigger || '',
          img: c.img_full_url || fallbackImg
        });
      }
    });

    process.stdout.write(
      `\rProcessed ${Math.min(i + BATCH_SIZE, cardFiles.length)}/${cardFiles.length} files`
    );
  }

  await fs.mkdir(OUT_DIR, { recursive: true });

  const slimPacks = packs.map((p) => ({
    id: p.id,
    title: p.title_parts?.title || p.raw_title || p.id,
    label: p.title_parts?.label || ''
  }));

  let promoCards = [];
  try {
    const { fetchMissingPromos } = await import('./sync-promos.mjs');
    promoCards = await fetchMissingPromos(allCards);
  } catch (err) {
    console.warn(`\nSkipping promo import: ${err.message}`);
  }

  let donCards = [];
  try {
    const { fetchDonCards } = await import('./sync-don.mjs');
    donCards = await fetchDonCards(slimPacks);
  } catch (err) {
    console.warn(`\nSkipping DON!! import: ${err.message}`);
  }

  const finalCards = [...allCards, ...promoCards, ...donCards];
  await fs.writeFile(path.join(OUT_DIR, 'packs.json'), JSON.stringify(slimPacks));
  await fs.writeFile(path.join(OUT_DIR, 'cards.json'), JSON.stringify(finalCards));

  const bytes = Buffer.byteLength(JSON.stringify(finalCards));
  console.log(
    `\nDone! Saved ${finalCards.length} cards (${allCards.length} standard + ${promoCards.length} promo + ${donCards.length} DON!!, ${(bytes / 1024 / 1024).toFixed(2)} MB) to public/data/cards.json`
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});