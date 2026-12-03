import { useEffect, useRef, useState } from 'react';
import { Check, Download, FileUp, Trash2, X } from 'lucide-react';
import Sheet from '../Sheet';
import { sendAction } from '../../lib/games';
import { normalizeMovie } from '../../lib/play';
import { playSfx } from '../../lib/sfx';
import { hasSeen, markSeen } from '../../play/seen';
import { saveWheel } from '../../play/fxUtils';
import { FitText, LeaderArt } from './fx';

const WHEEL_COLORS = ['#dc2626', '#2563eb', '#16a34a', '#eab308', '#9333ea', '#ea580c', '#0891b2', '#db2777'];
const polar = (cx, cy, r, deg) => {
  const rad = (deg * Math.PI) / 180;
  return { x: cx + r * Math.sin(rad), y: cy - r * Math.cos(rad) };
};

export function MovieWheel({ movies, rotation }) {
  const size = 600;
  const cx = size / 2;
  const r = size / 2 - 14;
  const n = movies.length;
  const seg = 360 / n;
  const fontSize = n <= 4 ? 30 : n <= 8 ? 24 : n <= 12 ? 19 : 15;
  const maxChars = n <= 4 ? 22 : n <= 8 ? 18 : 14;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-auto w-full drop-shadow-[0_0_40px_rgba(0,0,0,0.9)]">
      <g style={{ transform: `rotate(${rotation}deg)`, transformOrigin: `${cx}px ${cx}px` }}>
        <circle cx={cx} cy={cx} r={r + 10} fill="#fde047" />
        <circle cx={cx} cy={cx} r={r + 4} fill="#18181b" />
        {movies.map((title, i) => {
          const color = WHEEL_COLORS[i % WHEEL_COLORS.length];
          const mid = i * seg + seg / 2;
          const label = title.length > maxChars ? `${title.slice(0, maxChars - 1)}…` : title;
          if (n === 1) {
            return (
              <g key={title}>
                <circle cx={cx} cy={cx} r={r} fill={color} />
                <text x={cx} y={cx - 70} textAnchor="middle" fill="#fff" style={{ fontWeight: 900, fontSize: 34 }}>
                  {label}
                </text>
              </g>
            );
          }
          const p1 = polar(cx, cx, r, i * seg);
          const p2 = polar(cx, cx, r, (i + 1) * seg);
          const t = polar(cx, cx, r * 0.6, mid);
          return (
            <g key={title}>
              <path d={`M ${cx} ${cx} L ${p1.x} ${p1.y} A ${r} ${r} 0 ${seg > 180 ? 1 : 0} 1 ${p2.x} ${p2.y} Z`} fill={color} stroke="#09090b" strokeWidth="3" />
              <text
                x={t.x}
                y={t.y}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#fff"
                transform={`rotate(${mid > 180 ? mid + 90 : mid - 90}, ${t.x}, ${t.y})`}
                style={{ fontWeight: 900, fontSize, paintOrder: 'stroke', stroke: 'rgba(0,0,0,0.7)', strokeWidth: 4 }}
              >
                {label}
              </text>
            </g>
          );
        })}
        <circle cx={cx} cy={cx} r={34} fill="#fde047" stroke="#09090b" strokeWidth="6" />
        <text x={cx} y={cx + 2} textAnchor="middle" dominantBaseline="middle" fontSize="30">
          🎬
        </text>
      </g>
      <polygon points={`${cx - 26},6 ${cx + 26},6 ${cx},64`} fill="#fff" stroke="#09090b" strokeWidth="4" />
    </svg>
  );
}

