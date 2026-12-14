import { useEffect, useMemo, useState } from 'react';
import { Archive, Ban, Check, ExternalLink, Eye, Flag, ShieldAlert, TrendingDown, TrendingUp, Zap } from 'lucide-react';
import CardImage from './CardImage';
import CardEffectText from './CardEffectText';
import Sheet from './Sheet';
import { proxyUrl } from '../lib/images';
import { useAuth } from '../auth/context';
import { useCardDb } from '../hooks/useCardDb';
import { useBanlist } from '../hooks/useBanlist';
import { useInventory } from '../inventory/context';
import { formatPrice, formatPriceDate, getCardPrice, tcgplayerUrl, usePrices } from '../hooks/usePrices';
import { usePriceWatch } from '../hooks/usePriceWatch';
import { submitPriceReport, subscribeUserOpenPriceReportIds } from '../lib/priceOverrides';
import { formatPriceDelta } from '../lib/priceWatch';
import { getCardBlockInfo, getCardRestriction } from '../lib/regulation';

const COLOR_BG = {
  Red: 'bg-red-500',
  Green: 'bg-emerald-500',
  Blue: 'bg-sky-500',
  Purple: 'bg-purple-500',
  Black: 'bg-zinc-400',
  Yellow: 'bg-amber-400'
};

function Stat({ label, value }) {
  return (
    <div className="rounded-2xl bg-ink-800/80 ring-1 ring-white/5 px-2 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">{label}</p>
      <p className="mt-0.5 text-base font-black tabular-nums">{value ?? '—'}</p>
    </div>
  );
}

