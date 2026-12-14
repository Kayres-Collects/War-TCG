import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../auth/context';
import { usePrices } from './usePrices';
import {
  EMPTY_WATCH_STATE,
  MAX_WATCHED_CARDS,
  computePriceWatchAlerts,
  normalizeWatchState,
  priceDayKey
} from '../lib/priceWatch';

const STORAGE_PREFIX = 'war-tcg:price-watch:';

function readLocal(uid) {
  if (!uid) return EMPTY_WATCH_STATE;
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${uid}`);
    return raw ? normalizeWatchState(JSON.parse(raw)) : EMPTY_WATCH_STATE;
  } catch {
    return EMPTY_WATCH_STATE;
  }
}

function writeLocal(uid, state) {
  if (!uid) return;
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${uid}`, JSON.stringify(state));
  } catch {
    /* ignore quota/private mode errors */
  }
}

// Module-level reactive store per signed-in user so CardSheet, CardGrid, RequestsSheet, AccountSheet, and App
// share a single Firestore listener and update immediately on any eyeball toggle or alert dismiss.
let activeUid = null;
let currentState = EMPTY_WATCH_STATE;
let unsubFirestore = null;
const listeners = new Set();

function emit() {
  listeners.forEach((fn) => fn());
}

function subscribeStore(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function getSnapshot() {
  return currentState;
}

function setStoreState(uid, next, persistRemote = true) {
  if (!uid || uid !== activeUid) return;
  const normalized = normalizeWatchState(next);
  currentState = normalized;
  writeLocal(uid, normalized);
  emit();

  if (persistRemote && db) {
    setDoc(doc(db, 'users', uid, 'priceWatch', 'state'), {
      cards: normalized.cards,
      seen: normalized.seen,
      dismissed: normalized.dismissed,
      updatedAt: serverTimestamp()
    }).catch(() => {
      /* gracefully stay in localStorage if offline or rules not yet published */
    });
  }
}

function ensureSubscription(uid) {
  if (uid === activeUid) return;
  if (unsubFirestore) {
    unsubFirestore();
    unsubFirestore = null;
  }
  activeUid = uid || null;
  if (!uid) {
    currentState = EMPTY_WATCH_STATE;
    emit();
    return;
  }

  currentState = readLocal(uid);
  emit();

  if (!db) return;
  const ref = doc(db, 'users', uid, 'priceWatch', 'state');
  unsubFirestore = onSnapshot(
    ref,
    (snap) => {
      if (uid !== activeUid) return;
      if (snap.exists()) {
        const remote = normalizeWatchState(snap.data());
        currentState = remote;
        writeLocal(uid, remote);
        emit();
      } else if (Object.keys(currentState.cards).length > 0) {
        // Migrate any locally-added watches up to Firestore once rules are active.
        setDoc(ref, {
          cards: currentState.cards,
          seen: currentState.seen,
          dismissed: currentState.dismissed,
          updatedAt: serverTimestamp()
        }).catch(() => {});
      }
    },
    () => {
      /* keep localStorage copy if Firestore read is unavailable */
    }
  );
}

export function usePriceWatch() {
  const { status, user } = useAuth();
  const uid = status === 'signedIn' ? user?.uid : null;
  const { prices, updatedAt } = usePrices();
  const state = useSyncExternalStore(subscribeStore, getSnapshot);

  useEffect(() => {
    ensureSubscription(uid);
  }, [uid]);

  const effectiveState = uid && activeUid === uid ? state : EMPTY_WATCH_STATE;

  const alerts = useMemo(
    () => (uid ? computePriceWatchAlerts({ state: effectiveState, prices, updatedAt }) : []),
    [uid, effectiveState, prices, updatedAt]
  );

  const unread = useMemo(() => alerts.filter((a) => !a.read).length, [alerts]);

  const watchedList = useMemo(
    () => Object.values(effectiveState.cards).sort((a, b) => (b.addedAtMs || 0) - (a.addedAtMs || 0)),
    [effectiveState.cards]
  );

  const isWatched = useCallback(
    (cardId) => Boolean(uid && cardId && effectiveState.cards[cardId]),
    [uid, effectiveState.cards]
  );

  const toggleWatch = useCallback(
    (card, priceInfo) => {
      if (!uid || !card?.id) return false;
      const cur = currentState;
      const exists = Boolean(cur.cards[card.id]);
      const nextCards = { ...cur.cards };
      if (exists) {
        delete nextCards[card.id];
      } else {
        if (Object.keys(nextCards).length >= MAX_WATCHED_CARDS) {
          return { ok: false, reason: `You can watch up to ${MAX_WATCHED_CARDS} cards at once.` };
        }
        nextCards[card.id] = {
          id: card.id,
          baseId: card.baseId || card.id.split('_')[0],
          name: card.name || card.id,
          lastLow: priceInfo?.liveLow ?? null,
          watchedDay: priceDayKey(updatedAt),
          addedAtMs: Date.now()
        };
      }
      setStoreState(uid, { ...cur, cards: nextCards });
      return { ok: true, watching: !exists };
    },
    [uid, updatedAt]
  );

  const unwatch = useCallback(
    (cardId) => {
      if (!uid || !cardId || !currentState.cards[cardId]) return;
      const nextCards = { ...currentState.cards };
      delete nextCards[cardId];
      setStoreState(uid, { ...currentState, cards: nextCards });
    },
    [uid]
  );

  const markAllRead = useCallback(async () => {
    if (!uid) return;
    const pending = alerts.filter((a) => !a.read);
    if (!pending.length) return;
    const now = Date.now();
    const nextSeen = { ...currentState.seen };
    for (const a of pending) nextSeen[a.id] = now;
    setStoreState(uid, { ...currentState, seen: nextSeen });
  }, [uid, alerts]);

  const dismissAlert = useCallback(
    async (alert) => {
      if (!uid || !alert?.id) return;
      const now = Date.now();
      const nextDismissed = { ...currentState.dismissed, [alert.id]: now };
      const nextSeen = { ...currentState.seen, [alert.id]: now };
      const nextCards = { ...currentState.cards };
      if (nextCards[alert.cardId]) {
        nextCards[alert.cardId] = {
          ...nextCards[alert.cardId],
          lastLow: alert.currentLow
        };
      }
      setStoreState(uid, { cards: nextCards, seen: nextSeen, dismissed: nextDismissed });
    },
    [uid]
  );

  const dismissAllAlerts = useCallback(async () => {
    if (!uid || !alerts.length) return;
    const now = Date.now();
    const nextDismissed = { ...currentState.dismissed };
    const nextSeen = { ...currentState.seen };
    const nextCards = { ...currentState.cards };
    for (const a of alerts) {
      nextDismissed[a.id] = now;
      nextSeen[a.id] = now;
      if (nextCards[a.cardId]) {
        nextCards[a.cardId] = { ...nextCards[a.cardId], lastLow: a.currentLow };
      }
    }
    setStoreState(uid, { cards: nextCards, seen: nextSeen, dismissed: nextDismissed });
  }, [uid, alerts]);

  return {
    watchedMap: effectiveState.cards,
    watchedList,
    watchedCount: watchedList.length,
    isWatched,
    toggleWatch,
    unwatch,
    alerts,
    unread,
    markAllRead,
    dismissAlert,
    dismissAllAlerts
  };
}
