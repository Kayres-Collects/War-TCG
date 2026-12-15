import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  ChevronLeft,
  Copy,
  CopyPlus,
  ExternalLink,
  Info,
  LayoutGrid,
  Loader2,
  Minus,
  MoreHorizontal,
  Plus,
  Repeat,
  Palette,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import { useBackClose } from '../hooks/useBackClose';
import { useCardDb } from '../hooks/useCardDb';
import { useBanlist } from '../hooks/useBanlist';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll';
import { buildTcgplayerMassEntryUrl, formatPrice, getCardPrice, pickCardPrice, usePrices } from '../hooks/usePrices';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useInventory } from '../inventory/context';
import { useSettings } from '../lib/settings';
import { buildCardIndex, leaderDisplay } from '../lib/inventory';
import { matchesSearch } from '../lib/cardFilter';
import {
  COLOR_DOT,
  DECK_SIZE,
  copiesOfBase,
  deckStats,
  deckTotal,
  describeRestrictions,
  hasSpecialRules,
  isLegalFor,
  leaderRestrictions,
  maxCopiesFor,
  toDecklist
} from '../lib/deck';
import { getCardBlockInfo, getCardRestriction, getDeckLegalBadge } from '../lib/regulation';
import CardImage from '../components/CardImage';
import CardSheet from '../components/CardSheet';
import Sheet from '../components/Sheet';
import DeckShowcaseView from '../components/deck/DeckShowcaseView';
import LeaderPicker from '../components/deck/LeaderPicker';
import ShareDeckSheet from '../components/deck/ShareDeckSheet';
import { QtyStepper } from '../components/inventory/parts';

const PAGE = 60;
const TYPES = ['All', 'Character', 'Event', 'Stage'];
const COSTS = ['All', 0, 1, 2, 3, 4, 5, 6, 7, 8, '9+'];

function useToast() {
  const [toast, setToast] = useState(null);
  const timer = useRef();
  const show = useCallback((msg) => {
    clearTimeout(timer.current);
    setToast({ msg, id: Date.now() });
    timer.current = setTimeout(() => setToast(null), 1600);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [toast, show];
}

function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition active:scale-95 ${
        active ? 'bg-white text-ink-900 ring-white' : 'bg-ink-800 text-zinc-300 ring-white/10'
      }`}
    >
      {children}
    </button>
  );
}

function PoolTile({ card, count, baseCount, full, banlist, onAdd, onRemove, onInfo }) {
  const limit = maxCopiesFor(card, banlist);
  const maxed = baseCount >= limit;
  const special = hasSpecialRules(card);
  const restr = getCardRestriction(card, banlist);
  const blockInfo = getCardBlockInfo(card, banlist);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => onAdd(card)}
        onContextMenu={(e) => {
          e.preventDefault();
          if (count > 0) onRemove(card);
        }}
        title={count > 0 ? `${card.name} — Click to add, right-click to remove` : `${card.name} — Click to add`}
        aria-label={`Add ${card.name}`}
        className={`relative block aspect-[63/88] w-full overflow-hidden rounded-xl ring-1 shadow-lg shadow-black/50 transition lg:hover:-translate-y-1 lg:hover:ring-white/30 active:scale-[0.94] ${
          count ? 'ring-2 ring-blood-500' : restr.status === 'banned' ? 'ring-red-500/50' : 'ring-white/10'
        } ${(maxed || full) && !count ? 'opacity-40' : ''}`}
      >
        <CardImage card={card} className="absolute inset-0" />
        {card.isLeaked ? (
          <span className="pointer-events-none absolute left-8 top-1.5 rounded-md bg-fuchsia-500/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shadow-md backdrop-blur-sm ring-1 ring-white/25">
            Leaked
          </span>
        ) : restr.status === 'banned' ? (
          <span className="pointer-events-none absolute left-8 top-1.5 rounded-md bg-red-600/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shadow-md backdrop-blur-sm ring-1 ring-red-300/40">
            Banned
          </span>
        ) : restr.status === 'restricted' ? (
          <span className="pointer-events-none absolute left-8 top-1.5 rounded-md bg-amber-500/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-ink-950 shadow-md backdrop-blur-sm ring-1 ring-white/25">
            Limit 1
          </span>
        ) : restr.status === 'pair' ? (
          <span className="pointer-events-none absolute left-8 top-1.5 rounded-md bg-orange-500/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shadow-md backdrop-blur-sm ring-1 ring-white/25">
            Pair Ban
          </span>
        ) : blockInfo?.rotated ? (
          <span className="pointer-events-none absolute left-8 top-1.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-300 shadow-md backdrop-blur-sm ring-1 ring-amber-400/45">
            B{blockInfo.effectiveBlock} · Extra
          </span>
        ) : null}
        {special && (
          <span
            className={`pointer-events-none absolute right-1.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[9px] font-bold text-amber-300 shadow-md ring-1 ring-amber-400/40 backdrop-blur-xs ${
              maxed ? 'bottom-6' : 'bottom-1.5'
            }`}
          >
            Special rules
          </span>
        )}
        {maxed && (
          <span className="absolute inset-x-0 bottom-0 bg-black/75 py-0.5 text-center text-[10px] font-black tracking-wider text-zinc-300">
            MAX
          </span>
        )}
      </button>
      {count > 0 && (
        <>
          <span
            key={count}
            className="pointer-events-none absolute -right-1.5 -top-1.5 grid h-7 min-w-7 place-items-center rounded-full bg-blood-500 px-1 text-sm font-black text-white shadow-lg ring-2 ring-ink-900 animate-fade-in"
          >
            {count}
          </span>
          <button
            type="button"
            onClick={() => onRemove(card)}
            aria-label={`Remove one ${card.name}`}
            className="absolute -bottom-1.5 -left-1.5 grid h-8 w-8 place-items-center rounded-full bg-ink-700 text-white shadow-lg ring-2 ring-ink-900 active:scale-90 transition"
          >
            <Minus className="h-4 w-4" />
          </button>
        </>
      )}
      <button
        type="button"
        onClick={() => onInfo(card)}
        aria-label={`Details for ${card.name}`}
        className="absolute left-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/60 text-zinc-200 backdrop-blur active:scale-90"
      >
        <Info className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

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

function DeckList({ stats, cards, index, banlist, ownedByBase, onSet, onInfo }) {
  const groups = ['Character', 'Event', 'Stage'].map((type) => ({
    type,
    rows: stats.entries
      .filter((e) => (e.card?.category ?? 'Character') === type)
      .sort((a, b) => (a.card?.cost ?? 0) - (b.card?.cost ?? 0) || a.id.localeCompare(b.id, undefined, { numeric: true }))
  }));
  if (!stats.entries.length) {
    return <p className="py-16 text-center text-sm text-zinc-500">Your deck is empty. Switch to “Add cards” and tap cards to add them.</p>;
  }

  return (
    <div className="space-y-5">
      {groups.map(
        (g) =>
          g.rows.length > 0 && (
            <section key={g.type}>
              <h3 className="mb-2 px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
                {g.type}s · {g.rows.reduce((n, r) => n + r.qty, 0)}
              </h3>
              <ul className="space-y-1.5">
                {g.rows.map((e) => {
                  const base = e.card?.baseId ?? e.id;
                  const room = maxCopiesFor(e.card, banlist) - copiesOfBase(cards, base, index) + e.qty;
                  const owned = ownedByBase.get(base) ?? 0;
                  const needForBase = copiesOfBase(cards, base, index);
                  const illegal = stats.illegal.has(e.id);
                  const flag = stats.regulation?.cardFlags?.get(e.id) ?? null;
                  const blockInfo = e.card ? getCardBlockInfo(e.card, banlist) : null;
                  return (
                    <li
                      key={e.id}
                      className={`flex items-center gap-2.5 rounded-2xl p-2 ring-1 ${
                        flag === 'banned' || flag === 'restricted'
                          ? 'bg-red-500/10 ring-red-500/45'
                          : flag === 'pair'
                            ? 'bg-orange-500/10 ring-orange-500/45'
                            : illegal
                              ? 'bg-amber-500/10 ring-amber-500/40'
                              : 'bg-ink-850 ring-white/5'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => e.card && onInfo(e.card)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <span className="relative aspect-[63/88] w-10 shrink-0 overflow-hidden rounded-md ring-1 ring-white/10">
                          {e.card && <CardImage card={e.card} className="absolute inset-0" />}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-bold">{e.card?.name ?? e.id.split('_')[0]}</span>
                          <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                            <span className="grid h-4 w-4 place-items-center rounded-full bg-ink-700 text-[9px] font-black text-white">
                              {e.card?.cost ?? '?'}
                            </span>
                            <span className="font-bold text-blood-400">{e.card?.baseId ?? e.id.split('_')[0]}</span>
                            {e.card?.isLeaked && (
                              <span className="rounded bg-fuchsia-500/20 px-1.5 py-[1px] text-[9px] font-black uppercase tracking-wider text-fuchsia-200 ring-1 ring-fuchsia-400/40">
                                Leaked
                              </span>
                            )}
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
                            {flag === 'restricted' && (
                              <span className="rounded bg-red-500/25 px-1.5 py-[1px] text-[9px] font-black uppercase tracking-wider text-red-200 ring-1 ring-red-400/45">
                                Limit 1
                              </span>
                            )}
                            {flag === 'rotated' && (
                              <span className="rounded bg-amber-500/20 px-1.5 py-[1px] text-[9px] font-black uppercase tracking-wider text-amber-200 ring-1 ring-amber-400/40">
                                B{blockInfo?.effectiveBlock ?? 1} · Extra
                              </span>
                            )}
                            {hasSpecialRules(e.card) && (
                              <span className="rounded bg-amber-400/20 px-1.5 py-[1px] text-[9px] font-black uppercase tracking-wider text-amber-300 ring-1 ring-amber-400/40">
                                Special rules
                              </span>
                            )}
                            {e.card?.isAlt && <Sparkles className="h-3 w-3 text-amber-300" />}
                            <span className={owned >= needForBase ? 'text-zinc-500' : 'text-amber-300'}>· own {owned}</span>
                          </span>
                          {illegal && <span className="block text-[10px] font-bold text-amber-300">Doesn’t fit this leader</span>}
                        </span>
                      </button>
                      <QtyStepper size="sm" min={0} max={Math.min(room, e.qty + Math.max(0, DECK_SIZE - stats.total))} value={e.qty} onChange={(v) => onSet(e.id, v)} />
                    </li>
                  );
                })}
              </ul>
            </section>
          )
      )}
    </div>
  );
}

