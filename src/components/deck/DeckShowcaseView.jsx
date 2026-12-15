import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  ChevronLeft,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  QrCode,
  Share2,
  ShieldCheck
} from 'lucide-react';
import { renderSVG } from 'uqr';
import { useAuth } from '../../auth/context';
import { useBackClose } from '../../hooks/useBackClose';
import { createDeckShare, deckShareLink } from '../../lib/deckShare';
import { renderDeckPosterBlob } from '../../lib/deckPoster';
import { getDeckLegalBadge } from '../../lib/regulation';
import { useTheme } from '../../lib/themes';
import Avatar from '../auth/Avatar';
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
  deckValueLabel = '',
  buyPriceBadge = '',
  onBuyDeck = null,
  cardOpen = false,
  onInspectCard,
  onClose
}) {
  useBackClose(onClose);
  const { user, profile } = useAuth();
  const { theme, logoSrc } = useTheme();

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

  // Generate a live 24h share code once so scanning the QR opens & copies the deck in War TCG.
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

  // Sort deck entries: Characters -> Events -> Stages, cost ascending, then ID.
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

    if (!colorCounts.length && leader?.colors?.length) {
      for (const color of leader.colors) colorCounts.push({ color, count: 0 });
    }

    return {
      avgCost: costCount > 0 ? costSum / costCount : 0,
      counters: { c1000, c2000, none },
      colorCounts,
      colorTotal: Math.max(1, colorCounts.reduce((s, c) => s + c.count, 0)),
      setTag: topSet,
      hasLeaked
    };
  }, [sortedEntries, leader, leaderShown]);

  const maxCurve = Math.max(1, ...stats.curve);
  const totalCounters = analytics.counters.c1000 + analytics.counters.c2000;
  const displayTitle = name?.trim() || leader?.name || 'War TCG Deck';
  const isGoldTheme = theme.id === 'gold';
  const reg = stats.regulation ?? null;
  const legal = useMemo(() => getDeckLegalBadge(stats, reg), [stats, reg]);
  const leaderFlag = reg?.cardFlags?.get(leader?.id) ?? null;
  const hasRegDetails = Boolean(
    reg &&
      (reg.bannedCards.length > 0 ||
        reg.restrictedViolations.length > 0 ||
        reg.bannedPairs.length > 0 ||
        reg.rotatedCards.length > 0)
  );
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
      legalBadge: legal,
      cardFlags: reg?.cardFlags ?? null,
      deckValueLabel,
      builderName: profile?.username || '',
      builderPhoto: profile?.photoURL || '',
      theme,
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
      flash('Saved PNG deck sheet!');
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

  const legalChipClass =
    legal.tone === 'emerald'
      ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/40'
      : legal.tone === 'amber'
        ? 'bg-amber-500/15 text-amber-200 ring-amber-400/45'
        : legal.tone === 'red'
          ? 'bg-red-500/20 text-red-200 ring-red-400/50'
          : legal.tone === 'orange'
            ? 'bg-orange-500/20 text-orange-200 ring-orange-400/50'
            : 'bg-white/[0.06] text-zinc-300 ring-white/15';

  return (
    <div
      role="dialog"
      aria-label={`${displayTitle} deck view`}
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-ink-950 text-zinc-100 animate-fade-in"
    >
      {/* ---- Sticky Top Action Toolbar ---- */}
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
              title={showQr ? 'Hide QR code' : 'Show QR code'}
              className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold ring-1 transition active:scale-95 ${
                showQr
                  ? 'bg-blood-500/20 text-blood-300 ring-blood-500/40'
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
              {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5 text-blood-400" />}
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

      {/* ---- Scrollable War TCG Deck Sheet ---- */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-2.5 py-4 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-6">
        <article
          className="relative mx-auto max-w-5xl overflow-hidden rounded-[28px] bg-ink-950 shadow-2xl shadow-black/90 ring-1 ring-white/10"
          style={{
            backgroundImage: `radial-gradient(circle at 12% 8%, color-mix(in srgb, var(--color-blood-500) 22%, transparent), transparent 45%), radial-gradient(circle at 90% 92%, color-mix(in srgb, var(--color-blood-700) 18%, transparent), transparent 45%)`
          }}
        >
          {/* Signature War TCG Top Accent Bar */}
          <div className="h-1.5 w-full bg-gradient-to-r from-blood-400 via-blood-500 to-transparent" />

          {/* Subtle tactical dot pattern across header */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-72 opacity-40"
            style={{
              backgroundImage: 'radial-gradient(rgba(255,255,255,0.09) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
              maskImage: 'linear-gradient(to bottom, black 20%, transparent 100%)'
            }}
          />

          <div className="relative space-y-5 p-3.5 sm:space-y-6 sm:p-6 lg:p-8">
            {/* ---- War TCG Hero Header Card ---- */}
            <div className="flex flex-col gap-3.5 rounded-3xl bg-white/[0.03] p-3.5 ring-1 ring-white/[0.08] backdrop-blur-sm sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:p-5">
              <div className="min-w-0 flex-1 space-y-3">
                <div className="flex items-center gap-3.5 sm:gap-5 min-w-0">
                  {/* Leader Card with War TCG Theme Frame */}
                  <button
                    type="button"
                    onClick={() => leaderShown && onInspectCard?.(leaderShown)}
                    aria-label={`Inspect leader ${leader?.name || ''}`}
                    className={`group relative aspect-[63/88] w-20 shrink-0 overflow-hidden rounded-2xl bg-black shadow-2xl shadow-blood-600/20 ring-2 transition hover:scale-[1.02] sm:w-32 lg:w-36 ${
                      leaderFlag === 'banned'
                        ? 'ring-red-500'
                        : leaderFlag === 'pair'
                          ? 'ring-orange-500'
                          : 'ring-blood-500/65'
                    }`}
                  >
                    {leaderShown && <CardImage card={leaderShown} priority className="absolute inset-0" />}
                    {leaderShown?.isLeaked ? (
                      <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-fuchsia-500/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shadow ring-1 ring-white/25">
                        Leaked
                      </span>
                    ) : leaderFlag === 'banned' ? (
                      <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-red-600/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shadow ring-1 ring-red-300/40">
                        Banned
                      </span>
                    ) : leaderFlag === 'pair' ? (
                      <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-orange-500/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shadow ring-1 ring-white/25">
                        Pair Ban
                      </span>
                    ) : leaderFlag === 'rotated' ? (
                      <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-black/85 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-300 shadow ring-1 ring-amber-400/50">
                        Block 1
                      </span>
                    ) : null}
                    <span className="pointer-events-none absolute bottom-1 left-1 sm:bottom-1.5 sm:left-1.5 rounded-md bg-ink-950/90 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-widest text-blood-400 ring-1 ring-blood-500/50 backdrop-blur-sm">
                      Leader
                    </span>
                  </button>

                  {/* Brand + Deck Title + Builder Credit */}
                  <div className="min-w-0 flex-1 space-y-1.5 sm:space-y-2">
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <img
                        src={logoSrc}
                        alt=""
                        width={20}
                        height={20}
                        className="h-5 w-5 sm:h-6 sm:w-6 object-contain drop-shadow-[0_2px_8px_color-mix(in_srgb,var(--color-blood-500)_50%,transparent)]"
                      />
                      <span className="text-[11px] sm:text-xs font-black tracking-tight text-white">
                        WAR <span className="text-blood-400">TCG</span>
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">
                        · Deck Sheet
                      </span>
                    </div>

                    <h1 className="text-lg font-black leading-tight tracking-tight text-white [overflow-wrap:anywhere] sm:text-3xl lg:text-4xl">
                      {displayTitle}
                    </h1>

                    {leader && (
                      <p className="truncate text-xs font-bold text-zinc-400 sm:text-sm">
                        {leader.name} <span className="text-zinc-600">·</span>{' '}
                        <span className="font-mono text-blood-400">{leader.baseId}</span>
                      </p>
                    )}

                    {profile?.username && (
                      <div className="inline-flex max-w-full items-center gap-1.5 sm:gap-2 rounded-full bg-white/[0.05] py-0.5 sm:py-1 pl-1 pr-2.5 sm:pr-3 ring-1 ring-white/10">
                        <Avatar profile={profile} size="xs" />
                        <span className="truncate text-[11px] font-bold text-zinc-300">
                          Built by <span className="text-white">{profile.username}</span>
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Stat Chips + Interactive TCGplayer Buy Button (full-width clean wrap on mobile) */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-lg bg-blood-500/20 px-2.5 py-1 text-[11px] font-black text-white ring-1 ring-blood-500/45 tabular-nums">
                    {stats.total} / 50 Cards
                  </span>
                  <span className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-black ring-1 ${legalChipClass}`}>
                    {legal.kind === 'standard' ? (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    ) : legal.kind === 'banned' || legal.kind === 'pair' || legal.kind === 'restricted' ? (
                      <Ban className="h-3.5 w-3.5" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5" />
                    )}
                    {legal.label}
                  </span>
                  {leader?.colors?.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.05] px-2.5 py-1 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10">
                      <span className="flex items-center gap-1">
                        {leader.colors.map((c) => (
                          <span key={c} className={`h-2 w-2 rounded-full ${COLOR_DOT[c]}`} />
                        ))}
                      </span>
                      {leader.colors.join(' / ')}
                    </span>
                  )}
                  {analytics.setTag && (
                    <span className="rounded-lg bg-white/[0.05] px-2.5 py-1 font-mono text-[11px] font-bold text-zinc-200 ring-1 ring-white/10">
                      {analytics.setTag}
                    </span>
                  )}
                  {analytics.hasLeaked && (
                    <span className="rounded-lg bg-fuchsia-500/20 px-2.5 py-1 text-[11px] font-black text-fuchsia-200 ring-1 ring-fuchsia-400/45">
                      Includes Leaked
                    </span>
                  )}
                  {onBuyDeck ? (
                    <button
                      type="button"
                      onClick={onBuyDeck}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-blue-500 to-blue-600 px-3 py-1 text-[11px] font-black text-white shadow-md shadow-blue-600/30 ring-1 ring-white/20 transition hover:brightness-110 active:scale-95"
                    >
                      <span className="grid h-4 w-4 shrink-0 place-items-center rounded bg-white p-[1px]">
                        <img
                          src={`${import.meta.env.BASE_URL}tcgplayer-logo.png`}
                          alt=""
                          aria-hidden="true"
                          className="h-full w-full object-contain"
                        />
                      </span>
                      <span>Buy deck</span>
                      {(buyPriceBadge || deckValueLabel) && (
                        <span className="rounded bg-black/20 px-1.5 py-[1px] text-[10px] tabular-nums">
                          {buyPriceBadge || deckValueLabel}
                        </span>
                      )}
                      <ExternalLink className="h-3 w-3 opacity-85" />
                    </button>
                  ) : deckValueLabel ? (
                    <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-black text-emerald-300 ring-1 ring-emerald-500/35 tabular-nums">
                      {deckValueLabel}
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Scannable War TCG QR Panel */}
              {showQr && (qrDataUrl || shareLoading) && (
                <div className="flex shrink-0 items-center justify-between gap-3 self-stretch rounded-2xl bg-black/45 p-2.5 ring-1 ring-blood-500/35 sm:flex-col sm:items-center sm:justify-center sm:gap-2 sm:self-center sm:p-3">
                  <div className="grid h-20 w-20 place-items-center overflow-hidden rounded-xl bg-white p-1.5 shadow-lg sm:h-28 sm:w-28 sm:p-2">
                    {qrDataUrl ? (
                      <img src={qrDataUrl} alt={`Deck share QR ${share?.code}`} className="h-full w-full" />
                    ) : (
                      <Loader2 className="h-6 w-6 animate-spin text-zinc-500" />
                    )}
                  </div>
                  <div className="text-left sm:text-center">
                    <p className="text-[10px] font-black uppercase tracking-[0.16em] text-zinc-400">
                      Scan in War TCG
                    </p>
                    {share?.code && (
                      <p className="mt-0.5 font-mono text-sm font-black tracking-widest text-white">
                        {share.code}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* ---- Regulation / Ban / Pair Ban / Rotation Details ---- */}
            {hasRegDetails && (
              <div
                className={`space-y-2 rounded-2xl p-3.5 ring-1 text-xs ${
                  reg.bannedCards.length > 0 || reg.restrictedViolations.length > 0
                    ? 'bg-red-500/10 ring-red-500/35'
                    : reg.bannedPairs.length > 0
                      ? 'bg-orange-500/10 ring-orange-500/35'
                      : 'bg-amber-500/10 ring-amber-500/30'
                }`}
              >
                {reg.bannedCards.length > 0 && (
                  <div className="flex items-start gap-2 text-red-200">
                    <Ban className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                    <p>
                      <span className="font-black uppercase tracking-wider text-red-300">Banned: </span>
                      {reg.bannedCards.map((c) => `${c.baseId} ${c.name}`).join(', ')}
                    </p>
                  </div>
                )}
                {reg.restrictedViolations.length > 0 && (
                  <div className="flex items-start gap-2 text-red-200">
                    <Ban className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                    <p>
                      <span className="font-black uppercase tracking-wider text-red-300">Limited to 1: </span>
                      {reg.restrictedViolations.map((c) => `${c.baseId} ${c.name} (${c.qty} in deck)`).join(', ')}
                    </p>
                  </div>
                )}
                {reg.bannedPairs.length > 0 && (
                  <div className="flex items-start gap-2 text-orange-200">
                    <Ban className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-400" />
                    <div className="space-y-0.5">
                      {reg.bannedPairs.map((p) => (
                        <p key={`${p.a.baseId}-${p.b.baseId}`}>
                          <span className="font-black uppercase tracking-wider text-orange-300">Banned Pair: </span>
                          {p.a.baseId} {p.a.name} <span className="font-black text-orange-400">+</span> {p.b.baseId}{' '}
                          {p.b.name}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
                {reg.rotatedCards.length > 0 && (
                  <div className="flex items-start gap-2 text-amber-100">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                    <p>
                      <span className="font-black uppercase tracking-wider text-amber-300">
                        Extra Format Only (Block 1 · {reg.rotatedCards.length}):{' '}
                      </span>
                      {reg.rotatedCards
                        .slice(0, 6)
                        .map((c) => `${c.baseId} ${c.name}`)
                        .join(', ')}
                      {reg.rotatedCards.length > 6 ? ` +${reg.rotatedCards.length - 6} more` : ''}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* ---- Framed Card Grid Tray ---- */}
            <div className="rounded-3xl bg-white/[0.025] p-2.5 ring-1 ring-white/[0.07] sm:p-4">
              {sortedEntries.length === 0 ? (
                <div className="py-16 text-center text-sm text-zinc-500">
                  Add cards to your deck to preview them here.
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 md:grid-cols-5 lg:grid-cols-6 lg:gap-3">
                  {sortedEntries.map((e) => {
                    const flag = reg?.cardFlags?.get(e.id) ?? null;
                    return (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => e.card && onInspectCard?.(e.card)}
                        aria-label={`${e.card?.name || e.id} ×${e.qty}`}
                        className={`group relative aspect-[63/88] overflow-hidden rounded-xl bg-black shadow-lg shadow-black/60 transition duration-200 hover:-translate-y-1 hover:ring-blood-400/75 active:scale-[0.97] ${
                          flag === 'banned' || flag === 'restricted'
                            ? 'ring-2 ring-red-500/85'
                            : flag === 'pair'
                              ? 'ring-2 ring-orange-500/85'
                              : 'ring-1 ring-white/15'
                        }`}
                      >
                        {e.card && <CardImage card={e.card} className="absolute inset-0" />}
                        {e.card?.isLeaked ? (
                          <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-fuchsia-500/95 px-1.5 py-0.5 text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-white shadow ring-1 ring-white/25">
                            Leaked
                          </span>
                        ) : flag === 'banned' ? (
                          <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-red-600/95 px-1.5 py-0.5 text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-white shadow ring-1 ring-red-300/40">
                            Banned
                          </span>
                        ) : flag === 'pair' ? (
                          <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-orange-500/95 px-1.5 py-0.5 text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-white shadow ring-1 ring-white/25">
                            Pair Ban
                          </span>
                        ) : flag === 'restricted' ? (
                          <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-red-600/95 px-1.5 py-0.5 text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-white shadow ring-1 ring-red-300/40">
                            Limit 1
                          </span>
                        ) : flag === 'rotated' ? (
                          <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-black/85 px-1.5 py-0.5 text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-amber-300 shadow ring-1 ring-amber-400/50">
                            Block 1
                          </span>
                        ) : null}
                        {/* Signature War TCG theme-colored pill badge */}
                        <span
                          className={`pointer-events-none absolute bottom-1.5 right-1.5 rounded-lg bg-gradient-to-b from-blood-400 to-blood-600 px-2 py-0.5 text-xs font-black shadow-lg ring-2 ring-ink-950 sm:px-2.5 sm:text-[13px] ${
                            isGoldTheme ? 'text-ink-950' : 'text-white'
                          }`}
                        >
                          ×{e.qty}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* ---- War TCG Bento Analytics Row ---- */}
            <div className="grid gap-3 sm:gap-4 md:grid-cols-[1.4fr_1fr_0.95fr]">
              {/* Bento 1: Cost Curve */}
              <div className="rounded-2xl bg-white/[0.03] p-4 ring-1 ring-white/[0.08]">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-[0.16em] text-zinc-400">Cost Curve</span>
                  <span className="rounded-md bg-blood-500/15 px-2 py-0.5 text-[11px] font-black text-blood-300 ring-1 ring-blood-500/35 tabular-nums">
                    AVG {analytics.avgCost.toFixed(1)}
                  </span>
                </div>
                <div className="flex h-24 items-end gap-1 border-b border-white/[0.08] pb-1">
                  {stats.curve.map((n, i) => (
                    <div key={i} className="flex flex-1 flex-col items-center justify-end gap-1">
                      <span className="text-[10px] font-extrabold tabular-nums text-white">{n || ''}</span>
                      <div
                        className="w-full max-w-[24px] rounded-t-md bg-gradient-to-b from-blood-400 to-blood-600 transition-all duration-300"
                        style={{ height: `${n ? Math.max(6, (n / maxCurve) * 56) : 0}px` }}
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-1.5 flex gap-1 text-center text-[10px] font-bold text-zinc-500">
                  {stats.curve.map((_, i) => (
                    <span key={i} className="flex-1 tabular-nums">
                      {i === 10 ? '10+' : i}
                    </span>
                  ))}
                </div>
              </div>

              {/* Bento 2: Card Breakdown & Stacked Color Split */}
              <div className="flex flex-col justify-between gap-3 rounded-2xl bg-white/[0.03] p-4 ring-1 ring-white/[0.08]">
                <span className="text-[11px] font-black uppercase tracking-[0.16em] text-zinc-400">
                  Card Breakdown
                </span>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[
                    ['Characters', stats.types.Character ?? 0],
                    ['Events', stats.types.Event ?? 0],
                    ['Stages', stats.types.Stage ?? 0]
                  ].map(([label, n]) => (
                    <div key={label} className="rounded-xl bg-black/35 py-2.5 ring-1 ring-white/[0.06]">
                      <p className="text-xl font-black text-white tabular-nums">{n}</p>
                      <p className="text-[10px] font-bold text-zinc-500">{label}</p>
                    </div>
                  ))}
                </div>
                <div className="space-y-1.5">
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    {analytics.colorCounts.map(({ color, count }) => (
                      <div
                        key={color}
                        title={`${color}: ${count}`}
                        className={`h-full ${COLOR_BAR[color]}`}
                        style={{ width: `${(count / analytics.colorTotal) * 100}%` }}
                      />
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-bold text-zinc-300">
                    {analytics.colorCounts.map(({ color, count }) => (
                      <span key={color} className="inline-flex items-center gap-1.5 tabular-nums">
                        <span className={`h-2 w-2 rounded-full ${COLOR_DOT[color]}`} />
                        {color} {count}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Bento 3: Counter Power */}
              <div className="flex flex-col justify-between gap-3 rounded-2xl bg-white/[0.03] p-4 ring-1 ring-white/[0.08]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-[0.16em] text-zinc-400">
                    Counter Power
                  </span>
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black text-emerald-300 ring-1 ring-emerald-500/30 tabular-nums">
                    {totalCounters} TOTAL
                  </span>
                </div>
                <div className="space-y-2.5">
                  {[
                    { label: '+2000 Counter', count: analytics.counters.c2000, bar: 'bg-emerald-400' },
                    { label: '+1000 Counter', count: analytics.counters.c1000, bar: 'bg-sky-400' },
                    { label: 'No Counter', count: analytics.counters.none, bar: 'bg-zinc-600' }
                  ].map((row) => (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-zinc-300">{row.label}</span>
                        <span className="font-black text-white tabular-nums">{row.count}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className={`h-full rounded-full ${row.bar}`}
                          style={{ width: `${stats.total ? (row.count / stats.total) * 100 : 0}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* ---- Subtle Footer Strip ---- */}
            <footer className="flex items-center justify-between gap-3 px-1 pt-1 text-[11px] font-bold text-zinc-500">
              <span>Theme: {theme.name}</span>
              <span className="truncate">{siteLabel}</span>
            </footer>
          </div>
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
