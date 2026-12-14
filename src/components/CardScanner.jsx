import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Check,
  ChevronDown,
  ChevronUp,
  Flashlight,
  FlashlightOff,
  ImagePlus,
  Layers,
  Loader2,
  Minus,
  Move,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ScanLine,
  Search,
  Sparkles,
  SunDim,
  SwitchCamera,
  Trash2,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { useAuth } from '../auth/context';
import { useBackClose } from '../hooks/useBackClose';
import { useCardDb } from '../hooks/useCardDb';
import { formatPrice, getCardPrice, pickCardPrice, usePrices } from '../hooks/usePrices';
import { useInventory } from '../inventory/context';
import { useSettings } from '../lib/settings';
import { CONDITIONS, buildCardIndex, conditionShort, money, today } from '../lib/inventory';
import {
  computeVideoGuideRect,
  descriptorDiff,
  extendScanIndexWithCustomCards,
  extractDescriptor,
  isBlankDescriptor,
  loadScanIndex,
  matchRegion,
  mergeExtraVectorsIntoScanIndex
} from '../lib/cardScanner';
import {
  decodeAdminScanEntries,
  decodeLocalScanEntries,
  fetchAdminScanSamples,
  reportScanMistake,
  saveLocalScanSample,
  subscribeLocalScanSamples
} from '../lib/scannerLearning';
import CardImage from './CardImage';

// WCS2 thresholds: require real score + separation over #2 so empty desks/playmats never false-lock,
// while glare-masked SR foils with strong separation still lock smoothly.
const AUTO_LOCK_SCORE = 0.74;
const AUTO_LOCK_STRONG = 0.84;
const AUTO_LOCK_MARGIN = 0.04;
const MARGIN_LOCK_SCORE = 0.68;
const MARGIN_LOCK_GAP = 0.085;
const BULK_LOCK_SCORE = 0.73;
const BULK_INSTANT_SCORE = 0.83;
const STABILITY_DIFF = 0.095;
const SLIDE_DETECT_DIFF = 0.16;
const SLIDE_SETTLE_MS = 180;
const VOTE_RESET_DIFF = 0.22;
const VOTE_DECAY = 0.78;

function isConfidentFrame(res, minScore) {
  if (!res?.best) return false;
  const s = res.best.score;
  const m = res.margin;
  return (s >= minScore && (m >= AUTO_LOCK_MARGIN || s >= AUTO_LOCK_STRONG)) || (s >= MARGIN_LOCK_SCORE && m >= MARGIN_LOCK_GAP);
}

// Rolling multi-frame candidate accumulator so foil glare shifting slightly across frames helps lock instead of resetting.
// Uses unweighted raw scores and requires real per-frame separation over #2 so stationary empty backgrounds can't false-lock.
function updateVotePool(pool, res) {
  if (pool.prevDesc && descriptorDiff(pool.prevDesc, res.desc) > VOTE_RESET_DIFF) {
    pool.map.clear();
  }
  pool.prevDesc = res.desc;

  for (const [id, entry] of pool.map) {
    entry.sum *= VOTE_DECAY;
    if (entry.sum < 0.2) pool.map.delete(id);
  }

  const hits = res.top ?? [];
  const topScore = res.best?.score ?? 0;
  const hasRealLead = topScore >= 0.65 && (res.margin >= 0.035 || topScore >= AUTO_LOCK_STRONG);

  if (hasRealLead) {
    for (let i = 0; i < Math.min(3, hits.length); i++) {
      const h = hits[i];
      if (h.score < 0.62) continue;
      const isWinner = i === 0;
      const prev = pool.map.get(h.id);
      if (prev) {
        prev.sum += h.score;
        if (isWinner) {
          prev.frames = Math.min(8, prev.frames + 1);
          prev.marginSum += res.margin;
          prev.lastTop = hits;
        }
        if (h.score > prev.bestScore) prev.bestScore = h.score;
      } else {
        pool.map.set(h.id, {
          id: h.id,
          sum: h.score,
          frames: isWinner ? 1 : 0,
          marginSum: isWinner ? res.margin : 0,
          bestScore: h.score,
          lastTop: hits
        });
      }
    }
  }

  let v1 = null;
  let v2 = null;
  for (const entry of pool.map.values()) {
    if (!v1 || entry.sum > v1.sum) {
      v2 = v1;
      v1 = entry;
    } else if (!v2 || entry.sum > v2.sum) {
      v2 = entry;
    }
  }

  const avgMargin = v1 && v1.frames > 0 ? v1.marginSum / v1.frames : 0;
  const voteLock =
    Boolean(v1) &&
    v1.frames >= 3 &&
    v1.bestScore >= 0.68 &&
    avgMargin >= 0.045 &&
    v1.sum >= (v2?.sum ?? 0) + 0.14;

  return { v1, v2, voteLock };
}

const BULK_BOX_KEY = 'war-tcg:bulk-box:v1';
const DEFAULT_BOX = { dx: 0, dy: 0, scale: 1 };

function clampBox(b) {
  const maxX = Math.max(80, Math.round((window.innerWidth || 390) * 0.42));
  const maxY = Math.max(100, Math.round((window.innerHeight || 760) * 0.34));
  return {
    dx: Math.round(Math.max(-maxX, Math.min(maxX, Number(b?.dx) || 0))),
    dy: Math.round(Math.max(-maxY, Math.min(maxY, Number(b?.dy) || 0))),
    scale: Number(Math.max(0.55, Math.min(1.45, Number(b?.scale) || 1)).toFixed(2))
  };
}

function loadSavedBox() {
  try {
    const raw = localStorage.getItem(BULK_BOX_KEY);
    if (!raw) return DEFAULT_BOX;
    return clampBox(JSON.parse(raw));
  } catch {
    return DEFAULT_BOX;
  }
}

function saveBox(box) {
  try {
    localStorage.setItem(BULK_BOX_KEY, JSON.stringify(box));
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

function buildZoomPresets(min, max) {
  if (!(max > min)) return [];
  const raw = [];
  if (min < 0.95) raw.push(Number(min.toFixed(1)));
  for (const c of [0.5, 0.7, 1, 1.5, 2, 3]) {
    if (c >= min - 0.02 && c <= max + 0.02) {
      raw.push(Number(Math.min(max, Math.max(min, c)).toFixed(1)));
    }
  }
  if (!raw.length) raw.push(Number(min.toFixed(1)));
  const unique = [];
  for (const v of raw.sort((a, b) => a - b)) {
    if (!unique.some((u) => Math.abs(u - v) < 0.14)) unique.push(v);
  }
  if (unique.length === 1 && max > unique[0] + 0.25) {
    unique.push(Number(Math.min(max, unique[0] * 1.5).toFixed(1)));
  }
  return unique.slice(0, 5);
}

function shortLensLabel(label, idx) {
  const s = (label || '').toLowerCase();
  if (/triple/.test(s)) return 'Triple';
  if (/dual\s*wide/.test(s)) return 'Dual';
  if (/ultra\s*wide|0\.5/.test(s)) return '0.5×';
  if (/tele/.test(s)) return 'Tele';
  if (/macro/.test(s)) return 'Macro';
  if (/back|rear|wide/.test(s)) return '1×';
  return `Lens ${idx + 1}`;
}

let audioCtx = null;
function playScanTick() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1320, audioCtx.currentTime + 0.06);
    gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.11);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.12);
  } catch {
    // ignore audio restrictions
  }
}

function donFinishTag(card) {
  const n = card?.name || '';
  if (/\(gold\)/i.test(n)) return 'Gold';
  if (/special foil/i.test(n)) return 'Sp. Foil';
  if (/foil/i.test(n)) return 'Foil';
  if (/alternate art|parallel/i.test(n)) return 'Alt';
  return 'Regular';
}

// Build a deduplicated list of alternate candidates: sibling printings (same baseId or donGroup) + top visual runner-ups.
function buildAlternatives(primaryCard, topHits, cardIndex) {
  if (!primaryCard) return [];
  const seen = new Set([primaryCard.id]);
  const out = [];
  const isDon = primaryCard.category === 'DON!!';
  const siblings = isDon
    ? (cardIndex.byDonGroup?.get(primaryCard.donGroup) ?? [])
    : (cardIndex.byBase.get(primaryCard.baseId) ?? []);
  for (const s of siblings) {
    if (!seen.has(s.id)) {
      seen.add(s.id);
      out.push({ card: s, tag: isDon ? donFinishTag(s) : s.isAlt ? 'Alt' : 'Base' });
    }
  }
  for (const h of topHits ?? []) {
    if (seen.has(h.id)) continue;
    const c = cardIndex.byId.get(h.id);
    if (c) {
      seen.add(c.id);
      out.push({ card: c, tag: `${Math.round(h.score * 100)}%` });
    }
  }
  return out.slice(0, 8);
}

