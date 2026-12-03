import { useSyncExternalStore } from 'react';
import { isValidCode, normalizeCode } from '../lib/share';

// The deck share code the user is opening (from a ?d=CODE link, QR scan, or typed code).
// Kept in sessionStorage so it survives signing in or creating an account.
const KEY = 'wartcg:pendingDeckShare';
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());

export function captureDeckShareFromUrl() {
  const params = new URLSearchParams(location.search);
  const code = normalizeCode(params.get('d'));
  if (!params.has('d')) return;
  if (isValidCode(code)) sessionStorage.setItem(KEY, code);
  params.delete('d');
  const rest = params.toString();
  history.replaceState(null, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
}

export const getPendingDeckShare = () => sessionStorage.getItem(KEY);

export function setPendingDeckShare(code) {
  sessionStorage.setItem(KEY, code);
  emit();
}

export function clearPendingDeckShare() {
  sessionStorage.removeItem(KEY);
  emit();
}

export function usePendingDeckShare() {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getPendingDeckShare);
}
