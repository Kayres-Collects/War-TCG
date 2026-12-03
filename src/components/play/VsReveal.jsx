import { useEffect, useMemo, useState } from 'react';
import { playSfx } from '../../lib/sfx';
import { leaderGradient } from '../../play/fxUtils';
import { FitText, LeaderArt } from './fx';

const ROLL_MS = 2600;

function Side({ name, deck, rollingDeck, rolling, index, position, you, crown }) {
  const shown = rolling ? rollingDeck : deck;
  const card = shown ? index.byId.get(shown.leader) : null;
  const top = position === 'top';
  return (
    <div
      className={`absolute inset-0 ${top ? 'animate-slide-top' : rolling ? 'animate-slide-bottom' : 'animate-jagged'}`}
      style={rolling ? { clipPath: top ? 'polygon(0 0,100% 0,100% calc(46% - 2px),0 calc(54% - 2px))' : 'polygon(0 calc(54% + 2px),100% calc(46% + 2px),100% 100%,0 100%)' } : undefined}
    >
      <div className="absolute inset-0 transition-[background] duration-700" style={rolling ? { backgroundColor: '#18181b' } : leaderGradient(card)} />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,transparent_30%,rgba(0,0,0,0.55))]" />
      <div className={`absolute inset-x-0 flex items-center gap-4 px-5 ${top ? 'top-0 h-[46%] pt-[max(3.5rem,env(safe-area-inset-top))]' : 'bottom-0 h-[46%] flex-row-reverse pb-[max(4.5rem,env(safe-area-inset-bottom))]'}`}>
        <div className={`shrink-0 transition-all duration-200 ${rolling ? 'animate-slot opacity-70 grayscale' : 'scale-105 drop-shadow-[0_0_30px_rgba(255,255,255,0.45)]'}`}>
          <LeaderArt deck={shown} index={index} priority className="w-[34vw] max-w-40 rounded-2xl border-4 border-white/25" />
        </div>
        <div className={`min-w-0 flex-1 ${top ? 'text-left' : 'text-right'}`}>
          {crown && <p className="animate-pulse text-[11px] font-black uppercase tracking-[0.3em] text-amber-300">Reigning king 👑</p>}
          {you && <p className="text-[11px] font-black uppercase tracking-[0.3em] text-white/70">You</p>}
          <div className="h-14 -skew-x-12 text-white drop-shadow-[0_4px_4px_rgba(0,0,0,0.8)]">
            <FitText text={name} />
          </div>
          <div className="mt-2 inline-block max-w-full truncate rounded-full bg-black/60 px-3 py-1 text-xs font-bold text-white ring-1 ring-white/20 backdrop-blur">
            {shown?.name ?? '???'}
          </div>
          {!rolling && shown?.ownerName && <p className="mt-1 truncate text-[10px] font-semibold text-white/70">{shown.ownerName}’s deck</p>}
        </div>
      </div>
    </div>
  );
}

// `spin` = decks are dealt at random (Deck Pool); set decks skip the slot machine.
export default function VsReveal({ match, names, me, index, allDecks, label, kingUid, spin: shouldSpin = true, onDone }) {
  const pool = useMemo(() => (allDecks.length ? allDecks : [match.decks?.[match.a], match.decks?.[match.b]].filter(Boolean)), [allDecks, match]);
  const [rolling, setRolling] = useState(shouldSpin);
  const [roll, setRoll] = useState([pool[0], pool[1 % pool.length]]);
  // Show me on the bottom half, my opponent on top.
  const top = match.b === me ? match.a : match.a === me ? match.b : match.a;
  const bottom = top === match.a ? match.b : match.a;
  const kingStays = kingUid && (top === kingUid || bottom === kingUid);

  useEffect(() => {
    if (!shouldSpin) {
      playSfx('lockIn');
      const boom = setTimeout(() => playSfx('impact'), 250);
      return () => clearTimeout(boom);
    }
    playSfx('whoosh');
    const spin = setInterval(() => {
      playSfx('tick');
      setRoll([pool[Math.floor(Math.random() * pool.length)], pool[Math.floor(Math.random() * pool.length)]]);
    }, 80);
    const lock = setTimeout(() => {
      clearInterval(spin);
      setRolling(false);
      playSfx('lockIn');
      navigator.vibrate?.([20, 40, 60]);
    }, ROLL_MS);
    const boom = setTimeout(() => playSfx('impact'), ROLL_MS + 250);
    return () => {
      clearInterval(spin);
      clearTimeout(lock);
      clearTimeout(boom);
    };
  }, [pool, shouldSpin]);

  return (
    <div className="fixed inset-0 z-[70] select-none overflow-hidden bg-black" role="dialog" aria-label="Match reveal">
      <Side name={names.get(top)} deck={match.decks?.[top]} rollingDeck={kingStays && top === kingUid ? match.decks?.[top] : roll[0]} rolling={rolling && !(kingStays && top === kingUid)} index={index} position="top" you={top === me} crown={top === kingUid} />
      {!rolling && <div className="pointer-events-none absolute inset-0 -translate-y-[5px] animate-jagged bg-white drop-shadow-[0_0_10px_rgba(255,255,255,0.8)]" />}
      <Side name={names.get(bottom)} deck={match.decks?.[bottom]} rollingDeck={kingStays && bottom === kingUid ? match.decks?.[bottom] : roll[1]} rolling={rolling && !(kingStays && bottom === kingUid)} index={index} position="bottom" you={bottom === me} crown={bottom === kingUid} />

      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div key={rolling ? 'r' : 'l'} className={`-rotate-12 text-[7rem] font-black italic leading-none text-white drop-shadow-[0_0_30px_#000] ${rolling ? 'opacity-80' : 'animate-slam'}`}>
          <span className="text-blood-500">V</span>S
        </div>
      </div>

      {label && (
        <div className="absolute left-1/2 top-[max(0.75rem,env(safe-area-inset-top))] -translate-x-1/2 animate-pulse rounded-full border-2 border-amber-400/60 bg-black/80 px-5 py-1 text-lg font-black uppercase italic tracking-widest text-amber-300 backdrop-blur">
          {label}
        </div>
      )}

      {!rolling && (
        <button
          type="button"
          onClick={onDone}
          className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 animate-bounce -skew-x-6 whitespace-nowrap rounded-2xl border-4 border-amber-200 bg-amber-400 px-8 py-3 text-2xl font-black uppercase italic text-ink-950 shadow-[0_0_40px_rgba(234,179,8,0.8)]"
        >
          Let’s go ▶
        </button>
      )}
      {rolling && (
        <button type="button" data-silent onClick={onDone} className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 text-xs font-bold text-white/50">
          Skip
        </button>
      )}
    </div>
  );
}