function OptionsSheet({ onClose, onView, buyDeck, onShare, onCopy, onChangeLeader, onChangeArt, onDuplicate, onDelete }) {
  const [confirm, setConfirm] = useState(false);
  const item = 'flex w-full items-center gap-3 rounded-2xl bg-ink-800 px-4 py-3.5 text-left text-[15px] font-bold ring-1 ring-white/10 hover:bg-ink-700 active:scale-[0.98] transition';
  return (
    <Sheet label="Deck options" onClose={onClose} glow={false}>
      <div className="space-y-2 pt-2">
        {buyDeck?.available && (
          <div className="space-y-1 lg:hidden">
            <button
              type="button"
              onClick={buyDeck.onOpen}
              className="flex w-full items-center justify-between gap-3 rounded-2xl bg-gradient-to-b from-blue-500 to-blue-600 px-4 py-3.5 text-left text-[15px] font-black text-white shadow-md shadow-blue-600/30 ring-1 ring-white/20 transition hover:brightness-110 active:scale-[0.98]"
            >
              <span className="flex items-center gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-white p-0.5 shadow-sm">
                  <img
                    src={`${import.meta.env.BASE_URL}tcgplayer-logo.png`}
                    alt=""
                    aria-hidden="true"
                    className="h-full w-full object-contain"
                  />
                </span>
                <span>Buy deck</span>
              </span>
              <span className="flex items-center gap-1.5 text-sm font-black tabular-nums">
                {buyDeck.priceLabel && (
                  <span className="rounded-lg bg-black/20 px-2 py-0.5 text-xs">{buyDeck.priceLabel}</span>
                )}
                <ExternalLink className="h-4 w-4 opacity-90" />
              </span>
            </button>
          </div>
        )}
        <button type="button" className={item} onClick={onView}>
          <LayoutGrid className="h-5 w-5 text-amber-300" /> Deck view
        </button>
        <button type="button" className={item} onClick={onShare}>
          <Share2 className="h-5 w-5 text-blood-400" /> Share deck
        </button>
        <button type="button" className={item} onClick={onCopy}>
          <Copy className="h-5 w-5 text-zinc-400" /> Copy decklist
        </button>
        {onChangeArt && (
          <button type="button" className={item} onClick={onChangeArt}>
            <Palette className="h-5 w-5 text-zinc-400" /> Swap leader art
          </button>
        )}
        <button type="button" className={item} onClick={onChangeLeader}>
          <Repeat className="h-5 w-5 text-zinc-400" /> Change leader
        </button>
        <button type="button" className={item} onClick={onDuplicate}>
          <CopyPlus className="h-5 w-5 text-zinc-400" /> Duplicate deck
        </button>
        <button type="button" className={`${item} text-blood-300`} onClick={() => (confirm ? onDelete() : setConfirm(true))}>
          <Trash2 className="h-5 w-5" /> {confirm ? 'Tap again to delete this deck' : 'Delete deck'}
        </button>
      </div>
    </Sheet>
  );
}

