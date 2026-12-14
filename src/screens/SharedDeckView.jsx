import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Clock, CopyPlus, Layers, Loader2, Sparkles, X } from 'lucide-react';
import { useAuth } from '../auth/context';
import { useBackClose } from '../hooks/useBackClose';
import { useCardDb } from '../hooks/useCardDb';
import { useBanlist } from '../hooks/useBanlist';
import { useNow } from '../hooks/useNow';
import { formatPrice, getCardPrice, pickCardPrice, usePrices } from '../hooks/usePrices';
import { useInventory } from '../inventory/context';
import { useSettings } from '../lib/settings';
import { buildCardIndex, leaderDisplay } from '../lib/inventory';
import { COLOR_DOT, DECK_SIZE, copiesOfBase, deckStats } from '../lib/deck';
import { getCardBlockInfo, getDeckLegalBadge } from '../lib/regulation';
import { openDeckShare, stopDeckShare } from '../lib/deckShare';
import { timeLeft } from '../lib/share';
import CardImage from '../components/CardImage';
import CardSheet from '../components/CardSheet';

function CostCurve({ curve }) {
  const max = Math.max(1, ...curve);
  return (
    <div className="flex h-20 items-end gap-1">
      {curve.map((n, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-1">
          <span className="text-[9px] font-bold tabular-nums text-zinc-400">{n || ''}</span>
          <div
            className="w-full rounded-t-md bg-gradient-to-t from-blood-700 to-blood-500 transition-all duration-300"
            style={{ height: `${(n / max) * 44}px`, minHeight: n ? 3 : 0 }}
          />
          <span className="text-[9px] font-bold text-zinc-500">{i === 10 ? '10+' : i}</span>
        </div>
      ))}
    </div>
  );
}

