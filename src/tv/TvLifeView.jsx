import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Heart, Skull, Swords } from 'lucide-react';
import { dealLives } from '../lib/play';
import { playSfx } from '../lib/sfx';
import { LeaderArt } from '../components/play/fx';
import { leaderGradient } from '../play/fxUtils';
import { getMatchConfirmStatus } from '../lib/tvCast';
import TvMatchSpotlight from './TvMatchSpotlight';

export default function TvLifeView({ game, st, actions = [], names, index, allDecks, command }) {
  const roster = useMemo(() => game.roster ?? [], [game.roster]);
  const draftSteps = useMemo(() => {
    if (!game.roster?.length || !game.pool?.length || !game.seed) return [];
    return dealLives(game.roster, game.pool, game.seed).draft;
  }, [game.roster, game.pool, game.seed]);

  // If the game already has completed rounds when TV connects, skip the initial life draft.
  const hasPlayed = st.rounds.length > 0;

  // Phases: 'slide-in' -> 'draft-zoom' -> 'draft-roll' -> 'draft-zoomout' -> ... -> 'live' | 'match-spotlight'
  const [phase, setPhase] = useState(hasPlayed || draftSteps.length === 0 ? 'live' : 'slide-in');
  const [stepIdx, setStepIdx] = useState(0);
  const [rolling, setRolling] = useState(false);
  const [rollDeck, setRollDeck] = useState(null);
  const [revealedCount, setRevealedCount] = useState(hasPlayed ? draftSteps.length : 0);

  // Match spotlight queue after draft finishes
  const [matchQueue, setMatchQueue] = useState([]);
  const [activeMatchId, setActiveMatchId] = useState(null);
  const seenMatchesRef = useRef(new Set());
  const lastCmdTsRef = useRef(0);

  const currentStep = draftSteps[stepIdx] ?? null;

  // Track newly dealt matches for spotlight once in live mode
  const liveIdsKey = st.live.map((m) => m.id).join(',');
  useEffect(() => {
    const fresh = st.live.filter((m) => !seenMatchesRef.current.has(m.id));
    if (fresh.length === 0) return;
    fresh.forEach((m) => seenMatchesRef.current.add(m.id));
    setMatchQueue((prev) => [...prev, ...fresh.map((m) => m.id)]);
  }, [liveIdsKey, st.live]);

  // Host remote commands
  useEffect(() => {
    if (!command || command.ts === lastCmdTsRef.current) return;
    lastCmdTsRef.current = command.ts;
    const t = setTimeout(() => {
      if (command.cmd === 'next') {
        if (phase === 'slide-in' || phase === 'draft-zoom' || phase === 'draft-roll' || phase === 'draft-zoomout') {
          setRevealedCount(draftSteps.length);
          setRolling(false);
          setPhase('live');
        } else if (phase === 'match-spotlight') {
          setActiveMatchId(null);
          setMatchQueue((q) => q.slice(1));
          setPhase('live');
        }
      } else if (command.cmd === 'replay' && draftSteps.length > 0) {
        setStepIdx(0);
        setRevealedCount(0);
        setRolling(false);
        setPhase('slide-in');
      }
    }, 0);
    return () => clearTimeout(t);
  }, [command, phase, draftSteps.length]);

  // Life draft choreography: slide-in -> zoom player -> roll life -> lock -> zoom out -> next player
  useEffect(() => {
    if (phase === 'slide-in') {
      const delay = Math.min(1800, 750 + roster.length * 140);
      const t = setTimeout(() => {
        if (draftSteps.length > 0) {
          setStepIdx(0);
          setPhase('draft-zoom');
        } else {
          setPhase('live');
        }
      }, delay);
      return () => clearTimeout(t);
    }

    if (phase === 'draft-zoom') {
      const t = setTimeout(() => {
        setRolling(true);
        setPhase('draft-roll');
      }, 550);
      return () => clearTimeout(t);
    }

    if (phase === 'draft-roll' && currentStep) {
      playSfx('whoosh');
      const iv = setInterval(() => {
        playSfx('tick');
        if (allDecks.length > 0) {
          setRollDeck(allDecks[Math.floor(Math.random() * allDecks.length)]);
        }
      }, 75);
      const lock = setTimeout(() => {
        clearInterval(iv);
        setRollDeck(st.deckMap.get(currentStep.key) ?? null);
        setRolling(false);
        setRevealedCount((c) => Math.max(c, stepIdx + 1));
        playSfx('lockIn');
      }, 1050);
      const zoomOut = setTimeout(() => {
        setPhase('draft-zoomout');
      }, 1900);
      return () => {
        clearInterval(iv);
        clearTimeout(lock);
        clearTimeout(zoomOut);
      };
    }

    if (phase === 'draft-zoomout') {
      const t = setTimeout(() => {
        if (stepIdx < draftSteps.length - 1) {
          setStepIdx((i) => i + 1);
          setPhase('draft-zoom');
        } else {
          setPhase('live');
        }
      }, 450);
      return () => clearTimeout(t);
    }

    if (phase === 'live' && matchQueue.length > 0) {
      const t = setTimeout(() => {
        setActiveMatchId(matchQueue[0]);
        setPhase('match-spotlight');
      }, 0);
      return () => clearTimeout(t);
    }
  }, [phase, roster.length, draftSteps.length, currentStep, stepIdx, allDecks, st.deckMap, matchQueue]);

  const handleMatchSpotlightDone = useCallback(() => {
    setActiveMatchId(null);
    setMatchQueue((q) => q.slice(1));
    setPhase('live');
  }, []);

  // Build each player's revealed lives during draft, or live remaining lives after draft
  const livesByPlayer = useMemo(() => {
    if (phase !== 'live' && phase !== 'match-spotlight') {
      const map = new Map(roster.map((p) => [p.uid, []]));
      for (let i = 0; i < revealedCount && i < draftSteps.length; i++) {
        const s = draftSteps[i];
        map.get(s.uid)?.push(s.key);
      }
      return map;
    }
    return new Map(roster.map((p) => [p.uid, st.lives?.[p.uid] ?? []]));
  }, [phase, roster, revealedCount, draftSteps, st.lives]);

  const maxLivesPerPlayer = useMemo(() => {
    const counts = new Map();
    for (const s of draftSteps) counts.set(s.uid, (counts.get(s.uid) || 0) + 1);
    return Math.max(1, ...counts.values());
  }, [draftSteps]);

  const focusedUid = phase === 'draft-zoom' || phase === 'draft-roll' ? currentStep?.uid ?? null : null;
  const spotlightMatch = activeMatchId ? st.byId.get(activeMatchId) : null;
  const isDrafting = phase === 'slide-in' || phase === 'draft-zoom' || phase === 'draft-roll' || phase === 'draft-zoomout';

  return (
    <div className="relative flex h-full w-full flex-col gap-5 overflow-hidden px-6 py-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Heart className="h-6 w-6 fill-rose-500 text-rose-500" />
          <h2 className="text-2xl font-black uppercase italic tracking-[0.15em] text-white">
            Life Mode {isDrafting ? '· Rolling Lives' : '· Ironman Board'}
          </h2>
        </div>
        {isDrafting && draftSteps.length > 0 && (
          <span className="rounded-full bg-rose-500/20 px-4 py-1 text-xs font-black uppercase tracking-wider text-rose-200 ring-1 ring-rose-400/40">
            Life {Math.min(revealedCount + (phase === 'draft-roll' ? 1 : 0), draftSteps.length)} of {draftSteps.length}
          </span>
        )}
      </div>

      {/* Active Matches Strip (in Live Mode) */}
      {!isDrafting && st.live.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {st.live.map((m) => (
            <div
              key={m.id}
              className="flex items-center justify-between gap-3 rounded-2xl bg-ink-850/95 px-4 py-2.5 ring-1 ring-blood-500/40 shadow-lg"
            >
              <div className="flex min-w-0 items-center gap-2">
                <LeaderArt deck={m.decks?.[m.a]} index={index} className="w-9 shrink-0 rounded-lg" />
                <span className="truncate text-sm font-black text-white">{names.get(m.a)}</span>
              </div>
              <span className="flex shrink-0 items-center gap-1 rounded-lg bg-blood-500/20 px-2 py-0.5 text-[11px] font-black uppercase text-blood-300">
                <Swords className="h-3 w-3" /> T{m.table ?? 1}
              </span>
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-sm font-black text-white">{names.get(m.b)}</span>
                <LeaderArt deck={m.decks?.[m.b]} index={index} className="w-9 shrink-0 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Players Life Grid */}
      <div
        className={`grid flex-1 content-center gap-4 ${
          roster.length <= 2
            ? 'grid-cols-1 lg:grid-cols-2 max-w-5xl mx-auto w-full'
            : roster.length <= 4
              ? 'grid-cols-2 max-w-6xl mx-auto w-full'
              : 'grid-cols-2 lg:grid-cols-3'
        }`}
      >
        {roster.map((p, i) => {
          const keys = livesByPlayer.get(p.uid) ?? [];
          const isFocused = focusedUid === p.uid;
          const isOut = !isDrafting && keys.length === 0;

          return (
            <div
              key={p.uid}
              className={`relative flex flex-col justify-between gap-3 rounded-3xl bg-ink-850/95 p-4 transition-all duration-500 ${
                isFocused
                  ? 'z-30 scale-105 ring-4 ring-rose-400 shadow-[0_0_60px_rgba(244,63,94,0.5)]'
                  : focusedUid
                    ? 'scale-95 opacity-35 ring-1 ring-white/10'
                    : isOut
                      ? 'opacity-45 ring-1 ring-white/5 grayscale'
                      : 'ring-1 ring-white/15'
              } ${phase === 'slide-in' ? 'animate-pop-in' : ''}`}
              style={{ animationDelay: phase === 'slide-in' ? `${i * 120}ms` : undefined }}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-xl font-black text-white">{p.name}</p>
                {isOut ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-zinc-800 px-2.5 py-0.5 text-[10px] font-black uppercase text-zinc-400">
                    <Skull className="h-3 w-3" /> Eliminated
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-xs font-black text-rose-300 ring-1 ring-rose-400/35">
                    <Heart className="h-3.5 w-3.5 fill-rose-400 text-rose-400" />
                    {keys.length}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {Array.from({ length: isDrafting ? maxLivesPerPlayer : Math.max(keys.length, 1) }).map((_, slotIdx) => {
                  const key = keys[slotIdx];
                  const deck = key ? st.deckMap.get(key) : null;
                  if (deck) {
                    return (
                      <div key={`${key}-${slotIdx}`} className="relative animate-pop-in">
                        <LeaderArt
                          deck={deck}
                          index={index}
                          className="w-16 lg:w-20 rounded-xl border-2 border-white/25 shadow-lg"
                        />
                      </div>
                    );
                  }
                  if (isDrafting) {
                    return (
                      <div
                        key={`empty-${slotIdx}`}
                        className="grid aspect-[63/88] w-16 lg:w-20 place-items-center rounded-xl border-2 border-dashed border-white/12 bg-black/30 text-lg font-black text-zinc-700"
                      >
                        ♥
                      </div>
                    );
                  }
                  return null;
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Focused Player Life Roll Overlay */}
      {phase === 'draft-roll' && currentStep && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 backdrop-blur-md animate-pop-in">
          <div
            className="relative flex w-full max-w-lg flex-col items-center gap-5 overflow-hidden rounded-[2rem] p-8 text-center ring-2 ring-rose-400/60 shadow-[0_0_80px_rgba(244,63,94,0.45)]"
            style={
              !rolling && rollDeck
                ? leaderGradient(index.byId.get(rollDeck.leader))
                : { backgroundColor: '#141418' }
            }
          >
            <div className="pointer-events-none absolute inset-0 bg-black/50" />
            <div className="relative z-10 flex flex-col items-center gap-4">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/25 px-4 py-1 text-xs font-black uppercase tracking-[0.25em] text-rose-200 ring-1 ring-rose-400/50">
                <Heart className="h-3.5 w-3.5 fill-rose-400 text-rose-400" />
                Rolling Life #{Math.floor(stepIdx / Math.max(1, roster.length)) + 1}
              </span>
              <h3 className="text-4xl font-black uppercase italic text-white drop-shadow">
                {names.get(currentStep.uid)}
              </h3>
              <div className={rolling ? 'animate-slot grayscale opacity-80' : 'scale-105 transition-transform duration-300'}>
                <LeaderArt
                  deck={rollDeck}
                  index={index}
                  priority
                  className="w-52 rounded-3xl border-4 border-white/30 shadow-2xl"
                />
              </div>
              <p className="rounded-full bg-black/75 px-5 py-1.5 text-base font-black text-white ring-1 ring-white/20">
                {rollDeck?.name ?? 'Rolling…'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Match Spotlight for live Life Mode matches */}
      {phase === 'match-spotlight' && spotlightMatch && (
        <TvMatchSpotlight
          key={spotlightMatch.id}
          match={spotlightMatch}
          names={names}
          index={index}
          allDecks={allDecks}
          label={`Life Battle · Table ${spotlightMatch.table ?? 1}`}
          subtitle="Lose the match, lose the leader! · Confirm on Phone"
          spin
          waitForConfirm
          confirmStatus={getMatchConfirmStatus(actions, spotlightMatch)}
          onDone={handleMatchSpotlightDone}
        />
      )}
    </div>
  );
}
