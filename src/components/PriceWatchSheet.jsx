import { useMemo } from 'react';
import { Eye, EyeOff, TrendingDown, TrendingUp } from 'lucide-react';
import Sheet from './Sheet';
import CardImage from './CardImage';
import { useCardDb } from '../hooks/useCardDb';
import { formatPrice, formatPriceDate, getCardPrice, usePrices } from '../hooks/usePrices';
import { usePriceWatch } from '../hooks/usePriceWatch';
import { buildCardIndex } from '../lib/inventory';
import { formatPriceDelta, formatPricePct } from '../lib/priceWatch';

export default function PriceWatchSheet({ onInspectCard, onClose }) {
  const { cards } = useCardDb();
  const { prices, updatedAt } = usePrices();
  const priceWatch = usePriceWatch();
  const index = useMemo(() => buildCardIndex(cards), [cards]);
  const dateLabel = formatPriceDate(updatedAt);

  const rows = useMemo(
    () =>
      priceWatch.watchedList.map((entry) => {
        const card = index.byId.get(entry.id) ?? null;
        const priceInfo = getCardPrice(prices, entry.id);
        const curLow = priceInfo?.liveLow ?? null;
        const baseline = priceInfo?.prevLow ?? entry.lastLow ?? null;
        const diff =
          curLow != null && baseline != null && Math.round(curLow * 100) !== Math.round(baseline * 100)
            ? Math.round((curLow - baseline) * 100) / 100
            : null;
        const pct = diff != null && baseline > 0 ? Math.round((diff / baseline) * 1000) / 10 : null;
        return { entry, card, priceInfo, curLow, baseline, diff, pct };
      }),
    [priceWatch.watchedList, index, prices]
  );

  return (
    <Sheet label="Price Watch" onClose={onClose}>
      <div className="space-y-4 pt-2">
        <div className="text-center">
          <div className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/35">
            <Eye className="h-5 w-5" />
          </div>
          <h2 className="mt-2.5 text-2xl font-black tracking-tight">Price Watch</h2>
          <p className="mt-1 text-xs text-zinc-400">
            Daily alerts whenever a watched card’s Current Low goes up or down{dateLabel ? ` · Prices ${dateLabel}` : ''}.
          </p>
        </div>

        {rows.length === 0 ? (
          <div className="rounded-2xl bg-ink-850/90 px-5 py-10 text-center ring-1 ring-white/10">
            <Eye className="mx-auto h-8 w-8 text-zinc-500" />
            <p className="mt-2.5 text-sm font-bold text-zinc-200">No cards watched yet</p>
            <p className="mt-1 text-xs text-zinc-400">
              Open any card and tap the <span className="font-bold text-sky-300">Price Watch</span> eyeball icon to track its daily low price.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {rows.map(({ entry, card, curLow, diff, pct }) => (
              <li
                key={entry.id}
                className="flex items-center gap-3 rounded-2xl bg-ink-850 p-2.5 ring-1 ring-white/10"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (card) {
                      onClose();
                      onInspectCard?.(card);
                    }
                  }}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left transition active:scale-[0.99]"
                >
                  <span className="relative aspect-[63/88] w-11 shrink-0 overflow-hidden rounded-lg bg-ink-900 ring-1 ring-white/10">
                    {card && <CardImage card={card} className="absolute inset-0" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-black text-white">{card?.name ?? entry.name}</span>
                    <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                      <span className="font-mono font-bold text-blood-400">{card?.baseId ?? entry.baseId}</span>
                      <span>·</span>
                      <span className="font-bold text-zinc-200 tabular-nums">
                        Low {curLow != null ? formatPrice(curLow) : '—'}
                      </span>
                      {diff != null && (
                        <span
                          className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-[1px] text-[10px] font-black tabular-nums ${
                            diff > 0
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {diff > 0 ? <TrendingUp className="h-2.5 w-2.5" /> : <TrendingDown className="h-2.5 w-2.5" />}
                          {formatPriceDelta(diff)}
                          {pct != null && pct !== 0 ? ` (${formatPricePct(pct)})` : ''}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => priceWatch.unwatch(entry.id)}
                  aria-label={`Stop watching ${entry.name}`}
                  title="Stop watching"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/35 transition hover:bg-blood-500/20 hover:text-blood-300 hover:ring-blood-400/40 active:scale-90"
                >
                  <EyeOff className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
