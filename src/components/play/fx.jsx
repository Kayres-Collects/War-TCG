import { useEffect, useRef, useState } from 'react';
import { fmtClock, useMatchClock } from '../../play/fxUtils';
import { Volume2, VolumeX } from 'lucide-react';
import CardImage from '../CardImage';
import { leaderDisplay } from '../../lib/inventory';
import { isSfxMuted, onSfxMuteChange, playSfx, setSfxMuted } from '../../lib/sfx';

// Leader art for a deck (looked up from the card database by leader id).
export function LeaderArt({ deck, index, className = '', priority }) {
  const card = deck ? leaderDisplay(index, deck.leader, deck.art) : null;
  return (
    <div className={`relative aspect-[63/88] overflow-hidden rounded-xl bg-ink-800 ring-1 ring-white/15 ${className}`}>
      {card && <CardImage card={card} priority={priority} className="absolute inset-0" />}
    </div>
  );
}

// Text that always fits its box (like the original app's FitText).
export function FitText({ text, className = '' }) {
  return (
    <svg className={`h-full w-full ${className}`} viewBox="0 0 1000 150" preserveAspectRatio="xMidYMid meet" aria-label={text}>
      <text x="500" y="80" textAnchor="middle" dominantBaseline="middle" fill="currentColor" style={{ fontWeight: 900, fontSize: '110px', fontStyle: 'italic' }}>
        {text}
      </text>
    </svg>
  );
}

export function MatchClock({ dealtAt, minutes, overtime, alarm = false, size = 'lg' }) {
  const clock = useMatchClock(dealtAt, minutes, overtime);
  const phase = clock?.phase;
  const rang = useRef(false);
  useEffect(() => {
    if (alarm && phase === 'overtime' && !rang.current) {
      rang.current = true;
      playSfx('alarm');
    }
  }, [alarm, phase]);
  if (!clock) return null;
  const hot = phase !== 'main';
  if (size === 'sm') {
    return <span className={`font-mono text-[11px] font-black tabular-nums ${hot ? 'text-glow-red' : 'text-zinc-300'}`}>{phase === 'time' ? 'TIME' : fmtClock(clock.left)}</span>;
  }
  return (
    <div className="flex flex-col items-center rounded-2xl bg-black/85 px-5 py-1.5 ring-2 ring-white/10 backdrop-blur">
      <span className={`font-mono text-3xl font-black leading-none tabular-nums ${hot ? 'text-glow-red' : 'text-white'}`}>
        {phase === 'time' ? 'TIME' : fmtClock(clock.left)}
      </span>
      <span className={`text-[9px] font-black uppercase tracking-[0.25em] ${hot ? 'animate-pulse text-blood-400' : 'text-zinc-500'}`}>
        {phase === 'main' ? 'Match timer' : phase === 'overtime' ? 'Overtime' : 'Finish your turn'}
      </span>
    </div>
  );
}

// The host's big call-to-action (old app's "START NEXT MATCH ▶").
export function HostButton({ action, busy, onClick }) {
  if (!action) return null;
  const waiting = action.kind === 'wait';
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <button
        type="button"
        disabled={waiting || busy}
        onClick={onClick}
        className={`pointer-events-auto w-full max-w-md -skew-x-6 rounded-2xl border-4 px-6 py-4 text-xl font-black uppercase italic tracking-wide transition active:scale-[0.97] ${
          waiting
            ? 'border-white/10 bg-ink-800/95 text-zinc-500 backdrop-blur'
            : 'animate-pulse border-amber-200 bg-gradient-to-b from-amber-400 to-amber-500 text-ink-950 shadow-[0_0_40px_rgba(234,179,8,0.7)] [animation-duration:2s]'
        }`}
      >
        <span className="inline-block skew-x-6">
          {busy ? 'Working…' : action.label}
          {!waiting && ' ▶'}
        </span>
      </button>
    </div>
  );
}

export function MuteButton() {
  const [muted, setMuted] = useState(isSfxMuted());
  useEffect(() => onSfxMuteChange(setMuted), []);
  return (
    <button
      type="button"
      data-silent
      onClick={() => setSfxMuted(!muted)}
      aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
      className="rounded-full bg-ink-800 p-2 text-zinc-300 ring-1 ring-white/10 active:scale-90 transition"
    >
      {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
    </button>
  );
}

export function BigTitle({ children, sub, className = '' }) {
  return (
    <div className={`text-center ${className}`}>
      <h2 className="-skew-x-6 text-5xl font-black uppercase italic tracking-wider text-white drop-shadow-[0_4px_0_rgba(0,0,0,0.6)]">{children}</h2>
      {sub && <p className="mt-1 text-[11px] font-black uppercase tracking-[0.35em] text-zinc-400">{sub}</p>}
    </div>
  );
}
