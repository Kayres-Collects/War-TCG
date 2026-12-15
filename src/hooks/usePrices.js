import { useEffect, useMemo, useState } from 'react';
import { subscribePriceOverrides } from '../lib/priceOverrides';
import { subscribeCustomCards } from '../lib/customCards';

const BASE = import.meta.env.BASE_URL;

// One shared request for prices.json (with live refresh support) and shared listeners for admin overrides & custom cards.
let currentBase = { rawPrices: {}, updatedAt: null, loaded: false };
let pricesPromise = null;
const baseListeners = new Set();

function notifyBase(next) {
  currentBase = next;
  baseListeners.forEach((fn) => fn(currentBase));
}

function fetchPricesJson(bustCache = false) {
  const url = bustCache ? `${BASE}data/prices.json?t=${Date.now()}` : `${BASE}data/prices.json`;
  return fetch(url, { cache: bustCache ? 'no-store' : 'no-cache' })
    .then((res) => (res.ok ? res.json() : { updatedAt: null, prices: {} }))
    .catch(() => ({ updatedAt: null, prices: {} }));
}

function loadPrices() {
  if (!pricesPromise) {
    pricesPromise = fetchPricesJson(false).then((data) => {
      const next = {
        rawPrices: data?.prices ?? {},
        updatedAt: data?.updatedAt ?? null,
        loaded: true
      };
      notifyBase(next);
      return next;
    });
  }
  return pricesPromise;
}

export function reloadPrices() {
  pricesPromise = fetchPricesJson(true).then((data) => {
    const next = {
      rawPrices: data?.prices ?? {},
      updatedAt: data?.updatedAt ?? null,
      loaded: true
    };
    notifyBase(next);
    return next;
  });
  return pricesPromise;
}

let currentOverrides = {};
let overrideUnsub = null;
const overrideListeners = new Set();

function ensureOverrideSub() {
  if (overrideUnsub) return;
  overrideUnsub = subscribePriceOverrides((map) => {
    currentOverrides = map || {};
    overrideListeners.forEach((fn) => fn(currentOverrides));
  });
}

let currentCustomCards = [];
let customUnsub = null;
const customListeners = new Set();

function ensureCustomCardSub() {
  if (customUnsub) return;
  customUnsub = subscribeCustomCards((list) => {
    currentCustomCards = list || [];
    customListeners.forEach((fn) => fn(currentCustomCards));
  });
}

function mergePricesWithOverrides(rawPrices, overrides, customCards) {
  const combined = {};
  for (const c of customCards || []) {
    if (c?.id && (c.productId || c.market != null || c.low != null)) {
      combined[c.id] = {
        productId: c.productId || null,
        market: c.market ?? null,
        low: c.low ?? null
      };
    }
  }
  for (const [cardId, ov] of Object.entries(overrides || {})) {
    combined[cardId] = ov;
  }

  const keys = Object.keys(combined);
  if (!keys.length) return rawPrices;

  const byProdId = new Map();
  for (const entry of Object.values(rawPrices || {})) {
    if (entry?.id && !byProdId.has(entry.id)) byProdId.set(entry.id, entry);
  }

  const merged = { ...(rawPrices || {}) };
  for (const cardId of keys) {
    const ov = combined[cardId];
    if (!ov) continue;
    const synced = rawPrices?.[cardId];
    // Once the nightly sync has already pulled this exact productId, keep its fresh TCGCSV prices.
    if (ov.productId && synced?.id === ov.productId) {
      merged[cardId] = synced;
      continue;
    }
    const reused = ov.productId ? byProdId.get(ov.productId) : null;
    const next = {};
    if (ov.productId) next.id = ov.productId;
    const m = reused?.m ?? ov.market ?? null;
    const l = reused?.l ?? ov.low ?? null;
    if (m != null) next.m = m;
    if (l != null) next.l = l;
    if (reused?.f != null) next.f = reused.f;
    if (reused?.fl != null) next.fl = reused.fl;
    if (reused?.pl != null) next.pl = reused.pl;
    else if (synced?.pl != null) next.pl = synced.pl;
    if (Object.keys(next).length) merged[cardId] = next;
  }
  return merged;
}

