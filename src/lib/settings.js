import { useSyncExternalStore } from 'react';

export const SETTINGS_STORAGE_KEY = 'war-tcg:settings';

export const PRICE_MODES = [
  { id: 'market', label: 'Market', short: 'Market' },
  { id: 'low', label: 'Current Low', short: 'Low' }
];

const VALID_PRICE_MODES = new Set(PRICE_MODES.map((m) => m.id));

export const DEFAULT_SETTINGS = Object.freeze({
  dbPriceMode: 'market',
  inventoryPriceMode: 'low',
  hideLeakedCards: false
});

function sanitizeSettings(raw) {
  const next = { ...DEFAULT_SETTINGS };
  if (raw && typeof raw === 'object') {
    if (VALID_PRICE_MODES.has(raw.dbPriceMode)) next.dbPriceMode = raw.dbPriceMode;
    if (VALID_PRICE_MODES.has(raw.inventoryPriceMode)) next.inventoryPriceMode = raw.inventoryPriceMode;
    if (typeof raw.hideLeakedCards === 'boolean') next.hideLeakedCards = raw.hideLeakedCards;
  }
  return Object.freeze(next);
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    return raw ? sanitizeSettings(JSON.parse(raw)) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let currentSettings = loadSettings();
const listeners = new Set();

export function getSettings() {
  return currentSettings;
}

export function updateSettings(patch) {
  currentSettings = sanitizeSettings({ ...currentSettings, ...patch });
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(currentSettings));
  } catch {
    /* ignore storage restrictions */
  }
  listeners.forEach((fn) => fn());
  return currentSettings;
}

function subscribe(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useSettings() {
  const settings = useSyncExternalStore(subscribe, () => currentSettings, () => DEFAULT_SETTINGS);
  return {
    settings,
    dbPriceMode: settings.dbPriceMode,
    inventoryPriceMode: settings.inventoryPriceMode,
    hideLeakedCards: settings.hideLeakedCards,
    updateSettings
  };
}
