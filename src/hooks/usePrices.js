import { useEffect, useMemo, useState } from 'react';
import { subscribePriceOverrides } from '../lib/priceOverrides';

const BASE = import.meta.env.BASE_URL;

// One shared request for prices.json (with live refresh support) and one shared listener for admin overrides.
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

function mergePricesWithOverrides(rawPrices, overrides) {
  const keys = Object.keys(overrides || {});
  if (!keys.length) return rawPrices;

  const byProdId = new Map();
  for (const entry of Object.values(rawPrices || {})) {
    if (entry?.id && !byProdId.has(entry.id)) byProdId.set(entry.id, entry);
  }

  const merged = { ...(rawPrices || {}) };
  for (const cardId of keys) {
    const ov = overrides[cardId];
    if (!ov?.productId) continue;
    const synced = rawPrices?.[cardId];
    // Once the nightly sync has already pulled this exact productId, keep its fresh TCGCSV prices.
    if (synced?.id === ov.productId) {
      merged[cardId] = synced;
      continue;
    }
    // Otherwise apply the pinned productId immediately (reusing live prices if another entry already had it,
    // or any optional temporary market/low entered by the admin until the next nightly sync).
    const reused = byProdId.get(ov.productId);
    const next = { id: ov.productId };
    const m = reused?.m ?? ov.market ?? null;
    const l = reused?.l ?? ov.low ?? null;
    if (m != null) next.m = m;
    if (l != null) next.l = l;
    if (reused?.f != null) next.f = reused.f;
    if (reused?.fl != null) next.fl = reused.fl;
    merged[cardId] = next;
  }
  return merged;
}

export function usePrices() {
  const [base, setBase] = useState(currentBase);
  const [overrides, setOverrides] = useState(currentOverrides);

  useEffect(() => {
    let active = true;
    const onBase = (next) => active && setBase(next);
    baseListeners.add(onBase);
    loadPrices().then((next) => active && setBase(next));

    ensureOverrideSub();
    const onUpdate = (map) => active && setOverrides(map);
    overrideListeners.add(onUpdate);
    return () => {
      active = false;
      baseListeners.delete(onBase);
      overrideListeners.delete(onUpdate);
    };
  }, []);

  const prices = useMemo(
    () => mergePricesWithOverrides(base.rawPrices, overrides),
    [base.rawPrices, overrides]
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
  return {
    market,
    low,
    effective: market ?? low ?? null,
    liveLow: low ?? market ?? null,
    foilMarket: entry.f ?? null,
    foilLow: entry.fl ?? null,
    productId: entry.id ?? null
  };
}

// Inventory pricing always tracks live Current Low (falling back to Market, then any saved price).
// Graded slabs with a custom price keep their custom value.
export function inventoryUnitPrice(prices, item) {
  const info = getCardPrice(prices, item.card || item.num, item.variant);
  const live = info?.liveLow ?? 0;
  if (item.grade && item.price > 0) return { unitPrice: item.price, isLive: false, info };
  if (live > 0) return { unitPrice: live, isLive: true, info };
  return { unitPrice: item.price || 0, isLive: false, info };
}

export function tcgplayerUrl(entry, card) {
  if (entry?.productId) return `https://www.tcgplayer.com/product/${entry.productId}`;
  const q = encodeURIComponent(`${card?.name ?? ''} ${card?.baseId ?? ''}`.trim());
  return `https://www.tcgplayer.com/search/one-piece-card-game/product?q=${q}`;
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