export function usePrices() {
  const [base, setBase] = useState(currentBase);
  const [overrides, setOverrides] = useState(currentOverrides);
  const [customCards, setCustomCards] = useState(currentCustomCards);

  useEffect(() => {
    let active = true;
    const onBase = (next) => active && setBase(next);
    baseListeners.add(onBase);
    loadPrices().then((next) => active && setBase(next));

    ensureOverrideSub();
    const onUpdate = (map) => active && setOverrides(map);
    overrideListeners.add(onUpdate);

    ensureCustomCardSub();
    const onCustom = (list) => active && setCustomCards(list);
    customListeners.add(onCustom);
    return () => {
      active = false;
      baseListeners.delete(onBase);
      overrideListeners.delete(onUpdate);
      customListeners.delete(onCustom);
    };
  }, []);

  const prices = useMemo(
    () => mergePricesWithOverrides(base.rawPrices, overrides, customCards),
    [base.rawPrices, overrides, customCards]
  );

  return {
    prices,
    rawPrices: base.rawPrices,
    overrides,
    updatedAt: base.updatedAt,
    loaded: base.loaded,
    reload: reloadPrices
  };
}

export function getCardPrice(prices, cardId, variant = 'Normal') {
  if (!prices || !cardId) return null;
  const entry = prices[cardId] ?? prices[cardId.split('_')[0]] ?? null;
  if (!entry) return null;
  const wantFoil = variant === 'Foil';
  const market = (wantFoil && entry.f != null ? entry.f : entry.m) ?? null;
  const low = (wantFoil && entry.fl != null ? entry.fl : entry.l) ?? null;
  const prevLow = typeof entry.pl === 'number' && Number.isFinite(entry.pl) && entry.pl > 0 ? entry.pl : null;
  return {
    market,
    low,
    prevLow,
    effective: market ?? low ?? null,
    liveLow: low ?? market ?? null,
    foilMarket: entry.f ?? null,
    foilLow: entry.fl ?? null,
    productId: entry.id ?? null
  };
}

export function pickCardPrice(info, mode = 'market') {
  if (!info) return null;
  return mode === 'low' ? info.liveLow : info.effective;
}

// Inventory pricing tracks live Current Low or Market (per General Settings, falling back to the other tier or saved price).
// Graded slabs with a custom price keep their custom value.
export function inventoryUnitPrice(prices, item, mode = 'low') {
  const info = getCardPrice(prices, item.card || item.num, item.variant);
  const live = pickCardPrice(info, mode) ?? 0;
  if (item.grade && item.price > 0) return { unitPrice: item.price, isLive: false, info, mode };
  if (live > 0) return { unitPrice: live, isLive: true, info, mode };
  return { unitPrice: item.price || 0, isLive: false, info, mode };
}

export function tcgplayerUrl(entry, card) {
  if (entry?.productId) return `https://www.tcgplayer.com/product/${entry.productId}`;
  const q = encodeURIComponent(`${card?.name ?? ''} ${card?.baseId ?? ''}`.trim());
  return `https://www.tcgplayer.com/search/one-piece-card-game/product?q=${q}`;
}

export function buildTcgplayerMassEntryUrl(prices, items) {
  const qtyByProduct = new Map();
  let matchedCards = 0;
  let skippedCards = 0;

  for (const it of items || []) {
    const qty = Number(it?.qty) || 0;
    if (!it?.id || qty <= 0) continue;
    const pid = getCardPrice(prices, it.id)?.productId;
    if (pid) {
      qtyByProduct.set(pid, (qtyByProduct.get(pid) ?? 0) + qty);
      matchedCards += qty;
    } else {
      skippedCards += qty;
    }
  }

  if (qtyByProduct.size === 0) {
    return { url: '', matchedCards: 0, skippedCards };
  }

  const encodedList = [...qtyByProduct.entries()]
    .map(([pid, qty]) => `${qty}-${pid}`)
    .join('||');
  const url = `https://www.tcgplayer.com/massentry?productline=One%20Piece%20Card%20Game&c=${encodeURIComponent(encodedList)}`;
  return { url, matchedCards, skippedCards };
}

export function formatPrice(n) {
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(n);
}

// Compact badge format for card tiles ($0.25, $14.50, $425, $1.2k).
export function formatCompactPrice(n) {
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return '';
  if (n >= 1000) return `$${(n / 1000).toFixed(1)}k`;
  if (n >= 100) return `$${Math.round(n)}`;
  return `$${n.toFixed(2)}`;
}

export function formatPriceDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
