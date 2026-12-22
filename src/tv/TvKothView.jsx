import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Flame, Swords, Trophy } from 'lucide-react';
import { playSfx } from '../lib/sfx';
import { FitText, LeaderArt } from '../components/play/fx';
import { leaderGradient } from '../play/fxUtils';
import { getMatchConfirmStatus } from '../lib/tvCast';
import TvMatchSpotlight from './TvMatchSpotlight';

export default function TvKothView({ game, st, actions = [], names, index, allDecks, command }) {
  const isPool = game.settings?.decks === 'pool';
  const roster = useMemo(() => game.roster ?? [], [game.roster]);
  const liveMatch = st.live[0] ?? null;
  const target = st.koth?.target ?? game.settings?.kothTarget ?? 3;

  // Determine who sits on the throne and who is challenging in the current match
  const kingUid = st.koth?.king ?? liveMatch?.a ?? roster[0]?.uid ?? null;
  const challengerUid = liveMatch ? (liveMatch.a === kingUid ? liveMatch.b : liveMatch.a) : null;

  // Phases: 'roster-in' -> 'crowning' -> 'challenge' -> 'spotlight' -> 'live' (+ 'dethroned')
  const [phase, setPhase] = useState('roster-in');
  const [rouletteIdx, setRouletteIdx] = useState(0);
  const seenMatchIdRef = useRef(null);
  const lastDethroneMatchRef = useRef(null);
  const lastCmdTsRef = useRef(0);

  // Trigger choreography whenever a new KOTH match is dealt
  useEffect(() => {
    if (!liveMatch) return;
    if (seenMatchIdRef.current === liveMatch.id) return;
    const isFirstMatch = seenMatchIdRef.current === null && st.matches.filter((m) => m.result).length === 0;
    seenMatchIdRef.current = liveMatch.id;

    if (st.koth?.dethroned && st.koth.lastMatchId && lastDethroneMatchRef.current !== st.koth.lastMatchId) {
      lastDethroneMatchRef.current = st.koth.lastMatchId;
      playSfx('dethrone');
      setPhase('dethroned');
      return;
    }

    setPhase(isFirstMatch ? 'roster-in' : 'challenge');
  }, [liveMatch, st.matches, st.koth]);

  // Host remote commands
  useEffect(() => {
    if (!command || command.ts === lastCmdTsRef.current) return;
    lastCmdTsRef.current = command.ts;
    const t = setTimeout(() => {
      if (command.cmd === 'next') {
        if (phase === 'roster-in') setPhase('crowning');
        else if (phase === 'crowning' || phase === 'dethroned') setPhase('challenge');
        else if (phase === 'challenge') setPhase('spotlight');
        else if (phase === 'spotlight') setPhase('live');
      } else if (command.cmd === 'replay') {
        setPhase('roster-in');
      }
    }, 0);
    return () => clearTimeout(t);
  }, [command, phase]);

  // Phase timers
  useEffect(() => {
    if (phase === 'dethroned') {
      const t = setTimeout(() => setPhase('challenge'), 2300);
      return () => clearTimeout(t);
    }

    if (phase === 'roster-in') {
      const delay = Math.min(1800, 800 + roster.length * 140);
      const t = setTimeout(() => setPhase('crowning'), delay);
      return () => clearTimeout(t);
    }

    if (phase === 'crowning') {
      playSfx('whoosh');
      const kingIndex = Math.max(0, roster.findIndex((p) => p.uid === kingUid));
      let step = 0;
      const iv = setInterval(() => {
        playSfx('tick');
        setRouletteIdx((step++) % Math.max(1, roster.length));
      }, 95);
      const lock = setTimeout(() => {
        clearInterval(iv);
        setRouletteIdx(kingIndex);
        playSfx('champion');
      }, 2100);
      const next = setTimeout(() => {
        setPhase(liveMatch ? 'challenge' : 'live');
      }, 3600);
      return () => {
        clearInterval(iv);
        clearTimeout(lock);
        clearTimeout(next);
      };
    }

    if (phase === 'challenge') {
      playSfx('whoosh');
      const t = setTimeout(() => setPhase(liveMatch ? 'spotlight' : 'live'), 2300);
      return () => clearTimeout(t);
    }
  }, [phase, roster, kingUid, liveMatch]);

  const handleSpotlightDone = useCallback(() => {
    setPhase('live');
  }, []);

  const kingDeck = liveMatch?.decks?.[kingUid] ?? st.koth?.kingDeck ?? null;
  const chalDeck = liveMatch?.decks?.[challengerUid] ?? null;
  const kingCard = kingDeck ? index.byId.get(kingDeck.leader) : null;
  const chalCard = chalDeck ? index.byId.get(chalDeck.leader) : null;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden px-6 py-5">
      {/* Phase 1 & 2: Roster Slide-In & Random Crowning Roulette */}
      {(phase === 'roster-in' || phase === 'crowning') && (
        <div className="flex flex-1 flex-col items-center justify-center gap-8">
          <div className="text-center">
            <p className="flex items-center justify-center gap-2 text-sm font-black uppercase tracking-[0.3em] text-amber-300">
              <Crown className="h-5 w-5" /> King of the Hill · First to {target}
            </p>
            <h2 className="mt-2 text-4xl lg:text-5xl font-black uppercase italic tracking-wider text-white">
              {phase === 'roster-in' ? 'Competitors Entering…' : 'Crowning the King!'}
            </h2>
          </div>

          <div className="grid w-full max-w-5xl grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {roster.map((p, i) => {
              const highlighted = phase === 'crowning' && rouletteIdx === i;
              const isCrowned = phase === 'crowning' && highlighted && p.uid === kingUid;
              return (
                <div
                  key={p.uid}
                  className={`relative flex flex-col items-center justify-center gap-2 rounded-3xl px-4 py-6 text-center transition-all duration-150 ${
                    highlighted
                      ? 'scale-105 bg-gradient-to-br from-amber-500/35 to-amber-600/15 ring-4 ring-amber-400 shadow-[0_0_50px_rgba(251,191,36,0.65)]'
                      : 'bg-ink-850/90 ring-1 ring-white/10'
                  } ${phase === 'roster-in' ? 'animate-pop-in' : ''}`}
                  style={{ animationDelay: phase === 'roster-in' ? `${i * 110}ms` : undefined }}
                >
                  <Crown
                    className={`h-8 w-8 transition-all ${
                      highlighted ? 'scale-110 text-amber-300 drop-shadow-[0_0_14px_rgba(251,191,36,0.9)]' : 'text-zinc-700'
                    }`}
                  />
                  <p className="w-full truncate text-xl font-black text-white">{p.name}</p>
                  {isCrowned && (
                    <span className="rounded-full bg-amber-400 px-3 py-0.5 text-[10px] font-black uppercase tracking-widest text-ink-950">
                      Crowned King
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Phase 3: Challenger Steps Up */}
      {phase === 'challenge' && liveMatch && (
        <div className="flex flex-1 flex-col items-center justify-center gap-8 animate-pop-in">
          <div className="inline-flex items-center gap-2 rounded-full bg-blood-500/20 px-5 py-1.5 text-sm font-black uppercase tracking-[0.28em] text-blood-300 ring-2 ring-blood-500/45">
            <Flame className="h-4 w-4" /> New Challenger Approaches
          </div>

          <div className="flex w-full max-w-5xl flex-col items-center justify-center gap-6 sm:flex-row">
            <div className="flex flex-1 flex-col items-center gap-3 rounded-3xl bg-gradient-to-b from-amber-500/20 to-ink-850 p-8 text-center ring-2 ring-amber-400/60 shadow-[0_0_50px_rgba(251,191,36,0.25)]">
              <Crown className="h-12 w-12 text-amber-300 drop-shadow-[0_0_20px_rgba(251,191,36,0.8)]" />
              <p className="text-xs font-black uppercase tracking-[0.28em] text-amber-300">Reigning King</p>
              <div className="h-14 w-full text-white">
                <FitText text={names.get(kingUid) || 'King'} />
              </div>
            </div>

            <div className="-rotate-12 text-6xl font-black italic text-white drop-shadow-[0_0_30px_#000]">
              <span className="text-blood-500">V</span>S
            </div>

            <div className="flex flex-1 flex-col items-center gap-3 rounded-3xl bg-gradient-to-b from-blood-500/20 to-ink-850 p-8 text-center ring-2 ring-blood-400/60 shadow-[0_0_50px_rgba(239,68,68,0.25)]">
              <Swords className="h-12 w-12 text-blood-400 drop-shadow-[0_0_20px_rgba(239,68,68,0.8)]" />
              <p className="text-xs font-black uppercase tracking-[0.28em] text-blood-300">Challenges for the Crown!</p>
              <div className="h-14 w-full text-white">
                <FitText text={names.get(challengerUid) || 'Challenger'} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Phase 4: Dethroned Splash */}
      {phase === 'dethroned' && (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 animate-pop-in">
          <h2 className="-skew-x-12 animate-pulse text-7xl lg:text-8xl font-black italic tracking-wider text-blood-500 drop-shadow-[0_0_60px_var(--color-blood-500)]">
            DETHRONED!
          </h2>
          <p className="flex items-center gap-2 text-2xl font-black text-amber-300">
            <Crown className="h-7 w-7" /> {names.get(kingUid)} takes the Crown!
          </p>
        </div>
      )}

      {/* Phase 5: Live Throne Match Board */}
      {phase === 'live' && (
        <div className="flex flex-1 flex-col gap-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Crown className="h-6 w-6 text-amber-300" />
              <h2 className="text-2xl font-black uppercase italic tracking-[0.15em] text-white">
                King of the Hill · First to {target}
              </h2>
            </div>
            <span className="rounded-full bg-amber-400/15 px-4 py-1 text-xs font-black uppercase tracking-wider text-amber-300 ring-1 ring-amber-400/40">
              Match #{st.matches.length}
            </span>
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
