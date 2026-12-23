import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Heart, Loader2, Skull, Swords } from 'lucide-react';
import { dealLives } from '../lib/play';
import { playSfx } from '../lib/sfx';
import { LeaderArt } from '../components/play/fx';
import { leaderGradient } from '../play/fxUtils';
import { getMatchConfirmStatus } from '../lib/tvCast';
import TvMatchSpotlight from './TvMatchSpotlight';
import TvMatchTimer from './TvMatchTimer';

export default function TvLifeView({ game, st, actions = [], names, index, allDecks, command }) {
  const roster = useMemo(() => game.roster ?? [], [game.roster]);
  const draftSteps = useMemo(() => {
    if (!game.roster?.length || !game.pool?.length || !game.seed) return [];
    return dealLives(game.roster, game.pool, game.seed).draft;
  }, [game.roster, game.pool, game.seed]);

  // If the game already has completed rounds when TV connects, skip the initial life draft.
  const hasPlayed = st.rounds.length > 0;
  const isLongDraft = Boolean(game.settings?.longDraft);

  // Phases:
  // - Long Draft ON:  'slide-in' -> 'draft-zoom' -> 'draft-roll' -> 'draft-zoomout' -> ... -> 'live' | 'match-spotlight'
  // - Long Draft OFF: 'quick-draft' (all decks pop in immediately; wait until all players confirm on phone) -> 'live' | 'match-spotlight'
  const initialPhase =
    hasPlayed || draftSteps.length === 0 ? 'live' : isLongDraft ? 'slide-in' : 'quick-draft';
  const [phase, setPhase] = useState(initialPhase);
  const [stepIdx, setStepIdx] = useState(0);
  const [rolling, setRolling] = useState(false);
  const [rollDeck, setRollDeck] = useState(null);
  const [revealedCount, setRevealedCount] = useState(
    hasPlayed || !isLongDraft ? draftSteps.length : 0
  );

  // Match spotlight queue after draft finishes
  const [matchQueue, setMatchQueue] = useState([]);
  const [activeMatchId, setActiveMatchId] = useState(null);
  const seenMatchesRef = useRef(new Set());
  const lastCmdTsRef = useRef(0);

  const currentStep = draftSteps[stepIdx] ?? null;

  // Track which life-draft steps have been confirmed on the player's phone (Long Draft: tvLifeReady, Quick Draft: tvLifeAllReady)
  const confirmedLifeSteps = useMemo(() => {
    const set = new Set();
    for (const a of actions) {
      if (a.type === 'lock' && a.data?.tvLifeReady && typeof a.data?.stepIdx === 'number') {
        set.add(a.data.stepIdx);
      }
    }
    return set;
  }, [actions]);

  const confirmedQuickUids = useMemo(() => {
    const set = new Set();
    for (const a of actions) {
      if (a.type === 'lock' && a.data?.tvLifeAllReady) {
        if (a.data.all) {
          for (const p of roster) set.add(p.uid);
        } else if (a.uid) {
          set.add(a.uid);
        }
      }
    }
    return set;
  }, [actions, roster]);

  const stepConfirmed = currentStep != null && confirmedLifeSteps.has(stepIdx);
  const allQuickConfirmed =
    roster.length > 0 && roster.every((p) => confirmedQuickUids.has(p.uid));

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
        if (phase === 'quick-draft') {
          setPhase('live');
        } else if (phase === 'slide-in') {
          if (draftSteps.length > 0) {
            setStepIdx(0);
            setPhase('draft-zoom');
          } else {
            setPhase('live');
          }
        } else if (phase === 'draft-zoom') {
          setRolling(true);
          setPhase('draft-roll');
        } else if (phase === 'draft-roll') {
          if (rolling && currentStep) {
            setRollDeck(st.deckMap.get(currentStep.key) ?? null);
            setRolling(false);
            setRevealedCount((c) => Math.max(c, stepIdx + 1));
            playSfx('lockIn');
          } else {
            setPhase('draft-zoomout');
          }
        } else if (phase === 'draft-zoomout') {
          if (stepIdx < draftSteps.length - 1) {
            setStepIdx((i) => i + 1);
            setPhase('draft-zoom');
          } else {
            setPhase('live');
          }
        } else if (phase === 'match-spotlight') {
          setActiveMatchId(null);
          setMatchQueue((q) => q.slice(1));
          setPhase('live');
        }
      } else if (command.cmd === 'replay' && draftSteps.length > 0) {
        if (isLongDraft) {
          setStepIdx(0);
          setRevealedCount(0);
          setRolling(false);
          setPhase('slide-in');
        } else {
          setRevealedCount(draftSteps.length);
          setPhase('quick-draft');
        }
      }
    }, 0);
    return () => clearTimeout(t);
  }, [command, phase, rolling, currentStep, stepIdx, draftSteps.length, st.deckMap, isLongDraft]);

  // Keep latest deck lookup refs so incoming phone-confirm actions never re-trigger the draft-roll spin effect
  const allDecksRef = useRef(allDecks);
  const deckMapRef = useRef(st.deckMap);
  useEffect(() => {
    allDecksRef.current = allDecks;
    deckMapRef.current = st.deckMap;
  }, [allDecks, st.deckMap]);

  const currentStepKey = currentStep?.key ?? null;

  // Life draft choreography: slide-in -> zoom player -> decelerating roll (~2.1s) -> lock & WAIT for player phone confirm -> zoom out -> next player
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
      }, 650);
      return () => clearTimeout(t);
    }

    if (phase === 'draft-roll' && currentStepKey) {
      playSfx('whoosh');
      const totalTicks = 18;
      let tickNum = 0;
      let timer = null;
      let cancelled = false;

      const stepRoll = () => {
        if (cancelled) return;
        if (tickNum >= totalTicks) {
          setRollDeck(deckMapRef.current.get(currentStepKey) ?? null);
          setRolling(false);
          setRevealedCount((c) => Math.max(c, stepIdx + 1));
          playSfx('lockIn');
          return;
        }
        playSfx('tick');
        const pool = allDecksRef.current;
        if (pool.length > 0) {
          setRollDeck(pool[Math.floor(Math.random() * pool.length)]);
        }
        tickNum++;
        const progress = tickNum / totalTicks;
        // Decelerates smoothly from ~70ms to ~215ms (~2.1s total shuffle)
        const nextDelay = Math.round(70 + progress * progress * 145);
        timer = setTimeout(stepRoll, nextDelay);
      };

      timer = setTimeout(stepRoll, 70);
      return () => {
        cancelled = true;
        if (timer) clearTimeout(timer);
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
      }, 500);
      return () => clearTimeout(t);
    }
  }, [phase, roster.length, draftSteps.length, currentStepKey, stepIdx]);

  // Launch queued live match spotlights once we're on the Ironman board
  useEffect(() => {
    if (phase !== 'live' || matchQueue.length === 0) return;
    const t = setTimeout(() => {
      setActiveMatchId(matchQueue[0]);
      setPhase('match-spotlight');
    }, 0);
    return () => clearTimeout(t);
  }, [phase, matchQueue]);

  // Long Draft: once the rolled life locks in, hold until that player confirms on their phone
  useEffect(() => {
    if (phase !== 'draft-roll' || rolling || !stepConfirmed) return;
    playSfx('winner');
    const t = setTimeout(() => {
      setPhase('draft-zoomout');
    }, 650);
    return () => clearTimeout(t);
  }, [phase, rolling, stepConfirmed]);

  // Quick Draft (Long Draft OFF): hold on the overall player board until everyone confirms they have their decks
  useEffect(() => {
    if (phase !== 'quick-draft' || !allQuickConfirmed) return;
    playSfx('winner');
    const t = setTimeout(() => {
      setPhase('live');
    }, 750);
    return () => clearTimeout(t);
  }, [phase, allQuickConfirmed]);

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
  const isQuickDraft = phase === 'quick-draft';
  const isDrafting =
    isQuickDraft || phase === 'slide-in' || phase === 'draft-zoom' || phase === 'draft-roll' || phase === 'draft-zoomout';

  return (
    <div className="relative flex h-full w-full flex-col gap-5 overflow-hidden px-6 py-5">
      {/* Header */}
      <div className="grid grid-cols-3 items-center gap-3">
        <div className="flex items-center gap-3">
          <Heart className="h-6 w-6 shrink-0 fill-rose-500 text-rose-500" />
          <h2 className="truncate text-2xl font-black uppercase italic tracking-[0.15em] text-white">
            Life Mode {isQuickDraft ? '· Quick Draft' : isDrafting ? '· Rolling Lives' : '· Ironman Board'}
          </h2>
        </div>
        <div className="flex justify-center">
          {isQuickDraft ? (
            <span
              className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-black uppercase tracking-wider ring-1 backdrop-blur transition-all ${
                allQuickConfirmed
                  ? 'bg-emerald-500/25 text-emerald-200 ring-emerald-400/50 animate-pop-in'
                  : 'bg-black/55 text-zinc-300 ring-white/15'
              }`}
            >
              {allQuickConfirmed ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                  All confirmed on phone
                </>
              ) : (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />
                  Waiting for phone confirm… ({confirmedQuickUids.size}/{roster.length})
                </>
              )}
            </span>
          ) : phase === 'live' && matchQueue.length === 0 && st.live.length > 0 ? (
            <TvMatchTimer
              key={liveIdsKey}
              liveMatches={st.live}
              actions={actions}
              minutes={game.settings?.matchMinutes}
              overtime={game.settings?.overtimeMinutes}
            />
          ) : null}
        </div>
        <div className="flex justify-end">
          {isDrafting && !isQuickDraft && draftSteps.length > 0 && (
            <span className="rounded-full bg-rose-500/20 px-4 py-1 text-xs font-black uppercase tracking-wider text-rose-200 ring-1 ring-rose-400/40">
              Life {Math.min(revealedCount + (phase === 'draft-roll' ? 1 : 0), draftSteps.length)} of {draftSteps.length}
            </span>
          )}
        </div>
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
          const isQuickReady = isQuickDraft && confirmedQuickUids.has(p.uid);

          return (
            <div
              key={p.uid}
              className={`relative flex flex-col justify-between gap-3 rounded-3xl bg-ink-850/95 p-4 transition-all duration-500 ${
                isFocused
                  ? 'z-30 scale-105 ring-4 ring-rose-400 shadow-[0_0_60px_rgba(244,63,94,0.5)]'
                  : focusedUid
                    ? 'scale-95 opacity-35 ring-1 ring-white/10'
                    : isQuickReady
                      ? 'ring-2 ring-emerald-400/75 shadow-[0_0_35px_rgba(52,211,153,0.28)]'
                      : isOut
                        ? 'opacity-45 ring-1 ring-white/5 grayscale'
                        : 'ring-1 ring-white/15'
              } ${phase === 'slide-in' || isQuickDraft ? 'animate-pop-in' : ''}`}
              style={{ animationDelay: phase === 'slide-in' || isQuickDraft ? `${i * 100}ms` : undefined }}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-xl font-black text-white">{p.name}</p>
                {isQuickDraft ? (
                  isQuickReady ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/25 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-emerald-200 ring-1 ring-emerald-400/50 animate-pop-in">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" /> Confirmed on phone
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-zinc-300 ring-1 ring-white/15">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" /> Waiting for phone confirm…
                    </span>
                  )
                ) : isOut ? (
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
              {rolling ? (
                <span className="text-xs font-black uppercase tracking-[0.25em] text-zinc-300/80">
                  Shuffling Decks…
                </span>
              ) : (
                <div
                  className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-black uppercase tracking-wider ring-1 backdrop-blur transition-all ${
                    stepConfirmed
                      ? 'bg-emerald-500/25 text-emerald-200 ring-emerald-400/50 animate-pop-in'
                      : 'bg-black/55 text-zinc-300 ring-white/15'
                  }`}
                >
                  {stepConfirmed ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                  ) : (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />
                  )}
                  {stepConfirmed ? 'Confirmed on phone' : 'Waiting for phone confirm…'}
                </div>
              )}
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