export default function CardScanner({
  mode = 'lookup', // 'lookup' | 'bulk'
  defaultSectionId = '',
  auditContext = null,
  onInspect = null,
  onAddToInventory = null,
  onSavedBulk = null,
  onClose
}) {
  const isBulk = mode === 'bulk';
  const isAudit = isBulk && Boolean(auditContext);
  const { user, profile } = useAuth();
  const { cards, customCards, leakedCards } = useCardDb();
  const { prices } = usePrices();
  const { inventoryPriceMode } = useSettings();
  const inv = useInventory();
  const cardIndex = useMemo(() => buildCardIndex(cards), [cards]);

  const videoRef = useRef(null);
  const guideRef = useRef(null);
  const fileRef = useRef(null);
  const trackRef = useRef(null);
  const baseScanIndexRef = useRef(null);
  const scanIndexRef = useRef(null);
  const focusTimerRef = useRef(null);
  const focusRingTimerRef = useRef(null);
  const pinchRef = useRef(null);
  const boxDragRef = useRef(null);
  const lastBulkCaptureRef = useRef(null);
  const learnedToastTimerRef = useRef(null);

  const [indexReady, setIndexReady] = useState(false);
  const [adminSamples, setAdminSamples] = useState([]);
  const [localSamples, setLocalSamples] = useState([]);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideQuery, setOverrideQuery] = useState('');
  const [learnedToast, setLearnedToast] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [evConfig, setEvConfig] = useState(null); // { target, neutral }
  const [antiGlareEv, setAntiGlareEv] = useState(false);
  const [rearCameras, setRearCameras] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [activeDeviceId, setActiveDeviceId] = useState('');
  const [zoomRange, setZoomRange] = useState(null); // { min, max, step }
  const [zoomLevels, setZoomLevels] = useState([]);
  const [zoom, setZoom] = useState(1);
  const [focusRing, setFocusRing] = useState(null); // { x, y, key, note }
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [flash, setFlash] = useState(false);
  const [hint, setHint] = useState('Loading scanner…');
  const [liveScore, setLiveScore] = useState(0);

  // Lookup mode state: { card, originalCard, score, top, desc, glareRatio, learned }
  const [lookupMatch, setLookupMatch] = useState(null);

  // Bulk mode state
  const [targetSectionId, setTargetSectionId] = useState(() => defaultSectionId || inv.sections[0]?.id || '');
  const [defaultVariant, setDefaultVariant] = useState('Normal');
  const [defaultCond, setDefaultCond] = useState('Near Mint');
  const [queue, setQueue] = useState([]); // [{ key, card, variant, cond, qty, top }]
  const [lastScannedKey, setLastScannedKey] = useState(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [boxLayout, setBoxLayout] = useState(() => (isBulk ? loadSavedBox() : DEFAULT_BOX));
  const [adjustingBox, setAdjustingBox] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const updateBox = (nextOrFn) => {
    setBoxLayout((prev) => {
      const next = clampBox(typeof nextOrFn === 'function' ? nextOrFn(prev) : nextOrFn);
      saveBox(next);
      return next;
    });
  };

  const startBoxMove = (e) => {
    if (!adjustingBox) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    boxDragRef.current = {
      kind: 'move',
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startBox: boxLayout
    };
  };

  const startBoxResize = (sx, sy) => (e) => {
    if (!adjustingBox) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    boxDragRef.current = {
      kind: 'resize',
      sx,
      sy,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startBox: boxLayout
    };
  };

  const onBoxPointerMove = (e) => {
    const drag = boxDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (drag.kind === 'move') {
      updateBox({ ...drag.startBox, dx: drag.startBox.dx + dx, dy: drag.startBox.dy + dy });
    } else {
      // Corner pull outward grows scale, inward shrinks scale while keeping the 63:88 card aspect ratio.
      const delta = (dx * drag.sx + dy * drag.sy) / 210;
      updateBox({ ...drag.startBox, scale: drag.startBox.scale + delta });
    }
  };

  const endBoxDrag = (e) => {
    if (boxDragRef.current?.pointerId === e.pointerId) {
      e.stopPropagation();
      boxDragRef.current = null;
    }
  };

  // Guard closing when bulk queue has uncommitted scanned cards (used by both X and Back button).
  const requestClose = () => {
    if (saving) return false;
    if (isBulk && queue.length > 0) {
      setAdjustingBox(false);
      setReviewOpen(false);
      setConfirmDiscard(true);
      return false;
    }
    onClose();
    return true;
  };

  const handleBack = () => {
    if (saving) return false;
    if (overrideOpen) {
      setOverrideOpen(false);
      setOverrideQuery('');
      return false;
    }
    if (confirmDiscard) {
      setConfirmDiscard(false);
      return false;
    }
    if (adjustingBox) {
      setAdjustingBox(false);
      return false;
    }
    if (reviewOpen) {
      setReviewOpen(false);
      return false;
    }
    return requestClose();
  };

  useBackClose(handleBack);

  // Refs synced for the scanning loop without restarting camera stream
  const loopStateRef = useRef({
    paused: false,
    lookupLocked: false,
    muted: false,
    defaultVariant: 'Normal',
    defaultCond: 'Near Mint',
    reviewOpen: false,
    evAvailable: false,
    antiGlareEv: false
  });
  useEffect(() => {
    loopStateRef.current = {
      paused: paused || adjustingBox || confirmDiscard || overrideOpen,
      lookupLocked: !isBulk && Boolean(lookupMatch),
      muted,
      defaultVariant,
      defaultCond,
      reviewOpen,
      evAvailable: Boolean(evConfig),
      antiGlareEv
    };
  }, [paused, adjustingBox, confirmDiscard, overrideOpen, isBulk, lookupMatch, muted, defaultVariant, defaultCond, reviewOpen, evConfig, antiGlareEv]);

  // Keep the screen awake during hands-free stand scanning.
  useEffect(() => {
    let lock = null;
    let released = false;
    const requestLock = async () => {
      try {
        if (!released && navigator.wakeLock?.request) {
          lock = await navigator.wakeLock.request('screen');
        }
      } catch {
        // Wake Lock unavailable or denied
      }
    };
    requestLock();
    const onVis = () => {
      if (document.visibilityState === 'visible') requestLock();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      released = true;
      document.removeEventListener('visibilitychange', onVis);
      lock?.release?.().catch(() => {});
    };
  }, []);

  const streakRef = useRef({ id: null, count: 0, prevDesc: null });
  const votePoolRef = useRef({ map: new Map(), prevDesc: null });
  const bulkPhaseRef = useRef({ phase: 'ready', lockedDesc: null, armAt: 0 });
  const lastFrameDescRef = useRef(null);
  const latestResultRef = useRef(null);

  const triggerFeedback = () => {
    navigator.vibrate?.(35);
    if (!loopStateRef.current.muted) playScanTick();
    setFlash(true);
    setTimeout(() => setFlash(false), 260);
  };

  const addCardToQueue = (card, topHits) => {
    const variant = loopStateRef.current.defaultVariant;
    const cond = loopStateRef.current.defaultCond;
    const key = `${card.id}|${variant}|${cond}`;
    setQueue((prev) => {
      const idx = prev.findIndex((item) => item.key === key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1, top: topHits ?? next[idx].top };
        return next;
      }
      return [{ key, card, variant, cond, qty: 1, top: topHits ?? [] }, ...prev];
    });
    setLastScannedKey(key);
    return key;
  };

  const lockOnResult = (res) => {
    if (!res?.best) return;
    const card = cardIndex.byId.get(res.best.id);
    if (!card) return;
    streakRef.current = { id: null, count: 0, prevDesc: null };
    votePoolRef.current.map.clear();
    votePoolRef.current.prevDesc = null;
    triggerFeedback();
    if (isBulk) {
      const key = addCardToQueue(card, res.top);
      lastBulkCaptureRef.current = {
        key,
        guessedCard: card,
        score: res.best.score,
        glareRatio: res.glareRatio ?? 0,
        desc: res.desc
      };
      bulkPhaseRef.current = { phase: 'awaiting_slide', lockedDesc: res.desc, armAt: 0 };
      lastFrameDescRef.current = res.desc;
      setHint('Added! Slide next card under');
    } else {
      setLookupMatch({
        card,
        originalCard: card,
        score: res.best.score,
        top: res.top,
        desc: res.desc,
        glareRatio: res.glareRatio ?? 0,
        learned: false
      });
    }
  };

  const lockOnResultRef = useRef(lockOnResult);
  useEffect(() => {
    lockOnResultRef.current = lockOnResult;
  });

  // Load admin-curated live scanSamples from Firestore and subscribe to this device's private local learned overrides.
  useEffect(() => {
    let active = true;
    fetchAdminScanSamples()
      .then((list) => {
        if (active) setAdminSamples(list || []);
      })
      .catch(() => {});
    const unsubLocal = subscribeLocalScanSamples((list) => {
      if (active) setLocalSamples(list || []);
    });
    return () => {
      active = false;
      unsubLocal();
      clearTimeout(learnedToastTimerRef.current);
    };
  }, []);

  // Merge scan-index.bin + live admin scanSamples + unindexed custom/leaked cards + private local learned overrides.
  useEffect(() => {
    if (!indexReady || !baseScanIndexRef.current) return;
    let cancelled = false;
    (async () => {
      let merged = baseScanIndexRef.current;
      const adminEntries = decodeAdminScanEntries(adminSamples);
      if (adminEntries.length) {
        merged = mergeExtraVectorsIntoScanIndex(merged, adminEntries);
      }
      const unindexedCatalog = [...(customCards || []), ...(leakedCards || [])];
      if (unindexedCatalog.length) {
        merged = await extendScanIndexWithCustomCards(merged, unindexedCatalog);
      }
      const localEntries = decodeLocalScanEntries(localSamples);
      if (localEntries.length) {
        merged = mergeExtraVectorsIntoScanIndex(merged, localEntries);
      }
      if (!cancelled && merged) scanIndexRef.current = merged;
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [indexReady, adminSamples, customCards, leakedCards, localSamples]);

  // Load visual index + open rear camera
  useEffect(() => {
    let stream = null;
    let timer = null;
    let stopped = false;

    (async () => {
      try {
        const idx = await loadScanIndex();
        if (stopped) return;
        baseScanIndexRef.current = idx;
        scanIndexRef.current = idx;
        setIndexReady(true);
        setHint('Align a card inside the frame');
      } catch (err) {
        if (!stopped) setCameraError(err?.message || 'Couldn’t load the card scanner index.');
        return;
      }

      try {
        const videoConstraints = selectedDeviceId
          ? { deviceId: { exact: selectedDeviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
          : { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } };
        stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
      } catch {
        if (!stopped) {
          setCameraError('Couldn’t access the camera. Allow camera permission in browser settings, or pick a photo below.');
        }
        return;
      }

      if (stopped) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const track = stream.getVideoTracks()[0] ?? null;
      trackRef.current = track;
      const settings = track?.getSettings?.() ?? {};
      if (settings.deviceId) setActiveDeviceId(settings.deviceId);

      // Discover all rear lenses (Ultra Wide 0.5x, Wide 1x, Triple/Dual, Telephoto) once permission is granted.
      navigator.mediaDevices
        .enumerateDevices?.()
        .then((devices) => {
          if (stopped) return;
          const cams = devices.filter(
            (d) => d.kind === 'videoinput' && !/front|user|selfie|facetime|truedepth/i.test(d.label || '')
          );
          if (cams.length > 1) {
            setRearCameras(
              cams.map((d, i) => ({
                id: d.deviceId,
                label: shortLensLabel(d.label, i)
              }))
            );
          }
        })
        .catch(() => {});

      const caps = track?.getCapabilities?.() ?? {};
      setTorchSupported(Boolean(caps.torch));
      setTorchOn(false);

      if (caps.exposureCompensation && caps.exposureCompensation.min < -0.1 && caps.exposureCompensation.max >= 0) {
        const { min, max, step } = caps.exposureCompensation;
        const desired = Math.max(min, -0.8);
        const snapped = step > 0 ? Math.round(desired / step) * step : desired;
        const target = Number(Math.max(min, Math.min(max, snapped)).toFixed(2));
        const neutral = Number(Math.max(min, Math.min(max, settings.exposureCompensation ?? 0)).toFixed(2));
        setEvConfig({ target, neutral });
        setAntiGlareEv(false);
      } else {
        setEvConfig(null);
        setAntiGlareEv(false);
      }

      if (caps.zoom && caps.zoom.max > caps.zoom.min) {
        const min = caps.zoom.min;
        const max = caps.zoom.max;
        setZoomRange({ min, max, step: caps.zoom.step || 0.1 });
        setZoomLevels(buildZoomPresets(min, max));
        const curZoom = settings.zoom;
        setZoom(typeof curZoom === 'number' ? Number(curZoom.toFixed(1)) : Number(Math.max(min, Math.min(max, 1)).toFixed(1)));
      } else {
        setZoomRange(null);
        setZoomLevels([]);
        setZoom(1);
      }

      if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
        track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
      }

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => {});
      }

      const clearVoting = () => {
        streakRef.current = { id: null, count: 0, prevDesc: null };
        votePoolRef.current.map.clear();
        votePoolRef.current.prevDesc = null;
      };

      const glareHint = (st, res, fallback) => {
        if (res.glareRatio >= 0.18) {
          return st.evAvailable && !st.antiGlareEv
            ? 'Heavy glare — tap Anti-Glare or tilt slightly'
            : 'Glare detected — tilt slightly';
        }
        return fallback;
      };

      const tick = () => {
        if (stopped) return;
        const st = loopStateRef.current;
        const idx = scanIndexRef.current;
        const v = videoRef.current;
        const g = guideRef.current;
        let nextDelay = isBulk ? 110 : 150;

        if (!st.paused && !st.lookupLocked && !st.reviewOpen && idx && v && g && v.readyState >= 2 && v.videoWidth) {
          const rect = computeVideoGuideRect(v, g);
          if (rect && rect.w > 40 && rect.h > 40) {
            if (isBulk) {
              // Fast ~0.4ms WCS2 sample for hands-free slide-out / settle detection.
              const quickDesc = extractDescriptor(
                v,
                rect.x + rect.w * 0.05,
                rect.y + rect.h * 0.05,
                rect.w * 0.9,
                rect.h * 0.9
              );
              const bp = bulkPhaseRef.current;

              if (bp.phase === 'awaiting_slide') {
                const slid = isBlankDescriptor(quickDesc) || descriptorDiff(bp.lockedDesc, quickDesc) > SLIDE_DETECT_DIFF;
                if (slid) {
                  bulkPhaseRef.current = { phase: 'settling', lockedDesc: null, armAt: Date.now() + SLIDE_SETTLE_MS };
                  lastFrameDescRef.current = quickDesc;
                  clearVoting();
                  setLiveScore(0);
                  setHint('Next card…');
                }
                timer = setTimeout(tick, 70);
                return;
              }

              if (bp.phase === 'settling') {
                lastFrameDescRef.current = quickDesc;
                if (Date.now() >= bp.armAt) {
                  bulkPhaseRef.current = { phase: 'ready', lockedDesc: null, armAt: 0 };
                }
                timer = setTimeout(tick, 70);
                return;
              }

              if (isBlankDescriptor(quickDesc)) {
                lastFrameDescRef.current = null;
                clearVoting();
                setLiveScore(0);
                setHint(
                  quickDesc.glareRatio > 0.62
                    ? glareHint(st, quickDesc, 'Slide a card under the frame')
                    : 'Slide a card under the frame'
                );
                timer = setTimeout(tick, 85);
                return;
              }

              const motion = lastFrameDescRef.current ? descriptorDiff(lastFrameDescRef.current, quickDesc) : 1;
              lastFrameDescRef.current = quickDesc;
              if (motion > STABILITY_DIFF) {
                clearVoting();
                setLiveScore(0);
                setHint('Settling…');
                timer = setTimeout(tick, 80);
                return;
              }

              // Card has stopped moving under the camera — run full glare-masked WCS2 match.
              const res = matchRegion(idx, v, rect);
              latestResultRef.current = res;

              if (res.isBlank || !res.best) {
                setLiveScore(0);
                clearVoting();
                setHint(
                  res.glareRatio > 0.62
                    ? glareHint(st, res, 'Slide a card under the frame')
                    : 'Slide a card under the frame'
                );
              } else {
                setLiveScore(res.best.score);
                const strongMargin = res.margin >= AUTO_LOCK_MARGIN || res.best.score >= AUTO_LOCK_STRONG;
                const { v1, voteLock } = updateVotePool(votePoolRef.current, res);

                if (res.best.score >= BULK_INSTANT_SCORE && strongMargin) {
                  clearVoting();
                  lockOnResultRef.current(res);
                } else if (isConfidentFrame(res, BULK_LOCK_SCORE)) {
                  const prev = streakRef.current;
                  const nextCount = prev.id === res.best.id ? prev.count + 1 : 1;
                  streakRef.current = { id: res.best.id, count: nextCount, prevDesc: res.desc };
                  if (nextCount >= 2 || voteLock) {
                    const winner = voteLock && v1 ? { ...res, best: { id: v1.id, score: v1.bestScore }, top: v1.lastTop } : res;
                    clearVoting();
                    lockOnResultRef.current(winner);
                  } else {
                    setHint('Locking…');
                  }
                } else if (voteLock && v1) {
                  const winner = { ...res, best: { id: v1.id, score: v1.bestScore }, top: v1.lastTop };
                  clearVoting();
                  lockOnResultRef.current(winner);
                } else {
                  streakRef.current = { id: null, count: 0, prevDesc: res.desc };
                  setHint(
                    v1 && v1.frames >= 2
                      ? 'Locking through foil…'
                      : glareHint(st, res, res.best.score >= 0.6 ? 'Adjust lighting or center card' : 'Slide a card under the frame')
                  );
                }
              }
            } else {
              const res = matchRegion(idx, v, rect);
              latestResultRef.current = res;

              if (res.isBlank || !res.best) {
                setLiveScore(0);
                clearVoting();
                setHint(
                  res.glareRatio > 0.62
                    ? glareHint(st, res, 'Align a card inside the frame')
                    : 'Align a card inside the frame'
                );
              } else {
                setLiveScore(res.best.score);
                const confident = isConfidentFrame(res, AUTO_LOCK_SCORE);
                const { v1, voteLock } = updateVotePool(votePoolRef.current, res);

                if (confident) {
                  const prev = streakRef.current;
                  const steady = prev.prevDesc && descriptorDiff(prev.prevDesc, res.desc) < STABILITY_DIFF;
                  const sameCard = prev.id === res.best.id;
                  const nextCount = sameCard && steady ? prev.count + 1 : 1;
                  streakRef.current = { id: res.best.id, count: nextCount, prevDesc: res.desc };

                  if (nextCount >= 2 || voteLock) {
                    const winner = voteLock && v1 ? { ...res, best: { id: v1.id, score: v1.bestScore }, top: v1.lastTop } : res;
                    clearVoting();
                    lockOnResultRef.current(winner);
                  } else {
                    setHint('Hold steady…');
                  }
                } else if (voteLock && v1) {
                  const winner = { ...res, best: { id: v1.id, score: v1.bestScore }, top: v1.lastTop };
                  clearVoting();
                  lockOnResultRef.current(winner);
                } else {
                  streakRef.current = { id: null, count: 0, prevDesc: res.desc };
                  setHint(
                    v1 && v1.frames >= 2
                      ? 'Hold steady…'
                      : glareHint(st, res, res.best.score >= 0.56 ? 'Move closer or tilt to reduce glare' : 'Align a card inside the frame')
                  );
                }
              }
            }
          }
        }
        timer = setTimeout(tick, nextDelay);
      };

      timer = setTimeout(tick, 180);
    })();

    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(focusTimerRef.current);
      clearTimeout(focusRingTimerRef.current);
      trackRef.current = null;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [isBulk, selectedDeviceId]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      // torch not controllable on this device
    }
  };

  const toggleAntiGlareEv = async () => {
    const track = trackRef.current;
    if (!track || !evConfig) return;
    const next = !antiGlareEv;
    const val = next ? evConfig.target : evConfig.neutral;
    try {
      await track.applyConstraints({ advanced: [{ exposureCompensation: val }] });
      setAntiGlareEv(next);
    } catch {
      try {
        await track.applyConstraints({ exposureCompensation: val });
        setAntiGlareEv(next);
      } catch {
        // exposure compensation not controllable on this device
      }
    }
  };

  const applyZoom = async (target) => {
    const track = trackRef.current;
    if (!track || !zoomRange) return;
    const clamped = Number(Math.max(zoomRange.min, Math.min(zoomRange.max, target)).toFixed(2));
    try {
      await track.applyConstraints({ advanced: [{ zoom: clamped }] });
      setZoom(Number(clamped.toFixed(1)));
    } catch {
      try {
        await track.applyConstraints({ zoom: clamped });
        setZoom(Number(clamped.toFixed(1)));
      } catch {
        // zoom not controllable on this device
      }
    }
  };

  const cycleLens = () => {
    if (rearCameras.length < 2) return;
    const curId = selectedDeviceId || activeDeviceId;
    const idx = rearCameras.findIndex((c) => c.id === curId);
    const next = rearCameras[(idx + 1) % rearCameras.length];
    if (next) setSelectedDeviceId(next.id);
  };

  // Two-finger pinch-to-zoom (zoom out down to zoomRange.min and zoom in up to zoomRange.max).
  const onTouchStart = (e) => {
    if (adjustingBox || confirmDiscard) return;
    if (e.touches.length === 2 && zoomRange) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = { dist: Math.hypot(dx, dy) || 1, startZoom: zoom };
    }
  };

  const onTouchMove = (e) => {
    const pinch = pinchRef.current;
    if (!pinch || e.touches.length !== 2 || !zoomRange) return;
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    const ratio = (Math.hypot(dx, dy) || pinch.dist) / pinch.dist;
    applyZoom(pinch.startZoom * ratio);
  };

  const onTouchEnd = (e) => {
    if (e.touches.length < 2) pinchRef.current = null;
  };

  // Tap anywhere on the viewfinder to refocus the camera at that point (when hardware supports it).
  const onTapFocus = async (e) => {
    if (cameraError || adjustingBox || confirmDiscard || pinchRef.current || !e.isPrimary) return;
    const container = e.currentTarget.getBoundingClientRect();
    const rx = e.clientX - container.left;
    const ry = e.clientY - container.top;

    const track = trackRef.current;
    const video = videoRef.current;
    const caps = track?.getCapabilities?.() ?? {};
    const modes = Array.isArray(caps.focusMode) ? caps.focusMode : [];
    const canHardwareFocus = modes.length > 0 || 'pointsOfInterest' in caps;

    setFocusRing({
      x: rx,
      y: ry,
      key: Date.now(),
      note: canHardwareFocus ? 'Focusing…' : 'Auto-focus managed by browser'
    });
    clearTimeout(focusRingTimerRef.current);
    focusRingTimerRef.current = setTimeout(() => setFocusRing(null), canHardwareFocus ? 850 : 1400);

    if (!track || !video || !video.videoWidth || !video.videoHeight || !canHardwareFocus) return;

    // Map viewport tap into normalized 0..1 video sensor coordinates accounting for object-cover crop.
    const vr = video.getBoundingClientRect();
    const scale = Math.max(vr.width / video.videoWidth, vr.height / video.videoHeight);
    const drawnW = video.videoWidth * scale;
    const drawnH = video.videoHeight * scale;
    const offsetX = (drawnW - vr.width) / 2;
    const offsetY = (drawnH - vr.height) / 2;
    const nx = Math.max(0, Math.min(1, (e.clientX - vr.left + offsetX) / drawnW));
    const ny = Math.max(0, Math.min(1, (e.clientY - vr.top + offsetY) / drawnH));

    const poi = [{ x: nx, y: ny }];
    clearTimeout(focusTimerRef.current);

    try {
      if (modes.includes('single-shot')) {
        await track.applyConstraints({ advanced: [{ focusMode: 'single-shot', pointsOfInterest: poi }] });
        if (modes.includes('continuous')) {
          focusTimerRef.current = setTimeout(() => {
            trackRef.current?.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
          }, 750);
        }
      } else if (modes.includes('continuous') && modes.includes('manual')) {
        // Many Android cameras ignore continuous->continuous; briefly pulsing manual forces a fresh AF sweep.
        await track.applyConstraints({ advanced: [{ focusMode: 'manual', pointsOfInterest: poi }] });
        focusTimerRef.current = setTimeout(() => {
          trackRef.current?.applyConstraints({ advanced: [{ focusMode: 'continuous', pointsOfInterest: poi }] }).catch(() => {});
        }, 160);
      } else if (modes.includes('continuous')) {
        await track.applyConstraints({ advanced: [{ focusMode: 'continuous', pointsOfInterest: poi }] });
      } else {
        await track.applyConstraints({ advanced: [{ pointsOfInterest: poi }] });
      }
    } catch {
      // Fallback: try refocusing without pointsOfInterest for cameras that reject POI constraints.
      if (modes.includes('single-shot')) {
        track.applyConstraints({ advanced: [{ focusMode: 'single-shot' }] }).catch(() => {});
        if (modes.includes('continuous')) {
          focusTimerRef.current = setTimeout(() => {
            trackRef.current?.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
          }, 750);
        }
      } else if (modes.includes('continuous') && modes.includes('manual')) {
        track.applyConstraints({ advanced: [{ focusMode: 'manual' }] }).catch(() => {});
        focusTimerRef.current = setTimeout(() => {
          trackRef.current?.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        }, 160);
      }
    }
  };

  // Manual shutter: force-captures the current camera frame immediately.
  const captureNow = () => {
    const idx = scanIndexRef.current;
    const v = videoRef.current;
    const g = guideRef.current;
    if (!idx || !v || !g || v.readyState < 2 || !v.videoWidth) return;
    const rect = computeVideoGuideRect(v, g);
    if (!rect) return;
    const res = matchRegion(idx, v, rect, { insets: [0.05, 0.09, 0.015, 0.13] });
    if (res.best) {
      lockOnResult(res);
    } else {
      setHint('Couldn’t see a card clearly — try better lighting');
    }
  };

  // Photo upload fallback (great for desktop or scanning saved photos).
  const onPickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const idx = scanIndexRef.current ?? (await loadScanIndex());
      scanIndexRef.current = idx;
      const url = URL.createObjectURL(file);
      const img = await new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => reject(new Error('Could not read image.'));
        im.src = url;
      });
      URL.revokeObjectURL(url);
      const res = matchRegion(
        idx,
        img,
        { x: 0, y: 0, w: img.naturalWidth || img.width, h: img.naturalHeight || img.height },
        { insets: [0.05, 0.09, 0.015, 0.14] }
      );
      if (res.best) lockOnResult(res);
      else setHint('No matching card found in that photo.');
    } catch {
      setHint('Couldn’t read that photo.');
    }
  };

  // Bulk queue helpers
  const totalQueued = useMemo(() => queue.reduce((n, it) => n + it.qty, 0), [queue]);
  const totalQueuedValue = useMemo(
    () =>
      queue.reduce((sum, it) => {
        const unit = pickCardPrice(getCardPrice(prices, it.card.id, it.variant), inventoryPriceMode) ?? 0;
        return sum + unit * it.qty;
      }, 0),
    [queue, prices, inventoryPriceMode]
  );
  const lastScanned = useMemo(
    () => queue.find((it) => it.key === lastScannedKey) ?? queue[0] ?? null,
    [queue, lastScannedKey]
  );

  const updateQueueItem = (key, updater) => {
    setQueue((prev) => {
      const next = [];
      for (const it of prev) {
        if (it.key !== key) {
          next.push(it);
          continue;
        }
        const updated = updater(it);
        if (!updated || updated.qty <= 0) continue;
        const newKey = `${updated.card.id}|${updated.variant}|${updated.cond}`;
        const existingIdx = next.findIndex((x) => x.key === newKey);
        if (existingIdx >= 0) {
          next[existingIdx] = { ...next[existingIdx], qty: next[existingIdx].qty + updated.qty };
        } else {
          next.push({ ...updated, key: newKey });
        }
      }
      return next;
    });
  };

  const showLearnedNotice = (msg) => {
    setLearnedToast(msg);
    clearTimeout(learnedToastTimerRef.current);
    learnedToastTimerRef.current = setTimeout(() => setLearnedToast(''), 3200);
  };

  const learnAndReport = ({ guessedCard, correctCard, desc, score, glareRatio }) => {
    if (!correctCard) return;
    let learnedOk = false;
    if (desc) {
      const res = saveLocalScanSample({ card: correctCard, desc });
      learnedOk = res.saved;
    }
    if (guessedCard && guessedCard.id !== correctCard.id) {
      reportScanMistake({
        guessedCard,
        correctCard,
        score,
        glareRatio,
        mode: isBulk ? 'bulk' : 'lookup',
        user,
        profile
      }).catch(() => {});
    }
    showLearnedNotice(
      learnedOk
        ? `Learned ${correctCard.baseId} locally for future scans`
        : `Updated to ${correctCard.baseId}`
    );
  };

  const swapLastCard = (newCard) => {
    if (!lastScanned) return;
    const oldKey = lastScanned.key;
    const newKey = `${newCard.id}|${lastScanned.variant}|${lastScanned.cond}`;
    const cap = lastBulkCaptureRef.current;
    if (cap && cap.key === oldKey) {
      learnAndReport({
        guessedCard: cap.guessedCard,
        correctCard: newCard,
        desc: cap.desc,
        score: cap.score,
        glareRatio: cap.glareRatio
      });
      lastBulkCaptureRef.current = { ...cap, key: newKey };
    }
    updateQueueItem(oldKey, (it) => ({ ...it, card: newCard }));
    setLastScannedKey(newKey);
  };

  const applyLookupOverride = (newCard) => {
    if (!lookupMatch || !newCard) return;
    learnAndReport({
      guessedCard: lookupMatch.originalCard || lookupMatch.card,
      correctCard: newCard,
      desc: lookupMatch.desc,
      score: lookupMatch.score,
      glareRatio: lookupMatch.glareRatio
    });
    setLookupMatch((m) => (m ? { ...m, card: newCard, learned: true } : null));
  };

  const handleOverridePick = (newCard) => {
    if (!newCard) return;
    if (isBulk) {
      swapLastCard(newCard);
    } else {
      applyLookupOverride(newCard);
    }
    setOverrideOpen(false);
    setOverrideQuery('');
  };

  const saveBulkQueue = async () => {
    if (!queue.length || saving) return;
    if (isAudit && auditContext?.onFinish) {
      auditContext.onFinish(queue);
      onClose();
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      const secId = targetSectionId || inv.sections[0]?.id || null;
      const items = queue.map((it) => ({
        card: it.card.id,
        num: it.card.baseId,
        name: it.card.name,
        variant: it.variant,
        cond: it.cond,
        grade: '',
        qty: it.qty,
        price: 0,
        cost: 0,
        added: today()
      }));
      await inv.importItems({
        mode: 'add',
        targets: [{ sectionId: secId, newName: secId ? '' : 'My Collection', items }]
      });
      onSavedBulk?.(totalQueued);
      onClose();
    } catch (err) {
      setSaveError(err?.message || 'Couldn’t save scanned cards. Check your connection and try again.');
      setSaving(false);
    }
  };

  const targetSectionName = isAudit
    ? auditContext.sectionName
    : (inv.sections.find((s) => s.id === targetSectionId)?.name ?? inv.sections[0]?.name ?? 'My Collection');

  const lookupAlts = useMemo(
    () => (lookupMatch ? buildAlternatives(lookupMatch.card, lookupMatch.top, cardIndex) : []),
    [lookupMatch, cardIndex]
  );
  const lastScannedAlts = useMemo(
    () => (lastScanned ? buildAlternatives(lastScanned.card, lastScanned.top, cardIndex) : []),
    [lastScanned, cardIndex]
  );

  const overrideMatches = useMemo(() => {
    if (!overrideOpen) return [];
    const q = overrideQuery.trim().toLowerCase();
    if (!q) {
      const alts = isBulk ? lastScannedAlts : lookupAlts;
      return alts.map((a) => a.card);
    }
    const exact = [];
    const partial = [];
    const seen = new Set();
    for (const c of cards) {
      if (seen.has(c.id)) continue;
      const idLow = c.id.toLowerCase();
      const baseLow = (c.baseId || '').toLowerCase();
      const nameLow = (c.name || '').toLowerCase();
      const promoLow = (c.promoLabel || '').toLowerCase();
      if (idLow === q || baseLow === q) {
        seen.add(c.id);
        exact.push(c);
      } else if (idLow.includes(q) || baseLow.includes(q) || nameLow.includes(q) || promoLow.includes(q)) {
        seen.add(c.id);
        partial.push(c);
      }
      if (exact.length + partial.length >= 40) break;
    }
    return [...exact, ...partial].slice(0, 28);
  }, [overrideOpen, overrideQuery, isBulk, lastScannedAlts, lookupAlts, cards]);

  const frameBorder = flash
    ? 'border-emerald-400 shadow-[0_0_30px_rgba(52,211,153,0.75)]'
    : liveScore >= MARGIN_LOCK_SCORE
      ? 'border-amber-300 shadow-[0_0_24px_rgba(252,211,77,0.45)]'
      : 'border-white/80';

  return createPortal(
    <div className="fixed inset-0 z-[90] overflow-hidden bg-black text-white animate-fade-in" role="dialog" aria-label="Card scanner">
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickPhoto} />

      {/* Fullscreen camera video */}
      <video ref={videoRef} playsInline muted className="absolute inset-0 h-full w-full object-cover" />

      {/* Top Controls Bar */}
      <header className="absolute inset-x-0 top-0 z-20 space-y-2 bg-gradient-to-b from-black/85 via-black/55 to-transparent px-4 pb-4 pt-[max(0.85rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-blood-500/25 text-blood-300 ring-1 ring-blood-500/40">
              <ScanLine className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-black leading-tight">{isBulk ? 'Bulk Scan to Inventory' : 'Card Lookup Scanner'}</p>
              <p className="text-[11px] font-semibold text-zinc-300">
                {adjustingBox ? 'Drag box to move · drag corners or slide to resize' : hint}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {isBulk && !cameraError && (
              <button
                type="button"
                onClick={() => {
                  setReviewOpen(false);
                  setAdjustingBox((a) => !a);
                }}
                aria-label={adjustingBox ? 'Finish adjusting scan box' : 'Move and resize scan box'}
                title="Move & resize scan box"
                className={`rounded-full p-2 ring-1 backdrop-blur transition ${
                  adjustingBox ? 'bg-sky-400 text-ink-950 ring-sky-300' : 'bg-black/60 text-white ring-white/15'
                }`}
              >
                <Move className="h-4 w-4" />
              </button>
            )}
            {evConfig && !cameraError && (
              <button
                type="button"
                onClick={toggleAntiGlareEv}
                aria-pressed={antiGlareEv}
                aria-label={antiGlareEv ? 'Turn off Anti-Glare exposure' : 'Turn on Anti-Glare exposure'}
                title="Anti-Glare exposure"
                className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-2 text-[11px] font-black ring-1 backdrop-blur transition ${
                  antiGlareEv ? 'bg-amber-400 text-ink-950 ring-amber-300' : 'bg-black/60 text-white ring-white/15'
                }`}
              >
                <SunDim className="h-4 w-4 shrink-0" />
                <span>Anti-Glare</span>
              </button>
            )}
            {torchSupported && (
              <button
                type="button"
                onClick={toggleTorch}
                aria-label={torchOn ? 'Turn flashlight off' : 'Turn flashlight on'}
                className={`rounded-full p-2 ring-1 backdrop-blur transition ${
                  torchOn ? 'bg-amber-400 text-ink-950 ring-amber-300' : 'bg-black/60 text-white ring-white/15'
                }`}
              >
                {torchOn ? <Flashlight className="h-4 w-4" /> : <FlashlightOff className="h-4 w-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute scan sound' : 'Mute scan sound'}
              className="rounded-full bg-black/60 p-2 text-white ring-1 ring-white/15 backdrop-blur"
            >
              {muted ? <VolumeX className="h-4 w-4 text-zinc-400" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              aria-label="Scan from photo"
              title="Scan from photo"
              className="rounded-full bg-black/60 p-2 text-white ring-1 ring-white/15 backdrop-blur"
            >
              <ImagePlus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={requestClose}
              aria-label="Close scanner"
              className="rounded-full bg-black/60 p-2 text-white ring-1 ring-white/15 backdrop-blur"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Bulk mode target section & default variant/condition controls */}
        {isBulk && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {isAudit ? (
              <>
                <span className="max-w-[12rem] truncate rounded-full bg-sky-500/20 px-3 py-1 text-xs font-black text-sky-200 ring-1 ring-sky-400/40 backdrop-blur">
                  Auditing: {auditContext.sectionName}
                </span>
                <span className="rounded-full bg-black/70 px-2.5 py-1 text-xs font-bold text-zinc-200 ring-1 ring-white/20 tabular-nums backdrop-blur">
                  {(auditContext.existingTotal ?? 0) + totalQueued} / {auditContext.expectedTotal} expected
                </span>
              </>
            ) : (
              <>
                {inv.sections.length > 0 ? (
                  <select
                    value={targetSectionId}
                    onChange={(e) => setTargetSectionId(e.target.value)}
                    aria-label="Target location"
                    className="max-w-[10rem] truncate rounded-full bg-black/70 px-3 py-1 text-xs font-bold text-white ring-1 ring-white/20 backdrop-blur focus:outline-none"
                  >
                    {inv.sections.map((s) => (
                      <option key={s.id} value={s.id} className="bg-ink-900 text-white">
                        {s.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="rounded-full bg-black/70 px-3 py-1 text-xs font-bold text-zinc-200 ring-1 ring-white/20">
                    My Collection
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => setDefaultVariant((v) => (v === 'Normal' ? 'Foil' : 'Normal'))}
                  className={`rounded-full px-2.5 py-1 text-xs font-black ring-1 backdrop-blur transition ${
                    defaultVariant === 'Foil'
                      ? 'bg-amber-400/25 text-amber-300 ring-amber-400/50'
                      : 'bg-black/70 text-zinc-200 ring-white/20'
                  }`}
                >
                  {defaultVariant}
                </button>

                <select
                  value={defaultCond}
                  onChange={(e) => setDefaultCond(e.target.value)}
                  aria-label="Default condition"
                  className="rounded-full bg-black/70 px-2.5 py-1 text-xs font-bold text-zinc-200 ring-1 ring-white/20 backdrop-blur focus:outline-none"
                >
                  {CONDITIONS.map((c) => (
                    <option key={c.name} value={c.name} className="bg-ink-900 text-white">
                      {c.short}
                    </option>
                  ))}
                </select>
              </>
            )}

            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className={`ml-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ring-1 backdrop-blur ${
                paused ? 'bg-amber-400 text-ink-950 ring-amber-300' : 'bg-black/70 text-zinc-200 ring-white/20'
              }`}
            >
              {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
              {paused ? 'Resume' : 'Pause'}
            </button>
          </div>
        )}
      </header>

      {/* Center 63:88 One Piece Card Guide Frame — fixed position so bottom tray changes never shift the box */}
      <div
        onPointerDown={onTapFocus}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        className={`absolute inset-0 z-10 flex items-center justify-center px-6 ${isBulk ? 'pt-20 pb-44' : 'pt-14 pb-24'} ${
          zoomRange || adjustingBox ? 'touch-none' : 'touch-manipulation'
        }`}
      >
        {cameraError ? (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="relative z-10 w-full max-w-xs space-y-3 rounded-3xl bg-ink-900/95 p-5 text-center ring-1 ring-white/15 backdrop-blur"
          >
            <CameraOff className="mx-auto h-10 w-10 text-blood-400" />
            <p className="text-sm text-zinc-300">{cameraError}</p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex items-center justify-center gap-1.5 rounded-2xl bg-blood-600 py-3 text-xs font-black text-white"
              >
                <ImagePlus className="h-4 w-4" /> Pick photo
              </button>
              <button type="button" onClick={requestClose} className="rounded-2xl bg-ink-800 py-3 text-xs font-bold text-zinc-200">
                Close
              </button>
            </div>
          </div>
        ) : (
          <>
            <div
              className="relative"
              style={isBulk ? { transform: `translate3d(${boxLayout.dx}px, ${boxLayout.dy}px, 0)` } : undefined}
            >
              <div
                ref={guideRef}
                onPointerDown={adjustingBox ? startBoxMove : undefined}
                onPointerMove={adjustingBox ? onBoxPointerMove : undefined}
                onPointerUp={adjustingBox ? endBoxDrag : undefined}
                onPointerCancel={adjustingBox ? endBoxDrag : undefined}
                className={`relative aspect-[63/88] rounded-2xl border-[3px] transition-colors duration-150 ${
                  adjustingBox
                    ? 'cursor-move touch-none border-dashed border-sky-400 shadow-[0_0_24px_rgba(56,189,248,0.55)]'
                    : `pointer-events-none ${frameBorder}`
                }`}
                style={{
                  width: isBulk
                    ? `min(90vw, calc(min(58vw, 250px, 30vh) * ${boxLayout.scale}))`
                    : 'min(58vw, 250px, 34vh)',
                  boxShadow: '0 0 0 100vmax rgba(0, 0, 0, 0.52)'
                }}
              >
                {!indexReady && (
                  <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/40">
                    <Loader2 className="h-7 w-7 animate-spin text-blood-400" />
                  </div>
                )}
                {flash && !adjustingBox && (
                  <div className="absolute inset-0 grid place-items-center rounded-2xl bg-emerald-400/20">
                    <span className="grid h-14 w-14 place-items-center rounded-full bg-emerald-500 text-white shadow-xl animate-pop-in">
                      <Check className="h-8 w-8" strokeWidth={3} />
                    </span>
                  </div>
                )}
                {adjustingBox && (
                  <>
                    <div className="pointer-events-none absolute inset-0 grid place-items-center">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-black/75 px-3 py-1 text-[11px] font-black text-sky-300 ring-1 ring-sky-400/50 backdrop-blur">
                        <Move className="h-3.5 w-3.5" /> Drag to move
                      </span>
                    </div>
                    {[
                      { pos: '-left-2.5 -top-2.5 cursor-nwse-resize', sx: -1, sy: -1, label: 'Resize top-left' },
                      { pos: '-right-2.5 -top-2.5 cursor-nesw-resize', sx: 1, sy: -1, label: 'Resize top-right' },
                      { pos: '-left-2.5 -bottom-2.5 cursor-nesw-resize', sx: -1, sy: 1, label: 'Resize bottom-left' },
                      { pos: '-right-2.5 -bottom-2.5 cursor-nwse-resize', sx: 1, sy: 1, label: 'Resize bottom-right' }
                    ].map(({ pos, sx, sy, label }) => (
                      <div
                        key={label}
                        role="slider"
                        aria-label={label}
                        aria-valuenow={Math.round(boxLayout.scale * 100)}
                        onPointerDown={startBoxResize(sx, sy)}
                        onPointerMove={onBoxPointerMove}
                        onPointerUp={endBoxDrag}
                        onPointerCancel={endBoxDrag}
                        className={`absolute ${pos} grid h-7 w-7 touch-none place-items-center`}
                      >
                        <span className="h-4 w-4 rounded-full bg-sky-400 ring-2 ring-white shadow-lg" />
                      </div>
                    ))}
                  </>
                )}
              </div>

              {/* Camera Zoom Out / Zoom In & Multi-Lens Switcher Bar pinned directly below the fixed frame */}
              {(zoomLevels.length > 1 || rearCameras.length > 1) && !lookupMatch && !reviewOpen && !adjustingBox && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  className="absolute left-1/2 top-full z-20 mt-3 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-black/65 p-1 ring-1 ring-white/15 backdrop-blur-md"
                >
                  {zoomLevels.length > 1 &&
                    zoomLevels.map((z) => {
                      const active = Math.abs(zoom - z) < 0.14;
                      return (
                        <button
                          key={z}
                          type="button"
                          onClick={() => applyZoom(z)}
                          aria-label={`Set camera zoom to ${z}x`}
                          className={`min-w-8 rounded-full px-2 py-1 text-[11px] font-black tabular-nums transition ${
                            active ? 'bg-amber-400 text-ink-950 shadow' : 'text-zinc-200 hover:bg-white/10'
                          }`}
                        >
                          {z}×
                        </button>
                      );
                    })}

                  {rearCameras.length > 1 &&
                    (zoomLevels.length > 1 ? (
                      <button
                        type="button"
                        onClick={cycleLens}
                        aria-label="Switch rear camera lens"
                        className="ml-0.5 flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-white/20 active:scale-95"
                      >
                        <SwitchCamera className="h-3.5 w-3.5" />
                        <span>{rearCameras.find((c) => c.id === (selectedDeviceId || activeDeviceId))?.label ?? 'Lens'}</span>
                      </button>
                    ) : (
                      rearCameras.map((cam) => {
                        const active = cam.id === (selectedDeviceId || activeDeviceId);
                        return (
                          <button
                            key={cam.id}
                            type="button"
                            onClick={() => setSelectedDeviceId(cam.id)}
                            aria-label={`Switch to ${cam.label} camera`}
                            className={`rounded-full px-2.5 py-1 text-[11px] font-black transition ${
                              active ? 'bg-amber-400 text-ink-950 shadow' : 'text-zinc-200 hover:bg-white/10'
                            }`}
                          >
                            {cam.label}
                          </button>
                        );
                      })
                    ))}
                </div>
              )}
            </div>

            {focusRing && (
              <div
                key={focusRing.key}
                style={{ left: focusRing.x, top: focusRing.y }}
                className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1.5"
                aria-hidden="true"
              >
                <span className="h-16 w-16 rounded-2xl border-2 border-amber-300 shadow-[0_0_18px_rgba(252,211,77,0.75)] animate-pop-in" />
                {focusRing.note && (
                  <span className="whitespace-nowrap rounded-full bg-black/80 px-2.5 py-0.5 text-[10px] font-bold text-amber-200 ring-1 ring-amber-300/40 backdrop-blur">
                    {focusRing.note}
                  </span>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Controls / Result Tray */}
      <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black via-black/90 to-transparent px-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-3">
        {learnedToast && (
          <div className="mx-auto mb-2 flex max-w-md items-center justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-[11px] font-black text-emerald-200 ring-1 ring-emerald-400/40 backdrop-blur-md animate-fade-in">
              <Check className="h-3.5 w-3.5 text-emerald-300" />
              {learnedToast}
            </span>
          </div>
        )}

        {/* ---- LOOKUP MODE ---- */}
        {!isBulk &&
          (lookupMatch ? (
            <div className="mx-auto max-w-md space-y-3 rounded-3xl bg-ink-900/95 p-4 ring-1 ring-white/15 backdrop-blur-xl animate-rise">
              <div className="flex items-center gap-3">
                <div className="relative aspect-[63/88] w-16 shrink-0 overflow-hidden rounded-xl ring-1 ring-white/15">
                  <CardImage card={lookupMatch.card} className="absolute inset-0" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-black text-blood-400">{lookupMatch.card.baseId}</span>
                    {lookupMatch.card.rarity && <span className="text-[11px] text-zinc-500">· {lookupMatch.card.rarity}</span>}
                    <span className="ml-auto rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                      {lookupMatch.learned ? 'Corrected' : `${Math.round(lookupMatch.score * 100)}% match`}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-base font-black text-white">{lookupMatch.card.name}</p>
                  {(() => {
                    const p = getCardPrice(prices, lookupMatch.card.id);
                    if (!p) return <p className="mt-0.5 text-xs text-zinc-500">No price data</p>;
                    return (
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs font-bold tabular-nums">
                        {p.market != null && <span className="text-emerald-300">Market {formatPrice(p.market)}</span>}
                        {p.low != null && <span className="text-sky-300">Low {formatPrice(p.low)}</span>}
                      </p>
                    );
                  })()}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    {lookupAlts.length > 0 ? 'Other printings & close matches' : 'Not the right card?'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setOverrideQuery('');
                      setOverrideOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-black text-amber-300 ring-1 ring-amber-400/35 hover:bg-amber-400/25 active:scale-95"
                  >
                    <Search className="h-3 w-3" /> Wrong card?
                  </button>
                </div>
                {lookupAlts.length > 0 && (
                  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                    {lookupAlts.map(({ card: alt, tag }) => (
                      <button
                        key={alt.id}
                        type="button"
                        onClick={() => applyLookupOverride(alt)}
                        className="flex shrink-0 items-center gap-1.5 rounded-xl bg-ink-850 p-1 pr-2.5 text-left ring-1 ring-white/10 hover:ring-amber-400/50 active:scale-95"
                      >
                        <span className="relative aspect-[63/88] w-7 overflow-hidden rounded">
                          <CardImage card={alt} className="absolute inset-0" />
                        </span>
                        <span className="max-w-[7rem]">
                          <span className="block truncate text-[10px] font-black text-white">
                            {alt.category === 'DON!!' ? alt.name.replace(/^DON!!\s*Card\s*/i, '') || 'DON!!' : alt.baseId}
                          </span>
                          <span className="block text-[9px] font-bold text-amber-300">{tag}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const c = lookupMatch.card;
                    onClose();
                    onInspect?.(c);
                  }}
                  className="rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-3 text-xs font-black text-white ring-1 ring-white/15 active:scale-[0.98]"
                >
                  Inspect card
                </button>
                {onAddToInventory ? (
                  <button
                    type="button"
                    onClick={() => {
                      const c = lookupMatch.card;
                      onClose();
                      onAddToInventory(c);
                    }}
                    className="rounded-2xl bg-ink-800 py-3 text-xs font-black text-white ring-1 ring-white/15 active:scale-[0.98]"
                  >
                    + Inventory
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setLookupMatch(null)}
                    className="flex items-center justify-center gap-1.5 rounded-2xl bg-ink-800 py-3 text-xs font-bold text-zinc-200 ring-1 ring-white/10"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Scan again
                  </button>
                )}
              </div>
              {onAddToInventory && (
                <button
                  type="button"
                  onClick={() => setLookupMatch(null)}
                  className="flex w-full items-center justify-center gap-1.5 py-1 text-xs font-bold text-zinc-400 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Scan another card
                </button>
              )}
            </div>
          ) : (
            !cameraError && (
              <div className="mx-auto flex max-w-md items-center justify-center gap-4 pb-1">
                <button
                  type="button"
                  disabled={!indexReady}
                  onClick={captureNow}
                  aria-label="Capture card"
                  className="flex items-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-black text-ink-950 shadow-2xl transition active:scale-95 disabled:opacity-40"
                >
                  <Camera className="h-4 w-4" /> Scan now
                </button>
              </div>
            )
          ))}

        {/* ---- BULK SCAN MODE ---- */}
        {isBulk && adjustingBox && (
          <div className="mx-auto max-w-md space-y-2.5 rounded-3xl bg-ink-900/95 p-3.5 ring-1 ring-sky-400/35 backdrop-blur-xl animate-rise">
            <div className="flex items-center gap-3">
              <span className="shrink-0 text-[11px] font-bold uppercase tracking-wider text-zinc-400">Size</span>
              <input
                type="range"
                min={0.55}
                max={1.45}
                step={0.01}
                value={boxLayout.scale}
                onChange={(e) => updateBox((b) => ({ ...b, scale: Number(e.target.value) }))}
                aria-label="Scan box size"
                className="flex-1 accent-sky-400"
              />
              <span className="w-10 text-right text-xs font-black tabular-nums text-sky-300">
                {Math.round(boxLayout.scale * 100)}%
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => updateBox(DEFAULT_BOX)}
                className="flex items-center justify-center gap-1.5 rounded-2xl bg-ink-800 py-2.5 text-xs font-bold text-zinc-200 ring-1 ring-white/10 active:scale-95"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
              <button
                type="button"
                onClick={() => setAdjustingBox(false)}
                className="flex items-center justify-center gap-1.5 rounded-2xl bg-sky-400 py-2.5 text-xs font-black text-ink-950 active:scale-95"
              >
                <Check className="h-4 w-4" /> Done
              </button>
            </div>
          </div>
        )}

        {isBulk && !adjustingBox && (
          <div className="mx-auto max-w-md space-y-2.5">
            {/* Expanded Review Drawer */}
            {reviewOpen && queue.length > 0 && (
              <div className="max-h-[42vh] space-y-2 overflow-y-auto overscroll-contain rounded-3xl bg-ink-900/95 p-3 ring-1 ring-white/15 backdrop-blur-xl animate-rise">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-black text-white">
                    Scanned cards ({totalQueued}) · {money(totalQueuedValue)}
                  </span>
                  <button
                    type="button"
                    onClick={() => confirm('Clear all scanned cards?') && setQueue([])}
                    className="text-[11px] font-bold text-blood-300 hover:underline"
                  >
                    Clear all
                  </button>
                </div>
                <ul className="space-y-1.5">
                  {queue.map((it) => {
                    const unit = pickCardPrice(getCardPrice(prices, it.card.id, it.variant), inventoryPriceMode) ?? 0;
                    return (
                      <li key={it.key} className="flex items-center gap-2.5 rounded-2xl bg-ink-850 p-2 ring-1 ring-white/5">
                        <div className="relative aspect-[63/88] w-10 shrink-0 overflow-hidden rounded-lg">
                          <CardImage card={it.card} className="absolute inset-0" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-black text-white">{it.card.name}</p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px]">
                            <span className="font-bold text-blood-400">{it.card.baseId}</span>
                            <button
                              type="button"
                              onClick={() =>
                                updateQueueItem(it.key, (x) => ({
                                  ...x,
                                  variant: x.variant === 'Foil' ? 'Normal' : 'Foil'
                                }))
                              }
                              className={`rounded px-1.5 py-0.5 font-black ${
                                it.variant === 'Foil' ? 'bg-amber-400/20 text-amber-300' : 'bg-ink-700 text-zinc-300'
                              }`}
                            >
                              {it.variant}
                            </button>
                            <span className="text-zinc-400">{conditionShort(it.cond)}</span>
                            {unit > 0 && <span className="font-bold text-emerald-300">{formatPrice(unit)}</span>}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            aria-label="Decrease quantity"
                            onClick={() => updateQueueItem(it.key, (x) => ({ ...x, qty: x.qty - 1 }))}
                            className="grid h-7 w-7 place-items-center rounded-lg bg-ink-800 text-zinc-300 ring-1 ring-white/10"
                          >
                            {it.qty === 1 ? <Trash2 className="h-3.5 w-3.5 text-blood-300" /> : <Minus className="h-3.5 w-3.5" />}
                          </button>
                          <span className="w-6 text-center text-xs font-black tabular-nums">{it.qty}</span>
                          <button
                            type="button"
                            aria-label="Increase quantity"
                            onClick={() => updateQueueItem(it.key, (x) => ({ ...x, qty: x.qty + 1 }))}
                            className="grid h-7 w-7 place-items-center rounded-lg bg-ink-800 text-white ring-1 ring-white/10"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* Last Scanned Quick Bar */}
            {lastScanned && !reviewOpen && (
              <div className="space-y-2 rounded-2xl bg-ink-900/90 p-2.5 ring-1 ring-white/15 backdrop-blur-xl">
                <div className="flex items-center gap-2.5">
                  <div className="relative aspect-[63/88] w-11 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/15">
                    <CardImage card={lastScanned.card} className="absolute inset-0" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-black text-white">{lastScanned.card.name}</p>
                    <p className="flex items-center gap-1.5 text-[10px]">
                      <span className="font-bold text-blood-400">{lastScanned.card.baseId}</span>
                      {isAudit ? (() => {
                        const cardId = lastScanned.card.id;
                        const qQty = queue.reduce((n, x) => (x.card.id === cardId ? n + x.qty : n), 0);
                        const totalForCard = (auditContext.existingScannedByCard?.get(cardId) ?? 0) + qQty;
                        const exp = auditContext.expectedByCard?.get(cardId) ?? 0;
                        if (exp === 0) {
                          return (
                            <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-black text-amber-300">
                              Extra (+{totalForCard})
                            </span>
                          );
                        }
                        if (totalForCard === exp) {
                          return (
                            <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-black text-emerald-300">
                              {totalForCard}/{exp} Match
                            </span>
                          );
                        }
                        if (totalForCard < exp) {
                          return (
                            <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-black text-sky-300">
                              {totalForCard}/{exp} expected
                            </span>
                          );
                        }
                        return (
                          <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-black text-amber-300">
                            {totalForCard}/{exp} (+{totalForCard - exp})
                          </span>
                        );
                      })() : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              const newVar = lastScanned.variant === 'Foil' ? 'Normal' : 'Foil';
                              const nextKey = `${lastScanned.card.id}|${newVar}|${lastScanned.cond}`;
                              updateQueueItem(lastScanned.key, (x) => ({ ...x, variant: newVar }));
                              setLastScannedKey(nextKey);
                            }}
                            className={`rounded px-1.5 py-0.5 font-black ${
                              lastScanned.variant === 'Foil' ? 'bg-amber-400/20 text-amber-300' : 'bg-ink-800 text-zinc-300'
                            }`}
                          >
                            {lastScanned.variant}
                          </button>
                          {pickCardPrice(getCardPrice(prices, lastScanned.card.id, lastScanned.variant), inventoryPriceMode) != null && (
                            <span className="font-bold text-emerald-300">
                              {formatPrice(pickCardPrice(getCardPrice(prices, lastScanned.card.id, lastScanned.variant), inventoryPriceMode))}
                            </span>
                          )}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label="Remove one"
                      onClick={() => updateQueueItem(lastScanned.key, (x) => ({ ...x, qty: x.qty - 1 }))}
                      className="grid h-8 w-8 place-items-center rounded-xl bg-ink-800 text-zinc-300 ring-1 ring-white/10 active:scale-95"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-6 text-center text-xs font-black tabular-nums">×{lastScanned.qty}</span>
                    <button
                      type="button"
                      aria-label="Add another copy"
                      onClick={() => updateQueueItem(lastScanned.key, (x) => ({ ...x, qty: x.qty + 1 }))}
                      className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-600/25 text-emerald-300 ring-1 ring-emerald-500/40 active:scale-95"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setOverrideQuery('');
                      setOverrideOpen(true);
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-400/15 px-2 py-1 text-[10px] font-black text-amber-300 ring-1 ring-amber-400/35 hover:bg-amber-400/25 active:scale-95"
                  >
                    <Search className="h-3 w-3" /> Wrong card?
                  </button>
                  {lastScannedAlts.slice(0, 5).map(({ card: alt, tag }) => (
                    <button
                      key={alt.id}
                      type="button"
                      onClick={() => swapLastCard(alt)}
                      className="flex shrink-0 items-center gap-1 rounded-lg bg-ink-850 py-0.5 pl-0.5 pr-2 text-[10px] font-bold text-zinc-200 ring-1 ring-white/10 hover:ring-amber-400/50"
                    >
                      <span className="relative aspect-[63/88] w-5 overflow-hidden rounded">
                        <CardImage card={alt} className="absolute inset-0" />
                      </span>
                      <span className="max-w-28 truncate">
                        {alt.category === 'DON!!' ? alt.name.replace(/^DON!!\s*Card\s*/i, '') || 'DON!!' : alt.baseId}
                      </span>
                      {alt.isAlt && <Sparkles className="h-2.5 w-2.5 text-amber-300" />}
                      {!alt.isAlt && tag !== 'Base' && <span className="text-zinc-500">{tag}</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {saveError && <p className="text-center text-xs font-bold text-blood-300">{saveError}</p>}

            {/* Bulk Footer Action Bar */}
            <div className="flex items-center gap-2">
              {!cameraError && (
                <button
                  type="button"
                  disabled={!indexReady}
                  onClick={captureNow}
                  aria-label="Capture card now"
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white text-ink-950 shadow-lg transition active:scale-95 disabled:opacity-40"
                >
                  <Camera className="h-5 w-5" />
                </button>
              )}

              <button
                type="button"
                disabled={!queue.length}
                onClick={() => setReviewOpen((o) => !o)}
                className="flex h-12 shrink-0 items-center gap-1.5 rounded-2xl bg-ink-850 px-3.5 text-xs font-black text-zinc-200 ring-1 ring-white/15 active:scale-95 disabled:opacity-40"
              >
                <Layers className="h-4 w-4 text-amber-300" />
                <span>{totalQueued}</span>
                {reviewOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
              </button>

              <button
                type="button"
                disabled={!queue.length || saving}
                onClick={saveBulkQueue}
                className={`flex h-12 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl px-4 text-xs font-black text-white shadow-lg ring-1 ring-white/15 transition active:scale-[0.98] disabled:opacity-40 ${
                  isAudit
                    ? 'bg-gradient-to-b from-sky-500 to-sky-600 shadow-sky-600/40'
                    : 'bg-gradient-to-b from-blood-500 to-blood-600 shadow-blood-600/40'
                }`}
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4 shrink-0" />
                )}
                <span className="truncate">
                  {saving
                    ? 'Saving…'
                    : queue.length
                      ? isAudit
                        ? `Compare ${totalQueued} scanned`
                        : `Save ${totalQueued} to ${targetSectionName}`
                      : isAudit
                        ? 'Scan cards to compare'
                        : 'Scan cards to queue'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Unsaved Cards Exit Warning Modal */}
      {confirmDiscard && (
        <div
          className="fixed inset-0 z-40 grid place-items-center bg-black/75 p-4 backdrop-blur-sm animate-fade-in"
          role="alertdialog"
          aria-modal="true"
          aria-label="Unsaved scanned cards"
        >
          <div className="w-full max-w-xs space-y-4 rounded-3xl bg-ink-900 p-5 text-center ring-1 ring-white/15 shadow-2xl animate-rise">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-black text-white">
                {isAudit ? 'Uncompared scanned cards' : 'Unsaved scanned cards'}
              </h3>
              <p className="text-xs leading-relaxed text-zinc-400">
                You have <span className="font-bold text-white">{totalQueued}</span> scanned{' '}
                {totalQueued === 1 ? 'card' : 'cards'} for{' '}
                <span className="font-bold text-zinc-200">{targetSectionName}</span>.{' '}
                {isAudit ? 'Add them to the comparison report before leaving?' : 'Leave without saving?'}
              </p>
            </div>
            {saveError && <p className="text-xs font-bold text-blood-300">{saveError}</p>}
            <div className="space-y-2">
              <button
                type="button"
                disabled={saving}
                onClick={saveBulkQueue}
                className={`flex w-full items-center justify-center gap-1.5 rounded-2xl py-3 text-xs font-black text-white ring-1 ring-white/15 active:scale-[0.98] disabled:opacity-50 ${
                  isAudit
                    ? 'bg-gradient-to-b from-sky-500 to-sky-600'
                    : 'bg-gradient-to-b from-blood-500 to-blood-600'
                }`}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {saving ? 'Saving…' : isAudit ? `Compare ${totalQueued} & Exit` : `Save ${totalQueued} & Exit`}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmDiscard(false)}
                className="w-full rounded-2xl bg-ink-800 py-3 text-xs font-bold text-zinc-200 ring-1 ring-white/10 active:scale-[0.98]"
              >
                Keep scanning
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="w-full rounded-2xl py-2.5 text-xs font-bold text-blood-300 hover:bg-blood-500/10 active:scale-[0.98]"
              >
                Discard & exit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Wrong Card? Local Learning Override Picker */}
      {overrideOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="Pick the right card"
          onClick={() => {
            setOverrideOpen(false);
            setOverrideQuery('');
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[80dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-ink-900 ring-1 ring-white/15 shadow-2xl animate-rise"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div>
                <h3 className="text-sm font-black text-white">Pick the right card</h3>
                <p className="text-[11px] text-zinc-400">
                  Teaches your device’s scanner locally &amp; pings admins so tricky cards can be improved.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close picker"
                onClick={() => {
                  setOverrideOpen(false);
                  setOverrideQuery('');
                }}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-ink-800 text-zinc-300 ring-1 ring-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-3 pb-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="search"
                  autoFocus
                  value={overrideQuery}
                  onChange={(e) => setOverrideQuery(e.target.value)}
                  placeholder="Search Card ID or name (e.g. OP13-118, Luffy)…"
                  className="w-full rounded-2xl bg-ink-850 py-2.5 pl-10 pr-3 text-sm text-white ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-400/70"
                />
              </div>
              {!overrideQuery.trim() && (
                <p className="mt-2 px-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  Close visual matches — or type a Card ID / name above
                </p>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3">
              {overrideMatches.length === 0 ? (
                <p className="py-10 text-center text-xs text-zinc-500">
                  {overrideQuery.trim()
                    ? 'No cards match that search. Try the card number like OP09-001.'
                    : 'Type the Card ID or card name above to find the exact printing.'}
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {overrideMatches.map((c) => (
                    <li key={c.uid || c.id}>
                      <button
                        type="button"
                        onClick={() => handleOverridePick(c)}
                        className="flex w-full items-center gap-2.5 rounded-2xl bg-ink-850 p-2 text-left ring-1 ring-white/5 transition hover:bg-ink-800 hover:ring-amber-400/40 active:scale-[0.99]"
                      >
                        <div className="relative aspect-[63/88] w-10 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/10">
                          <CardImage card={c} className="absolute inset-0" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-black text-white">{c.name}</p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span className="font-mono font-bold text-blood-400">{c.baseId}</span>
                            {c.rarity && <span className="text-zinc-500">· {c.rarity}</span>}
                            {c.isAlt && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-amber-400/15 px-1.5 py-[1px] text-[9px] font-black text-amber-300">
                                <Sparkles className="h-2.5 w-2.5" /> Alt
                              </span>
                            )}
                            {c.isLeaked && (
                              <span className="rounded bg-fuchsia-500/20 px-1.5 py-[1px] text-[9px] font-black uppercase text-fuchsia-200">
                                Leaked
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 rounded-xl bg-emerald-500/15 px-2.5 py-1 text-[10px] font-black text-emerald-300 ring-1 ring-emerald-500/30">
                          Pick
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
