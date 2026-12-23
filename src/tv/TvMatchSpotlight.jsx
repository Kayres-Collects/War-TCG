import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Crown, Loader2 } from 'lucide-react';
import { playSfx } from '../lib/sfx';
import { leaderGradient } from '../play/fxUtils';
import { FitText, LeaderArt } from '../components/play/fx';

const ROLL_MS = 2600;

function Side({ name, deck, rollingDeck, rolling, index, side, crown, ready, showReady }) {
  const shown = rolling ? rollingDeck : deck;
  const card = shown ? index.byId.get(shown.leader) : null;
  const left = side === 'left';

  return (
    <div
      className={`absolute inset-0 ${left ? '' : rolling ? '' : 'animate-jagged-v'}`}
      style={
        rolling
          ? {
              clipPath: left
                ? 'polygon(0 0, calc(54% - 2px) 0, calc(46% - 2px) 100%, 0 100%)'
                : 'polygon(calc(54% + 2px) 0, 100% 0, 100% 100%, calc(46% + 2px) 100%)'
            }
          : undefined
      }
    >
      <div
        className="absolute inset-0 transition-[background] duration-700"
        style={rolling ? { backgroundColor: '#18181b' } : leaderGradient(card)}
      />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,transparent_28%,rgba(0,0,0,0.58))]" />

      <div
        className={`absolute inset-y-0 flex w-1/2 flex-col items-center justify-center gap-5 px-8 lg:px-14 text-center ${
          left ? 'left-0' : 'right-0'
        }`}
      >
        {crown && (
          <div className="inline-flex animate-pulse items-center gap-2 rounded-full bg-amber-400/20 px-4 py-1.5 text-sm font-black uppercase tracking-[0.25em] text-amber-300 ring-2 ring-amber-400/50 backdrop-blur">
            <Crown className="h-4 w-4" /> Reigning King
          </div>
        )}

        <div className="h-16 w-full max-w-lg -skew-x-12 text-white drop-shadow-[0_6px_10px_rgba(0,0,0,0.85)]">
          <FitText text={name || 'Player'} />
        </div>

        <div
          className={`shrink-0 transition-all duration-200 ${
            rolling
              ? 'animate-slot scale-95 opacity-75 grayscale'
              : 'scale-105 drop-shadow-[0_0_40px_rgba(255,255,255,0.45)]'
          }`}
        >
          <LeaderArt
            deck={shown}
            index={index}
            priority
            className="w-52 sm:w-60 lg:w-72 rounded-3xl border-4 border-white/30 shadow-2xl"
          />
        </div>

        <div className="space-y-1">
          <div className="inline-block max-w-md truncate rounded-full bg-black/65 px-5 py-1.5 text-base font-black text-white ring-1 ring-white/20 backdrop-blur">
            {shown?.name ?? '???'}
          </div>
          {!rolling && shown?.ownerName && (
            <p className="text-xs font-bold uppercase tracking-widest text-white/75">
              {shown.ownerName}’s deck
            </p>
          )}
        </div>

        {showReady && !rolling && (
          <div
            className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-black uppercase tracking-wider ring-1 backdrop-blur transition-all ${
              ready
                ? 'bg-emerald-500/25 text-emerald-200 ring-emerald-400/50'
                : 'bg-black/55 text-zinc-300 ring-white/15'
            }`}
          >
            {ready ? <CheckCircle2 className="h-4 w-4 text-emerald-300" /> : <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />}
            {ready ? 'Confirmed on phone' : 'Waiting for phone confirm…'}
          </div>
        )}
      </div>
    </div>
  );
}

export default function TvMatchSpotlight({
  match,
  names,
  index,
  allDecks = [],
  label,
  subtitle,
  kingUid = null,
  spin = true,
  waitForConfirm = false,
  confirmStatus = null,
  autoAdvanceMs = 3400,
  onDone
}) {
  const pool = useMemo(
    () => (allDecks.length ? allDecks : [match?.decks?.[match?.a], match?.decks?.[match?.b]].filter(Boolean)),
    [allDecks, match]
  );
  const [rolling, setRolling] = useState(spin);
  const [roll, setRoll] = useState(() => [pool[0] ?? null, pool[1 % Math.max(1, pool.length)] ?? null]);

  const aIsKing = Boolean(kingUid && match?.a === kingUid);
  const bIsKing = Boolean(kingUid && match?.b === kingUid);

  const poolRef = useRef(pool);
  useEffect(() => {
    poolRef.current = pool;
  }, [pool]);

  useEffect(() => {
    if (!spin) {
      playSfx('lockIn');
      const boom = setTimeout(() => playSfx('impact'), 260);
      return () => clearTimeout(boom);
    }
    playSfx('whoosh');
    const iv = setInterval(() => {
      playSfx('tick');
      const curPool = poolRef.current;
      if (curPool.length > 0) {
        setRoll([curPool[Math.floor(Math.random() * curPool.length)], curPool[Math.floor(Math.random() * curPool.length)]]);
      }
    }, 80);
    const lock = setTimeout(() => {
      clearInterval(iv);
      setRolling(false);
      playSfx('lockIn');
    }, ROLL_MS);
    const boom = setTimeout(() => playSfx('impact'), ROLL_MS + 220);
    return () => {
      clearInterval(iv);
      clearTimeout(lock);
      clearTimeout(boom);
    };
  }, [spin]);

  const bothConfirmed = Boolean(confirmStatus?.aReady && confirmStatus?.bReady);
  useEffect(() => {
    if (rolling || !onDone) return;
    if (waitForConfirm) {
      if (!bothConfirmed) return;
      const t = setTimeout(onDone, 900);
      return () => clearTimeout(t);
    }
    if (autoAdvanceMs > 0) {
      const t = setTimeout(onDone, autoAdvanceMs);
      return () => clearTimeout(t);
    }
  }, [rolling, waitForConfirm, bothConfirmed, autoAdvanceMs, onDone]);

  if (!match) return null;

  return (
    <div className="fixed inset-0 z-40 select-none overflow-hidden bg-black animate-pop-in">
      <Side
        name={names.get(match.a)}
        deck={match.decks?.[match.a]}
        rollingDeck={aIsKing ? match.decks?.[match.a] : roll[0]}
        rolling={rolling && !aIsKing}
        index={index}
        side="left"
        crown={aIsKing}
        ready={Boolean(confirmStatus?.aReady)}
        showReady={waitForConfirm}
      />

      {/* Glowing jagged lightning seam matching mobile VsReveal */}
      {!rolling && (
        <div className="pointer-events-none absolute inset-0 -translate-x-[6px] animate-jagged-v bg-white drop-shadow-[0_0_14px_rgba(255,255,255,0.9)]" />
      )}

      <Side
        name={names.get(match.b)}
        deck={match.decks?.[match.b]}
        rollingDeck={bIsKing ? match.decks?.[match.b] : roll[1]}
        rolling={rolling && !bIsKing}
        index={index}
        side="right"
        crown={bIsKing}
        ready={Boolean(confirmStatus?.bReady)}
        showReady={waitForConfirm}
      />

      {/* Giant VS emblem */}
      <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
        <div
          key={rolling ? 'roll' : 'lock'}
          className={`-rotate-12 text-[8rem] lg:text-[10rem] font-black italic leading-none text-white drop-shadow-[0_0_40px_#000] ${
            rolling ? 'opacity-80' : 'animate-slam'
          }`}
        >
          <span className="text-blood-500">V</span>S
        </div>
      </div>

      {/* Top Match Banner */}
      <div className="pointer-events-none absolute inset-x-0 top-6 z-30 flex flex-col items-center gap-1.5">
        {label && (
          <div className="rounded-full border-2 border-amber-400/70 bg-black/85 px-7 py-1.5 text-xl font-black uppercase italic tracking-[0.2em] text-amber-300 shadow-[0_0_30px_rgba(251,191,36,0.35)] backdrop-blur">
            {label}
          </div>
        )}
        {subtitle && (
          <p className="rounded-full bg-black/70 px-4 py-1 text-xs font-black uppercase tracking-[0.22em] text-zinc-200 ring-1 ring-white/15 backdrop-blur">
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}
