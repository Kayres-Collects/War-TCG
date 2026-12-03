import { useSyncExternalStore } from 'react';
import { isValidCode, normalizeCode } from '../lib/share';

// The game the user has open (from a ?g=CODE link, the join box, or the Play tab).
// Kept in sessionStorage so an invite link survives signing in or creating an account.
const KEY = 'wartcg:openGame';
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());

export function captureGameFromUrl() {
  const params = new URLSearchParams(location.search);
  if (!params.has('g')) return;
  const code = normalizeCode(params.get('g'));
  if (isValidCode(code)) sessionStorage.setItem(KEY, code);
  params.delete('g');
  const rest = params.toString();
  history.replaceState(null, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
}

const get = () => sessionStorage.getItem(KEY);

export function openGame(code) {
  sessionStorage.setItem(KEY, code);
  emit();
}

export function closeGame() {
  sessionStorage.removeItem(KEY);
  emit();
}

export function useOpenGame() {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, get);
}
