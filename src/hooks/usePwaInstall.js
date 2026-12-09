import { useSyncExternalStore } from 'react';

let deferredPrompt = null;
let installed = false;
let initialized = false;
const listeners = new Set();

function emit() {
  for (const fn of listeners) fn();
}

export function isRunningStandalone() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.matchMedia?.('(display-mode: fullscreen)')?.matches ||
      window.matchMedia?.('(display-mode: minimal-ui)')?.matches ||
      window.navigator?.standalone === true
  );
}

function detectDevice() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { isMobile: false, isIos: false, isAndroid: false, isInApp: false, isIosChrome: false };
  }
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isMobile =
    isIos ||
    isAndroid ||
    /Mobile|Tablet/i.test(ua) ||
    Boolean(window.matchMedia?.('(pointer: coarse)')?.matches && window.innerWidth <= 1024);
  const isInApp = /FBAN|FBAV|Instagram|Line\/|Discord|Snapchat|Twitter|MicroMessenger|TikTok/i.test(ua);
  const isIosChrome = isIos && /CriOS/i.test(ua);
  return { isMobile, isIos, isAndroid, isInApp, isIosChrome };
}

const deviceInfo = detectDevice();
let snapshot = buildSnapshot();

function buildSnapshot() {
  const standalone = installed || isRunningStandalone();
  return {
    isStandalone: standalone,
    canPrompt: !standalone && Boolean(deferredPrompt),
    showMobileInstall: !standalone && deviceInfo.isMobile,
    ...deviceInfo
  };
}

function updateSnapshot() {
  snapshot = buildSnapshot();
  emit();
}

export function initPwaInstall() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  installed = isRunningStandalone();
  if (!installed && window.__warPwaPrompt) {
    deferredPrompt = window.__warPwaPrompt;
    window.__warPwaPrompt = null;
  }
  updateSnapshot();

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    window.__warPwaPrompt = null;
    updateSnapshot();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    window.__warPwaPrompt = null;
    installed = true;
    updateSnapshot();
  });

  const mq = window.matchMedia?.('(display-mode: standalone)');
  mq?.addEventListener?.('change', (e) => {
    if (e.matches) {
      deferredPrompt = null;
      installed = true;
    }
    updateSnapshot();
  });
}

export async function triggerPwaInstall() {
  if (!deferredPrompt) return { outcome: 'unavailable' };
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  updateSnapshot();
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice?.outcome === 'accepted') {
      installed = true;
      updateSnapshot();
    }
    return { outcome: choice?.outcome ?? 'dismissed' };
  } catch {
    return { outcome: 'error' };
  }
}

function subscribe(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function getSnapshot() {
  return snapshot;
}

export function usePwaInstall() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
