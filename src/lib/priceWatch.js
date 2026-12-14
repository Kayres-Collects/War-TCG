// Pure Price Watch state normalization & daily low-price change alert computation.

export const MAX_WATCHED_CARDS = 100;
const PRUNE_AGE_MS = 30 * 24 * 60 * 60 * 1000; // keep seen/dismissed alert keys for 30 days

export const EMPTY_WATCH_STATE = {
  cards: {},
  seen: {},
  dismissed: {}
};

export function priceDayKey(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

function cleanPrice(val) {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

function readEntryLow(prices, cardId) {
  if (!prices || !cardId) return { low: null, prevLow: null };
  const entry = prices[cardId] ?? prices[cardId.split('_')[0]] ?? null;
  if (!entry) return { low: null, prevLow: null };
  return {
    low: cleanPrice(entry.l ?? entry.m),
    prevLow: cleanPrice(entry.pl)
  };
}

export function normalizeWatchState(raw, nowMs = Date.now()) {
  if (!raw || typeof raw !== 'object') return { cards: {}, seen: {}, dismissed: {} };

  const cards = {};
  if (raw.cards && typeof raw.cards === 'object') {
    for (const [key, entry] of Object.entries(raw.cards)) {
      if (!entry || typeof entry !== 'object') continue;
      const id = String(entry.id || key || '').trim();
      if (!id) continue;
      cards[id] = {
        id,
        baseId: String(entry.baseId || id.split('_')[0]).trim().toUpperCase(),
        name: String(entry.name || id).trim().slice(0, 120),
        lastLow: cleanPrice(entry.lastLow),
        watchedDay: typeof entry.watchedDay === 'string' ? entry.watchedDay.slice(0, 10) : '',
        addedAtMs: Number.isFinite(Number(entry.addedAtMs)) ? Number(entry.addedAtMs) : 0
      };
    }
  }

  const pruneMap = (obj) => {
    const out = {};
    if (!obj || typeof obj !== 'object') return out;
    for (const [k, v] of Object.entries(obj)) {
      const ts = Number(v);
      if (Number.isFinite(ts) && ts > 0 && nowMs - ts <= PRUNE_AGE_MS) {
        out[k] = ts;
      } else if (v === true) {
        out[k] = nowMs;
      }
    }
    return out;
  };

  return {
    cards,
    seen: pruneMap(raw.seen),
    dismissed: pruneMap(raw.dismissed)
  };
}

export function computePriceWatchAlerts({ state, prices, updatedAt }) {
  const cards = state?.cards;
  if (!cards || !prices) return [];
  const todayDay = priceDayKey(updatedAt);
  const alerts = [];

  for (const entry of Object.values(cards)) {
    const info = readEntryLow(prices, entry.id);
    const currentLow = info.low;
    if (currentLow === null) continue;

    let prevLow = null;
    let periodLabel = '';

    const dayPrevLow = info.prevLow;
    const isFreshDayAfterWatch = Boolean(todayDay && todayDay !== entry.watchedDay);

    if (isFreshDayAfterWatch && dayPrevLow !== null && Math.round(dayPrevLow * 100) !== Math.round(currentLow * 100)) {
      prevLow = dayPrevLow;
      periodLabel = 'from yesterday';
    } else if (entry.lastLow !== null && Math.round(entry.lastLow * 100) !== Math.round(currentLow * 100)) {
      prevLow = entry.lastLow;
      periodLabel = 'since last check';
    } else {
      continue;
    }

    const diff = Math.round((currentLow - prevLow) * 100) / 100;
    if (diff === 0) continue;

    const alertId = `${entry.id}@${todayDay || 'live'}@${currentLow.toFixed(2)}`;
    if (state.dismissed?.[alertId]) continue;

    const pct = prevLow > 0 ? Math.round((diff / prevLow) * 1000) / 10 : 0;
    alerts.push({
      id: alertId,
      cardId: entry.id,
      baseId: entry.baseId,
      name: entry.name,
      prevLow,
      currentLow,
      diff,
      pct,
      direction: diff > 0 ? 'up' : 'down',
      periodLabel,
      updatedAt: updatedAt || null,
      read: Boolean(state.seen?.[alertId])
    });
  }

  alerts.sort((a, b) => {
    if (a.read !== b.read) return a.read ? 1 : -1;
    return Math.abs(b.diff) - Math.abs(a.diff) || Math.abs(b.pct) - Math.abs(a.pct);
  });

  return alerts;
}

export function formatPriceDelta(diff) {
  if (typeof diff !== 'number' || !Number.isFinite(diff) || diff === 0) return '$0.00';
  const sign = diff > 0 ? '+' : '-';
  return `${sign}$${Math.abs(diff).toFixed(2)}`;
}

export function formatPricePct(pct) {
  if (typeof pct !== 'number' || !Number.isFinite(pct) || pct === 0) return '0%';
  const sign = pct > 0 ? '+' : '-';
  const abs = Math.abs(pct);
  return `${sign}${abs >= 10 ? Math.round(abs) : abs.toFixed(1)}%`;
}
