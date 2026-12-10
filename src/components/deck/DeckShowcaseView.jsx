import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  Copy,
  Download,
  Loader2,
  QrCode,
  Share2
} from 'lucide-react';
import { renderSVG } from 'uqr';
import { useAuth } from '../../auth/context';
import { useBackClose } from '../../hooks/useBackClose';
import { createDeckShare, deckShareLink } from '../../lib/deckShare';
import { renderDeckPosterBlob } from '../../lib/deckPoster';
import { useTheme } from '../../lib/themes';
import CardImage from '../CardImage';

const COLOR_DOT = {
  Red: 'bg-red-500',
  Green: 'bg-emerald-500',
  Blue: 'bg-sky-400',
  Purple: 'bg-purple-500',
  Black: 'bg-zinc-400',
  Yellow: 'bg-amber-400'
};

const COLOR_BAR = {
  Red: 'bg-red-500',
  Green: 'bg-emerald-500',
  Blue: 'bg-sky-400',
  Purple: 'bg-purple-500',
  Black: 'bg-zinc-500',
  Yellow: 'bg-amber-400'
};

const COLOR_GLOW = {
  Red: 'rgba(239, 68, 68, 0.22)',
  Green: 'rgba(16, 185, 129, 0.20)',
  Blue: 'rgba(56, 189, 248, 0.22)',
  Purple: 'rgba(168, 85, 247, 0.22)',
  Black: 'rgba(148, 163, 184, 0.16)',
  Yellow: 'rgba(251, 191, 36, 0.20)'
};

const CATEGORY_ORDER = { Character: 0, Event: 1, Stage: 2 };

function extractSetCode(card) {
  if (!card) return '';
  if (card.leakSetCode) return card.leakSetCode.toUpperCase();
  const base = String(card.baseId || card.id || '');
  const m = base.match(/^(OP|EB|PRB|ST)\d+/i);
  return m ? m[0].toUpperCase() : '';
}

function setRank(code) {
  const m = String(code || '').match(/^(OP|EB|PRB|ST)(\d+)$/i);
  if (!m) return 0;
  const [, pre, numStr] = m;
  const num = Number(numStr);
  if (pre === 'OP') return 100 + num;
  if (pre === 'EB') return 80 + num;
  if (pre === 'PRB') return 60 + num;
  return 10 + num;
}