// The spinner taps SPIN; the spin (target + speed) is saved as an action so every phone plays the exact same spin
// and sees the movie lock in together (even if lock-in arrives while another device is still finishing its spin).
export function MovieSpin({ code, game, row, me, names, onLockDone }) {
  const movies = row.remaining;
  const canControl = me === row.spinner || me === game.host;
  const spin = row.spin;
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [landed, setLanded] = useState(null);
  const [busy, setBusy] = useState(false);
  const raf = useRef();
  const rotRef = useRef(0);
  const lockPlayedRef = useRef(null);

  useEffect(() => {
    if (!spin || !movies.length) return;
    const seg = 360 / movies.length;
    const idx = Math.min(spin.data.idx ?? 0, movies.length - 1);
    const landing = idx * seg + seg * (spin.data.offset ?? 0.5);
    const finalAngle = (360 - landing + 360) % 360;
    const key = `spin:${spin.id}`;
    if (hasSeen(code, key)) {
      rotRef.current = finalAngle;
      const t = setTimeout(() => {
        setRotation(finalAngle);
        setSpinning(false);
        setLanded(movies[idx]);
      }, 0);
      return () => clearTimeout(t);
    }

    const start = rotRef.current % 360;
    const total = 360 * (spin.data.turns ?? 7) + ((finalAngle - start + 360) % 360);
    const duration = spin.data.ms ?? 6000;
    const t0 = performance.now();
    let lastSeg = -1;
    let started = false;
    playSfx('whoosh');

    const frame = (now) => {
      if (!started) {
        started = true;
        setSpinning(true);
        setLanded(null);
      }
      const p = Math.min(1, (now - t0) / duration);
      const cur = start + total * (1 - Math.pow(1 - p, 4));
      rotRef.current = cur;
      setRotation(cur);
      const segNow = Math.floor(((((360 - (cur % 360)) % 360) + 360) % 360) / seg);
      if (segNow !== lastSeg) {
        lastSeg = segNow;
        playSfx('wheelTick');
      }
      if (p < 1) {
        raf.current = requestAnimationFrame(frame);
      } else {
        markSeen(code, key);
        setSpinning(false);
        setLanded(movies[idx]);
        playSfx('wheelStop');
        setTimeout(() => playSfx('cheer'), 250);
      }
    };
    raf.current = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf.current);
    // Re-run only for a new spin; `movies` is stable for a given round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spin?.id]);

  // Once the spin finishes AND the movie is locked in, celebrate on every device then hand off to MovieBoard.
  const waitingForSpin = Boolean(spin && movies.length && (spinning || !landed));
  const lockedShown = Boolean(row.locked && !waitingForSpin);

  useEffect(() => {
    if (!lockedShown) return;
    if (!row.movie) {
      onLockDone?.();
      return;
    }
    if (lockPlayedRef.current !== row.round) {
      lockPlayedRef.current = row.round;
      playSfx('winner');
    }
    const t = setTimeout(() => onLockDone?.(), 2600);
    return () => clearTimeout(t);
  }, [lockedShown, row.movie, row.round, onLockDone]);

  const act = async (type, data) => {
    setBusy(true);
    try {
      await sendAction(code, me, type, row.round, data);
    } finally {
      setBusy(false);
    }
  };
  const doSpin = () =>
    act('spin', {
      idx: Math.floor(Math.random() * movies.length),
      offset: 0.15 + Math.random() * 0.7,
      turns: 6 + Math.floor(Math.random() * 3),
      ms: 5500 + Math.floor(Math.random() * 1000)
    });

  const shownMovie = lockedShown ? row.movie : landed;

  return (
    <div className="relative -mx-3 space-y-4 overflow-hidden px-3 pb-6 text-center">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_center,#4a044e_0%,#0a0a0b_70%)]" />
      <div>
        <p className="text-[11px] font-black uppercase tracking-[0.4em] text-zinc-400">
          Round {row.round} {game.settings.loserSpins ? 'loser' : 'winner'}
        </p>
        <h2 className="text-4xl font-black uppercase italic tracking-wider text-pink-400 drop-shadow-[0_0_30px_rgba(236,72,153,0.6)]">
          {names.get(row.spinner)}’s wheel
        </h2>
      </div>

      {!movies.length ? (
        <div className="space-y-4 rounded-3xl bg-ink-850 p-6 ring-1 ring-white/10">
          <p className="text-3xl font-black">🎡 Wheel is empty</p>
          <p className="text-sm text-zinc-400">{names.get(row.spinner)} has no movies left.</p>
          {canControl && !row.locked && (
            <button type="button" disabled={busy} onClick={() => act('lock', { movie: null })} className="w-full rounded-2xl bg-amber-400 py-3 text-lg font-black uppercase text-ink-950">
              Continue ▶
            </button>
          )}
        </div>
      ) : (
        <>
          <div className={`mx-auto w-full max-w-sm transition-transform duration-500 ${shownMovie && !spinning ? 'scale-95' : ''}`}>
            <MovieWheel movies={movies} rotation={rotation} />
          </div>

          {spinning && (
            <p className="animate-pulse text-sm font-black uppercase tracking-[0.28em] text-pink-300">Spinning…</p>
          )}

          {lockedShown && row.movie && (
            <div className="animate-pop-in space-y-3">
              <div className="rounded-3xl border-4 border-emerald-400 bg-black/85 px-5 py-5 shadow-[0_0_50px_rgba(52,211,153,0.35)]">
                <p className="flex items-center justify-center gap-1.5 text-xs font-black uppercase tracking-[0.35em] text-emerald-300">
                  <Check className="h-4 w-4" /> Locked in 🎬
                </p>
                <div className="mt-2 h-14 text-white">
                  <FitText text={row.movie} />
                </div>
                <p className="mt-1 text-xs text-zinc-400">From {names.get(row.spinner)}’s wheel</p>
              </div>
              {onLockDone && (
                <button
                  type="button"
                  onClick={onLockDone}
                  className="rounded-2xl bg-ink-800 px-6 py-2.5 text-xs font-black uppercase tracking-widest text-zinc-200 ring-1 ring-white/10 active:scale-95"
                >
                  Continue ▶
                </button>
              )}
            </div>
          )}

          {!lockedShown && landed && !spinning && (
            <div className="animate-pop-in space-y-3">
              <div className="rounded-3xl border-4 border-amber-400 bg-black/80 px-5 py-4 animate-marquee">
                <p className="text-[11px] font-black uppercase tracking-[0.4em] text-amber-300">The wheel has spoken</p>
                <div className="mt-1 h-12 text-white">
                  <FitText text={landed} />
                </div>
              </div>
              {canControl ? (
                <div className="grid grid-cols-[auto_1fr] gap-2">
                  <button type="button" disabled={busy} onClick={doSpin} className="rounded-2xl bg-ink-800 px-5 py-3 text-sm font-bold ring-1 ring-white/10">
                    Re-spin
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => act('lock', { movie: landed })}
                    className="rounded-2xl border-4 border-amber-200 bg-amber-400 py-3 text-xl font-black uppercase italic text-ink-950 shadow-[0_0_40px_rgba(234,179,8,0.7)]"
                  >
                    Lock in 🎬
                  </button>
                </div>
              ) : (
                <p className="text-sm text-zinc-400">Waiting for {names.get(row.spinner)} to lock in…</p>
              )}
            </div>
          )}

          {!spin && !spinning && !row.locked &&
            (canControl ? (
              <button
                type="button"
                disabled={busy}
                onClick={doSpin}
                className="w-full animate-bounce -skew-x-6 rounded-2xl border-4 border-pink-200 bg-pink-500 py-4 text-3xl font-black uppercase italic text-ink-950 shadow-[0_0_40px_rgba(236,72,153,0.8)]"
              >
                Spin the wheel 🎡
              </button>
            ) : (
              <p className="text-sm text-zinc-400">Waiting for {names.get(row.spinner)} to spin…</p>
            ))}
        </>
      )}
    </div>
  );
}

