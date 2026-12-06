import { useSyncExternalStore } from 'react';
import { isValidCode, normalizeCode } from '../lib/share';

// Friend code captured from a ?f=CODE link (or QR scan).
// Stored in sessionStorage so it survives signing in or creating an account.
const KEY = 'wartcg:pendingFriend';
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());

export function captureFriendFromUrl() {
  const params = new URLSearchParams(location.search);
  const code = normalizeCode(params.get('f'));
  if (!params.has('f')) return;
  if (isValidCode(code)) sessionStorage.setItem(KEY, code);
  params.delete('f');
  const rest = params.toString();
  history.replaceState(null, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
}

export const getPendingFriend = () => sessionStorage.getItem(KEY);

export function setPendingFriend(code) {
  sessionStorage.setItem(KEY, code);
  emit();
}

export function clearPendingFriend() {
  sessionStorage.removeItem(KEY);
  emit();
}

export function usePendingFriend() {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getPendingFriend);
}
