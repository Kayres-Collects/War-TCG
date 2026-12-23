// Google Cast (Custom Web Receiver) + Browser Second-Screen Broadcast transport for War TCG TV Mode.
// Streams live game state from the Host's device to a Google TV or desktop TV Preview tab
// without requiring login on the TV or altering the mobile host/player experience.

export const CAST_NAMESPACE = 'urn:x-cast:com.wartcg.tv';
export const CASTABLE_MODES = new Set(['bracket', 'swiss', 'koth', 'life', 'movie']);
export const DEFAULT_CAST_APP_ID = '9A89A1B4';

const CAST_APP_ID_KEY = 'war-tcg:castAppId';
const SNAPSHOT_PREFIX = 'war-tcg:tvSnap:';

export function isCastableMode(mode) {
  return CASTABLE_MODES.has(mode);
}

export function getMatchConfirmStatus(actions, match) {
  if (!match) return null;
  if (match.result) return { aReady: true, bReady: true };
  let aReady = false;
  let bReady = false;
  for (const a of actions || []) {
    if (a.type === 'lock' && a.data?.tvReady && a.data?.matchId === match.id) {
      if (a.uid === match.a) aReady = true;
      if (a.uid === match.b) bReady = true;
    }
  }
  return { aReady, bReady };
}

// Returns the timestamp (ms) when the TV match timer should start counting down:
// prefers the latest phone-confirm timestamp across the active live matches so the clock
// never ticks down during intro animations or lock-in phases; falls back to fallbackStartMs
// (when the TV entered the live table screen) or earliest dealtAt.
export function getTvTimerStart(liveMatches, actions, fallbackStartMs = null) {
  const matches = (liveMatches || []).filter(Boolean);
  if (!matches.length) return null;
  const ids = new Set(matches.map((m) => m.id));
  let latestConfirm = 0;
  for (const a of actions || []) {
    if (a.type === 'lock' && a.data?.tvReady && ids.has(a.data?.matchId)) {
      const ts = typeof a.at === 'number' ? a.at : typeof a.at?.toMillis === 'function' ? a.at.toMillis() : 0;
      if (ts > latestConfirm) latestConfirm = ts;
    }
  }
  if (latestConfirm > 0) return latestConfirm;
  if (fallbackStartMs) return fallbackStartMs;
  const dealtTimes = matches.map((m) => m.dealtAt).filter(Boolean);
  return dealtTimes.length ? Math.min(...dealtTimes) : null;
}