// Movie Night "choose each round": both players pick a different leader from the pool.
export function MoviePick({ code, game, row, me, names, index }) {
  const mine = row.picks[me] ?? null;
  const other = row.match.a === me ? row.match.b : row.match.a;
  const theirs = row.picks[other] ?? null;
  const [busy, setBusy] = useState(false);
  const pick = async (key) => {
    playSfx('pick');
    setBusy(true);
    try {
      await sendAction(code, me, 'pick', row.round, { deck: key });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <div className="text-center">
        <p className="text-[11px] font-black uppercase tracking-[0.35em] text-zinc-400">Round {row.round}</p>
        <h2 className="text-3xl font-black uppercase italic text-pink-400">Choose your leader</h2>
        <p className="mt-1 text-xs text-zinc-500">{theirs ? `${names.get(other)} has picked.` : `${names.get(other)} is still choosing…`}</p>
      </div>
      <div className="grid grid-cols-3 gap-2.5">
        {game.pool.map((d) => {
          const isMine = mine === d.key;
          const taken = theirs === d.key;
          return (
            <button
              key={d.key}
              type="button"
              data-silent
              disabled={taken || busy}
              onClick={() => pick(d.key)}
              className={`relative rounded-xl transition ${isMine ? 'scale-105 ring-4 ring-pink-500' : taken ? 'opacity-20 grayscale' : 'opacity-80 active:scale-95'}`}
            >
              <LeaderArt deck={d} index={index} className="w-full" />
              {isMine && <span className="absolute right-1 top-1 rounded-full bg-pink-500 px-2 text-[10px] font-black text-ink-950">PICKED</span>}
              <span className="mt-1 block truncate text-[10px] font-bold text-zinc-300">{d.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Editor for your own movie wheel. Imports Grand Line Tournament wheel files, plain JSON lists, or text lines.
export function WheelEditor({ movies, onChange, name, embedded = false }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const fileRef = useRef(null);
  const update = (list) => {
    saveWheel(list);
    onChange(list);
  };
  const add = (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || movies.some((m) => normalizeMovie(m) === normalizeMovie(t))) return setText('');
    update([...movies, t].slice(0, 200));
    setText('');
  };
  const importFile = async (file) => {
    if (!file) return;
    setError('');
    try {
      const raw = await file.text();
      let list;
      try {
        const parsed = JSON.parse(raw);
        list = Array.isArray(parsed) ? parsed : parsed?.movies;
      } catch {
        list = raw.split(/\r?\n/);
      }
      if (!Array.isArray(list)) throw new Error();
      const seen = new Set();
      const clean = list
        .filter((m) => typeof m === 'string' && m.trim())
        .map((m) => m.trim())
        .filter((m) => !seen.has(normalizeMovie(m)) && seen.add(normalizeMovie(m)));
      if (!clean.length) throw new Error();
      update(clean.slice(0, 200));
      playSfx('lockIn');
    } catch {
      setError('Couldn’t read a movie list from that file.');
    }
  };
  const exportFile = () => {
    const blob = new Blob([JSON.stringify({ type: 'grand-line-movie-wheel', version: 1, owner: name, movies }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    Object.assign(document.createElement('a'), { href: url, download: `${name || 'my'}-movie-wheel.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div
      className={
        embedded
          ? 'space-y-3'
          : 'space-y-3 rounded-3xl border-2 border-pink-500/40 bg-ink-850 p-4 shadow-[0_0_30px_rgba(236,72,153,0.15)]'
      }
    >
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-black uppercase italic text-pink-400">🎡 Your movie wheel</h3>
        <span className={`text-xs font-bold ${movies.length ? 'text-amber-300' : 'text-blood-300'}`}>
          {movies.length} {movies.length === 1 ? 'movie' : 'movies'}
        </span>
      </div>
      <form onSubmit={add} className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a movie…"
          className="min-w-0 flex-1 rounded-xl bg-ink-800 px-3 py-2.5 text-base ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-pink-500"
        />
        <button type="submit" className="rounded-xl bg-pink-500 px-4 font-black text-ink-950 active:scale-95 transition">
          Add
        </button>
      </form>
      <input ref={fileRef} type="file" accept=".json,.txt,application/json,text/plain" className="hidden" onChange={(e) => importFile(e.target.files?.[0])} />
      <div className="grid grid-cols-3 gap-2 text-xs font-bold">
        <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center justify-center gap-1 rounded-xl bg-ink-800 py-2 ring-1 ring-white/10">
          <FileUp className="h-3.5 w-3.5" /> Import
        </button>
        <button type="button" disabled={!movies.length} onClick={exportFile} className="flex items-center justify-center gap-1 rounded-xl bg-ink-800 py-2 ring-1 ring-white/10 disabled:opacity-40">
          <Download className="h-3.5 w-3.5" /> Export
        </button>
        <button type="button" disabled={!movies.length} onClick={() => update([])} className="flex items-center justify-center gap-1 rounded-xl bg-ink-800 py-2 text-blood-300 ring-1 ring-white/10 disabled:opacity-40">
          <Trash2 className="h-3.5 w-3.5" /> Clear
        </button>
      </div>
      {error && <p className="text-xs text-blood-300">{error}</p>}
      <ul className="max-h-56 space-y-1.5 overflow-y-auto overscroll-contain">
        {movies.map((m, i) => (
          <li key={m} className="flex items-center gap-2 rounded-lg border-l-8 bg-ink-800 px-3 py-2 text-sm" style={{ borderColor: WHEEL_COLORS[i % WHEEL_COLORS.length] }}>
            <span className="flex-1 truncate">{m}</span>
            <button type="button" onClick={() => update(movies.filter((x) => x !== m))} aria-label={`Remove ${m}`} className="text-zinc-500 hover:text-zinc-200">
              <X className="h-4 w-4" />
            </button>
          </li>
        ))}
        {!movies.length && <li className="py-2 text-center text-xs italic text-zinc-500">Empty. Add at least one movie.</li>}
      </ul>
    </div>
  );
}

// Account-saved Movie Wheel modal opened from Host → Movie Night or the Movie Night lobby.
export function MovieWheelSheet({ movies, onChange, name, onClose }) {
  return (
    <Sheet label="Movie wheel" onClose={onClose}>
      <div className="space-y-4 pt-2">
        <div className="text-center">
          <h2 className="-skew-x-6 text-2xl font-black uppercase italic tracking-wide text-pink-400">Movie wheel</h2>
          <p className="mt-1 text-xs text-zinc-400">Saved to your account and brought with you whenever you host or join Movie Night.</p>
        </div>

        {movies.length > 0 && (
          <div className="mx-auto w-44">
            <MovieWheel movies={movies} rotation={0} />
          </div>
        )}

        <WheelEditor movies={movies} onChange={onChange} name={name} embedded />

        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-2xl bg-pink-500 py-3.5 text-base font-black uppercase italic text-ink-950 shadow-lg shadow-pink-500/30 active:scale-[0.98] transition"
        >
          Done
        </button>
      </div>
    </Sheet>
  );
}