function slugFilename(name) {
  const clean = String(name || 'war-tcg-deck')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${clean || 'war-tcg-deck'}-war-tcg.png`;
}

export default function DeckShowcaseView({
  name,
  leader,
  leaderShown,
  leaderArt,
  cards,
  stats,
  cardOpen = false,
  onInspectCard,
  onClose
}) {
  useBackClose(onClose);
  const { user, profile } = useAuth();
  const { logoSrc } = useTheme();

  const [showQr, setShowQr] = useState(true);
  const [share, setShare] = useState(null); // { code, expiresAt }
  const [shareLoading, setShareLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [sharingImg, setSharingImg] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState('');
  const shareStarted = useRef(false);

  // Close on Escape key (desktop convenience) unless a CardSheet is stacked on top
  useEffect(() => {
    if (cardOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, cardOpen]);

  // Generate a live 24h share code once so the poster QR code actually opens & imports the deck in War TCG.
  useEffect(() => {
    if (!showQr || shareStarted.current || !user?.uid || !profile?.username || !leader?.id) return;
    shareStarted.current = true;
    setShareLoading(true);
    createDeckShare({
      uid: user.uid,
      username: profile.username,
      name,
      leader: leader.id,
      leaderArt,
      cards
    })
      .then((res) => setShare(res))
      .catch(() => {
        /* silently hide QR if offline or rules unavailable */
      })
      .finally(() => setShareLoading(false));
  }, [showQr, user?.uid, profile?.username, name, leader?.id, leaderArt, cards]);

  const link = share ? deckShareLink(share.code) : '';
  const qrDataUrl = useMemo(
    () => (showQr && link ? `data:image/svg+xml;utf8,${encodeURIComponent(renderSVG(link, { border: 2, ecc: 'M' }))}` : ''),
    [showQr, link]
  );

  // Sort deck entries like a classic showcase poster: Characters -> Events -> Stages, cost ascending, then ID.
  const sortedEntries = useMemo(
    () =>
      [...stats.entries].sort((a, b) => {
        const ca = CATEGORY_ORDER[a.card?.category] ?? 3;
        const cb = CATEGORY_ORDER[b.card?.category] ?? 3;
        if (ca !== cb) return ca - cb;
        const costa = a.card?.cost ?? 0;
        const costb = b.card?.cost ?? 0;
        if (costa !== costb) return costa - costb;
        return a.id.localeCompare(b.id, undefined, { numeric: true });
      }),
    [stats.entries]
  );

  // Detailed analytics: Average cost, color distribution, +1000 / +2000 / No counter, highest set tag, leaked check.
  const analytics = useMemo(() => {
    let costSum = 0;
    let costCount = 0;
    let c1000 = 0;
    let c2000 = 0;
    let none = 0;
    let hasLeaked = Boolean(leaderShown?.isLeaked);
    const colorMap = new Map();
    let topSet = extractSetCode(leader);

    for (const e of sortedEntries) {
      const c = e.card;
      if (!c) continue;
      if (c.isLeaked) hasLeaked = true;
      const sc = extractSetCode(c);
      if (setRank(sc) > setRank(topSet)) topSet = sc;

      if (c.cost != null) {
        costSum += c.cost * e.qty;
        costCount += e.qty;
      }
      if (c.counter === 1000) c1000 += e.qty;
      else if (c.counter === 2000) c2000 += e.qty;
      else none += e.qty;

      for (const col of c.colors || []) {
        colorMap.set(col, (colorMap.get(col) || 0) + e.qty);
      }
    }

    const colorCounts = [...colorMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([color, count]) => ({ color, count }));

    // Fallback to leader colors if deck is empty
    if (!colorCounts.length && leader?.colors?.length) {
      for (const color of leader.colors) colorCounts.push({ color, count: 0 });
    }

    return {
      avgCost: costCount > 0 ? costSum / costCount : 0,
      counters: { c1000, c2000, none },
      colorCounts,
      setTag: topSet,
      hasLeaked
    };
  }, [sortedEntries, leader, leaderShown]);

  const maxCurve = Math.max(1, ...stats.curve);
  const maxColor = Math.max(1, ...analytics.colorCounts.map((c) => c.count));
  const primaryGlow = COLOR_GLOW[leader?.colors?.[0]] || 'rgba(220, 38, 38, 0.2)';
  const displayTitle = name?.trim() || leader?.name || 'War TCG Deck';
  const showLeaderSubtitle = Boolean(leader?.name && displayTitle.toLowerCase() !== leader.name.toLowerCase());
  const siteLabel =
    typeof window !== 'undefined'
      ? `${window.location.host}${import.meta.env.BASE_URL.replace(/\/$/, '')}`
      : 'War TCG';

  const flash = (msg) => {
    setFeedback(msg);
    setTimeout(() => setFeedback((cur) => (cur === msg ? '' : cur)), 2400);
  };

  const buildPosterBlob = () =>
    renderDeckPosterBlob({
      name: displayTitle,
      leader,
      leaderShown,
      entries: sortedEntries,
      total: stats.total,
      curve: stats.curve,
      avgCost: analytics.avgCost,
      colorCounts: analytics.colorCounts,
      types: stats.types,
      counters: analytics.counters,
      setTag: analytics.setTag,
      hasLeaked: analytics.hasLeaked,
      qrDataUrl: showQr ? qrDataUrl : '',
      shareCode: showQr ? share?.code || '' : '',
      logoSrc,
      siteLabel
    });

  const handleDownloadPng = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const blob = await buildPosterBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = slugFilename(displayTitle);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      flash('Saved PNG poster!');
    } catch (err) {
      flash(err?.message || 'Could not export image.');
    } finally {
      setExporting(false);
    }
  };

  const handleSharePoster = async () => {
    if (sharingImg) return;
    setSharingImg(true);
    try {
      const blob = await buildPosterBlob();
      const file = new File([blob], slugFilename(displayTitle), { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: `${displayTitle} — War TCG Deck`,
          text: link ? `${displayTitle} (${stats.total} cards) — ${link}` : `${displayTitle} (${stats.total} cards)`,
          files: [file]
        });
        return;
      }
      // Fallback: share link if available, else download PNG
      if (navigator.share && link) {
        await navigator.share({ title: `${displayTitle} — War TCG Deck`, url: link });
        return;
      }
      await handleDownloadPng();
    } catch (err) {
      if (err?.name !== 'AbortError') flash('Could not open share sheet — saved PNG instead.');
    } finally {
      setSharingImg(false);
    }
  };

  const handleCopyLink = async () => {
    if (!link) return;
    await navigator.clipboard?.writeText(link).catch(() => {});
    setCopied(true);
    flash('Share link copied!');
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      role="dialog"
      aria-label={`${displayTitle} deck view`}
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#070a12] text-zinc-100 animate-fade-in"
    >
      {/* ---- Sticky Top Toolbar (kept outside the poster frame for clean screenshots) ---- */}
      <header className="glass shrink-0 border-b border-white/[0.08] pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-sm font-bold text-zinc-300 transition hover:bg-white/5 hover:text-white active:scale-95"
          >
            <ChevronLeft className="h-5 w-5" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setShowQr((v) => !v)}
              aria-pressed={showQr}
              title={showQr ? 'Hide QR code on poster' : 'Show QR code on poster'}
              className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold ring-1 transition active:scale-95 ${
                showQr
                  ? 'bg-amber-400/15 text-amber-200 ring-amber-400/35'
                  : 'bg-ink-850 text-zinc-400 ring-white/10 hover:text-white'
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">QR</span>
            </button>

            {link && (
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1.5 rounded-xl bg-ink-850 px-2.5 py-1.5 text-xs font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-800 active:scale-95"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy link'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={exporting}
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 rounded-xl bg-ink-850 px-3 py-1.5 text-xs font-black text-white ring-1 ring-white/15 transition hover:bg-ink-800 active:scale-95 disabled:opacity-50"
            >
              {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5 text-amber-300" />}
              <span>{exporting ? 'Saving…' : 'Save PNG'}</span>
            </button>

            {typeof navigator !== 'undefined' && navigator.share && (
              <button
                type="button"
                disabled={sharingImg}
                onClick={handleSharePoster}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-blood-500 to-blood-600 px-3 py-1.5 text-xs font-black text-white shadow-md shadow-blood-600/30 ring-1 ring-white/15 transition hover:brightness-110 active:scale-95 disabled:opacity-50"
              >
                {sharingImg ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Share2 className="h-3.5 w-3.5" />}
                <span>Share</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ---- Scrollable Deck Showcase Poster ---- */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-2.5 py-4 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-6">
        <article
          className="relative mx-auto max-w-5xl overflow-hidden rounded-[28px] bg-gradient-to-b from-[#0f1626] via-[#0b101b] to-[#080c15] p-4 shadow-2xl shadow-black/80 ring-1 ring-white/10 sm:p-8 lg:p-10"
          style={{
            backgroundImage: `radial-gradient(circle at 14% 10%, ${primaryGlow}, transparent 46%)`
          }}
        >
          {/* Subtle compass rose watermark in bottom-right */}
          <svg
            aria-hidden="true"
            viewBox="0 0 240 240"
            className="pointer-events-none absolute -bottom-16 -right-16 h-64 w-64 text-white/[0.04] sm:h-80 sm:w-80"
            fill="none"
            stroke="currentColor"
          >
            <circle cx="120" cy="120" r="108" strokeWidth="2.5" />
            <circle cx="120" cy="120" r="90" strokeWidth="1.2" />
            <circle cx="120" cy="120" r="46" strokeWidth="1" />
            <path d="M120 8V232M8 120H232M40 40L200 200M200 40L40 200" strokeWidth="1.2" />
          </svg>

          {/* ---- Poster Header: Leader + Title + Pills + QR ---- */}
          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4 sm:items-center sm:gap-6 min-w-0">
              {/* Framed Leader Card */}
              <button
                type="button"
                onClick={() => leaderShown && onInspectCard?.(leaderShown)}
                aria-label={`Inspect leader ${leader?.name || ''}`}
                className="group relative aspect-[63/88] w-24 shrink-0 overflow-hidden rounded-xl bg-black shadow-2xl shadow-black/70 ring-2 ring-[#eac67a]/55 transition hover:scale-[1.02] sm:w-32 lg:w-36"
              >
                {leaderShown && <CardImage card={leaderShown} priority className="absolute inset-0" />}
                {leaderShown?.isLeaked && (
                  <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-fuchsia-500/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shadow ring-1 ring-white/25">
                    Leaked
                  </span>
                )}
              </button>

              {/* Title & Meta */}
              <div className="min-w-0 space-y-2">
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400 sm:text-[11px]">
                  <span className="h-[1.5px] w-4 bg-[#d4b26a]" />
                  <span>War TCG · One Piece Card Game</span>
                </div>

                <h1 className="font-serif text-2xl font-black leading-tight tracking-tight text-white sm:text-4xl lg:text-[42px]">
                  {displayTitle}
                </h1>

                {showLeaderSubtitle && (
                  <p className="truncate text-xs font-semibold text-zinc-400 sm:text-sm">
                    {leader.name} <span className="text-zinc-500">({leader.baseId})</span>
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-zinc-300 sm:text-sm">
                  <span className="flex items-center gap-1">
                    {(leader?.colors || []).map((c) => (
                      <span key={c} className={`h-2.5 w-2.5 rounded-full ${COLOR_DOT[c]} ring-1 ring-white/20`} />
                    ))}
                  </span>
                  <span className="tabular-nums">{stats.total} cards</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="rounded-full bg-[#eac67a]/10 px-3 py-0.5 text-[11px] font-bold text-[#f3d58d] ring-1 ring-[#eac67a]/45">
                    Standard
                  </span>
                  {analytics.setTag && (
                    <span className="rounded-full bg-[#eac67a]/10 px-3 py-0.5 text-[11px] font-bold text-[#f3d58d] ring-1 ring-[#eac67a]/45">
                      {analytics.setTag}
                    </span>
                  )}
                  {analytics.hasLeaked && (
                    <span className="rounded-full bg-fuchsia-500/20 px-3 py-0.5 text-[11px] font-bold text-fuchsia-200 ring-1 ring-fuchsia-400/45">
                      Includes Leaked
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Scannable Share QR Card */}
            {showQr && (qrDataUrl || shareLoading) && (
              <div className="flex shrink-0 items-center gap-3 self-start rounded-2xl bg-white/[0.03] p-2.5 ring-1 ring-white/10 sm:flex-col sm:items-center sm:gap-1.5 sm:self-center sm:bg-transparent sm:p-0 sm:ring-0">
                <div className="grid h-20 w-20 place-items-center overflow-hidden rounded-xl bg-[#fffdf7] p-1.5 shadow-xl shadow-black/50 ring-2 ring-[#eac67a]/55 sm:h-28 sm:w-28 sm:rounded-2xl sm:p-2 lg:h-32 lg:w-32">
                  {qrDataUrl ? (
                    <img src={qrDataUrl} alt={`Deck share QR ${share?.code}`} className="h-full w-full" />
                  ) : (
                    <Loader2 className="h-6 w-6 animate-spin text-zinc-500" />
                  )}
                </div>
                <div className="text-left sm:text-center">
                  <p className="text-[11px] font-semibold leading-tight text-zinc-400">
                    Scan to open
                    <span className="hidden sm:inline">
                      <br />
                    </span>{' '}
                    this deck
                  </p>
                  {share?.code && (
                    <p className="mt-0.5 font-mono text-xs font-black tracking-widest text-zinc-200">
                      {share.code}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* ---- Main Card Grid ---- */}
          <div className="relative mt-6 sm:mt-8">
            {sortedEntries.length === 0 ? (
              <div className="rounded-2xl bg-white/[0.03] py-16 text-center text-sm text-zinc-500 ring-1 ring-white/10">
                Add cards to your deck to preview them here.
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 md:grid-cols-5 lg:grid-cols-6 lg:gap-3.5">
                {sortedEntries.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => e.card && onInspectCard?.(e.card)}
                    aria-label={`${e.card?.name || e.id} ×${e.qty}`}
                    className="group relative aspect-[63/88] overflow-hidden rounded-xl bg-black shadow-lg shadow-black/60 ring-1 ring-white/20 transition duration-200 hover:-translate-y-1 hover:ring-[#eac67a]/70 active:scale-[0.97]"
                  >
                    {e.card && <CardImage card={e.card} className="absolute inset-0" />}
                    {e.card?.isLeaked && (
                      <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-fuchsia-500/95 px-1.5 py-0.5 text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-white shadow ring-1 ring-white/25">
                        Leaked
                      </span>
                    )}
                    {/* Iconic circular ×N quantity pill */}
                    <span className="pointer-events-none absolute bottom-1.5 right-1.5 grid h-7 w-7 place-items-center rounded-full bg-[#0a0e18]/90 text-xs font-black text-white shadow-lg ring-[1.5px] ring-[#eac67a]/80 backdrop-blur-sm sm:h-8 sm:w-8 sm:text-[13px]">
                      ×{e.qty}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* ---- Bottom Analytics Row: Cost Curve | Colors | Types & Counter ---- */}
          <div className="relative mt-7 grid gap-6 border-t border-white/[0.08] pt-6 sm:mt-9 md:grid-cols-[1.45fr_1fr_0.9fr] md:gap-8">
            {/* 1) Cost Curve */}
            <div>
              <div className="mb-3 flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                <span>Cost Curve</span>
                <span className="normal-case tracking-normal text-xs font-semibold text-zinc-300 tabular-nums">
                  Avg. {analytics.avgCost.toFixed(1)}
                </span>
              </div>
              <div className="flex h-24 items-end gap-1 border-b border-white/10 pb-1">
                {stats.curve.map((n, i) => (
                  <div key={i} className="flex flex-1 flex-col items-center justify-end gap-1">
                    <span className="text-[10px] font-bold tabular-nums text-zinc-200">{n || ''}</span>
                    <div
                      className="w-full max-w-[26px] rounded-t-[4px] bg-gradient-to-b from-[#f3d58d] to-[#c89b4b] transition-all duration-300"
                      style={{ height: `${n ? Math.max(6, (n / maxCurve) * 56) : 0}px` }}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-1.5 flex gap-1 text-center text-[10px] font-semibold text-zinc-500">
                {stats.curve.map((_, i) => (
                  <span key={i} className="flex-1 tabular-nums">
                    {i === 10 ? '10+' : i}
                  </span>
                ))}
              </div>
            </div>

            {/* 2) Colors */}
            <div>
              <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-400">Colors</p>
              <div className="space-y-2.5">
                {analytics.colorCounts.map(({ color, count }) => (
                  <div key={color} className="flex items-center gap-2.5">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${COLOR_DOT[color]}`} title={color} />
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className={`h-full rounded-full ${COLOR_BAR[color]} transition-all duration-300`}
                        style={{ width: `${count ? Math.max(6, (count / maxColor) * 100) : 0}%` }}
                      />
                    </div>
                    <span className="w-7 text-right text-xs font-bold tabular-nums text-zinc-200">{count}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* 3) Types & Counter */}
            <div>
              <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                Types · Counter
              </p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs md:grid-cols-1">
                <div className="space-y-1">
                  {[
                    [stats.types.Character ?? 0, 'Character'],
                    [stats.types.Event ?? 0, 'Event'],
                    [stats.types.Stage ?? 0, 'Stage']
                  ].map(([n, label]) => (
                    <p key={label} className="flex items-center gap-2">
                      <span className="w-6 text-right font-black tabular-nums text-white">{n}</span>
                      <span className="text-zinc-400">{label}</span>
                    </p>
                  ))}
                </div>
                <div className="space-y-1 md:mt-2.5">
                  {[
                    [analytics.counters.c1000, '+1000'],
                    [analytics.counters.c2000, '+2000'],
                    [analytics.counters.none, 'No counter']
                  ].map(([n, label]) => (
                    <p key={label} className="flex items-center gap-2">
                      <span className="w-6 text-right font-black tabular-nums text-white">{n}</span>
                      <span className="text-zinc-400">{label}</span>
                    </p>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* ---- Footer Brand Strip ---- */}
          <footer className="relative mt-7 flex items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
            <div className="flex items-center gap-2.5">
              <img src={logoSrc} alt="" width={28} height={28} className="h-7 w-7 object-contain" />
              <span className="font-serif text-sm font-black tracking-wide text-white">WAR TCG</span>
            </div>
            <span className="truncate text-[11px] font-semibold text-zinc-500">{siteLabel}</span>
          </footer>
        </article>
      </div>

      {feedback && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-[60] flex justify-center animate-rise">
          <span className="rounded-full bg-white px-4 py-2 text-xs font-black text-ink-950 shadow-2xl">
            {feedback}
          </span>
        </div>
      )}
    </div>
  );
}
