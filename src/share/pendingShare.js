import { useSyncExternalStore } from 'react';
import { isValidCode, normalizeCode } from '../lib/share';

// The share code the user is trying to open (from a ?s=CODE link or typed in).
// Kept in sessionStorage so it survives signing in or creating an account.
const KEY = 'wartcg:pendingShare';
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());

export function captureShareFromUrl() {
  const params = new URLSearchParams(location.search);
  const code = normalizeCode(params.get('s'));
  if (!params.has('s')) return;
  if (isValidCode(code)) sessionStorage.setItem(KEY, code);
  params.delete('s');
  const rest = params.toString();
  history.replaceState(null, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
}

export const getPendingShare = () => sessionStorage.getItem(KEY);

export function setPendingShare(code) {
  sessionStorage.setItem(KEY, code);
  emit();
}

export function clearPendingShare() {
  sessionStorage.removeItem(KEY);
  emit();
}

export function usePendingShare() {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getPendingShare);
}