export default function SharedDeckView({ code, decksApi, onCopied, onClose }) {
  const { user } = useAuth();
  const { cards: allCards } = useCardDb();
  const banlist = useBanlist();
  const { prices } = usePrices();
  const { dbPriceMode } = useSettings();
  const { ownedByCard } = useInventory();
  const now = useNow(15_000);
  const index = useMemo(() => buildCardIndex(allCards), [allCards]);

  const [share, setShare] = useState(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState(null);
  const [copying, setCopying] = useState(false);
  const [copyError, setCopyError] = useState('');
  const consumed = useRef(false);

  useEffect(() => {
    let active = true;
    openDeckShare(code)
      .then((s) => active && setShare(s))
      .catch((err) => active && setError(err.message || 'Couldn’t open that shared deck.'));
    return () => {
      active = false;
    };
  }, [code]);

  // Expire the share once a non-owner finishes viewing (closes or copies it).
  const finishAndClose = useCallback(
    async (after) => {
      if (share && share.owner !== user.uid && !consumed.current) {
        consumed.current = true;
        await stopDeckShare(code).catch(() => {});
      }
      if (after) after();
      else onClose();
    },
    [share, user.uid, code, onClose]
  );

  useBackClose(() => {
    void finishAndClose();
  });

  const ownedByBase = useMemo(() => {
    const m = new Map();
    for (const [id, n] of ownedByCard) {
      const base = index.byId.get(id)?.baseId ?? id.split('_')[0];
      m.set(base, (m.get(base) ?? 0) + n);
    }
    return m;
  }, [ownedByCard, index]);

  const deckObj = useMemo(
    () => (share ? { leader: share.leader, cards: share.cards ?? {} } : { leader: '', cards: {} }),
    [share]
  );
  const stats = useMemo(() => deckStats(deckObj, index, banlist), [deckObj, index, banlist]);
  const legal = useMemo(() => getDeckLegalBadge(stats), [stats]);
  const leaderShown = share ? leaderDisplay(index, share.leader, share.leaderArt) : null;

  const groups = useMemo(
    () =>
      ['Character', 'Event', 'Stage'].map((type) => ({
        type,
        rows: stats.entries
          .filter((e) => (e.card?.category ?? 'Character') === type)
          .sort((a, b) => (a.card?.cost ?? 0) - (b.card?.cost ?? 0) || a.id.localeCompare(b.id, undefined, { numeric: true }))
      })),
    [stats.entries]
  );

  const deckPricing = useMemo(() => {
    if (!share) return { totalCost: 0, missingCost: 0, missingCount: 0 };
    let totalCost = 0;
    let missingCost = 0;
    let missingCount = 0;
    const leaderUnit = pickCardPrice(getCardPrice(prices, share.leaderArt || share.leader), dbPriceMode) ?? 0;
    totalCost += leaderUnit;
    if (stats.leader && (ownedByBase.get(stats.leader.baseId) ?? 0) < 1) {
      missingCost += leaderUnit;
      missingCount += 1;
    }
    const usedByBase = new Map();
    for (const e of stats.entries) {
      const unit = pickCardPrice(getCardPrice(prices, e.id), dbPriceMode) ?? 0;
      totalCost += unit * e.qty;
      const base = e.card?.baseId ?? e.id.split('_')[0];
      const owned = ownedByBase.get(base) ?? 0;
      const alreadyUsed = usedByBase.get(base) ?? 0;
      const covered = Math.max(0, Math.min(e.qty, owned - alreadyUsed));
      const need = e.qty - covered;
      usedByBase.set(base, alreadyUsed + e.qty);
      if (need > 0) {
        missingCost += unit * need;
        missingCount += need;
      }
    }
    return { totalCost, missingCost, missingCount };
  }, [share, prices, dbPriceMode, stats.leader, stats.entries, ownedByBase]);

  const copyToMyDecks = async () => {
    if (!share || copying) return;
    setCopying(true);
    setCopyError('');
    try {
      const newId = await decksApi.createDeck({
        name: share.name,
        leader: share.leader,
        leaderArt: share.leaderArt ?? null,
        cards: share.cards ?? {}
      });
      await finishAndClose(() => onCopied(newId));
    } catch {
      setCopyError('Couldn’t save this deck to your account. Try again.');
      setCopying(false);
    }
  };

  const remaining = share ? share.expiresAt.toMillis() - now : null;

  return (
    <div className="fixed inset-0 z-[45] overflow-y-auto overscroll-contain bg-ink-900 animate-fade-in" role="dialog" aria-label={share?.name ?? 'Shared deck'}>
      <header className="glass sticky top-0 z-10 border-b border-white/5 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-4xl lg:max-w-7xl items-center gap-3 px-4 lg:px-6 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
              {share ? `Shared by ${share.ownerName}` : 'Shared deck'}
            </p>
            <h1 className="truncate text-lg lg:text-xl font-black tracking-tight">{share?.name ?? `Code ${code}`}</h1>
          </div>
          {remaining !== null && (
            <span className="hidden sm:flex items-center gap-1 rounded-full bg-ink-800 px-3 py-1.5 text-xs font-bold text-zinc-300 ring-1 ring-white/10">
              <Clock className="h-3.5 w-3.5 text-blood-400" />
              {timeLeft(remaining)}
            </span>
          )}
          <button
            type="button"
            onClick={() => finishAndClose()}
            aria-label="Close shared deck"
            className="rounded-full bg-ink-800 p-2 text-zinc-300 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-90"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-4xl lg:max-w-7xl px-3 lg:px-6 pb-32 pt-4 lg:pt-6">
        {error ? (
          <div className="mx-auto mt-16 max-w-sm text-center animate-rise">
            <AlertTriangle className="mx-auto h-12 w-12 text-blood-400" />
            <h2 className="mt-3 text-xl font-black">Can’t open deck</h2>
            <p className="mt-1 text-sm text-zinc-400">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 rounded-2xl bg-ink-800 px-6 py-3 text-sm font-bold text-white ring-1 ring-white/10 transition hover:bg-ink-700"
            >
              Close
            </button>
          </div>
        ) : !share ? (
          <div className="mt-20 text-center">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-blood-400" />
            <p className="mt-3 text-sm text-zinc-400">Loading shared deck…</p>
          </div>
        ) : (
          <div className="space-y-5 lg:grid lg:grid-cols-[360px_1fr] xl:grid-cols-[400px_1fr] lg:items-start lg:gap-6 lg:space-y-0">
            {/* Left column (sticky on desktop): Leader + Stats + Actions */}
            <div className="space-y-4 lg:sticky lg:top-24">
              {/* Leader showcase card */}
              <button
                type="button"
                onClick={() => leaderShown && setInfo(leaderShown)}
                className="relative flex w-full items-center gap-4 overflow-hidden rounded-3xl bg-ink-850 p-4 text-left ring-1 ring-white/10 transition hover:ring-white/25 active:scale-[0.99]"
              >
                {leaderShown && (
                  <div className="pointer-events-none absolute inset-y-0 right-0 w-2/3 opacity-20 [mask-image:linear-gradient(to_left,black,transparent)]">
                    <CardImage card={leaderShown} className="h-full w-full [&_img]:object-[50%_25%]" />
                  </div>
                )}
                <span className="relative aspect-[63/88] w-20 shrink-0 overflow-hidden rounded-xl ring-1 ring-white/15 shadow-xl shadow-black/60">
                  {leaderShown && <CardImage card={leaderShown} priority className="absolute inset-0" />}
                </span>
                <div className="relative min-w-0 flex-1">
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-blood-400">Leader</span>
                  <p className="mt-0.5 truncate text-lg font-black text-white">{stats.leader?.name ?? share.leader}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-400">
                    {stats.leader?.colors.map((c) => (
                      <span key={c} className={`h-2.5 w-2.5 rounded-full ${COLOR_DOT[c]}`} />
                    ))}
                    <span>{share.leader}</span>
                  </p>
                  <p className="mt-1.5 text-[11px] font-bold text-zinc-500">Tap to inspect leader</p>
                </div>
              </button>

              {/* Deck summary, curve, and pricing */}
              <div
                className={`rounded-2xl p-4 ring-1 ${
                  legal.tone === 'emerald'
                    ? 'bg-emerald-500/10 ring-emerald-500/30'
                    : legal.tone === 'amber'
                      ? 'bg-amber-500/10 ring-amber-500/35'
                      : legal.tone === 'red'
                        ? 'bg-red-500/10 ring-red-500/40'
                        : legal.tone === 'orange'
                          ? 'bg-orange-500/10 ring-orange-500/40'
                          : 'bg-ink-850 ring-white/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  {legal.tone === 'emerald' ? (
                    <p className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                      <Check className="h-4 w-4" /> Standard Legal
                    </p>
                  ) : (
                    <p
                      className={`flex items-center gap-2 text-sm font-bold ${
                        legal.tone === 'red'
                          ? 'text-red-300'
                          : legal.tone === 'orange'
                            ? 'text-orange-300'
                            : 'text-amber-300'
                      }`}
                    >
                      <AlertTriangle className="h-4 w-4" /> {legal.label}
                    </p>
                  )}
                  <span className="text-xs font-black tabular-nums text-zinc-400">
                    {stats.total}/{DECK_SIZE}
                  </span>
                </div>
                {stats.issues.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs text-zinc-300">
                    {stats.issues.map((i) => (
                      <li key={i} className="leading-snug">
                        • {i}
                      </li>
                    ))}
                  </ul>
                )}
                {stats.regulation?.rotatedCards?.length > 0 && (
                  <p className="mt-2 text-xs text-amber-200/90 leading-snug">
                    Extra Format Only: contains {stats.regulation.rotatedCards.length} rotated Block 1{' '}
                    {stats.regulation.rotatedCards.length === 1 ? 'card' : 'cards'}.
                  </p>
                )}
                <div className="mt-4">
                  <CostCurve curve={stats.curve} />
                </div>
                <div className="mt-3 grid grid-cols-4 gap-1.5 text-center">
                  {[
                    ['Chars', stats.types.Character],
                    ['Events', stats.types.Event],
                    ['Stages', stats.types.Stage],
                    ['Counters', stats.counters]
                  ].map(([l, v]) => (
                    <div key={l} className="rounded-xl bg-black/25 py-2">
                      <p className="text-base font-black tabular-nums">{v}</p>
                      <p className="text-[9px] font-bold uppercase tracking-wider text-zinc-500">{l}</p>
                    </div>
                  ))}
                </div>
                {deckPricing.totalCost > 0 && (
                  <div className="mt-2 grid grid-cols-2 gap-1.5 text-center">
                    <div className="rounded-xl bg-black/25 py-2">
                      <p className="text-sm font-black text-emerald-400 tabular-nums">{formatPrice(deckPricing.totalCost)}</p>
                      <p className="text-[9px] font-bold uppercase tracking-wider text-zinc-500">Est. value</p>
                    </div>
                    <div className="rounded-xl bg-black/25 py-2">
                      <p className={`text-sm font-black tabular-nums ${deckPricing.missingCount === 0 ? 'text-emerald-400' : 'text-amber-300'}`}>
                        {deckPricing.missingCount === 0 ? 'Owned ✓' : formatPrice(deckPricing.missingCost)}
                      </p>
                      <p className="text-[9px] font-bold uppercase tracking-wider text-zinc-500">
                        {deckPricing.missingCount === 0 ? 'All cards owned' : `Missing (${deckPricing.missingCount})`}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {copyError && <p className="text-center text-xs font-semibold text-blood-300">{copyError}</p>}

              {/* Desktop inline action buttons */}
              <div className="hidden lg:grid gap-2">
                <button
                  type="button"
                  disabled={copying}
                  onClick={copyToMyDecks}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-3.5 text-sm font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
                >
                  {copying ? <Loader2 className="h-4 w-4 animate-spin" /> : <CopyPlus className="h-4 w-4" />}
                  Copy to my decks
                </button>
                <button
                  type="button"
                  onClick={() => finishAndClose()}
                  className="w-full rounded-2xl bg-ink-800 py-3 text-sm font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.98]"
                >
                  Done viewing
                </button>
              </div>
            </div>

            {/* Right column: Full deck list */}
            <div className="min-w-0 space-y-5">
              {stats.entries.length === 0 ? (
                <div className="rounded-2xl bg-ink-850 py-14 text-center text-zinc-500 ring-1 ring-white/10">
                  <Layers className="mx-auto h-8 w-8" />
                  <p className="mt-2 text-sm">This deck has no cards in it yet.</p>
                </div>
              ) : (
                groups.map(
                  (g) =>
                    g.rows.length > 0 && (
                      <section key={g.type}>
                        <h2 className="mb-2 px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
                          {g.type}s · {g.rows.reduce((n, r) => n + r.qty, 0)}
                        </h2>
                        <ul className="space-y-1.5 lg:grid lg:grid-cols-2 lg:gap-2 lg:space-y-0">
                          {g.rows.map((e) => {
                            const base = e.card?.baseId ?? e.id;
                            const owned = ownedByBase.get(base) ?? 0;
                            const needForBase = copiesOfBase(deckObj.cards, base, index);
                            const flag = stats.regulation?.cardFlags?.get(e.id) ?? null;
                            const blockInfo = e.card ? getCardBlockInfo(e.card, banlist) : null;
                            return (
                              <li key={e.id}>
                                <button
                                  type="button"
                                  onClick={() => e.card && setInfo(e.card)}
                                  className={`flex w-full items-center gap-2.5 rounded-2xl p-2.5 text-left ring-1 transition hover:bg-ink-800/80 active:scale-[0.99] ${
                                    flag === 'banned'
                                      ? 'bg-red-500/10 ring-red-500/45'
                                      : flag === 'pair'
                                        ? 'bg-orange-500/10 ring-orange-500/45'
                                        : 'bg-ink-850 ring-white/5 hover:ring-white/15'
                                  }`}
                                >
                                  <span className="relative aspect-[63/88] w-10 shrink-0 overflow-hidden rounded-md ring-1 ring-white/10">
                                    {e.card && <CardImage card={e.card} className="absolute inset-0" />}
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-bold text-white">{e.card?.name ?? e.id.split('_')[0]}</span>
                                    <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                                      <span className="grid h-4 w-4 place-items-center rounded-full bg-ink-700 text-[9px] font-black text-white">
                                        {e.card?.cost ?? '?'}
                                      </span>
                                      <span className="font-bold text-blood-400">{e.card?.baseId ?? e.id.split('_')[0]}</span>
                                      {flag === 'banned' && (
                                        <span className="rounded bg-red-500/25 px-1.5 py-[1px] text-[9px] font-black uppercase tracking-wider text-red-200 ring-1 ring-red-400/45">
                                          Banned
                                        </span>
                                      )}
                                      {flag === 'pair' && (
                                        <span className="rounded bg-orange-500/25 px-1.5 py-[1px] text-[9px] font-black uppercase tracking-wider text-orange-200 ring-1 ring-orange-400/45">
                                          Pair Ban
                                        </span>
                                      )}
                                      {flag === 'rotated' && (
                                        <span className="rounded bg-amber-500/20 px-1.5 py-[1px] text-[9px] font-black uppercase tracking-wider text-amber-200 ring-1 ring-amber-400/40">
                                          Block {blockInfo?.effectiveBlock ?? 1}
                                        </span>
                                      )}
                                      {e.card?.isAlt && <Sparkles className="h-3 w-3 text-amber-300" />}
                                      <span className={owned >= needForBase ? 'text-zinc-500' : 'text-amber-300'}>· own {owned}</span>
                                    </span>
                                  </span>
                                  <span className="grid h-8 min-w-8 shrink-0 place-items-center rounded-xl bg-ink-800 px-2 text-sm font-black text-white ring-1 ring-white/10 tabular-nums">
                                    ×{e.qty}
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    )
                )
              )}
            </div>
          </div>
        )}
      </div>

      {/* Mobile sticky footer action bar */}
      {share && (
        <div className="glass fixed inset-x-0 bottom-0 z-20 border-t border-white/10 px-4 pb-[max(0.9rem,env(safe-area-inset-bottom))] pt-3 lg:hidden">
          <div className="mx-auto grid max-w-md grid-cols-[1fr_auto] gap-2">
            <button
              type="button"
              disabled={copying}
              onClick={copyToMyDecks}
              className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-3.5 text-sm font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 transition active:scale-[0.98] disabled:opacity-50"
            >
              {copying ? <Loader2 className="h-4 w-4 animate-spin" /> : <CopyPlus className="h-4 w-4" />}
              Copy to my decks
            </button>
            <button
              type="button"
              onClick={() => finishAndClose()}
              className="rounded-2xl bg-ink-800 px-5 py-3.5 text-sm font-bold text-zinc-200 ring-1 ring-white/10 transition active:scale-[0.98]"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {info && <CardSheet key={info.uid} card={info} onClose={() => setInfo(null)} />}
    </div>
  );
}
