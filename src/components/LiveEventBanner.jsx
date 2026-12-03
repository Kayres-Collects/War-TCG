import { Clock, Sparkles, Waves, Zap } from 'lucide-react';
import { useLiveEvent } from '../hooks/useLiveEvent';
import { berries, formatBanRemaining, tsToMs } from '../lib/bounty';
import CardImage from './CardImage';

function describeBonus(ev) {
  const parts = [];
  if (ev.bonusPct > 0) parts.push(ev.bonusPct === 100 ? '2× bounty' : `+${ev.bonusPct}% bounty`);
  if (ev.flatBonus > 0) parts.push(`+${berries(ev.flatBonus)} bonus`);
  return parts.join(' & ');
}

export default function LiveEventBanner({ index = null }) {
  const { event, now } = useLiveEvent();
  if (!event) return null;

  const endsMs = tsToMs(event.endsAt);
  const isNewEra = event.type === 'new_era';
  const isDouble = event.type === 'double_first';
  const isLeader = event.type === 'leader_bonus';
  const leaderCards = isLeader && index ? (event.leaders ?? []).map((id) => index.byId.get(id)).filter(Boolean) : [];
  const triggerText =
    event.trigger === 'use'
      ? 'winning with'
      : event.trigger === 'beat'
        ? 'beating'
        : 'using or beating';

  return (
    <div
      className={`relative overflow-hidden rounded-3xl p-4 ring-1 shadow-lg ${
        isNewEra
          ? 'bg-gradient-to-br from-sky-500/20 via-indigo-500/15 to-ink-850 ring-sky-400/40'
          : 'bg-gradient-to-br from-amber-400/20 via-blood-600/15 to-ink-850 ring-amber-400/40'
      }`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl ring-1 ${
            isNewEra
              ? 'bg-sky-500/20 text-sky-300 ring-sky-400/35'
              : 'bg-amber-400/20 text-amber-300 ring-amber-400/40'
          }`}
        >
          {isNewEra ? <Waves className="h-5 w-5" /> : isDouble ? <Zap className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                isNewEra ? 'bg-sky-400/20 text-sky-200' : 'bg-amber-400/20 text-amber-300'
              }`}
            >
              {isNewEra ? 'New Era' : 'Live Event'}
            </span>
            {endsMs > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-zinc-300">
                <Clock className="h-3 w-3 text-amber-300" />
                {formatBanRemaining(endsMs, now)} left
              </span>
            )}
          </div>
          <h3 className="mt-1 text-base font-black tracking-tight text-white">{event.title}</h3>
          <p className="mt-0.5 text-xs text-zinc-300">
            {event.description ||
              (isDouble
                ? `${describeBonus(event)} on your first bounty match against each opponent in 24h!`
                : isLeader
                  ? `Earn ${describeBonus(event)} when ${triggerText} featured leaders in bounty matches!`
                  : 'All bounties have been wiped for a fresh season!')}
          </p>
          {leaderCards.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {leaderCards.map((c) => (
                <span key={c.id} className="inline-flex items-center gap-1.5 rounded-xl bg-black/35 py-1 pl-1 pr-2.5 text-[11px] font-bold text-amber-200 ring-1 ring-white/10">
                  <span className="relative aspect-[63/88] w-6 overflow-hidden rounded">
                    <CardImage card={c} className="absolute inset-0" />
                  </span>
                  <span className="max-w-[9rem] truncate">{c.name}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
