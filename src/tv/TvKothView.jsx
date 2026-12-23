import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Flame, Swords, Trophy } from 'lucide-react';
import { playSfx } from '../lib/sfx';
import { getMatchConfirmStatus } from '../lib/tvCast';
import { FitText, LeaderArt } from '../components/play/fx';
import { leaderGradient } from '../play/fxUtils';
import TvMatchSpotlight from './TvMatchSpotlight';
import TvMatchTimer from './TvMatchTimer';

const BOLT_FRAMES = [
  {
    main: 'M 0 40 L 38 22 L 74 56 L 116 14 L 158 48 L 196 18 L 240 58 L 280 24 L 320 40',
    arc: 'M 14 44 L 58 62 L 102 28 L 152 64 L 208 24 L 260 52 L 306 36'
  },
  {
    main: 'M 0 40 L 44 54 L 84 20 L 128 58 L 166 18 L 208 54 L 248 22 L 286 52 L 320 40',
    arc: 'M 18 36 L 66 18 L 112 52 L 160 22 L 214 60 L 266 28 L 304 44'
  },
  {
    main: 'M 0 40 L 32 30 L 68 48 L 108 16 L 148 56 L 192 22 L 234 50 L 276 18 L 320 40',
    arc: 'M 10 42 L 54 50 L 96 22 L 144 46 L 198 62 L 252 24 L 308 40'
  }
];

