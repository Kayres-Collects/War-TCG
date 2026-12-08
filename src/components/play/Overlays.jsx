import { useEffect, useMemo, useState } from 'react';
import { playSfx } from '../../lib/sfx';
import { leaderGradient } from '../../play/fxUtils';
import { FitText, LeaderArt } from './fx';

// Leader card shakes, then tears in half (Leader Elimination / Life lost).
export function TearOverlay({ items, index, onDone }) {
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState('show');
  const item = items[i];

  useEffect(() => {
    playSfx('whoosh');
    const a = setTimeout(() => {
      setPhase('shake');
      playSfx('rumble');
      navigator.vibrate?.(200);
    }, 900);
    const b = setTimeout(() => {
      setPhase('tear');
      playSfx('shatter');
    }, 1400);
    const c = setTimeout(() => {
      if (i < items.length - 1) {
        setPhase('show');
        setI(i + 1);
      } else onDone();
    }, 3100);
    return () => [a, b, c].forEach(clearTimeout);
  }, [i, items.length, onDone]);

  const card = item.deck ? index.byId.get(item.deck.leader) : null;
  const half = (side) => (
    <div
      className={`absolute inset-0 ${side === 'l' ? 'origin-bottom-left' : 'origin-bottom-right'} ${phase === 'tear' ? (side === 'l' ? 'animate-tear-left' : 'animate-tear-right') : ''}`}
      style={{
        clipPath:
          side === 'l'
            ? 'polygon(0 0, 48% 0, 52% 10%, 47% 20%, 53% 30%, 48% 40%, 52% 50%, 47% 60%, 53% 70%, 48% 80%, 52% 90%, 48% 100%, 0 100%)'
            : 'polygon(48% 0, 100% 0, 100% 100%, 48% 100%, 52% 90%, 48% 80%, 53% 70%, 47% 60%, 52% 50%, 48% 40%, 53% 30%, 47% 20%, 52% 10%)'
      }}
    >
      <LeaderArt deck={item.deck} index={index} className="h-full w-full rounded-2xl" />
      <div className={`absolute inset-0 rounded-2xl bg-white mix-blend-overlay transition-opacity duration-100 ${phase === 'tear' ? 'opacity-100' : 'opacity-0'}`} />
    </div>
  );

  return (
    <div className="fixed inset-0 z-[75] flex flex-col items-center justify-center bg-black/95 px-6 animate-fade-in" onClick={onDone} role="dialog" aria-label="Leader eliminated">
      <div className={`pointer-events-none absolute inset-0 bg-blood-600 transition-opacity duration-300 ${phase === 'tear' ? 'opacity-20' : 'opacity-0'}`} />
      <p className="text-xs font-black uppercase tracking-[0.5em] text-white">{item.title}</p>
      <h2 className="mb-8 text-5xl font-black uppercase italic tracking-wider text-blood-500 drop-shadow-[0_0_30px_color-mix(in_srgb,var(--color-blood-500)_80%,transparent)]">
        {items.length > 1 ? `${i + 1} of ${items.length}` : 'Eliminated'}
      </h2>
      <div className={`relative aspect-[63/88] w-[62vw] max-w-64 ${phase === 'shake' ? 'animate-shake' : ''}`}>
        <div className="absolute inset-0 rounded-2xl shadow-[0_0_80px_color-mix(in_srgb,var(--color-blood-500)_50%,transparent)]" />
        {half('l')}
        {half('r')}
      </div>
      <div className={`mt-10 h-12 w-full max-w-xs rounded-full border-2 border-blood-500/50 bg-black/80 px-6 text-white transition-opacity duration-1000 ${phase === 'tear' ? 'opacity-0' : ''}`}>
        <FitText text={card?.name ?? item.deck?.name ?? 'Leader'} />
      </div>
      <p className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] text-xs text-white/40">Tap to skip</p>
    </div>
  );
}

export function DethronedOverlay({ onDone }) {
  useEffect(() => {
    playSfx('dethrone');
    const a = setTimeout(() => playSfx('impact'), 300);
    const b = setTimeout(onDone, 2600);
    return () => [a, b].forEach(clearTimeout);
  }, [onDone]);
  return (
    <div className="pointer-events-none fixed inset-0 z-[75] flex items-center justify-center bg-black/90 backdrop-blur animate-overlay-out">
      <h2 className="-skew-x-12 animate-pulse text-7xl font-black italic tracking-wider text-blood-500 drop-shadow-[0_0_60px_var(--color-blood-500)] [animation-duration:0.15s]">DETHRONED!</h2>
    </div>
  );
}