export function getSavedCastAppId() {
  try {
    const saved = localStorage.getItem(CAST_APP_ID_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {
    // ignore
  }
  return (import.meta.env.VITE_CAST_APP_ID || DEFAULT_CAST_APP_ID).trim();
}

export function saveCastAppId(id) {
  const clean = String(id || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
  try {
    if (clean) localStorage.setItem(CAST_APP_ID_KEY, clean);
    else localStorage.removeItem(CAST_APP_ID_KEY);
  } catch {
    // ignore
  }
  return clean;
}

export function tvPreviewUrl(code) {
  const base = import.meta.env.BASE_URL || '/';
  return `${location.origin}${base}?tv=${encodeURIComponent(code)}`;
}

export function castReceiverUrl() {
  const base = import.meta.env.BASE_URL || '/';
  return `${location.origin}${base}?cast=1`;
}

// Detect whether the current page was opened as a TV screen (?tv=CODE) or Google Cast Receiver (?cast=1).
export function getTvRoute() {
  try {
    const p = new URLSearchParams(window.location.search);
    if (p.get('cast') === '1' || p.has('cast')) {
      return { active: true, isCast: true, code: (p.get('tv') || '').trim().toUpperCase() || null };
    }
    const tvCode = (p.get('tv') || '').trim().toUpperCase();
    if (tvCode) {
      return { active: true, isCast: false, code: tvCode };
    }
  } catch {
    // ignore
  }
  return { active: false, isCast: false, code: null };
}

// Serialize Firestore timestamps / objects cleanly for Cast & BroadcastChannel transport.
export function serializeTvPayload({ code, game, players, results, actions }) {
  const safeResults = {};
  for (const [k, v] of Object.entries(results || {})) {
    if (!v) continue;
    safeResults[k] = {
      a: v.a,
      b: v.b,
      winner: v.winner,
      score: v.score ?? '',
      reporter: v.reporter ?? null,
      confirmed: Boolean(v.confirmed),
      confirmedBy: v.confirmedBy ?? null,
      at: typeof v.at === 'number' ? v.at : v.at?.toMillis?.() ?? 0
    };
  }
  const safeActions = (actions || []).map((a) => ({
    id: a.id,
    uid: a.uid,
    type: a.type,
    round: a.round,
    data: a.data ?? {},
    at: typeof a.at === 'number' ? a.at : a.at?.toMillis?.() ?? 0
  }));
  const safePlayers = (players || []).map((p) => ({
    uid: p.uid,
    name: p.name,
    decks: p.decks ?? [],
    movies: p.movies ?? [],
    joinedAt: typeof p.joinedAt === 'number' ? p.joinedAt : p.joinedAt?.toMillis?.() ?? 0
  }));
  const safeGame = game
    ? {
        host: game.host,
        hostName: game.hostName,
        settings: game.settings,
        status: game.status,
        seed: game.seed ?? null,
        roster: game.roster ?? [],
        rosterUids: game.rosterUids ?? [],
        dropped: game.dropped ?? [],
        pool: game.pool ?? [],
        lives: game.lives ?? null,
        events: game.events ?? [],
        startedAt: game.startedAt ?? null,
        endedAt: game.endedAt ?? null
      }
    : null;

  return {
    type: 'state',
    code,
    game: safeGame,
    players: safePlayers,
    results: safeResults,
    actions: safeActions,
    ts: Date.now()
  };
}

// ---------- Google Cast Sender SDK loader ----------
let castSenderReadyPromise = null;

export function loadCastSenderSdk(appId) {
  if (!appId) return Promise.resolve({ available: false, reason: 'No Google Cast App ID configured.' });
  if (typeof window === 'undefined') return Promise.resolve({ available: false, reason: 'No window' });

  // Chrome / Edge / Android Chrome only
  if (castSenderReadyPromise) {
    return castSenderReadyPromise.then((res) => {
      if (res.available && window.cast?.framework?.CastContext) {
        try {
          window.cast.framework.CastContext.getInstance().setOptions({
            receiverApplicationId: appId,
            autoJoinPolicy: window.chrome?.cast?.AutoJoinPolicy?.ORIGIN_SCOPED
          });
        } catch {
          // ignore
        }
      }
      return res;
    });
  }

  castSenderReadyPromise = new Promise((resolve) => {
    const init = () => {
      try {
        const ctx = window.cast?.framework?.CastContext?.getInstance();
        if (!ctx) {
          resolve({ available: false, reason: 'Google Cast is not supported in this browser.' });
          return;
        }
        ctx.setOptions({
          receiverApplicationId: appId,
          autoJoinPolicy: window.chrome?.cast?.AutoJoinPolicy?.ORIGIN_SCOPED
        });
        resolve({ available: true, ctx });
      } catch (err) {
        resolve({ available: false, reason: err?.message || 'Could not initialize Google Cast.' });
      }
    };

    if (window.cast?.framework?.CastContext) {
      init();
      return;
    }

    const timeout = setTimeout(() => {
      resolve({ available: false, reason: 'Google Cast requires Chrome or Edge on desktop/Android.' });
    }, 5000);

    window.__onGCastApiAvailable = (isAvailable) => {
      clearTimeout(timeout);
      if (isAvailable) init();
      else resolve({ available: false, reason: 'Google Cast is not available on this device/browser.' });
    };

    if (!document.querySelector('script[data-war-cast-sender]')) {
      const s = document.createElement('script');
      s.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
      s.async = true;
      s.dataset.warCastSender = '1';
      s.onerror = () => {
        clearTimeout(timeout);
        resolve({ available: false, reason: 'Could not load Google Cast SDK.' });
      };
      document.head.appendChild(s);
    }
  });

  return castSenderReadyPromise;
}

// ---------- Host Broadcaster (Streams to both BroadcastChannel preview & Google Cast TV) ----------
export function createTvBroadcaster(code, { onCastStateChange, onPreviewCountChange } = {}) {
  let latestPayload = null;
  let channel = null;
  let previewAlive = false;
  let castConnected = false;
  let castDeviceName = '';
  let castSessionListener = null;

  const notifyCast = () => onCastStateChange?.({ connected: castConnected, deviceName: castDeviceName });

  const sendToCast = (msg) => {
    try {
      const session = window.cast?.framework?.CastContext?.getInstance?.()?.getCurrentSession?.();
      if (!session) return false;
      session.sendMessage(CAST_NAMESPACE, msg).catch(() => {});
      return true;
    } catch {
      return false;
    }
  };

  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(`war-tcg:tv:${code}`);
    channel.onmessage = (e) => {
      const msg = e.data;
      if (msg?.type === 'hello' || msg?.type === 'requestState') {
        previewAlive = true;
        onPreviewCountChange?.(true);
        if (latestPayload) {
          channel.postMessage(latestPayload);
        }
      } else if (msg?.type === 'bye') {
        previewAlive = false;
        onPreviewCountChange?.(false);
      }
    };
  }

  const bindCastContext = () => {
    try {
      const ctx = window.cast?.framework?.CastContext?.getInstance?.();
      if (!ctx || castSessionListener) return;
      const syncSession = () => {
        const session = ctx.getCurrentSession();
        castConnected = Boolean(session);
        castDeviceName = session?.getCastDevice?.()?.friendlyName || '';
        notifyCast();
        if (session && latestPayload) {
          sendToCast(latestPayload);
        }
      };
      castSessionListener = syncSession;
      ctx.addEventListener(window.cast.framework.CastContextEventType.SESSION_STATE_CHANGED, syncSession);
      syncSession();
    } catch {
      // ignore
    }
  };

  return {
    publish(payload) {
      latestPayload = payload;
      try {
        localStorage.setItem(`${SNAPSHOT_PREFIX}${code}`, JSON.stringify(payload));
      } catch {
        // ignore quota errors
      }
      if (channel) {
        try {
          channel.postMessage(payload);
        } catch {
          // ignore
        }
      }
      if (castConnected) {
        sendToCast(payload);
      }
    },

    sendCommand(cmd, extra = {}) {
      const msg = { type: 'command', cmd, ...extra, ts: Date.now() };
      if (channel) {
        try {
          channel.postMessage(msg);
        } catch {
          // ignore
        }
      }
      if (castConnected) {
        sendToCast(msg);
      }
    },

    async startCast(appId) {
      const res = await loadCastSenderSdk(appId);
      if (!res.available) throw new Error(res.reason || 'Google Cast is unavailable.');
      bindCastContext();
      const ctx = window.cast.framework.CastContext.getInstance();
      await ctx.requestSession();
      const session = ctx.getCurrentSession();
      castConnected = Boolean(session);
      castDeviceName = session?.getCastDevice?.()?.friendlyName || 'Google TV';
      notifyCast();
      if (session && latestPayload) {
        sendToCast(latestPayload);
      }
      return { connected: castConnected, deviceName: castDeviceName };
    },

    stopCast() {
      try {
        const session = window.cast?.framework?.CastContext?.getInstance?.()?.getCurrentSession?.();
        if (session) session.endSession(true);
      } catch {
        // ignore
      }
      castConnected = false;
      castDeviceName = '';
      notifyCast();
    },

    isPreviewAlive() {
      return previewAlive;
    },

    destroy() {
      if (channel) {
        try {
          channel.close();
        } catch {
          // ignore
        }
        channel = null;
      }
      if (castSessionListener) {
        try {
          window.cast?.framework?.CastContext?.getInstance?.()?.removeEventListener(
            window.cast.framework.CastContextEventType.SESSION_STATE_CHANGED,
            castSessionListener
          );
        } catch {
          // ignore
        }
        castSessionListener = null;
      }
    }
  };
}

// ---------- TV Receiver Connector (Used inside TvReceiverApp.jsx) ----------
export function connectTvReceiver({ code, isCast, onState, onCommand, onStatus }) {
  let channel = null;
  let disposed = false;

  if (isCast) {
    onStatus?.('Connecting to Google Cast…');
    const startCaf = () => {
      if (disposed) return;
      try {
        const ctx = window.cast?.framework?.CastReceiverContext?.getInstance();
        if (!ctx) {
          onStatus?.('Waiting for Cast host…');
          return;
        }
        ctx.addCustomMessageListener(CAST_NAMESPACE, (event) => {
          const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
          if (!data) return;
          if (data.type === 'state') {
            onStatus?.('Connected via Google Cast');
            onState?.(data);
          } else if (data.type === 'command') {
            onCommand?.(data);
          }
        });
        const options = new window.cast.framework.CastReceiverOptions();
        options.disableIdleTimeout = true;
        options.customNamespaces = { [CAST_NAMESPACE]: window.cast.framework.system.MessageType.JSON };
        ctx.start(options);
        onStatus?.('Ready — waiting for host game…');
      } catch (err) {
        onStatus?.(err?.message || 'Cast receiver error');
      }
    };

    if (window.cast?.framework?.CastReceiverContext) {
      startCaf();
    } else {
      const s = document.createElement('script');
      s.src = 'https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js';
      s.async = true;
      s.onload = startCaf;
      s.onerror = () => onStatus?.('Could not load Google Cast Receiver SDK.');
      document.head.appendChild(s);
    }

    return () => {
      disposed = true;
    };
  }

  // Local / Second-Screen Preview Mode (?tv=CODE)
  if (code) {
    // 1. Seed immediately from localStorage snapshot if present
    try {
      const raw = localStorage.getItem(`${SNAPSHOT_PREFIX}${code}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.type === 'state') {
          onStatus?.('Connected to host tab');
          onState?.(parsed);
        }
      }
    } catch {
      // ignore
    }

    // 2. Live BroadcastChannel subscription
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(`war-tcg:tv:${code}`);
      channel.onmessage = (e) => {
        const data = e.data;
        if (!data) return;
        if (data.type === 'state') {
          onStatus?.('Live · Synced with host');
          onState?.(data);
        } else if (data.type === 'command') {
          onCommand?.(data);
        }
      };
      channel.postMessage({ type: 'hello', code });
    }

    // 3. Fallback storage event listener (for cross-tab sync if BroadcastChannel is throttled)
    const onStorage = (e) => {
      if (e.key === `${SNAPSHOT_PREFIX}${code}` && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed?.type === 'state') {
            onStatus?.('Live · Synced with host');
            onState?.(parsed);
          }
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      disposed = true;
      window.removeEventListener('storage', onStorage);
      if (channel) {
        try {
          channel.postMessage({ type: 'bye', code });
          channel.close();
        } catch {
          // ignore
        }
      }
    };
  }

  return () => {
    disposed = true;
  };
}
