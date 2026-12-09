import { useSyncExternalStore } from 'react';

export const THEME_STORAGE_KEY = 'war-tcg:theme';
export const DEFAULT_THEME_ID = 'crimson';

const BASE = import.meta.env.BASE_URL;
const IS_TEST = Boolean(import.meta.env.VITE_IS_TEST);
const TEST_DEFAULT_LOGO = import.meta.env.VITE_LOGO_FILE || 'logo.webp';

export const THEMES = [
  {
    id: 'crimson',
    name: 'Crimson Red',
    subtitle: 'Classic War TCG',
    logo: 'logo.webp',
    metaColor: '#0a0a0b',
    swatches: ['#ff4d4d', '#ef2b2d', '#9b0f16'],
    surface: '#111113'
  },
  {
    id: 'emerald',
    name: 'Neon Green',
    subtitle: 'Electric Lime & Emerald',
    logo: 'theme-icons/green.webp',
    metaColor: '#070b07',
    swatches: ['#2aff2f', '#1db922', '#0c6310'],
    surface: '#0c130c'
  },
  {
    id: 'ocean',
    name: 'Electric Blue',
    subtitle: 'Royal Indigo & Ultramarine',
    logo: 'theme-icons/blue.webp',
    metaColor: '#080712',
    swatches: ['#7c4dff', '#662aff', '#39149e'],
    surface: '#0f0d1c'
  },
  {
    id: 'violet',
    name: 'Neon Purple',
    subtitle: 'Conqueror Magenta',
    logo: 'theme-icons/purple.webp',
    metaColor: '#0e070d',
    swatches: ['#ff2acb', '#d91ca8', '#820f64'],
    surface: '#170d16'
  },
  {
    id: 'obsidian',
    name: 'Stealth Black',
    subtitle: 'Gunmetal & OLED Black',
    logo: 'theme-icons/black.webp',
    metaColor: '#060607',
    swatches: ['#b4b4bc', '#6b6b73', '#27272a'],
    surface: '#0d0d0f'
  },
  {
    id: 'gold',
    name: 'Solar Yellow',
    subtitle: 'Electric Gold & Sunburst',
    logo: 'theme-icons/yellow.webp',
    metaColor: '#0c0c06',
    swatches: ['#fefa2a', '#c9a800', '#735e00'],
    surface: '#14140b'
  }
];

const VALID_IDS = new Set(THEMES.map((t) => t.id));
const BY_ID = Object.fromEntries(THEMES.map((t) => [t.id, t]));

export function getThemeById(id) {
  return BY_ID[id] ?? BY_ID[DEFAULT_THEME_ID];
}

export function getThemeLogoSrc(themeOrId, { allowTestOverride = true } = {}) {
  const t = typeof themeOrId === 'string' ? getThemeById(themeOrId) : themeOrId ?? BY_ID[DEFAULT_THEME_ID];
  if (allowTestOverride && IS_TEST && t.id === DEFAULT_THEME_ID) {
    return `${BASE}${TEST_DEFAULT_LOGO}`;
  }
  return `${BASE}${t.logo}`;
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
  const theme = getThemeById(themeId);
  return {
    themeId,
    theme,
    logoSrc: getThemeLogoSrc(theme),
    themes: THEMES,
    setTheme
  };
}