export function ResultSplash({ won, onDone }) {
  useEffect(() => {
    if (won) {
      playSfx('winner');
      const t = setTimeout(() => playSfx('cheer'), 200);
      navigator.vibrate?.([30, 60, 30]);
      const d = setTimeout(onDone, 2400);
      return () => [t, d].forEach(clearTimeout);
    }
    playSfx('rumble');
    const d = setTimeout(onDone, 2000);
    return () => clearTimeout(d);
  }, [won, onDone]);
  return (
    <div className="pointer-events-none fixed inset-0 z-[75] flex items-center justify-center bg-black/85 animate-overlay-out">
      <h2
        className={`-skew-x-12 animate-pop-in text-7xl font-black italic tracking-wider ${
          won ? 'text-amber-300 drop-shadow-[0_0_50px_rgba(250,204,21,0.9)]' : 'text-zinc-500 drop-shadow-[0_0_30px_rgba(0,0,0,1)]'
        }`}
      >
        {won ? 'VICTORY!' : 'DEFEAT'}
      </h2>
    </div>
  );
}

export function ChampionScreen({ name, title = 'Champion', sub, children }) {
  useEffect(() => {
    playSfx('champion');
    const t = setTimeout(() => playSfx('cheer'), 600);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="relative -mx-3 overflow-hidden px-3 pb-4">
      <div className="pointer-events-none absolute left-1/2 top-24 -z-10 h-[180vw] w-[180vw] -translate-x-1/2 -translate-y-1/2 text-amber-300/30">
        <div className="sunburst h-full w-full rounded-full" />
      </div>
      <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-t from-ink-900 via-transparent to-transparent" />
      <div className="space-y-5 pt-6 text-center animate-pop-in">
        <p className="text-6xl">🏆</p>
        <h2 className="-skew-x-6 text-5xl font-black uppercase italic tracking-wider text-amber-300 drop-shadow-[0_0_40px_rgba(253,224,71,0.9)]">{title}</h2>
        {sub && <p className="text-xs font-black uppercase tracking-[0.35em] text-zinc-400">{sub}</p>}
        <div className="mx-auto h-20 max-w-md rounded-full border-4 border-amber-400 bg-black/70 px-6 py-2 text-white shadow-[0_0_60px_rgba(253,224,71,0.45)] backdrop-blur">
          <FitText text={name ?? 'No contest'} />
        </div>
      </div>
      <div className="mt-8">{children}</div>
    </div>
  );
}

// Life Mode "long draft": each life rolls through the pool, then locks onto its player.
export function LifeDraft({ draft, names, deckMap, index, onDone }) {
  const [i, setI] = useState(0);
  const [rolling, setRolling] = useState(true);
  const [shown, setShown] = useState(null);
  const pool = useMemo(() => [...deckMap.values()], [deckMap]);
  const step = draft[i];

  useEffect(() => {
    playSfx('whoosh');
    const spin = setInterval(() => {
      playSfx('tick');
      setShown(pool[Math.floor(Math.random() * pool.length)]);
    }, 80);
    const lock = setTimeout(() => {
      clearInterval(spin);
      setShown(deckMap.get(step.key));
      setRolling(false);
      playSfx('lockIn');
    }, 1200);
    const next = setTimeout(() => {
      if (i < draft.length - 1) {
        setRolling(true);
        setI(i + 1);
      }
    }, 2200);
    return () => {
      clearInterval(spin);
      clearTimeout(lock);
      clearTimeout(next);
    };
  }, [i, step.key, pool, deckMap, draft.length]);

  const card = shown ? index.byId.get(shown.leader) : null;
  const last = i === draft.length - 1 && !rolling;
  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center overflow-hidden bg-black px-6 select-none" role="dialog" aria-label="Life draft">
      <div className="absolute inset-0 -z-10 transition-[background] duration-700" style={rolling ? { backgroundColor: '#18181b' } : leaderGradient(card)} />
      <div className="absolute inset-0 -z-10 bg-black/40" />
      <p className="text-xs font-black uppercase tracking-[0.4em] text-white/70">
        Life {step.life} · pick {i + 1} of {draft.length}
      </p>
      <h2 className="mt-1 text-4xl font-black uppercase italic tracking-wider text-white drop-shadow-lg">Drafting</h2>
      <div className="my-4 h-14 w-full max-w-sm -skew-x-6 text-amber-300 drop-shadow-[0_0_20px_rgba(234,179,8,0.6)]">
        <FitText text={names.get(step.uid)} />
      </div>
      <div className={`transition-all duration-200 ${rolling ? 'animate-slot opacity-70 grayscale' : 'scale-110 drop-shadow-[0_0_40px_rgba(255,255,255,0.5)]'}`}>
        <LeaderArt deck={shown} index={index} priority className="w-[52vw] max-w-56 rounded-2xl border-4 border-white/25" />
      </div>
      <div className="mt-8 h-10 w-full max-w-xs rounded-full bg-black/60 px-6 text-white ring-2 ring-white/20 backdrop-blur">
        <FitText text={card?.name ?? shown?.name ?? '???'} />
      </div>
      {last ? (
        <button
          type="button"
          onClick={onDone}
          className="absolute bottom-[max(1.5rem,env(safe-area-inset-bottom))] animate-bounce -skew-x-6 rounded-2xl border-4 border-amber-200 bg-amber-400 px-8 py-3 text-2xl font-black uppercase italic text-ink-950 shadow-[0_0_40px_rgba(234,179,8,0.8)]"
        >
          Finish draft ▶
        </button>
      ) : (
        <button type="button" data-silent onClick={onDone} className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 text-xs font-bold text-white/50">
          Skip
        </button>
      )}
    </div>
  );
}