function BuyDeckSheet({
  deckName,
  full,
  missing,
  totalCost,
  missingCost,
  missingCount,
  totalCount,
  deckCards,
  missingItems,
  prices,
  onClose
}) {
  const fullPrice = totalCost > 0 ? formatPrice(totalCost) : '';
  const needPrice = missingCost > 0 ? formatPrice(missingCost) : '$0.00';
  const ownsAll = missingCount === 0;

  const [customMode, setCustomMode] = useState(false);
  const [customQty, setCustomQty] = useState(() => {
    const m = {};
    for (const c of deckCards) {
      m[c.id] = c.hasListing ? c.maxQty : 0;
    }
    return m;
  });

  const missingQtyById = useMemo(() => {
    const m = new Map();
    for (const it of missingItems) m.set(it.id, (m.get(it.id) ?? 0) + it.qty);
    return m;
  }, [missingItems]);

  const setPreset = (mode) => {
    const next = {};
    for (const c of deckCards) {
      if (!c.hasListing) {
        next[c.id] = 0;
      } else if (mode === 'full') {
        next[c.id] = c.maxQty;
      } else if (mode === 'missing') {
        next[c.id] = Math.min(c.maxQty, missingQtyById.get(c.id) ?? 0);
      } else {
        next[c.id] = 0;
      }
    }
    setCustomQty(next);
  };

  const adjustCard = (card, delta) => {
    if (!card.hasListing) return;
    setCustomQty((prev) => {
      const cur = prev[card.id] ?? 0;
      const next = Math.max(0, Math.min(card.maxQty, cur + delta));
      if (next === cur) return prev;
      return { ...prev, [card.id]: next };
    });
  };

  const customExport = useMemo(() => {
    const items = [];
    let count = 0;
    let cost = 0;
    for (const c of deckCards) {
      const q = customQty[c.id] ?? 0;
      if (q > 0 && c.hasListing) {
        items.push({ id: c.id, qty: q });
        count += q;
        cost += c.unitPrice * q;
      }
    }
    return {
      ...buildTcgplayerMassEntryUrl(prices, items),
      count,
      cost
    };
  }, [deckCards, customQty, prices]);

  return (
    <Sheet
      label={customMode ? 'Custom TCGplayer export' : 'Buy deck on TCGplayer'}
      size={customMode ? 'xl' : 'md'}
      accent="blue"
      onClose={onClose}
    >
      {!customMode ? (
        <div className="space-y-4 pt-1">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white p-1.5 shadow-md ring-1 ring-blue-400/40">
              <img
                src={`${import.meta.env.BASE_URL}tcgplayer-logo.png`}
                alt=""
                aria-hidden="true"
                className="h-full w-full object-contain"
              />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-black tracking-tight text-white">Buy on TCGplayer</h2>
              <p className="truncate text-xs text-zinc-400">
                Choose what to load into TCGplayer Mass Entry for <strong className="text-zinc-200">{deckName}</strong>.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {full.url && (
              <a
                href={full.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
                className="flex w-full items-center justify-between gap-3 rounded-2xl bg-gradient-to-b from-blue-500 to-blue-600 px-4 py-3.5 text-left text-white shadow-md shadow-blue-600/30 ring-1 ring-white/20 transition hover:brightness-110 active:scale-[0.98]"
              >
                <div className="min-w-0">
                  <p className="text-sm font-black">Full deck</p>
                  <p className="text-[11px] font-semibold text-blue-100/90 tabular-nums">
                    All {totalCount} {totalCount === 1 ? 'card' : 'cards'} (Leader + main deck)
                  </p>
                </div>
                <span className="flex shrink-0 items-center gap-1.5 text-sm font-black tabular-nums">
                  {fullPrice && <span className="rounded-lg bg-black/20 px-2.5 py-1 text-xs">{fullPrice}</span>}
                  <ExternalLink className="h-4 w-4 opacity-90" />
                </span>
              </a>
            )}

            {ownsAll ? (
              <div className="flex w-full items-center justify-between gap-3 rounded-2xl bg-emerald-500/10 px-4 py-3.5 ring-1 ring-emerald-500/30">
                <div className="min-w-0">
                  <p className="text-sm font-black text-emerald-300">Only what you need</p>
                  <p className="text-[11px] font-semibold text-emerald-200/80">
                    You already own every card in this deck!
                  </p>
                </div>
                <span className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs font-black text-emerald-200 tabular-nums">
                  $0.00
                </span>
              </div>
            ) : missing.url ? (
              <a
                href={missing.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
                className="flex w-full items-center justify-between gap-3 rounded-2xl bg-ink-800 px-4 py-3.5 text-left text-white ring-1 ring-sky-400/40 transition hover:bg-ink-700 active:scale-[0.98]"
              >
                <div className="min-w-0">
                  <p className="text-sm font-black text-sky-200">Only what you need</p>
                  <p className="text-[11px] font-semibold text-zinc-400 tabular-nums">
                    {missingCount} missing {missingCount === 1 ? 'card' : 'cards'} based on your Inventory
                  </p>
                </div>
                <span className="flex shrink-0 items-center gap-1.5 text-sm font-black tabular-nums">
                  <span className="rounded-lg bg-sky-500/20 px-2.5 py-1 text-xs text-sky-200 ring-1 ring-sky-400/30">
                    {needPrice}
                  </span>
                  <ExternalLink className="h-4 w-4 text-sky-300" />
                </span>
              </a>
            ) : (
              <div className="rounded-2xl bg-ink-850 px-4 py-3 text-xs text-zinc-400 ring-1 ring-white/10">
                Your missing cards don’t have TCGplayer listings yet.
              </div>
            )}

            <button
              type="button"
              onClick={() => setCustomMode(true)}
              className="flex w-full items-center justify-between gap-3 rounded-2xl bg-ink-850 px-4 py-3.5 text-left text-white ring-1 ring-white/15 transition hover:bg-ink-800 active:scale-[0.98]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-sky-300 ring-1 ring-white/10">
                  <SlidersHorizontal className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-black text-white">Custom selection</p>
                  <p className="text-[11px] font-semibold text-zinc-400">
                    Pick exact cards &amp; amounts to export to TCGplayer
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-lg bg-white/[0.06] px-2.5 py-1 text-xs font-black text-zinc-200 ring-1 ring-white/10">
                Customize
              </span>
            </button>
          </div>

          {full.skippedCards > 0 && (
            <p className="px-1 text-[11px] text-zinc-400">
              Note: {full.skippedCards} {full.skippedCards === 1 ? 'card has' : 'cards have'} no TCGplayer listing yet (e.g. leaked/unreleased) and {full.skippedCards === 1 ? 'was' : 'were'} skipped.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-3.5 pt-1">
          {/* Custom Picker Header */}
          <div className="flex items-center justify-between gap-2 pr-8">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setCustomMode(false)}
                aria-label="Back to buy options"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink-800 text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-95"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h2 className="truncate text-base font-black tracking-tight text-white">Custom TCGplayer export</h2>
                <p className="hidden text-[11px] text-zinc-400 sm:block">
                  Left-click to add · Right-click to remove · Or use − / + below any card
                </p>
                <p className="text-[11px] text-zinc-400 sm:hidden">
                  Tap card to add · Use − / + to adjust
                </p>
              </div>
            </div>
          </div>

          {/* Quick Preset Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPreset('full')}
              className="rounded-full bg-ink-800 px-3 py-1.5 text-[11px] font-black text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-95"
            >
              Full deck ({totalCount})
            </button>
            <button
              type="button"
              onClick={() => setPreset('missing')}
              className="rounded-full bg-sky-500/15 px-3 py-1.5 text-[11px] font-black text-sky-200 ring-1 ring-sky-400/35 transition hover:bg-sky-500/25 active:scale-95"
            >
              Missing only ({missingCount})
            </button>
            <button
              type="button"
              onClick={() => setPreset('none')}
              className="rounded-full bg-ink-850 px-3 py-1.5 text-[11px] font-bold text-zinc-400 ring-1 ring-white/10 transition hover:text-white active:scale-95"
            >
              Clear all
            </button>
          </div>

          {/* Card Selection Grid */}
          <div className="grid max-h-[50dvh] grid-cols-3 gap-2.5 overflow-y-auto overscroll-contain pr-0.5 sm:grid-cols-4 lg:grid-cols-5">
            {deckCards.map((c) => {
              const q = customQty[c.id] ?? 0;
              const active = q > 0;
              return (
                <div key={c.id} className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    disabled={!c.hasListing}
                    onClick={() => adjustCard(c, 1)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      adjustCard(c, -1);
                    }}
                    title={
                      c.hasListing
                        ? `${c.name} — Click to add, right-click to remove (${q}/${c.maxQty})`
                        : `${c.name} — No TCGplayer listing`
                    }
                    className={`relative block aspect-[63/88] w-full overflow-hidden rounded-xl text-left shadow-md shadow-black/50 transition active:scale-[0.96] disabled:cursor-not-allowed ${
                      !c.hasListing
                        ? 'opacity-35 ring-1 ring-white/10'
                        : active
                          ? 'ring-2 ring-blue-500'
                          : 'opacity-45 ring-1 ring-white/10 hover:opacity-75'
                    }`}
                  >
                    {c.card && <CardImage card={c.card} className="absolute inset-0" />}
                    {c.isLeader && (
                      <span className="pointer-events-none absolute left-1.5 top-1.5 rounded bg-ink-950/90 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-blood-300 ring-1 ring-blood-500/40">
                        Leader
                      </span>
                    )}
                    {!c.hasListing ? (
                      <span className="pointer-events-none absolute inset-x-1 bottom-1.5 rounded-md bg-black/85 py-0.5 text-center text-[9px] font-black text-zinc-300 ring-1 ring-white/15">
                        No listing
                      </span>
                    ) : (
                      <>
                        <span
                          className={`pointer-events-none absolute right-1.5 top-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-black tabular-nums shadow ${
                            active
                              ? 'bg-blue-600 text-white ring-1 ring-blue-300/60'
                              : 'bg-black/75 text-zinc-300 ring-1 ring-white/15'
                          }`}
                        >
                          {q}/{c.maxQty}
                        </span>
                        {c.unitPrice > 0 && (
                          <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/75 to-transparent px-1.5 pb-1 pt-4 text-[10px] font-bold text-emerald-300 tabular-nums">
                            {formatPrice(c.unitPrice)}
                          </span>
                        )}
                      </>
                    )}
                  </button>

                  {/* Mobile- & desktop-friendly stepper */}
                  <div className="flex items-center justify-between gap-1 rounded-xl bg-ink-850 p-1 ring-1 ring-white/10">
                    <button
                      type="button"
                      disabled={!c.hasListing || q <= 0}
                      onClick={() => adjustCard(c, -1)}
                      aria-label={`Remove one ${c.name}`}
                      className="grid h-7 w-7 place-items-center rounded-lg bg-ink-800 text-zinc-200 transition active:scale-90 disabled:opacity-30"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className={`text-xs font-black tabular-nums ${active ? 'text-white' : 'text-zinc-500'}`}>
                      {q}
                    </span>
                    <button
                      type="button"
                      disabled={!c.hasListing || q >= c.maxQty}
                      onClick={() => adjustCard(c, 1)}
                      aria-label={`Add one ${c.name}`}
                      className="grid h-7 w-7 place-items-center rounded-lg bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/35 transition active:scale-90 disabled:opacity-30"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sticky Export Footer */}
          <div className="border-t border-white/10 pt-3">
            {customExport.url ? (
              <a
                href={customExport.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
                className="flex w-full items-center justify-between gap-3 rounded-2xl bg-gradient-to-b from-blue-500 to-blue-600 px-4 py-3.5 text-white shadow-md shadow-blue-600/30 ring-1 ring-white/20 transition hover:brightness-110 active:scale-[0.98]"
              >
                <span className="flex items-center gap-2.5 text-sm font-black">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded bg-white p-[1px]">
                    <img
                      src={`${import.meta.env.BASE_URL}tcgplayer-logo.png`}
                      alt=""
                      aria-hidden="true"
                      className="h-full w-full object-contain"
                    />
                  </span>
                  <span>
                    Buy {customExport.count} {customExport.count === 1 ? 'card' : 'cards'} on TCGplayer
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5 text-sm font-black tabular-nums">
                  {customExport.cost > 0 && (
                    <span className="rounded-lg bg-black/20 px-2.5 py-0.5 text-xs">
                      {formatPrice(customExport.cost)}
                    </span>
                  )}
                  <ExternalLink className="h-4 w-4 opacity-90" />
                </span>
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="flex w-full items-center justify-center rounded-2xl bg-ink-800 px-4 py-3.5 text-sm font-bold text-zinc-500 ring-1 ring-white/10"
              >
                Select at least 1 card to export
              </button>
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}

// Pick which printing (regular or alt art) of the leader to show. The deck itself doesn't change.
function LeaderArtSheet({ printings, current, onPick, onInfo, onClose }) {
  return (
    <Sheet label="Leader art" onClose={onClose} glow={false}>
      <div className="space-y-4 pt-2">
        <div className="text-center">
          <h2 className="text-2xl font-black tracking-tight">Leader art</h2>
          <p className="mt-1 text-sm text-zinc-400">Only the picture changes. Your deck stays exactly the same.</p>
        </div>
        <div className="grid grid-cols-3 gap-2.5">
          {printings.map((c, i) => {
            const active = c.id === current;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onPick(c)}
                aria-pressed={active}
                aria-label={i === 0 ? 'Regular art' : `Alt art ${i}`}
                className={`relative aspect-[63/88] overflow-hidden rounded-xl transition active:scale-95 ${active ? 'ring-4 ring-blood-500' : 'ring-1 ring-white/10'}`}
              >
                <CardImage card={c} className="absolute inset-0" />
                {active && (
                  <span className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-blood-500 text-white shadow">
                    <Check className="h-4 w-4" />
                  </span>
                )}
                <span className="absolute inset-x-0 bottom-0 bg-black/70 py-0.5 text-[10px] font-bold text-white">{i === 0 ? 'Regular' : `Alt ${i}`}</span>
              </button>
            );
          })}
        </div>
        <button type="button" onClick={onInfo} className="w-full py-2 text-sm font-bold text-zinc-400">
          View card details
        </button>
      </div>
    </Sheet>
  );
}

export default function DeckBuilder({ deck, decksApi, onClose }) {
  useBackClose(onClose);
  const { cards: allCards } = useCardDb();
  const banlist = useBanlist();
  const { prices } = usePrices();
  const { dbPriceMode } = useSettings();
  const { ownedByCard } = useInventory();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const index = useMemo(() => buildCardIndex(allCards), [allCards]);

  const [name, setName] = useState(deck.name);
  const [leaderId, setLeaderId] = useState(deck.leader);
  const [leaderArt, setLeaderArt] = useState(deck.leaderArt ?? null);
  const [cards, setCards] = useState(deck.cards);
  const [tab, setTab] = useState(deckTotal(deck.cards) ? 'deck' : 'add');
  const [text, setText] = useState('');
  const q = useDeferredValue(text.trim().toLowerCase());
  const [type, setType] = useState('All');
  const [cost, setCost] = useState('All');
  const [alts, setAlts] = useState(false);
  const [visible, setVisible] = useState(PAGE);
  const [info, setInfo] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [toast, showToast] = useToast();
  const scrollRef = useRef(null);
  const [scrollEl, setScrollEl] = useState(null);
  const setScrollNode = useCallback((node) => {
    scrollRef.current = node;
    setScrollEl(node);
  }, []);

  const leader = index.byId.get(leaderId) ?? null;
  const leaderShown = leaderDisplay(index, leaderId, leaderArt);
  const printings = useMemo(() => {
    const list = leader ? (index.byBase.get(leader.baseId) ?? []) : [];
    return [...list].sort((a, b) => a.isAlt - b.isAlt || a.id.localeCompare(b.id, undefined, { numeric: true }));
  }, [index, leader]);
  const restr = useMemo(() => leaderRestrictions(leader), [leader]);
  const restrText = describeRestrictions(restr);
  const deckObj = useMemo(() => ({ leader: leaderId, cards }), [leaderId, cards]);
  const stats = useMemo(() => deckStats(deckObj, index, banlist), [deckObj, index, banlist]);
  const legal = useMemo(() => getDeckLegalBadge(stats), [stats]);
  const leaderFlag = stats.regulation?.cardFlags?.get(leader?.id) ?? null;
  const total = stats.total;

  const ownedByBase = useMemo(() => {
    const m = new Map();
    for (const [id, n] of ownedByCard) {
      const base = index.byId.get(id)?.baseId ?? id.split('_')[0];
      m.set(base, (m.get(base) ?? 0) + n);
    }
    return m;
  }, [ownedByCard, index]);

  const deckPricing = useMemo(() => {
    let totalCost = 0;
    let missingCost = 0;
    let missingCount = 0;
    const missingItems = [];
    const leaderKey = leaderArt || leaderId;
    const leaderUnit = pickCardPrice(getCardPrice(prices, leaderKey), dbPriceMode) ?? 0;
    totalCost += leaderUnit;
    if (leader && (ownedByBase.get(leader.baseId) ?? 0) < 1) {
      missingCost += leaderUnit;
      missingCount += 1;
      if (leaderKey) missingItems.push({ id: leaderKey, qty: 1 });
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
        missingItems.push({ id: e.id, qty: need });
      }
    }
    return { totalCost, missingCost, missingCount, missingItems };
  }, [prices, dbPriceMode, leaderArt, leaderId, leader, stats.entries, ownedByBase]);

  const buyDeckInfo = useMemo(() => {
    const fullItems = [];
    const deckCards = [];
    const leaderKey = leaderArt || leaderId;
    if (leaderKey) {
      fullItems.push({ id: leaderKey, qty: 1 });
      const info = getCardPrice(prices, leaderKey);
      deckCards.push({
        id: leaderKey,
        card: leaderShown || leader,
        name: leaderShown?.name || leader?.name || leaderKey,
        maxQty: 1,
        isLeader: true,
        hasListing: Boolean(info?.productId),
        unitPrice: pickCardPrice(info, dbPriceMode) ?? 0
      });
    }
    for (const e of stats.entries) {
      fullItems.push({ id: e.id, qty: e.qty });
      const info = getCardPrice(prices, e.id);
      deckCards.push({
        id: e.id,
        card: e.card,
        name: e.card?.name || e.id,
        maxQty: e.qty,
        isLeader: false,
        hasListing: Boolean(info?.productId),
        unitPrice: pickCardPrice(info, dbPriceMode) ?? 0
      });
    }
    return {
      full: buildTcgplayerMassEntryUrl(prices, fullItems),
      missing: buildTcgplayerMassEntryUrl(prices, deckPricing.missingItems),
      totalCount: (leaderKey ? 1 : 0) + stats.total,
      deckCards
    };
  }, [prices, dbPriceMode, leaderArt, leaderId, leader, leaderShown, stats.entries, stats.total, deckPricing.missingItems]);

  const buyPriceBadge = useMemo(() => {
    if (deckPricing.totalCost <= 0) return '';
    const fullStr = formatPrice(deckPricing.totalCost);
    const needStr = deckPricing.missingCost > 0 ? formatPrice(deckPricing.missingCost) : '$0.00';
    return `${fullStr} / ${needStr}`;
  }, [deckPricing.totalCost, deckPricing.missingCost]);

  const [buyOpen, setBuyOpen] = useState(false);

  // ---- autosave (debounced) ----
  // Compares against the last version *we* saved (not the Firestore copy), so echoes don't trigger re-saves.
  const [saved, setSaved] = useState(() => ({ name: deck.name, leader: deck.leader, leaderArt: deck.leaderArt ?? null, cards: deck.cards }));
  const [inFlight, setInFlight] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const pending = saved.name !== name || saved.leader !== leaderId || saved.leaderArt !== leaderArt || saved.cards !== cards;
  const latest = useRef({ name, leader: leaderId, leaderArt, cards });
  const savedRef = useRef(saved);
  useEffect(() => {
    latest.current = { name, leader: leaderId, leaderArt, cards };
  }, [name, leaderId, leaderArt, cards]);
  const saveTimer = useRef();
  const { saveDeck } = decksApi;

  const flush = useCallback(async () => {
    clearTimeout(saveTimer.current);
    const snap = latest.current;
    const last = savedRef.current;
    if (snap.name === last.name && snap.leader === last.leader && snap.leaderArt === last.leaderArt && snap.cards === last.cards) return;
    setInFlight(true);
    try {
      await saveDeck(deck.id, snap);
      savedRef.current = snap;
      setSaved(snap);
      setSaveError(false);
    } catch {
      setSaveError(true);
    } finally {
      setInFlight(false);
    }
  }, [saveDeck, deck.id]);

  useEffect(() => {
    if (!pending) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, 700);
    return () => clearTimeout(saveTimer.current);
  }, [pending, name, leaderId, leaderArt, cards, flush]);

  useEffect(() => () => void flush(), [flush]);

  const saveState = saveError && !inFlight ? 'error' : pending || inFlight ? 'saving' : 'saved';

  const close = async () => {
    await flush();
    onClose();
  };

  // ---- card pool ----
  const pool = useMemo(() => {
    if (!leader) return [];
    const seen = new Set();
    return allCards
      .filter((c) => {
        if (seen.has(c.id) || (!alts && c.isAlt)) return false;
        seen.add(c.id);
        return isLegalFor(c, leader, restr);
      })
      .sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0) || a.id.localeCompare(b.id, undefined, { numeric: true }));
  }, [allCards, leader, restr, alts]);

  const filtered = useMemo(
    () =>
      pool.filter((c) => {
        if (type !== 'All' && c.category !== type) return false;
        if (cost !== 'All' && (cost === '9+' ? (c.cost ?? 0) < 9 : c.cost !== cost)) return false;
        return matchesSearch(c, q);
      }),
    [pool, type, cost, q]
  );
  const shown = filtered.slice(0, visible);
  const hasMore = visible < filtered.length;

  const sentinel = useInfiniteScroll({
    hasMore: hasMore && (isDesktop || tab === 'add'),
    onLoadMore: () => setVisible((v) => v + PAGE),
    root: scrollEl,
    rootMargin: 800,
    triggerKey: shown.length
  });

  const resetPaging = () => {
    setVisible(PAGE);
    scrollRef.current?.scrollTo({ top: 0 });
  };

  // ---- editing ----
  const add = (card) => {
    const limit = maxCopiesFor(card, banlist);
    if (copiesOfBase(cards, card.baseId, index) >= limit) return showToast(`Max ${limit} ${limit === 1 ? 'copy' : 'copies'} of ${card.baseId}`);
    if (total >= DECK_SIZE) return showToast(`Deck is full (${DECK_SIZE})`);
    setCards((c) => ({ ...c, [card.id]: (c[card.id] ?? 0) + 1 }));
    navigator.vibrate?.(8);
  };
  const remove = (card) =>
    setCards((c) => {
      const next = { ...c, [card.id]: Math.max(0, (c[card.id] ?? 0) - 1) };
      if (!next[card.id]) delete next[card.id];
      return next;
    });
  const setQty = (id, qty) =>
    setCards((c) => {
      const next = { ...c, [id]: qty };
      if (!qty) delete next[id];
      return next;
    });

  const copyList = async () => {
    await navigator.clipboard?.writeText(toDecklist(deckObj, index)).catch(() => {});
    setSheet(null);
    showToast('Decklist copied');
  };

  const pct = Math.min(100, (total / DECK_SIZE) * 100);
  const done = total === DECK_SIZE;

  const showPool = isDesktop || tab === 'add';
  const showDeck = isDesktop || tab === 'deck';

  return (
    <div ref={setScrollNode} className="fixed inset-0 z-[45] overflow-y-auto overscroll-contain bg-ink-900 animate-fade-in" role="dialog" aria-label={name}>
      <header className="glass sticky top-0 z-10 border-b border-white/5 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-4xl lg:max-w-7xl items-center gap-2.5 px-3 lg:px-6 pt-3">
          <button type="button" onClick={close} aria-label="Back to decks" className="rounded-full p-1.5 text-zinc-300 hover:bg-white/5 active:scale-90 transition">
            <ChevronLeft className="h-6 w-6" />
          </button>
          <button
            type="button"
            onClick={() => leader && (printings.length > 1 ? setSheet('art') : setInfo(leaderShown))}
            aria-label={printings.length > 1 ? 'Swap leader art' : 'Leader details'}
            className="relative aspect-[63/88] w-10 shrink-0 overflow-hidden rounded-md ring-1 ring-white/15"
          >
            {leaderShown && <CardImage card={leaderShown} priority className="absolute inset-0" />}
            {printings.length > 1 && (
              <span className="absolute bottom-0.5 right-0.5 grid h-4 w-4 place-items-center rounded-full bg-black/75 text-white">
                <Palette className="h-2.5 w-2.5" />
              </span>
            )}
          </button>
          <div className="min-w-0 flex-1">
            <input
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 40))}
              aria-label="Deck name"
              className="w-full truncate bg-transparent text-[17px] lg:text-xl font-black tracking-tight focus:outline-none focus:ring-0"
            />
            <p className="flex items-center gap-1.5 text-[11px] text-zinc-500">
              {leader?.colors.map((c) => <span key={c} className={`h-2 w-2 rounded-full ${COLOR_DOT[c]}`} />)}
              <span className="truncate">{leader?.name}</span>
              {leaderShown?.isLeaked && (
                <span className="shrink-0 rounded bg-fuchsia-500/20 px-1.5 py-[1px] text-[9px] font-black uppercase tracking-wider text-fuchsia-200 ring-1 ring-fuchsia-400/40">
                  Leaked
                </span>
              )}
              {leaderFlag === 'banned' && (
                <span className="shrink-0 rounded bg-red-500/25 px-1.5 py-[1px] text-[9px] font-black uppercase tracking-wider text-red-200 ring-1 ring-red-400/45">
                  Banned
                </span>
              )}
              {leaderFlag === 'pair' && (
                <span className="shrink-0 rounded bg-orange-500/25 px-1.5 py-[1px] text-[9px] font-black uppercase tracking-wider text-orange-200 ring-1 ring-orange-400/45">
                  Pair Ban
                </span>
              )}
              {leaderFlag === 'rotated' && (
                <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-[1px] text-[9px] font-black uppercase tracking-wider text-amber-200 ring-1 ring-amber-400/40">
                  B1 · Extra
                </span>
              )}
              {hasSpecialRules(leader) && (
                <span className="shrink-0 rounded bg-amber-400/20 px-1.5 py-[1px] text-[9px] font-black uppercase tracking-wider text-amber-300 ring-1 ring-amber-400/40">
                  Special rules
                </span>
              )}
              <span className="flex items-center gap-0.5">
                ·
                {saveState === 'saving' && <Loader2 className="h-3 w-3 animate-spin" />}
                {saveState === 'saved' && <Check className="h-3 w-3 text-emerald-400" />}
                {saveState === 'error' && <AlertTriangle className="h-3 w-3 text-amber-300" />}
                {saveState === 'saving' ? 'Saving' : saveState === 'saved' ? 'Saved' : 'Not saved'}
              </span>
            </p>
          </div>
          {buyDeckInfo.full.url && (
            <button
              type="button"
              onClick={() => setBuyOpen(true)}
              title="Buy full deck or only missing cards on TCGplayer"
              className="hidden lg:inline-flex shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-b from-blue-500 to-blue-600 px-3.5 py-2 text-xs font-black text-white shadow-md shadow-blue-600/30 ring-1 ring-white/20 transition hover:brightness-110 active:scale-95"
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
              {buyPriceBadge && (
                <span className="rounded-full bg-black/20 px-2 py-[1px] text-[11px] tabular-nums">
                  {buyPriceBadge}
                </span>
              )}
              <ExternalLink className="h-3 w-3 opacity-85" />
            </button>
          )}
          <button
            type="button"
            onClick={copyList}
            className="hidden lg:flex items-center gap-1.5 rounded-full bg-ink-800 px-3.5 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-95"
          >
            <Copy className="h-3.5 w-3.5" /> Copy list
          </button>
          <button type="button" onClick={() => setSheet('options')} aria-label="Deck options" className="rounded-full bg-ink-800 p-2 text-zinc-300 ring-1 ring-white/10 hover:bg-ink-700 active:scale-90 transition">
            <MoreHorizontal className="h-5 w-5" />
          </button>
        </div>

        <div className="mx-auto max-w-4xl lg:max-w-7xl px-4 lg:px-6 pb-3 pt-2.5">
          <div className="flex items-center gap-3">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink-700">
              <div
                className={`h-full rounded-full transition-all duration-300 ease-smooth ${
                  done ? 'bg-emerald-500' : 'bg-gradient-to-r from-blood-600 to-blood-400'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className={`text-sm font-black tabular-nums ${done ? 'text-emerald-400' : ''}`}>
              {total}/{DECK_SIZE}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-2xl bg-ink-800 p-1 ring-1 ring-white/10 lg:hidden">
            {[
              ['add', 'Add cards'],
              ['deck', `Deck · ${total}`]
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setTab(id);
                  scrollRef.current?.scrollTo({ top: 0 });
                }}
                className={`rounded-xl py-2 text-sm font-bold transition ${tab === id ? 'bg-white text-ink-900' : 'text-zinc-400'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-4xl lg:max-w-7xl px-3 lg:px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-4 lg:pt-6">
        {!leader ? (
          <p className="py-16 text-center text-sm text-zinc-500">This deck’s leader isn’t in the card database.</p>
        ) : (
          <div className="lg:grid lg:grid-cols-[1fr_370px] xl:grid-cols-[1fr_410px] lg:items-start lg:gap-6">
            {showPool && (
              <div className="min-w-0">
                <div className="mb-4 space-y-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="search"
                      value={text}
                      onChange={(e) => {
                        setText(e.target.value);
                        resetPaging();
                      }}
                      placeholder="Search name, trait, effect"
                      className="w-full rounded-2xl bg-ink-800/90 py-2.5 pl-11 pr-10 text-base lg:text-sm ring-1 ring-white/10 placeholder:text-zinc-500 hover:ring-white/20 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
                    />
                    {text && (
                      <button type="button" onClick={() => setText('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-ink-600 p-1 text-zinc-300 hover:bg-ink-500">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="-mx-3 lg:mx-0 flex gap-1.5 overflow-x-auto no-scrollbar px-3 lg:px-0">
                    {TYPES.map((t) => (
                      <Chip key={t} active={type === t} onClick={() => { setType(t); resetPaging(); }}>
                        {t}
                      </Chip>
                    ))}
                    <Chip active={alts} onClick={() => { setAlts((a) => !a); resetPaging(); }}>
                      <Sparkles className="h-3.5 w-3.5" /> Alts
                    </Chip>
                  </div>
                  <div className="-mx-3 lg:mx-0 flex gap-1.5 overflow-x-auto no-scrollbar px-3 lg:px-0">
                    {COSTS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => { setCost(c); resetPaging(); }}
                        aria-label={c === 'All' ? 'Any cost' : `Cost ${c}`}
                        className={`grid h-8 min-w-8 shrink-0 place-items-center rounded-full px-2 text-xs font-black ring-1 transition active:scale-95 ${
                          cost === c ? 'bg-blood-500 text-white ring-blood-400' : 'bg-ink-800 text-zinc-400 ring-white/10 hover:bg-ink-700 hover:text-zinc-200'
                        }`}
                      >
                        {c === 'All' ? 'Any cost' : c}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="mb-3 px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                  {filtered.length.toLocaleString()} cards fit {leader.name}
                  {restrText.length > 0 && <span className="text-amber-300"> · {restrText.join(' · ')}</span>}
                </p>
                <div className="grid grid-cols-3 gap-x-3 gap-y-4 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-4 xl:grid-cols-5">
                  {shown.map((c) => (
                    <PoolTile
                      key={c.id}
                      card={c}
                      count={cards[c.id] ?? 0}
                      baseCount={copiesOfBase(cards, c.baseId, index)}
                      full={total >= DECK_SIZE}
                      banlist={banlist}
                      onAdd={add}
                      onRemove={remove}
                      onInfo={setInfo}
                    />
                  ))}
                </div>
                {filtered.length === 0 && <p className="py-12 text-center text-sm text-zinc-500">No cards match these filters.</p>}
                {hasMore && <div ref={sentinel} className="h-10" />}
              </div>
            )}

            {showDeck && (
              <div className="space-y-5 lg:sticky lg:top-28 lg:max-h-[calc(100dvh-8.5rem)] lg:overflow-y-auto lg:pr-1">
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
                  {legal.kind === 'standard' ? (
                    <p className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                      <Check className="h-4 w-4" /> Standard Legal
                    </p>
                  ) : legal.kind === 'extra_only' ? (
                    <div className="space-y-1">
                      <p className="flex items-center gap-2 text-sm font-bold text-amber-300">
                        <AlertTriangle className="h-4 w-4 shrink-0" /> Extra Format Only
                      </p>
                      <p className="text-xs text-amber-200/85">
                        Contains {stats.regulation.rotatedCards.length} rotated Block 1{' '}
                        {stats.regulation.rotatedCards.length === 1 ? 'card' : 'cards'} (not legal in Standard).
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <ul className="space-y-1 text-sm text-zinc-300">
                        {stats.issues.map((i) => {
                          const isBanIssue = i.startsWith('Banned:') || i.startsWith('Restricted:');
                          const isPairIssue = i.startsWith('Banned Pair:');
                          return (
                            <li
                              key={i}
                              className={`flex items-start gap-2 ${
                                isBanIssue ? 'text-red-200' : isPairIssue ? 'text-orange-200' : ''
                              }`}
                            >
                              {isBanIssue ? (
                                <Ban className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                              ) : isPairIssue ? (
                                <Ban className="mt-0.5 h-4 w-4 shrink-0 text-orange-400" />
                              ) : (
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                              )}
                              {i}
                            </li>
                          );
                        })}
                      </ul>
                      {stats.regulation?.rotatedCards?.length > 0 && (
                        <p className="flex items-start gap-2 text-xs text-amber-200/90">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                          Extra Format Only: contains {stats.regulation.rotatedCards.length} rotated Block 1{' '}
                          {stats.regulation.rotatedCards.length === 1 ? 'card' : 'cards'}.
                        </p>
                      )}
                    </div>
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
                <DeckList stats={stats} cards={cards} index={index} banlist={banlist} ownedByBase={ownedByBase} onSet={setQty} onInfo={setInfo} />
              </div>
            )}
          </div>
        )}
      </div>

      {toast && (
        <div key={toast.id} className="pointer-events-none fixed inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-[60] flex justify-center animate-rise">
          <span className="rounded-full bg-white px-4 py-2 text-sm font-bold text-ink-900 shadow-2xl">{toast.msg}</span>
        </div>
      )}

      {sheet === 'view' && (
        <DeckShowcaseView
          name={name}
          leader={leader}
          leaderShown={leaderShown}
          leaderArt={leaderArt}
          cards={cards}
          stats={stats}
          deckValueLabel={deckPricing.totalCost > 0 ? formatPrice(deckPricing.totalCost) : ''}
          buyPriceBadge={buyPriceBadge}
          onBuyDeck={buyDeckInfo.full.url ? () => setBuyOpen(true) : null}
          cardOpen={Boolean(info) || buyOpen}
          onInspectCard={setInfo}
          onClose={() => setSheet(null)}
        />
      )}

      {info && <CardSheet key={info.uid} card={info} onClose={() => setInfo(null)} />}

      {buyOpen && (
        <BuyDeckSheet
          deckName={name}
          full={buyDeckInfo.full}
          missing={buyDeckInfo.missing}
          totalCost={deckPricing.totalCost}
          missingCost={deckPricing.missingCost}
          missingCount={deckPricing.missingCount}
          totalCount={buyDeckInfo.totalCount}
          deckCards={buyDeckInfo.deckCards}
          missingItems={deckPricing.missingItems}
          prices={prices}
          onClose={() => setBuyOpen(false)}
        />
      )}

      {sheet === 'options' && (
        <OptionsSheet
          onClose={() => setSheet(null)}
          buyDeck={{
            available: Boolean(buyDeckInfo.full.url),
            priceLabel: buyPriceBadge,
            onOpen: () => {
              setSheet(null);
              setBuyOpen(true);
            }
          }}
          onView={async () => {
            await flush();
            setSheet('view');
          }}
          onShare={async () => {
            await flush();
            setSheet('share');
          }}
          onCopy={copyList}
          onChangeLeader={() => setSheet('leader')}
          onChangeArt={printings.length > 1 ? () => setSheet('art') : null}
          onDuplicate={async () => {
            await flush();
            await decksApi.createDeck({ name: `${name} (copy)`.slice(0, 40), leader: leaderId, leaderArt, cards });
            setSheet(null);
            showToast('Deck duplicated');
          }}
          onDelete={async () => {
            clearTimeout(saveTimer.current);
            savedRef.current = latest.current;
            await decksApi.deleteDeck(deck.id);
            onClose();
          }}
        />
      )}
      {sheet === 'share' && (
        <ShareDeckSheet
          name={name}
          leader={leaderId}
          leaderArt={leaderArt}
          cards={cards}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'art' && (
        <LeaderArtSheet
          printings={printings}
          current={leaderShown?.id}
          onPick={(c) => {
            setLeaderArt(c.id === leaderId ? null : c.id);
            setSheet(null);
            showToast(c.isAlt ? 'Alt art set' : 'Regular art set');
          }}
          onInfo={() => {
            setSheet(null);
            setInfo(leaderShown);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'leader' && (
        <LeaderPicker
          title="Change leader"
          allowPaste={false}
          onClose={() => setSheet(null)}
          onPick={(l) => {
            setLeaderArt(null);
            setLeaderId(l.id);
            setSheet(null);
            showToast(`Leader: ${l.name}`);
          }}
        />
      )}
    </div>
  );
}