function HorizontalLightning() {
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    const iv = setInterval(() => setFrame((f) => (f + 1) % BOLT_FRAMES.length), 85);
    return () => clearInterval(iv);
  }, []);

  const bolt = BOLT_FRAMES[frame];

  return (
    <div className="relative flex h-24 w-44 sm:w-64 lg:w-80 shrink-0 items-center justify-center">
      {/* Crackling energy glow backdrop */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 rounded-full blur-xl transition-all duration-75 ${
          frame === 1 ? 'h-9 bg-white/55' : 'h-6 bg-amber-300/45'
        }`}
      />
      <svg viewBox="0 0 320 80" className="relative z-10 h-20 w-full overflow-visible">
        <defs>
          <linearGradient id="kothBolt" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="50%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#ef4444" />
          </linearGradient>
        </defs>
        {/* Outer colored plasma glow */}
        <path
          d={bolt.main}
          fill="none"
          stroke="url(#kothBolt)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.55"
        />
        {/* Crisp jagged white lightning core */}
        <path
          d={bolt.main}
          fill="none"
          stroke="#ffffff"
          strokeWidth="3.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="drop-shadow-[0_0_14px_rgba(255,255,255,0.98)]"
        />
        {/* Secondary crackling spark arc */}
        <path
          d={bolt.arc}
          fill="none"
          stroke={frame === 2 ? '#ffffff' : '#fde047'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.85"
        />
      </svg>
      <span className="pointer-events-none absolute z-20 -rotate-12 rounded-2xl bg-black/85 px-4 py-1 text-4xl font-black italic text-white ring-2 ring-amber-300/70 shadow-[0_0_35px_rgba(251,191,36,0.75)] animate-slam">
        <span className="text-blood-500">V</span>S
      </span>
    </div>
  );
}

export default function TvKothView({ game, st, actions = [], names, index, allDecks, command }) {
  const isPool = game.settings?.decks === 'pool';
  const roster = useMemo(() => game.roster ?? [], [game.roster]);
  const liveMatch = st.live[0] ?? null;
  const target = st.koth?.target ?? game.settings?.kothTarget ?? 3;

  // Determine who sits on the throne and who is challenging in the current match
  const kingUid = st.koth?.king ?? liveMatch?.a ?? roster[0]?.uid ?? null;
  const challengerUid = liveMatch ? (liveMatch.a === kingUid ? liveMatch.b : liveMatch.a) : null;

  // Phases: 'roster-in' -> 'crowning' -> 'crowned' -> 'challenge' -> 'zoomin' -> 'spotlight' -> 'live'
  // After a round finishes: 'round-result' (all players: crown transfers to new victor OR failed challenger shakes & crown shines) -> 'challenge'
  const [phase, setPhase] = useState('roster-in');
  const [crownIdx, setCrownIdx] = useState(0);
  const [crownPos, setCrownPos] = useState(null);
  const [roundOutcome, setRoundOutcome] = useState(null); // { dethroned, winnerUid, loserUid }
  const [crownTransferred, setCrownTransferred] = useState(false);
  const stageRef = useRef(null);
  const cardRefs = useRef([]);
  const seenMatchIdRef = useRef(null);
  const lastResultIdRef = useRef(null);
  const lastCmdTsRef = useRef(0);

  // Measure target card position so the single golden Crown glides smoothly from card to card without layout shift
  const syncCrownPosition = useCallback((idx) => {
    const stageEl = stageRef.current;
    const cardEl = cardRefs.current[idx];
    if (!stageEl || !cardEl) return;
    const sRect = stageEl.getBoundingClientRect();
    const cRect = cardEl.getBoundingClientRect();
    setCrownPos({
      x: cRect.left - sRect.left + cRect.width / 2,
      y: cRect.top - sRect.top - 18
    });
  }, []);

  useEffect(() => {
    if (phase !== 'crowning' && phase !== 'crowned' && phase !== 'round-result') return;
    const raf = requestAnimationFrame(() => syncCrownPosition(crownIdx));
    const onResize = () => syncCrownPosition(crownIdx);
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, [phase, crownIdx, syncCrownPosition]);

  // Trigger choreography whenever a new KOTH match is dealt or a round finishes
  const lastResolved = useMemo(() => {
    const done = st.matches.filter((m) => m.result);
    return done.at(-1) ?? null;
  }, [st.matches]);

  useEffect(() => {
    if (!liveMatch) return;
    if (seenMatchIdRef.current === liveMatch.id) return;
    const isFirstMatch = seenMatchIdRef.current === null && !lastResolved;
    seenMatchIdRef.current = liveMatch.id;

    const t = setTimeout(() => {
      if (lastResolved && lastResultIdRef.current !== lastResolved.id) {
        lastResultIdRef.current = lastResolved.id;
        const dethroned = Boolean(st.koth?.dethroned);
        const winnerIdx = Math.max(0, roster.findIndex((p) => p.uid === lastResolved.winner));
        const loserIdx = Math.max(0, roster.findIndex((p) => p.uid === lastResolved.loser));
        setRoundOutcome({
          dethroned,
          winnerUid: lastResolved.winner,
          loserUid: lastResolved.loser
        });
        setCrownTransferred(!dethroned);
        // On upset, start crown on the defeated old King before gliding it to the new victor!
        setCrownIdx(dethroned ? loserIdx : winnerIdx);
        setPhase('round-result');
        return;
      }
      setPhase(isFirstMatch ? 'roster-in' : 'challenge');
    }, 0);
    return () => clearTimeout(t);
  }, [liveMatch, lastResolved, st.koth, roster]);

  // Host remote commands
  useEffect(() => {
    if (!command || command.ts === lastCmdTsRef.current) return;
    lastCmdTsRef.current = command.ts;
    const t = setTimeout(() => {
      if (command.cmd === 'next') {
        if (phase === 'roster-in') setPhase('crowning');
        else if (phase === 'crowning' || phase === 'crowned' || phase === 'round-result') setPhase('challenge');
        else if (phase === 'challenge') setPhase('zoomin');
        else if (phase === 'zoomin') setPhase('spotlight');
        else if (phase === 'spotlight') setPhase('live');
      } else if (command.cmd === 'replay') {
        setPhase('roster-in');
      }
    }, 0);
    return () => clearTimeout(t);
  }, [command, phase]);

  // Phase timers & gliding Crown deceleration choreography
  useEffect(() => {
    if (phase === 'round-result' && roundOutcome) {
      if (roundOutcome.dethroned) {
        playSfx('dethrone');
        const winnerIdx = Math.max(0, roster.findIndex((p) => p.uid === roundOutcome.winnerUid));
        const glide = setTimeout(() => {
          playSfx('whoosh');
          setCrownIdx(winnerIdx);
          setCrownTransferred(true);
        }, 700);
        const fanfare = setTimeout(() => playSfx('champion'), 1400);
        const next = setTimeout(() => setPhase(liveMatch ? 'challenge' : 'live'), 3000);
        return () => {
          clearTimeout(glide);
          clearTimeout(fanfare);
          clearTimeout(next);
        };
      } else {
        playSfx('rumble');
        const shine = setTimeout(() => playSfx('winner'), 450);
        const next = setTimeout(() => setPhase(liveMatch ? 'challenge' : 'live'), 2700);
        return () => {
          clearTimeout(shine);
          clearTimeout(next);
        };
      }
    }

    if (phase === 'roster-in') {
      const delay = Math.min(1600, 750 + roster.length * 120);
      const t = setTimeout(() => {
        setCrownIdx(0);
        setPhase('crowning');
      }, delay);
      return () => clearTimeout(t);
    }

    if (phase === 'crowning') {
      const n = Math.max(1, roster.length);
      const kingIndex = Math.max(0, roster.findIndex((p) => p.uid === kingUid));
      const totalSteps = n * 2 + kingIndex;
      let step = 0;
      let timer = null;
      let cancelled = false;
      playSfx('whoosh');

      const tick = () => {
        if (cancelled) return;
        const idx = step % n;
        setCrownIdx(idx);
        playSfx('tick');
        if (step >= totalSteps) {
          timer = setTimeout(() => {
            if (cancelled) return;
            playSfx('champion');
            setPhase('crowned');
          }, 220);
          return;
        }
        step++;
        const progress = step / Math.max(1, totalSteps);
        const delay = Math.round(115 + progress * progress * 220);
        timer = setTimeout(tick, delay);
      };

      timer = setTimeout(tick, 120);
      return () => {
        cancelled = true;
        if (timer) clearTimeout(timer);
      };
    }

    if (phase === 'crowned') {
      const t = setTimeout(() => setPhase(liveMatch ? 'challenge' : 'live'), 1350);
      return () => clearTimeout(t);
    }

    if (phase === 'challenge') {
      playSfx('whoosh');
      const t = setTimeout(() => setPhase(liveMatch ? 'zoomin' : 'live'), 2200);
      return () => clearTimeout(t);
    }

    if (phase === 'zoomin') {
      playSfx('impact');
      const t = setTimeout(() => setPhase('spotlight'), 780);
      return () => clearTimeout(t);
    }
  }, [phase, roster, kingUid, liveMatch, roundOutcome]);

  const handleSpotlightDone = useCallback(() => {
    setPhase('live');
  }, []);

  const kingDeck = liveMatch?.decks?.[kingUid] ?? st.koth?.kingDeck ?? null;
  const chalDeck = liveMatch?.decks?.[challengerUid] ?? null;
  const kingCard = kingDeck ? index.byId.get(kingDeck.leader) : null;
  const chalCard = chalDeck ? index.byId.get(chalDeck.leader) : null;

  const isAllPlayersStage = phase === 'roster-in' || phase === 'crowning' || phase === 'crowned' || phase === 'round-result';
  const isFaceOffStage = phase === 'challenge' || phase === 'zoomin';
  const crownShining =
    phase === 'crowned' || (phase === 'round-result' && crownTransferred);

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden px-6 py-5">
      {/* All Competitors Screen: Initial Crowning OR Post-Round Outcome (Transfer / Defend) */}
      {isAllPlayersStage && (
        <div className="flex flex-1 flex-col items-center">
          {/* Fixed-position header block so nothing ever bounces */}
          <div className="shrink-0 pt-4 text-center">
            <p className="flex items-center justify-center gap-2 text-sm font-black uppercase tracking-[0.3em] text-amber-300">
              <Crown className="h-5 w-5" /> King of the Hill · First to {target}
            </p>
            <h2 className="mt-2 h-14 text-4xl lg:text-5xl font-black uppercase italic tracking-wider text-white">
              {phase === 'roster-in'
                ? 'Competitors Entering…'
                : phase === 'crowned'
                  ? `${names.get(kingUid)} is Crowned King!`
                  : phase === 'round-result' && roundOutcome
                    ? roundOutcome.dethroned
                      ? crownTransferred
                        ? `Dethroned! ${names.get(roundOutcome.winnerUid)} Takes the Crown!`
                        : 'Dethroned!'
                      : `Crown Defended! ${names.get(roundOutcome.winnerUid)} Rules!`
                    : 'Crowning the King…'}
            </h2>
          </div>

          {/* Stage container with the single gliding golden Crown */}
          <div ref={stageRef} className="relative flex w-full max-w-6xl flex-1 items-center justify-center">
            {/* Single Gliding Golden Crown */}
            {(phase === 'crowning' || phase === 'crowned' || phase === 'round-result') && crownPos && (
              <div
                className={`pointer-events-none absolute z-30 transition-all ease-in-out ${
                  phase === 'round-result' ? 'duration-700' : 'duration-150'
                }`}
                style={{
                  left: crownPos.x,
                  top: crownPos.y,
                  transform: `translate(-50%, -50%) scale(${crownShining ? 1.4 : 1})`
                }}
              >
                {crownShining && (
                  <div className="pointer-events-none absolute -inset-3 rounded-full bg-amber-300/40 blur-xl animate-pulse" />
                )}
                <div
                  className={`relative grid h-14 w-14 place-items-center rounded-full backdrop-blur-sm transition-all ${
                    crownShining
                      ? 'bg-amber-400/35 ring-4 ring-amber-200 shadow-[0_0_55px_rgba(251,191,36,1)]'
                      : 'bg-amber-400/25 ring-2 ring-amber-300/80 shadow-[0_0_35px_rgba(251,191,36,0.9)]'
                  }`}
                >
                  <Crown className="h-8 w-8 text-amber-300 drop-shadow-[0_0_14px_rgba(251,191,36,1)]" />
                </div>
              </div>
            )}

            <div className="grid w-full grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-3">
              {roster.map((p, i) => {
                const active = (phase === 'crowning' || phase === 'crowned') && crownIdx === i;
                const locked = phase === 'crowned' && p.uid === kingUid;
                const isRoundWinner = phase === 'round-result' && roundOutcome?.winnerUid === p.uid && crownTransferred;
                const isRoundLoser = phase === 'round-result' && roundOutcome?.loserUid === p.uid;
                const dimmed = (phase === 'crowned' && !locked) || (phase === 'round-result' && !isRoundWinner && !isRoundLoser);
                const wins = st.rec?.[p.uid]?.wins ?? 0;

                return (
                  <div
                    key={p.uid}
                    ref={(el) => {
                      cardRefs.current[i] = el;
                    }}
                    className={`relative flex h-32 flex-col items-center justify-center rounded-3xl px-5 text-center transition-all duration-300 ${
                      locked || isRoundWinner
                        ? 'z-20 scale-105 bg-gradient-to-br from-amber-500/35 to-amber-600/15 ring-4 ring-amber-400 shadow-[0_0_55px_rgba(251,191,36,0.8)]'
                        : isRoundLoser
                          ? 'z-10 bg-blood-500/20 ring-2 ring-blood-500/75 shadow-[0_0_30px_rgba(239,68,68,0.45)] animate-shake-once'
                          : active
                            ? 'bg-amber-400/15 ring-2 ring-amber-300/75 shadow-[0_0_30px_rgba(251,191,36,0.35)]'
                            : dimmed
                              ? 'scale-95 bg-ink-850/60 opacity-35 ring-1 ring-white/5'
                              : 'bg-ink-850/90 ring-1 ring-white/10'
                    } ${phase === 'roster-in' ? 'animate-pop-in' : ''}`}
                    style={{ animationDelay: phase === 'roster-in' ? `${i * 100}ms` : undefined }}
                  >
                    <p className="w-full truncate text-2xl font-black text-white">{p.name}</p>
                    {wins > 0 && (
                      <p className="mt-1 text-xs font-black uppercase tracking-widest text-amber-300/80">
                        {wins} / {target} {wins === 1 ? 'Win' : 'Wins'}
                      </p>
                    )}
                    {/* Absolutely positioned badges so card height NEVER changes */}
                    {(locked || isRoundWinner) && (
                      <span className="absolute -bottom-3 rounded-full bg-amber-400 px-3.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-ink-950 shadow-lg animate-pop-in">
                        {isRoundWinner && roundOutcome?.dethroned ? 'New King!' : isRoundWinner ? 'Still King!' : 'Crowned King'}
                      </span>
                    )}
                    {isRoundLoser && (
                      <span className="absolute -bottom-3 rounded-full bg-blood-600 px-3.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-white shadow-lg">
                        {roundOutcome?.dethroned ? 'Dethroned!' : 'Challenge Failed'}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Phase 4 & 5: Others Slide Away -> King & Challenger Slide to Center with Horizontal Lightning -> Zoom In! */}
      {isFaceOffStage && liveMatch && (
        <div
          className={`relative flex flex-1 flex-col items-center justify-center overflow-hidden transition-transform duration-700 ease-in will-change-transform ${
            phase === 'zoomin' ? 'scale-[1.75] opacity-90' : 'scale-100'
          }`}
        >
          {/* Fading background pills of the other players sliding away */}
          <div className="pointer-events-none absolute inset-x-0 top-6 flex flex-wrap items-center justify-center gap-3 opacity-0 translate-y-[-28px] transition-all duration-700">
            {roster
              .filter((p) => p.uid !== kingUid && p.uid !== challengerUid)
              .map((p) => (
                <span key={p.uid} className="rounded-2xl bg-ink-850/70 px-4 py-2 text-sm font-bold text-zinc-500 ring-1 ring-white/10">
                  {p.name}
                </span>
              ))}
          </div>

          <div className="mb-8 inline-flex items-center gap-2 rounded-full bg-blood-500/20 px-5 py-1.5 text-sm font-black uppercase tracking-[0.28em] text-blood-300 ring-2 ring-blood-500/45 animate-pop-in">
            <Flame className="h-4 w-4" /> Battle for the Crown!
          </div>

          <div className="flex w-full max-w-6xl flex-col items-center justify-center gap-4 lg:flex-row lg:gap-0">
            {/* King slides in from left */}
            <div className="flex w-full max-w-md flex-1 flex-col items-center gap-3 rounded-3xl bg-gradient-to-br from-amber-500/25 via-ink-850 to-ink-900 p-8 text-center ring-2 ring-amber-400/75 shadow-[0_0_55px_rgba(251,191,36,0.35)] animate-slide-top">
              <Crown className="h-12 w-12 text-amber-300 drop-shadow-[0_0_20px_rgba(251,191,36,0.9)]" />
              <p className="text-xs font-black uppercase tracking-[0.28em] text-amber-300">Reigning King</p>
              <div className="h-14 w-full text-white">
                <FitText text={names.get(kingUid) || 'King'} />
              </div>
            </div>

            {/* Horizontal Lightning Effect Between Them */}
            <HorizontalLightning />

            {/* Challenger slides in from right */}
            <div className="flex w-full max-w-md flex-1 flex-col items-center gap-3 rounded-3xl bg-gradient-to-bl from-blood-500/25 via-ink-850 to-ink-900 p-8 text-center ring-2 ring-blood-400/75 shadow-[0_0_55px_rgba(239,68,68,0.35)] animate-slide-bottom">
              <Swords className="h-12 w-12 text-blood-400 drop-shadow-[0_0_20px_rgba(239,68,68,0.9)]" />
              <p className="text-xs font-black uppercase tracking-[0.28em] text-blood-300">Challenges for the Crown!</p>
              <div className="h-14 w-full text-white">
                <FitText text={names.get(challengerUid) || 'Challenger'} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Throne Match Board */}
      {phase === 'live' && (
        <div className="flex flex-1 flex-col gap-5">
          <div className="grid grid-cols-3 items-center gap-3">
            <div className="flex items-center gap-3">
              <Crown className="h-6 w-6 shrink-0 text-amber-300" />
              <h2 className="truncate text-2xl font-black uppercase italic tracking-[0.15em] text-white">
                King of the Hill · First to {target}
              </h2>
            </div>
            <div className="flex justify-center">
              {liveMatch && (
                <TvMatchTimer
                  key={liveMatch.id}
                  liveMatches={[liveMatch]}
                  actions={actions}
                  minutes={game.settings?.matchMinutes}
                  overtime={game.settings?.overtimeMinutes}
                />
              )}
            </div>
            <div className="flex justify-end">
              <span className="rounded-full bg-amber-400/15 px-4 py-1 text-xs font-black uppercase tracking-wider text-amber-300 ring-1 ring-amber-400/40">
                Match #{st.matches.length}
              </span>
            </div>
          </div>

          {liveMatch ? (
            <div className="relative grid flex-1 grid-cols-2 overflow-hidden rounded-3xl ring-2 ring-amber-400/35 shadow-2xl">
              {/* King Side */}
              <div
                className="relative flex flex-col items-center justify-center gap-4 p-6 text-center"
                style={leaderGradient(kingCard)}
              >
                <div className="pointer-events-none absolute inset-0 bg-black/50" />
                <div className="relative z-10 flex flex-col items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-4 py-1 text-xs font-black uppercase tracking-[0.25em] text-amber-300 ring-1 ring-amber-400/50">
                    <Crown className="h-4 w-4" /> Reigning King
                  </span>
                  <LeaderArt
                    deck={kingDeck}
                    index={index}
                    className="w-40 lg:w-52 rounded-2xl border-4 border-amber-300/60 shadow-[0_0_40px_rgba(251,191,36,0.4)]"
                  />
                  <p className="text-3xl font-black text-white drop-shadow">{names.get(kingUid)}</p>
                  <p className="rounded-full bg-black/70 px-4 py-1 text-sm font-bold text-amber-200 ring-1 ring-amber-400/30">
                    {kingDeck?.name ?? 'Deck'}
                  </p>
                </div>
              </div>

              {/* Challenger Side */}
              <div
                className="relative flex flex-col items-center justify-center gap-4 p-6 text-center"
                style={leaderGradient(chalCard)}
              >
                <div className="pointer-events-none absolute inset-0 bg-black/50" />
                <div className="relative z-10 flex flex-col items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-blood-500/25 px-4 py-1 text-xs font-black uppercase tracking-[0.25em] text-blood-200 ring-1 ring-blood-400/50">
                    <Swords className="h-4 w-4" /> Challenger
                  </span>
                  <LeaderArt
                    deck={chalDeck}
                    index={index}
                    className="w-40 lg:w-52 rounded-2xl border-4 border-white/30 shadow-2xl"
                  />
                  <p className="text-3xl font-black text-white drop-shadow">{names.get(challengerUid)}</p>
                  <p className="rounded-full bg-black/70 px-4 py-1 text-sm font-bold text-zinc-200 ring-1 ring-white/20">
                    {chalDeck?.name ?? 'Deck'}
                  </p>
                </div>
              </div>

              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                <span className="-rotate-12 rounded-2xl bg-black/85 px-5 py-2 text-5xl font-black italic text-white ring-2 ring-white/25 shadow-2xl">
                  <span className="text-blood-500">V</span>S
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center rounded-3xl bg-ink-850/80 text-lg font-bold text-zinc-400 ring-1 ring-white/10">
              Waiting for next challenger…
            </div>
          )}

          {/* Standings Strip */}
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {st.standings.map((x) => {
              const isK = x.uid === kingUid;
              return (
                <div
                  key={x.uid}
                  className={`flex items-center gap-2 rounded-2xl px-4 py-2 text-sm font-black ring-1 ${
                    isK
                      ? 'bg-amber-400/20 text-amber-200 ring-amber-400/50'
                      : 'bg-ink-850/90 text-zinc-200 ring-white/10'
                  }`}
                >
                  {isK ? <Crown className="h-4 w-4 text-amber-300" /> : <Trophy className="h-3.5 w-3.5 text-zinc-500" />}
                  <span>{names.get(x.uid)}</span>
                  <span className="rounded-lg bg-black/45 px-2 py-0.5 text-xs tabular-nums text-amber-300">
                    {x.wins}/{target}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Spotlight for the Throne Match */}
      {phase === 'spotlight' && liveMatch && (
        <TvMatchSpotlight
          key={liveMatch.id}
          match={liveMatch}
          names={names}
          index={index}
          allDecks={allDecks}
          label="Battle for the Crown"
          subtitle={isPool ? 'Deck Pool Leader Roll · Confirm on Phone' : 'Locked-In Leaders · Confirm on Phone'}
          kingUid={st.koth?.king ?? null}
          spin={isPool}
          waitForConfirm
          confirmStatus={getMatchConfirmStatus(actions, liveMatch)}
          onDone={handleSpotlightDone}
        />
      )}
    </div>
  );
}