// Shown once after a bounty match settles: wanted-poster style gain, hit, diminished payout, cap, or freeze.
export function BountyOverlay({ won, amount, opponent, reason = 'normal', multiplier = 100, pairCount = 1, eventBonus = 0, eventTitle = '', onDone }) {
  const isFrozen = reason === 'winner_frozen';
  const isCap = reason === 'pair_cap';
  const isDiminished = reason === 'diminished' && multiplier > 0 && multiplier < 100;

  useEffect(() => {
    if (isFrozen || isCap) {
      playSfx('whoosh');
    } else {
      playSfx(won ? 'cheer' : 'rumble');
      if (won) navigator.vibrate?.([30, 60, 30]);
    }
    const d = setTimeout(onDone, isFrozen || isCap ? 3600 : 3200);
    return () => clearTimeout(d);
  }, [won, isFrozen, isCap, onDone]);

  if (isFrozen) {
    return (
      <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/90 px-6 animate-fade-in" onClick={onDone} role="dialog" aria-label="Bounty frozen">
        <div className="w-full max-w-xs -rotate-1 rounded-xl border-4 border-sky-400/70 bg-ink-900 p-5 text-center text-sky-100 shadow-[0_0_60px_rgba(56,189,248,0.35)] animate-pop-in">
          <p className="font-serif text-3xl font-black tracking-[0.16em] text-sky-300">❄️ FROZEN</p>
          <p className="mt-1.5 text-xs font-bold text-zinc-300">
            {won ? 'Your bounty gain is frozen by an admin' : `${opponent}’s bounty gain is frozen — you lost nothing`}
          </p>
          <p className="mt-4 font-serif text-5xl font-black text-sky-300">฿0</p>
        </div>
      </div>
    );
  }

  if (isCap) {
    return (
      <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/90 px-6 animate-fade-in" onClick={onDone} role="dialog" aria-label="Bounty capped">
        <div className="w-full max-w-xs -rotate-1 rounded-xl border-4 border-[#5b3a1a] bg-[#e9d3a5] p-5 text-center text-[#3b2410] shadow-[0_0_60px_rgba(234,179,8,0.25)] animate-pop-in">
          <p className="font-serif text-4xl font-black tracking-[0.16em]">CAPPED</p>
          <p className="mt-1 text-xs font-bold uppercase tracking-wider">Daily limit vs {opponent}</p>
          <p className="mt-3 font-serif text-5xl font-black text-[#5b3a1a]">฿0</p>
          <p className="mt-2 text-[11px] font-bold opacity-80">No bounty gained or lost until 24h resets.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/90 px-6 animate-fade-in" onClick={onDone} role="dialog" aria-label="Bounty">
      <div className="w-full max-w-xs -rotate-2 rounded-xl border-4 border-[#5b3a1a] bg-[#e9d3a5] p-5 text-center text-[#3b2410] shadow-[0_0_60px_rgba(234,179,8,0.35)] animate-pop-in">
        <p className="font-serif text-4xl font-black tracking-[0.2em]">{won ? 'CLAIMED' : 'HIT'}</p>
        <p className="mt-1 text-xs font-bold uppercase tracking-widest">{won ? `${opponent}’s bounty` : `${opponent} collected`}</p>
        <p className={`mt-4 font-serif text-5xl font-black ${won ? 'text-emerald-800' : 'text-red-800'}`}>
          {won ? '+' : '−'}฿{amount.toLocaleString()}
        </p>
        {won && eventBonus > 0 && (
          <p className="mt-2 inline-block rounded-full bg-amber-600/20 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-950 ring-1 ring-amber-800/30">
            ✨ {eventTitle || 'Event bonus'} (+฿{eventBonus.toLocaleString()})
          </p>
        )}
        {isDiminished && (
          <p className="mt-2 inline-block rounded-full bg-[#3b2410]/15 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#3b2410]">
            {multiplier}% repeat-match payout (#{pairCount} today)
          </p>
        )}
      </div>
    </div>
  );
}
