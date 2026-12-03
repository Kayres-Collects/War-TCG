import { useState } from 'react';
import { Archive, ExternalLink, Zap } from 'lucide-react';
import CardImage from './CardImage';
import Sheet from './Sheet';
import { proxyUrl } from '../lib/images';
import { useInventory } from '../inventory/context';
import { formatPrice, formatPriceDate, getCardPrice, tcgplayerUrl, usePrices } from '../hooks/usePrices';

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
  const owned = useInventory()?.ownedByCard.get(card.id) ?? 0;
  const { prices, updatedAt } = usePrices();
  const priceInfo = getCardPrice(prices, card.id);
  const dateLabel = formatPriceDate(updatedAt);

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
            <div className="flex items-center justify-center lg:justify-start gap-2 text-xs">
              <span className="rounded-full bg-blood-500/15 px-2.5 py-0.5 font-bold text-blood-300 ring-1 ring-blood-500/30">
                {card.id}
              </span>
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

          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat label={card.category === 'Leader' ? 'Life' : 'Cost'} value={card.cost} />
            <Stat label="Power" value={card.power?.toLocaleString?.() ?? card.power} />
            <Stat label="Counter" value={card.counter ? `+${card.counter}` : null} />
          </div>

          {priceInfo && (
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
            </div>
          )}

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
              {card.effect}
            </div>
          )}

          {card.trigger && (
            <div className="rounded-2xl bg-gradient-to-br from-blood-600/25 to-blood-700/10 ring-1 ring-blood-500/30 p-4 text-[13px] text-zinc-100">
              <span className="mb-1 flex items-center gap-1 text-[11px] font-black uppercase tracking-[0.16em] text-blood-300">
                <Zap className="h-3.5 w-3.5" /> Trigger
              </span>
              {card.trigger}
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}
