import { useEffect, useState } from 'react';

const BASE = import.meta.env.BASE_URL;

// One shared request for the whole app (cards grid, card detail, inventory, deck builder).
let pricesPromise;
const loadPrices = () => {
  pricesPromise ??= fetch(`${BASE}data/prices.json`)
    .then((res) => (res.ok ? res.json() : { updatedAt: null, prices: {} }))
    .catch(() => ({ updatedAt: null, prices: {} }));
  return pricesPromise;
};

export function usePrices() {
  const [state, setState] = useState({ prices: {}, updatedAt: null, loaded: false });

  useEffect(() => {
    let active = true;
    loadPrices().then((data) => {
      if (!active) return;
      setState({
        prices: data?.prices ?? {},
        updatedAt: data?.updatedAt ?? null,
        loaded: true
      });
    });
    return () => {
      active = false;
    };
  }, []);

  return state;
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