export default function CardSheet({ card, onClose, onAddToInventory }) {
  const [hiResLoaded, setHiResLoaded] = useState(false);
  const { status, user, profile } = useAuth();
  const { cards } = useCardDb();
  const banlist = useBanlist();
  const owned = useInventory()?.ownedByCard.get(card.id) ?? 0;
  const { prices, updatedAt } = usePrices();
  const priceWatch = usePriceWatch();
  const priceInfo = getCardPrice(prices, card.id);
  const dateLabel = formatPriceDate(updatedAt);
  const canReportPrice = status === 'signedIn' && Boolean(user?.uid);
  const watching = priceWatch.isWatched(card.id);
  const [watchNotice, setWatchNotice] = useState('');
  const [openReportedIds, setOpenReportedIds] = useState(() => new Set());
  const [submitStatus, setSubmitStatus] = useState('idle'); // 'idle' | 'sending' | 'error'

  const lowDailyDiff = useMemo(() => {
    const cur = priceInfo?.liveLow ?? null;
    const prev = priceInfo?.prevLow ?? null;
    if (cur == null || prev == null || Math.round(cur * 100) === Math.round(prev * 100)) return null;
    return Math.round((cur - prev) * 100) / 100;
  }, [priceInfo?.liveLow, priceInfo?.prevLow]);

  const handleToggleWatch = () => {
    if (!canReportPrice) return;
    const res = priceWatch.toggleWatch(card, priceInfo);
    if (res && !res.ok && res.reason) {
      setWatchNotice(res.reason);
      return;
    }
    setWatchNotice(res?.watching ? 'Price Watch on — we’ll notify you when the low changes.' : '');
  };

  const blockInfo = useMemo(() => getCardBlockInfo(card, banlist), [card, banlist]);
  const restriction = useMemo(() => getCardRestriction(card, banlist), [card, banlist]);
  const pairedNames = useMemo(() => {
    if (restriction.status !== 'pair' || !restriction.pairWith.length) return [];
    const byBase = new Map();
    for (const c of cards) {
      if (c.baseId && !byBase.has(c.baseId)) byBase.set(c.baseId, c.name);
    }
    return restriction.pairWith.map((id) => {
      const name = byBase.get(id);
      return name ? `${id} ${name}` : id;
    });
  }, [restriction, cards]);

  useEffect(() => {
    if (!canReportPrice) return undefined;
    return subscribeUserOpenPriceReportIds(user.uid, setOpenReportedIds);
  }, [canReportPrice, user?.uid]);

  const reportState = openReportedIds.has(card.id) ? 'done' : submitStatus;

  const handleReportPrice = async () => {
    if (!canReportPrice || reportState === 'sending' || reportState === 'done') return;
    setSubmitStatus('sending');
    try {
      await submitPriceReport({
        uid: user.uid,
        username: profile?.username || 'Player',
        card,
        priceInfo
      });
      setSubmitStatus('idle');
    } catch {
      setSubmitStatus('error');
    }
  };

  return (
    <Sheet label={card.name} size="lg" onClose={onClose}>
      <div className="space-y-5 lg:grid lg:grid-cols-[260px_1fr] lg:items-start lg:gap-7 lg:space-y-0 lg:pt-2">
        <div className="space-y-4">
          <div className="relative mx-auto w-60 lg:w-full aspect-[63/88] rounded-2xl overflow-hidden shadow-2xl shadow-black/80 ring-1 ring-white/10">
            <CardImage card={card} priority className="absolute inset-0" />
            <img
              src={proxyUrl(card.img, 600)}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              decoding="async"
              onLoad={() => setHiResLoaded(true)}
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
                hiResLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </div>

          {onAddToInventory && (
            <button
              type="button"
              onClick={onAddToInventory}
              className="hidden lg:flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-3.5 text-[15px] font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 transition hover:brightness-110 active:scale-[0.98]"
            >
              <Archive className="h-4 w-4" />
              Add to inventory
              {owned > 0 && <span className="rounded-full bg-black/25 px-2 py-0.5 text-xs">Own {owned}</span>}
            </button>
          )}
        </div>

        <div className="space-y-5">
          <div className="text-center lg:text-left">
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2 text-xs">
              <span className="rounded-full bg-blood-500/15 px-2.5 py-0.5 font-bold text-blood-300 ring-1 ring-blood-500/30">
                {card.baseId}
              </span>
              {blockInfo && (
                <span
                  className={`rounded-full px-2.5 py-0.5 font-bold ring-1 ${
                    blockInfo.isBlockX
                      ? 'bg-amber-400/20 text-amber-300 ring-amber-400/40'
                      : blockInfo.isUpgraded
                        ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/35'
                        : blockInfo.rotated
                          ? 'bg-orange-500/20 text-orange-200 ring-orange-400/40'
                          : 'bg-white/[0.07] text-zinc-200 ring-white/15'
                  }`}
                >
                  {blockInfo.label}
                  {blockInfo.rotated ? ' · Extra Only' : ''}
                </span>
              )}
              {restriction.status === 'banned' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-500/25 px-2.5 py-0.5 font-black uppercase tracking-wider text-red-200 ring-1 ring-red-400/50">
                  <Ban className="h-3 w-3" /> Banned
                </span>
              )}
              {restriction.status === 'restricted' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/25 px-2.5 py-0.5 font-black uppercase tracking-wider text-amber-200 ring-1 ring-amber-400/50">
                  <ShieldAlert className="h-3 w-3" /> Limited 1
                </span>
              )}
              {restriction.status === 'pair' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/25 px-2.5 py-0.5 font-black uppercase tracking-wider text-orange-200 ring-1 ring-orange-400/50">
                  <ShieldAlert className="h-3 w-3" /> Banned Pair
                </span>
              )}
              {card.isLeaked && (
                <span className="rounded-full bg-fuchsia-500/20 px-2.5 py-0.5 font-black uppercase tracking-wider text-fuchsia-200 ring-1 ring-fuchsia-400/40">
                  Leaked
                </span>
              )}
              <span className="text-zinc-400">
                {card.category}
                {card.rarity && card.rarity !== card.category && ` · ${card.rarity}`}
              </span>
            </div>
            <h2 className="mt-2 text-2xl lg:text-3xl font-black tracking-tight">{card.name}</h2>
            {card.colors.length > 0 && (
              <div className="mt-2 flex items-center justify-center lg:justify-start gap-1.5">
                {card.colors.map((c) => (
                  <span key={c} className="flex items-center gap-1 text-[11px] text-zinc-400">
                    <span className={`h-2 w-2 rounded-full ${COLOR_BG[c] ?? 'bg-zinc-500'}`} />
                    {c}
                  </span>
                ))}
              </div>
            )}
          </div>

          {restriction.status === 'banned' && (
            <p className="rounded-2xl bg-red-500/15 px-3.5 py-2.5 text-xs font-semibold text-red-200 ring-1 ring-red-400/35">
              <strong className="font-black text-red-100">Banned:</strong> Cannot be included in official Standard or Extra Regulation decks.
            </p>
          )}
          {restriction.status === 'restricted' && (
            <p className="rounded-2xl bg-amber-500/15 px-3.5 py-2.5 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/35">
              <strong className="font-black text-amber-100">Restricted:</strong> Limited to 1 copy per deck in official tournaments.
            </p>
          )}
          {restriction.status === 'pair' && pairedNames.length > 0 && (
            <p className="rounded-2xl bg-orange-500/15 px-3.5 py-2.5 text-xs font-semibold text-orange-200 ring-1 ring-orange-400/35">
              <strong className="font-black text-orange-100">Banned Pair:</strong> Cannot be used in the same deck as{' '}
              {pairedNames.join(' or ')}.
            </p>
          )}
          {restriction.status !== 'banned' && blockInfo?.rotated && (
            <p className="rounded-2xl bg-orange-500/12 px-3.5 py-2.5 text-xs font-semibold text-orange-200 ring-1 ring-orange-400/30">
              <strong className="font-black text-orange-100">{blockInfo.label} (Rotated):</strong> Legal in Extra Regulation only — not legal in Standard Regulation.
            </p>
          )}
          {restriction.status !== 'banned' && !blockInfo?.rotated && (blockInfo?.isBlockX || blockInfo?.isUpgraded) && (
            <p className="rounded-2xl bg-emerald-500/12 px-3.5 py-2.5 text-xs font-semibold text-emerald-200 ring-1 ring-emerald-400/30">
              <strong className="font-black text-emerald-100">{blockInfo.label} (Standard Legal):</strong>{' '}
              {blockInfo.isBlockX
                ? 'Super Parallel Rare card number — permitted in Standard Regulation in any printing.'
                : `Treated as Block ${blockInfo.effectiveBlock} in any printing under Bandai’s official block update.`}
            </p>
          )}

          {card.isLeaked && (
            <p className="rounded-2xl bg-fuchsia-500/12 px-3.5 py-2.5 text-xs font-semibold text-fuchsia-200 ring-1 ring-fuchsia-400/30">
              Temporary leaked / upcoming card — art, stats, and text may change before official release.
            </p>
          )}

          {card.category !== 'DON!!' && (
            <div className="grid grid-cols-3 gap-2 text-center">
              <Stat label={card.category === 'Leader' ? 'Life' : 'Cost'} value={card.cost} />
              <Stat label="Power" value={card.power?.toLocaleString?.() ?? card.power} />
              <Stat label="Counter" value={card.counter ? `+${card.counter}` : null} />
            </div>
          )}

          {priceInfo ? (
            <div className="rounded-2xl bg-ink-850 p-3.5 ring-1 ring-white/10">
              <div className="grid grid-cols-2 divide-x divide-white/5 text-center">
                <div className="px-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">Market</p>
                  <p className="mt-0.5 text-xl font-black text-emerald-400 tabular-nums">
                    {formatPrice(priceInfo.market)}
                  </p>
                </div>
                <div className="px-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">Current Low</p>
                  <p className="mt-0.5 text-xl font-black text-white tabular-nums">
                    {formatPrice(priceInfo.low)}
                  </p>
                  {lowDailyDiff != null && (
                    <p
                      className={`mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-black tabular-nums ${
                        lowDailyDiff > 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {lowDailyDiff > 0 ? <TrendingUp className="h-2.5 w-2.5" /> : <TrendingDown className="h-2.5 w-2.5" />}
                      {formatPriceDelta(lowDailyDiff)} today
                    </p>
                  )}
                </div>
              </div>
              {priceInfo.foilMarket && (
                <p className="mt-2 border-t border-white/5 pt-2 text-center text-[11px] text-zinc-400 tabular-nums">
                  Foil: <span className="font-bold text-amber-300">{formatPrice(priceInfo.foilMarket)}</span>
                  {priceInfo.foilLow ? ` · Low ${formatPrice(priceInfo.foilLow)}` : ''}
                </p>
              )}
              <div className="mt-2.5 flex items-center justify-between border-t border-white/5 pt-2.5 text-[11px]">
                <span className="text-zinc-500">
                  TCGplayer{dateLabel ? ` · ${dateLabel}` : ''}
                </span>
                <a
                  href={tcgplayerUrl(priceInfo, card)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 font-bold text-sky-400 transition hover:text-sky-300"
                >
                  View listing <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              {canReportPrice && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-2.5">
                  <button
                    type="button"
                    onClick={handleToggleWatch}
                    aria-pressed={watching}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-black ring-1 transition active:scale-95 ${
                      watching
                        ? 'bg-sky-500/20 text-sky-200 ring-sky-400/50 shadow-sm shadow-sky-500/20 hover:bg-sky-500/25'
                        : 'bg-ink-800 text-zinc-300 ring-white/10 hover:bg-ink-700 hover:text-white'
                    }`}
                  >
                    <Eye className={`h-3.5 w-3.5 ${watching ? 'text-sky-300' : 'text-zinc-400'}`} />
                    {watching ? 'Watching price' : 'Price Watch'}
                  </button>
                  <button
                    type="button"
                    disabled={reportState === 'sending' || reportState === 'done'}
                    onClick={handleReportPrice}
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold transition ${
                      reportState === 'done'
                        ? 'text-emerald-400'
                        : reportState === 'error'
                          ? 'text-blood-300 hover:text-blood-200'
                          : 'text-zinc-500 hover:text-zinc-200 active:scale-95'
                    }`}
                  >
                    {reportState === 'done' ? (
                      <>
                        <Check className="h-3 w-3" /> Reported — thanks!
                      </>
                    ) : reportState === 'sending' ? (
                      'Reporting…'
                    ) : reportState === 'error' ? (
                      <>
                        <Flag className="h-3 w-3" /> Couldn’t send · tap to retry
                      </>
                    ) : (
                      <>
                        <Flag className="h-3 w-3" /> Wrong price or link?
                      </>
                    )}
                  </button>
                </div>
              )}
              {watchNotice && (
                <p className="mt-2 text-[11px] font-semibold text-sky-300">{watchNotice}</p>
              )}
            </div>
          ) : canReportPrice && !card.isLeaked ? (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleWatch}
                  aria-pressed={watching}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-black ring-1 transition active:scale-95 ${
                    watching
                      ? 'bg-sky-500/20 text-sky-200 ring-sky-400/50'
                      : 'bg-ink-850 text-zinc-300 ring-white/10 hover:text-white'
                  }`}
                >
                  <Eye className={`h-3.5 w-3.5 ${watching ? 'text-sky-300' : 'text-zinc-400'}`} />
                  {watching ? 'Watching price' : 'Price Watch'}
                </button>
                <button
                  type="button"
                  disabled={reportState === 'sending' || reportState === 'done'}
                  onClick={handleReportPrice}
                  className={`inline-flex items-center gap-1 rounded-xl bg-ink-850 px-3 py-1.5 text-[11px] font-semibold ring-1 ring-white/10 transition ${
                    reportState === 'done'
                      ? 'text-emerald-400'
                      : reportState === 'error'
                        ? 'text-blood-300'
                        : 'text-zinc-400 hover:text-white active:scale-95'
                  }`}
                >
                  {reportState === 'done' ? (
                    <>
                      <Check className="h-3 w-3" /> Missing price reported — thanks!
                    </>
                  ) : reportState === 'sending' ? (
                    'Reporting…'
                  ) : (
                    <>
                      <Flag className="h-3 w-3" /> Report missing price / link
                    </>
                  )}
                </button>
              </div>
              {watchNotice && <p className="text-[11px] font-semibold text-sky-300">{watchNotice}</p>}
            </div>
          ) : null}

          {onAddToInventory && (
            <button
              type="button"
              onClick={onAddToInventory}
              className="flex lg:hidden w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-3.5 text-[15px] font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 transition active:scale-[0.98]"
            >
              <Archive className="h-4 w-4" />
              Add to inventory
              {owned > 0 && <span className="rounded-full bg-black/25 px-2 py-0.5 text-xs">Own {owned}</span>}
            </button>
          )}

          {card.types.length > 0 && (
            <div className="flex flex-wrap justify-center lg:justify-start gap-1.5">
              {card.types.map((trait) => (
                <span
                  key={trait}
                  className="rounded-full bg-ink-800 px-3 py-1 text-xs font-medium text-zinc-300 ring-1 ring-white/5"
                >
                  {trait}
                </span>
              ))}
            </div>
          )}

          {card.effect && (
            <div className="rounded-2xl bg-ink-850 ring-1 ring-white/5 p-4 text-[13px] leading-relaxed text-zinc-200 whitespace-pre-line">
              <CardEffectText text={card.effect} />
            </div>
          )}

          {card.trigger && (
            <div className="rounded-2xl bg-gradient-to-br from-blood-600/25 to-blood-700/10 ring-1 ring-blood-500/30 p-4 text-[13px] leading-relaxed text-zinc-100">
              <span className="mb-1.5 flex items-center gap-1 text-[11px] font-black uppercase tracking-[0.16em] text-blood-300">
                <Zap className="h-3.5 w-3.5" /> Trigger
              </span>
              <CardEffectText text={card.trigger} />
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}
