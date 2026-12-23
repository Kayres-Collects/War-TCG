import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Compass, Loader2, Shuffle, Swords, Trophy } from 'lucide-react';
import { playSfx } from '../lib/sfx';
import { LeaderArt } from '../components/play/fx';
import { leaderGradient } from '../play/fxUtils';
import TvMatchSpotlight from './TvMatchSpotlight';
import TvMatchTimer from './TvMatchTimer';

export default function TvSwissView({ game, st, actions = [], names, index, allDecks, command }) {
  const isPool = game.settings?.decks === 'pool';
  const currentMatches = useMemo(() => st.current?.matches ?? [], [st.current?.matches]);
  const liveMatches = st.live;
  const currentRound = st.current?.n ?? 1;

  // Map matchId -> Set of uids who confirmed on their phone (via lock action with tvReady: true)
  const confirmedByMatch = useMemo(() => {
    const map = new Map();
    for (const a of actions) {
      if (a.type === 'lock' && a.data?.tvReady && a.data?.matchId) {
        if (!map.has(a.data.matchId)) map.set(a.data.matchId, new Set());
        map.get(a.data.matchId).add(a.uid);
      }
    }
    return map;
  }, [actions]);

  // Whether the host has tapped "Start Round" for this Swiss round (via lock action with tvSwissStart: true)
  const hostStartedRound = useMemo(() => {
    return actions.some(
      (a) => a.type === 'lock' && a.data?.tvSwissStart && Number(a.data?.round ?? a.round) === currentRound
    );
  }, [actions, currentRound]);

  // Choreography: 'shuffle' (animated table draw) -> 'ready-wait' (hold until host starts) -> 'zoom' -> 'spotlight' -> 'zoomout' -> next table -> 'live'
  const [phase, setPhase] = useState('shuffle');
  const [queue, setQueue] = useState(() => liveMatches.map((m) => m.id));
  const [activeMatchId, setActiveMatchId] = useState(null);
  const [shuffleTick, setShuffleTick] = useState(0);
  const [lockedTables, setLockedTables] = useState(0);
  const seenRevealedRef = useRef(new Set(liveMatches.map((m) => m.id)));
  const lastCmdTsRef = useRef(0);

  const displayMatches = liveMatches.length > 0 ? liveMatches : currentMatches;

  // Pool of player UIDs in the current round for the table-draw shuffle animation
  const roundUids = useMemo(() => {
    const set = new Set();
    for (const m of displayMatches) {
      if (m.a) set.add(m.a);
      if (m.b) set.add(m.b);
    }
    if (set.size < 2) {
      for (const p of game.roster ?? []) set.add(p.uid);
    }
    return [...set];
  }, [displayMatches, game.roster]);

  const liveIdsKey = liveMatches.map((m) => m.id).join(',');
  useEffect(() => {
    const fresh = liveMatches.filter((m) => !seenRevealedRef.current.has(m.id));
    if (fresh.length === 0) return;
    fresh.forEach((m) => seenRevealedRef.current.add(m.id));
    const t = setTimeout(() => {
      setQueue((prev) => [...prev, ...fresh.map((m) => m.id)]);
    }, 0);
    return () => clearTimeout(t);
  }, [liveIdsKey, liveMatches]);

  // Host remote commands: 'next' advances; 'replay' replays current round shuffle
  useEffect(() => {
    if (!command || command.ts === lastCmdTsRef.current) return;
    lastCmdTsRef.current = command.ts;
    const t = setTimeout(() => {
      if (command.cmd === 'next') {
        if (phase === 'shuffle') {
          setLockedTables(displayMatches.length);
          setPhase('ready-wait');
        } else if (phase === 'ready-wait') {
          if (queue.length > 0) {
            setActiveMatchId(queue[0]);
            setPhase('zoom');
          } else {
            setPhase('live');
          }
        } else if (phase === 'spotlight' || phase === 'zoom') {
          setPhase('zoomout');
        }
      } else if (command.cmd === 'replay') {
        seenRevealedRef.current.clear();
        const ids = liveMatches.map((m) => m.id);
        ids.forEach((id) => seenRevealedRef.current.add(id));
        setActiveMatchId(null);
        setLockedTables(0);
        setQueue(ids);
        setPhase('shuffle');
      }
    }, 0);
    return () => clearTimeout(t);
  }, [command, phase, liveMatches, displayMatches.length, queue]);

  useEffect(() => {
    if (phase === 'shuffle') {
      const tableCount = displayMatches.length;
      if (tableCount === 0) {
        const t = setTimeout(() => setPhase('live'), 0);
        return () => clearTimeout(t);
      }

      playSfx('whoosh');
      const timers = [];
      const iv = setInterval(() => {
        setShuffleTick((n) => n + 1);
        playSfx('tick');
      }, 90);

      // Lock each table sequentially after an initial 950ms full-board scramble
      const baseLockMs = 950;
      const perTableMs = 420;
      for (let i = 0; i < tableCount; i++) {
        timers.push(
          setTimeout(() => {
            setLockedTables(i + 1);
            playSfx('lockIn');
            if (i === tableCount - 1) {
              clearInterval(iv);
            }
          }, baseLockMs + i * perTableMs)
        );
      }

      // After all tables lock in, hold on 'ready-wait' so names stay on screen until the host starts the round
      const doneMs = baseLockMs + (tableCount - 1) * perTableMs + 350;
      timers.push(
        setTimeout(() => {
          setPhase('ready-wait');
        }, doneMs)
      );

      return () => {
        clearInterval(iv);
        timers.forEach(clearTimeout);
      };
    }

    if (phase === 'zoom') {
      const t = setTimeout(() => setPhase('spotlight'), 800);
      return () => clearTimeout(t);
    }

    if (phase === 'zoomout') {
      const t = setTimeout(() => {
        const rest = queue.slice(1);
        setQueue(rest);
        if (rest.length > 0) {
          setActiveMatchId(rest[0]);
          setPhase('zoom');
        } else {
          setActiveMatchId(null);
          setPhase('live');
        }
      }, 700);
      return () => clearTimeout(t);
    }

    if (phase === 'live' && queue.length > 0) {
      const t = setTimeout(() => {
        setActiveMatchId(null);
        setLockedTables(0);
        setPhase('shuffle');
      }, 0);
      return () => clearTimeout(t);
    }
  }, [phase, queue, displayMatches.length]);

  // Advance out of 'ready-wait' once the host starts the round
  useEffect(() => {
    if (phase !== 'ready-wait' || !hostStartedRound) return;
    const t = setTimeout(() => {
      playSfx('whoosh');
      if (queue.length > 0) {
        setActiveMatchId(queue[0]);
        setPhase('zoom');
      } else {
        setPhase('live');
      }
    }, 250);
    return () => clearTimeout(t);
  }, [phase, hostStartedRound, queue]);

  const handleSpotlightDone = useCallback(() => {
    setPhase('zoomout');
  }, []);

  const spotlightMatch = activeMatchId ? st.byId.get(activeMatchId) : null;
  const confirmSet = spotlightMatch ? confirmedByMatch.get(spotlightMatch.id) : null;
  const confirmStatus = spotlightMatch
    ? {
        aReady: Boolean(confirmSet?.has(spotlightMatch.a) || spotlightMatch.result),
        bReady: Boolean(confirmSet?.has(spotlightMatch.b) || spotlightMatch.result)
      }
    : null;

  const isShufflingBoard = phase === 'shuffle' && lockedTables < displayMatches.length;

  return (
    <div className="relative flex h-full w-full gap-6 overflow-hidden px-6 py-5">
      {/* Main Tables Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="mb-4 grid grid-cols-3 items-center gap-3">
          <div className="flex items-center gap-3">
            <Compass className="h-6 w-6 shrink-0 text-sky-400" />
            <h2 className="truncate text-2xl font-black uppercase italic tracking-[0.14em] text-white">
              Swiss · Round {currentRound}
              {st.totalRounds ? ` of ${st.totalRounds}` : ''}
            </h2>
          </div>

          <div className="flex justify-center">
            {phase === 'live' && liveMatches.length > 0 ? (
              <TvMatchTimer
                key={liveIdsKey}
                liveMatches={liveMatches}
                actions={actions}
                minutes={game.settings?.matchMinutes}
                overtime={game.settings?.overtimeMinutes}
              />
            ) : isShufflingBoard ? (
              <span className="inline-flex items-center gap-2 rounded-full bg-sky-500/20 px-4 py-1.5 text-xs font-black uppercase tracking-[0.22em] text-sky-200 ring-2 ring-sky-400/50 animate-pulse">
                <Shuffle className="h-4 w-4 text-sky-300" />
                Shuffling Tables…
              </span>
            ) : phase === 'ready-wait' ? (
              <span className="inline-flex items-center gap-2 rounded-full bg-black/55 px-4 py-1.5 text-xs font-black uppercase tracking-wider text-zinc-200 ring-1 ring-amber-400/45 backdrop-blur">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />
                Tables Locked · Waiting for host to start…
              </span>
            ) : phase === 'shuffle' ? (
              <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/20 px-4 py-1.5 text-xs font-black uppercase tracking-[0.22em] text-emerald-200 ring-2 ring-emerald-400/50 animate-pop-in">
                <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                Tables Locked!
              </span>
            ) : null}
          </div>

          <div className="flex justify-end">
            {st.current?.byes?.length > 0 && (
              <span className="rounded-full bg-amber-400/15 px-3.5 py-1 text-xs font-black uppercase tracking-wider text-amber-300 ring-1 ring-amber-400/35">
                Bye: {st.current.byes.map((u) => names.get(u)).join(', ')}
              </span>
            )}
          </div>
        </div>

        <div
          className={`grid flex-1 content-center gap-4 ${
            displayMatches.length <= 2 ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-2'
          }`}
        >
          {displayMatches.map((m, idx) => {
            const focused = (phase === 'zoom' || phase === 'spotlight') && activeMatchId === m.id;
            const tableShuffling = phase === 'shuffle' && idx >= lockedTables;
            const justLocked = phase === 'shuffle' && idx === lockedTables - 1;
            const deckA = m.decks?.[m.a];
            const deckB = m.decks?.[m.b];
            const cardA = deckA ? index.byId.get(deckA.leader) : null;
            const cardB = deckB ? index.byId.get(deckB.leader) : null;
            const readySet = confirmedByMatch.get(m.id);
            const bothReady = Boolean(readySet?.has(m.a) && readySet?.has(m.b));
            const revealLeaders =
              phase === 'live' ||
              Boolean(m.result) ||
              bothReady ||
              (phase !== 'shuffle' && phase !== 'ready-wait' && !queue.includes(m.id));

            // While this table is still shuffling, cycle through round competitors' names
            const nPool = Math.max(1, roundUids.length);
            const shownAUid = tableShuffling ? roundUids[(shuffleTick + idx * 3) % nPool] : m.a;
            const shownBUid = tableShuffling ? roundUids[(shuffleTick * 2 + idx * 5 + 1) % nPool] : m.b;

            return (
              <div
                key={m.id}
                className={`relative overflow-hidden rounded-3xl bg-ink-850 transition-all duration-500 ${
                  focused
                    ? 'z-30 scale-110 ring-4 ring-amber-400 shadow-[0_0_60px_rgba(251,191,36,0.55)]'
                    : activeMatchId && (phase === 'zoom' || phase === 'spotlight')
                      ? 'scale-95 opacity-30'
                      : tableShuffling
                        ? 'ring-2 ring-sky-400/55 shadow-[0_0_30px_rgba(56,189,248,0.22)]'
                        : justLocked
                          ? 'scale-[1.03] ring-2 ring-amber-400 shadow-[0_0_40px_rgba(251,191,36,0.45)]'
                          : 'ring-1 ring-white/15 shadow-xl'
                }`}
              >
                <div className="flex items-center justify-between border-b border-white/10 bg-black/50 px-4 py-2">
                  <span className="flex items-center gap-1.5 text-sm font-black uppercase tracking-[0.2em] text-sky-300">
                    <Swords className="h-3.5 w-3.5" /> Table {m.table ?? idx + 1}
                  </span>
                  {tableShuffling ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-sky-300 animate-pulse">
                      <Shuffle className="h-3 w-3" /> Drawing…
                    </span>
                  ) : phase === 'shuffle' || phase === 'ready-wait' ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-amber-300">
                      <CheckCircle2 className="h-3 w-3" /> Paired!
                    </span>
                  ) : m.result ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-black uppercase text-emerald-300">
                      <Trophy className="h-3 w-3" /> {names.get(m.winner)} won
                    </span>
                  ) : bothReady ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Playing
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      {m.report ? 'Confirming result…' : 'Up next'}
                    </span>
                  )}
                </div>

                <div className="relative grid grid-cols-2">
                  {[
                    { key: 'a', uid: shownAUid, deck: deckA, card: cardA },
                    { key: 'b', uid: shownBUid, deck: deckB, card: cardB }
                  ].map((side) => (
                    <div
                      key={side.key}
                      className="relative flex flex-col items-center gap-2.5 p-4 text-center transition-all"
                      style={revealLeaders && side.card ? leaderGradient(side.card) : { backgroundColor: '#17171d' }}
                    >
                      <div className="pointer-events-none absolute inset-0 bg-black/45" />
                      <div className="relative z-10 flex flex-col items-center gap-2">
                        {revealLeaders && side.deck ? (
                          <LeaderArt
                            deck={side.deck}
                            index={index}
                            className="w-24 lg:w-28 rounded-xl border-2 border-white/25 shadow-lg"
                          />
                        ) : (
                          <div
                            className={`grid aspect-[63/88] w-24 lg:w-28 place-items-center rounded-xl border-2 border-dashed bg-black/40 text-2xl font-black transition-all ${
                              tableShuffling
                                ? 'border-sky-400/50 text-sky-300/70 animate-pulse'
                                : 'border-white/15 text-zinc-600'
                            }`}
                          >
                            ?
                          </div>
                        )}
                        <p
                          className={`max-w-[12rem] truncate text-lg font-black drop-shadow transition-colors ${
                            tableShuffling
                              ? 'text-sky-200'
                              : justLocked
                                ? 'text-amber-200 animate-pop-in'
                                : 'text-white'
                          }`}
                        >
                          {names.get(side.uid)}
                        </p>
                        {revealLeaders && side.deck && (
                          <p className="max-w-[12rem] truncate rounded-full bg-black/65 px-2.5 py-0.5 text-[11px] font-bold text-zinc-200 ring-1 ring-white/15">
                            {side.deck.name}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                  <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                    <span className="-rotate-12 rounded-xl bg-black/85 px-2.5 py-0.5 text-lg font-black italic text-white ring-1 ring-white/20">
                      <span className="text-blood-500">V</span>S
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Standings Sidebar */}
      <aside className="hidden w-72 shrink-0 flex-col rounded-3xl bg-ink-850/90 p-4 ring-1 ring-white/10 lg:flex">
        <p className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-[0.2em] text-amber-300">
          <Trophy className="h-4 w-4" /> Standings
        </p>
        <ol className="flex-1 space-y-1.5 overflow-y-auto pr-1">
          {st.standings.map((x, i) => (
            <li
              key={x.uid}
              className={`flex items-center justify-between gap-2 rounded-2xl px-3 py-2 text-sm ring-1 ${
                i === 0
                  ? 'bg-amber-400/15 text-amber-200 ring-amber-400/35'
                  : 'bg-ink-900/70 text-white ring-white/5'
              } ${x.dropped ? 'opacity-40 line-through' : ''}`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="w-5 text-xs font-black tabular-nums text-zinc-400">#{i + 1}</span>
                <span className="truncate font-black">{names.get(x.uid)}</span>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-xs font-black tabular-nums">
                  {x.wins}-{x.losses}
                </p>
                {x.opps.length > 0 && (
                  <p className="text-[10px] font-bold text-zinc-400">OMW {Math.round(x.omw * 100)}%</p>
                )}
              </div>
            </li>
          ))}
        </ol>
      </aside>

      {/* Spotlight for focused table — waits for both competitors to confirm on phone! */}
      {phase === 'spotlight' && spotlightMatch && (
        <TvMatchSpotlight
          key={spotlightMatch.id}
          match={spotlightMatch}
          names={names}
          index={index}
          allDecks={allDecks}
          label={`Table ${spotlightMatch.table ?? 1}`}
          subtitle={isPool ? 'Deck Pool Leader Roll · Confirm on Phone' : 'Locked-In Leaders · Confirm on Phone'}
          spin={isPool}
          waitForConfirm
          confirmStatus={confirmStatus}
          onDone={handleSpotlightDone}
        />
      )}
    </div>
  );
}
