import { useEffect, useRef } from 'react';

// Centralized LIFO stack of open back-closable overlays (scanners, card sheets, modals).
// Keeps a single transient history guard entry whenever stack.length > 0 so:
// - Pressing the mobile Back button closes only the topmost overlay instead of exiting the PWA.
// - Swapping one overlay directly into another (e.g. CardScanner -> CardSheet) never races history.back().
// - Returning `false` from onClose intercepts Back (e.g. unsaved-cards warning) and re-arms the guard.
const stack = [];
let guardActive = false;
let listenerAttached = false;
let cleanupScheduled = false;

function pushGuard() {
  if (guardActive) return;
  const base = window.history.state && typeof window.history.state === 'object' ? window.history.state : {};
  window.history.pushState({ ...base, __warBackGuard: true }, '');
  guardActive = true;
}

function scheduleGuardCleanup() {
  if (cleanupScheduled) return;
  cleanupScheduled = true;
  queueMicrotask(() => {
    cleanupScheduled = false;
    if (stack.length === 0 && guardActive) {
      guardActive = false;
      if (window.history.state?.__warBackGuard) {
        window.history.back();
      }
    }
  });
}

function onPopState() {
  // Ignore popstate triggered by our own guard cleanup when no overlays are open.
  if (stack.length === 0) {
    guardActive = false;
    return;
  }
  // If our guard entry is still on top (e.g. unrelated hash/state pop), ignore.
  if (window.history.state?.__warBackGuard) return;

  guardActive = false;
  const top = stack[stack.length - 1];
  const res = top.ref.current?.();
  if (res === false) {
    // Top overlay intercepted Back (e.g. showing a confirmation dialog); keep it and re-arm.
    pushGuard();
    return;
  }
  const idx = stack.indexOf(top);
  if (idx >= 0) stack.splice(idx, 1);
  if (stack.length > 0) {
    // More overlays remain underneath; re-arm guard for the next Back press.
    pushGuard();
  }
}

export function useBackClose(onClose) {
  const ref = useRef(onClose);
  useEffect(() => {
    ref.current = onClose;
  });

  useEffect(() => {
    if (!listenerAttached) {
      window.addEventListener('popstate', onPopState);
      listenerAttached = true;
    }
    const entry = { ref };
    stack.push(entry);
    pushGuard();

    return () => {
      const idx = stack.indexOf(entry);
      if (idx >= 0) stack.splice(idx, 1);
      if (stack.length === 0) scheduleGuardCleanup();
    };
  }, []);
}
