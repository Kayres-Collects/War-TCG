import { useSyncExternalStore } from 'react';

export const THEME_STORAGE_KEY = 'war-tcg:theme';
export const DEFAULT_THEME_ID = 'crimson';

export const THEMES = [
  {
    id: 'crimson',
    name: 'Crimson',
    subtitle: 'Classic War TCG Red',
    metaColor: '#0a0a0b',
    swatches: ['#ff4d4d', '#ef2b2d', '#9b0f16'],
    surface: '#111113'
  },
  {
    id: 'ocean',
    name: 'Grand Line',
    subtitle: 'Deep Ocean Blue',
    metaColor: '#070b10',
    swatches: ['#38bdf8', '#0284c7', '#075985'],
    surface: '#0d131c'
  },
  {
    id: 'emerald',
    name: 'Emerald',
    subtitle: 'Three-Sword Green',
    metaColor: '#080c0a',
    swatches: ['#34d399', '#10b981', '#047857'],
    surface: '#0e1411'
  },
  {
    id: 'violet',
    name: 'Haki Purple',
    subtitle: 'Royal Conqueror Violet',
    metaColor: '#0a080f',
    swatches: ['#c084fc', '#9333ea', '#6b21a8'],
    surface: '#120e1a'
  },
  {
    id: 'gold',
    name: 'Bounty Gold',
    subtitle: 'Wanted Poster Amber',
    metaColor: '#0c0a07',
    swatches: ['#fbbf24', '#d97706', '#92400e'],
    surface: '#14110c'
  },
  {
    id: 'cyber',
    name: 'Egghead Cyan',
    subtitle: 'Future Island Teal',
    metaColor: '#070c0c',
    swatches: ['#2dd4bf', '#0d9488', '#115e59'],
    surface: '#0d1515'
  },
  {
    id: 'sakura',
    name: 'Sakura',
    subtitle: 'Drum Island Rose',
    metaColor: '#0d080a',
    swatches: ['#fb7185', '#e11d48', '#9f1239'],
    surface: '#150e11'
  },
  {
    id: 'obsidian',
    name: 'Stealth Black',
    subtitle: 'OLED Monochrome',
    metaColor: '#060607',
    swatches: ['#e4e4e7', '#71717a', '#27272a'],
    surface: '#0d0d0f'
  }
];

const VALID_IDS = new Set(THEMES.map((t) => t.id));
const BY_ID = Object.fromEntries(THEMES.map((t) => [t.id, t]));

export function getThemeById(id) {
  return BY_ID[id] ?? BY_ID[DEFAULT_THEME_ID];
}

export function getSavedThemeId() {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    return raw && VALID_IDS.has(raw) ? raw : DEFAULT_THEME_ID;
  } catch {
    return DEFAULT_THEME_ID;
  }
}

let currentThemeId = getSavedThemeId();
const listeners = new Set();

function applyThemeToDom(id) {
  if (typeof document === 'undefined') return;
  const theme = getThemeById(id);
  const root = document.documentElement;
  if (theme.id === DEFAULT_THEME_ID) {
    root.removeAttribute('data-theme');
  } else {
    root.setAttribute('data-theme', theme.id);
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme.metaColor);
}

export function initTheme() {
  currentThemeId = getSavedThemeId();
  applyThemeToDom(currentThemeId);
  return currentThemeId;
}

export function setTheme(id) {
  const next = VALID_IDS.has(id) ? id : DEFAULT_THEME_ID;
  currentThemeId = next;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    /* ignore storage restrictions */
  }
  applyThemeToDom(next);
  listeners.forEach((fn) => fn());
  return next;
}

function subscribe(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useTheme() {
  const themeId = useSyncExternalStore(subscribe, () => currentThemeId, () => DEFAULT_THEME_ID);
  return {
    themeId,
    theme: getThemeById(themeId),
    themes: THEMES,
    setTheme
  };
}
