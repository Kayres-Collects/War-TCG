import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Swords, Trophy } from 'lucide-react';
import { LeaderArt } from '../components/play/fx';
import { leaderGradient } from '../play/fxUtils';
import TvMatchSpotlight from './TvMatchSpotlight';

function nextPow2(n) {
  let p = 2;
  while (p < n) p *= 2;
  return Math.min(32, p);
}

function roundTitle(rIdx, totalCols) {
  const fromEnd = totalCols - 1 - rIdx;
  if (fromEnd === 0) return 'Finals';
  if (fromEnd === 1) return 'Semifinals';
  if (fromEnd === 2) return 'Quarterfinals';
  return `Round ${rIdx + 1}`;
}

// Build a traditional tournament tree layout (columns left -> right leading to the Finals trophy).
function buildBracketTree(game, st, names) {
  const rosterCount = Math.max(2, (game.roster ?? []).length);
  const bracketSize = nextPow2(rosterCount);
  const totalCols = Math.max(1, Math.round(Math.log2(bracketSize)));

  const winnersRounds = st.rounds.map((r) => ({
    ...r,
    wMatches: r.matches.filter((m) => !m.bracket || m.bracket === 'Winners' || m.bracket === 'Grand Final' || m.bracket === 'Reset')
  }));
  const losersMatches = st.matches.filter((m) => m.bracket === 'Losers');

  const cols = [];
  for (let c = 0; c < totalCols; c++) {
    const slotCount = Math.max(1, bracketSize / Math.pow(2, c + 1));
    const roundData = winnersRounds[c];
    const matches = [];
    for (let s = 0; s < slotCount; s++) {
      const m = roundData?.wMatches?.[s] ?? null;
      matches.push({
        slotKey: `c${c}-s${s}`,
        col: c,
        slot: s,
        match: m,
        aName: m ? names.get(m.a) ?? 'Player' : c === 0 && roundData?.byes?.[s - (roundData?.wMatches?.length || 0)] ? names.get(roundData.byes[s - (roundData?.wMatches?.length || 0)]) : null,
        bName: m ? names.get(m.b) ?? 'Player' : null,
        isBye: !m && c === 0 && Boolean(roundData?.byes?.[s - (roundData?.wMatches?.length || 0)])
      });
    }
    cols.push({
      col: c,
      title: roundData?.label || roundTitle(c, totalCols),
      matches
    });
  }

  return { cols, totalCols, bracketSize, losersMatches };
}

function BracketTreeCanvas({ tree, st, index, zoomTargetId, buildReveal }) {
  const { cols, totalCols, losersMatches } = tree;
  const colW = 280;
  const colGap = 64;
  const cardH = 86;
  const baseRowGap = 24;
  const firstColCount = cols[0]?.matches.length || 1;
  const totalH = Math.max(360, firstColCount * (cardH + baseRowGap) + 40);
  const totalW = totalCols * colW + (totalCols - 1) * colGap + 220;

  // Compute exact (x, y) center of every match node so SVG lines & camera zoom lock cleanly.
  const nodePositions = useMemo(() => {
    const pos = new Map();
    for (let c = 0; c < cols.length; c++) {
      const count = cols[c].matches.length;
      const bandH = totalH / count;
      for (let s = 0; s < count; s++) {
        const x = c * (colW + colGap);
        const y = bandH * s + bandH / 2 - cardH / 2;
        pos.set(cols[c].matches[s].slotKey, { x, y, cx: x + colW / 2, cy: y + cardH / 2, item: cols[c].matches[s] });
      }
    }
    return pos;
  }, [cols, totalH]);

  // Camera transform: zoom into focused match node when zoomTargetId is set
  let zoomStyle = { transform: 'translate3d(0px, 0px, 0px) scale(1)' };
  if (zoomTargetId) {
    for (const p of nodePositions.values()) {
      if (p.item.match?.id === zoomTargetId) {
        const dx = totalW / 2 - p.cx;
        const dy = totalH / 2 - p.cy;
        zoomStyle = {
          transform: `scale(1.85) translate3d(${dx * 0.55}px, ${dy * 0.55}px, 0px)`
        };
        break;
      }
    }
  }

  const championSlotX = totalCols * (colW + colGap) - 8;
  const championSlotY = totalH / 2 - 46;

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden px-6 py-4">
      <div
        className="relative transition-transform duration-700 ease-in-out will-change-transform"
        style={{
          width: totalW,
          height: totalH + 56,
          maxWidth: '100%',
          ...zoomStyle
        }}
      >
        {/* Round Column Headers */}
        <div className="relative h-10 w-full">
          {cols.map((col, c) => (
            <div
              key={col.col}
              className="absolute top-0 flex items-center justify-center text-xs font-black uppercase tracking-[0.22em] text-zinc-400"
              style={{ left: c * (colW + colGap), width: colW }}
            >
              {col.title}
            </div>
          ))}
          <div
            className="absolute top-0 flex items-center justify-center gap-1.5 text-xs font-black uppercase tracking-[0.22em] text-amber-300"
            style={{ left: championSlotX, width: 170 }}
          >
            <Trophy className="h-3.5 w-3.5" /> Champion
          </div>
        </div>

        {/* Bracket Canvas */}
        <div className="relative" style={{ width: totalW, height: totalH }}>
          {/* SVG Connecting Bracket Lines */}
          <svg
            width={totalW}
            height={totalH}
            className="pointer-events-none absolute inset-0 overflow-visible"
          >
            {cols.map((col, c) => {
              if (c >= cols.length - 1) return null;
              return col.matches.map((item, s) => {
                const from = nodePositions.get(item.slotKey);
                const nextSlot = Math.floor(s / 2);
                const to = nodePositions.get(`c${c + 1}-s${nextSlot}`);
                if (!from || !to) return null;
                const x1 = from.x + colW;
                const y1 = from.cy;
                const x2 = to.x;
                const y2 = to.cy;
                const midX = x1 + colGap / 2;
                const done = Boolean(item.match?.winner);
                return (
                  <path
                    key={`line-${item.slotKey}`}
                    d={`M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`}
                    fill="none"
                    stroke={done ? 'rgba(251, 191, 36, 0.75)' : 'rgba(255, 255, 255, 0.16)'}
                    strokeWidth={done ? 3 : 2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="transition-all duration-700"
                  />
                );
              });
            })}

            {/* Final line to Champion trophy */}
            {(() => {
              const lastCol = cols[cols.length - 1];
              const finalNode = lastCol ? nodePositions.get(lastCol.matches[0]?.slotKey) : null;
              if (!finalNode) return null;
              const x1 = finalNode.x + colW;
              const y1 = finalNode.cy;
              const x2 = championSlotX;
              return (
                <path
                  d={`M ${x1} ${y1} H ${x2}`}
                  fill="none"
                  stroke={st.champion ? 'rgba(251, 191, 36, 0.95)' : 'rgba(251, 191, 36, 0.35)'}
                  strokeWidth={3}
                  strokeDasharray={st.champion ? undefined : '6 6'}
                />
              );
            })()}
          </svg>

          {/* Match Cards */}
          {cols.map((col, c) =>
            col.matches.map((item, s) => {
              const p = nodePositions.get(item.slotKey);
              if (!p) return null;
              const m = item.match;
              const isFocused = Boolean(zoomTargetId && m?.id === zoomTargetId);
              const isLive = m && m.dealt !== null && !m.result;
              const winner = m?.winner;

              return (
                <div
                  key={item.slotKey}
                  className={`absolute flex flex-col justify-between overflow-hidden rounded-2xl bg-ink-850/95 p-2 transition-all duration-500 ${
                    isFocused
                      ? 'z-20 scale-105 ring-2 ring-amber-400 shadow-[0_0_40px_rgba(251,191,36,0.55)]'
                      : isLive
                        ? 'ring-2 ring-blood-500/75 shadow-[0_0_24px_rgba(239,68,68,0.28)]'
                        : 'ring-1 ring-white/12'
                  } ${buildReveal ? 'animate-pop-in' : ''}`}
                  style={{
                    left: p.x,
                    top: p.y,
                    width: colW,
                    height: cardH,
                    animationDelay: buildReveal ? `${c * 140 + s * 75}ms` : undefined
                  }}
                >
                  {m ? (
                    <>
                      {[
                        { uid: m.a, name: item.aName, deck: m.decks?.[m.a] },
                        { uid: m.b, name: item.bName, deck: m.decks?.[m.b] }
                      ].map((row, idx) => {
                        const won = winner === row.uid;
                        const lost = Boolean(winner && winner !== row.uid);
                        return (
                          <div
                            key={row.uid}
                            className={`flex items-center gap-2 rounded-xl px-2 py-1 ${
                              idx === 0 ? 'border-b border-white/[0.06]' : ''
                            } ${won ? 'bg-amber-400/15 text-amber-200' : lost ? 'opacity-45' : 'text-white'}`}
                          >
                            {row.deck ? (
                              <LeaderArt deck={row.deck} index={index} className="w-6 shrink-0 rounded" />
                            ) : (
                              <span className="grid h-6 w-6 shrink-0 place-items-center rounded bg-white/5 text-[10px] font-black text-zinc-500">
                                {idx === 0 ? 'A' : 'B'}
                              </span>
                            )}
                            <span className="min-w-0 flex-1 truncate text-xs font-black">{row.name}</span>
                            {won && <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-300" />}
                            {!winner && m.table && idx === 0 && (
                              <span className="rounded bg-blood-500/20 px-1.5 py-0.5 text-[9px] font-black uppercase text-blood-300">
                                T{m.table}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </>
                  ) : item.isBye ? (
                    <div className="flex h-full items-center justify-between px-3 text-xs font-black text-zinc-300">
                      <span className="truncate">{item.aName}</span>
                      <span className="rounded-md bg-white/5 px-2 py-0.5 text-[10px] uppercase tracking-wider text-zinc-500">
                        BYE
                      </span>
                    </div>
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs font-bold uppercase tracking-widest text-zinc-600">
                      TBD
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* Championship Trophy Node */}
          <div
            className="absolute flex flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500/20 via-ink-850 to-ink-900 p-3 text-center ring-2 ring-amber-400/50 shadow-[0_0_35px_rgba(251,191,36,0.2)]"
            style={{ left: championSlotX, top: championSlotY, width: 170, height: 92 }}
          >
            <Trophy className="h-7 w-7 text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.7)]" />
            <p className="mt-1 w-full truncate text-xs font-black uppercase tracking-wider text-amber-200">
              {st.champion ? st.rosterMap?.get(st.champion) || 'Champion' : 'Champion'}
            </p>
          </div>
        </div>
      </div>

      {/* Double Elim Losers Bracket Strip (when active) */}
      {losersMatches.length > 0 && (
        <div className="mt-3 flex max-w-full items-center gap-2 overflow-x-auto rounded-2xl bg-ink-850/80 px-4 py-2 ring-1 ring-white/10">
          <span className="shrink-0 text-[10px] font-black uppercase tracking-[0.2em] text-blood-400">
            Losers Bracket
          </span>
          {losersMatches.map((m) => (
            <div
              key={m.id}
              className="flex shrink-0 items-center gap-1.5 rounded-xl bg-ink-900 px-3 py-1 text-xs font-bold ring-1 ring-white/10"
            >
              <span className={m.winner === m.a ? 'text-amber-300' : m.winner ? 'text-zinc-500' : 'text-white'}>
                {st.rosterMap?.get(m.a)}
              </span>
              <span className="text-[10px] text-zinc-500">vs</span>
              <span className={m.winner === m.b ? 'text-amber-300' : m.winner ? 'text-zinc-500' : 'text-white'}>
                {st.rosterMap?.get(m.b)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ActiveTablesGrid({ liveMatches, names, index, title }) {
  const cols =
    liveMatches.length <= 1
      ? 'grid-cols-1 max-w-4xl'
      : liveMatches.length === 2
        ? 'grid-cols-1 lg:grid-cols-2 max-w-6xl'
        : liveMatches.length <= 4
          ? 'grid-cols-2 max-w-7xl'
          : 'grid-cols-2 xl:grid-cols-3 max-w-[96rem]';

  return (
    <div className="flex h-full w-full flex-col items-center justify-center px-6 py-4">
      <div className="mb-5 flex items-center gap-3">
        <Swords className="h-6 w-6 text-blood-400" />
        <h2 className="text-2xl font-black uppercase italic tracking-[0.15em] text-white">
          {title || 'Live Tables'}
        </h2>
        <span className="rounded-full bg-blood-500/20 px-3 py-0.5 text-xs font-black uppercase tracking-wider text-blood-300 ring-1 ring-blood-500/40">
          {liveMatches.length} {liveMatches.length === 1 ? 'Match' : 'Matches'} Live
        </span>
      </div>

      <div className={`grid w-full gap-5 ${cols}`}>
        {liveMatches.map((m) => {
          const deckA = m.decks?.[m.a];
          const deckB = m.decks?.[m.b];
          const cardA = deckA ? index.byId.get(deckA.leader) : null;
          const cardB = deckB ? index.byId.get(deckB.leader) : null;
          return (
            <div
              key={m.id}
              className="relative overflow-hidden rounded-3xl bg-ink-850 ring-1 ring-white/15 shadow-2xl animate-pop-in"
            >
              <div className="flex items-center justify-between border-b border-white/10 bg-black/45 px-5 py-2.5">
                <span className="text-sm font-black uppercase tracking-[0.2em] text-amber-300">
                  {m.table ? `Table ${m.table}` : m.bracket || 'Match'}
                </span>
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                  {m.report ? 'Result reported · confirming…' : `Round ${m.round}`}
                </span>
              </div>

              <div className="relative grid grid-cols-2">
                {/* Side A */}
                <div
                  className="relative flex flex-col items-center gap-3 p-5 text-center"
                  style={leaderGradient(cardA)}
                >
                  <div className="pointer-events-none absolute inset-0 bg-black/45" />
                  <div className="relative z-10 flex flex-col items-center gap-2.5">
                    <LeaderArt
                      deck={deckA}
                      index={index}
                      className="w-28 sm:w-32 lg:w-36 rounded-2xl border-2 border-white/30 shadow-xl"
                    />
                    <p className="max-w-[14rem] truncate text-xl font-black text-white drop-shadow">
                      {names.get(m.a)}
                    </p>
                    <p className="max-w-[14rem] truncate rounded-full bg-black/65 px-3 py-0.5 text-xs font-bold text-zinc-200 ring-1 ring-white/15">
                      {deckA?.name ?? 'Deck'}
                    </p>
                  </div>
                </div>

                {/* Side B */}
                <div
                  className="relative flex flex-col items-center gap-3 p-5 text-center"
                  style={leaderGradient(cardB)}
                >
                  <div className="pointer-events-none absolute inset-0 bg-black/45" />
                  <div className="relative z-10 flex flex-col items-center gap-2.5">
                    <LeaderArt
                      deck={deckB}
                      index={index}
                      className="w-28 sm:w-32 lg:w-36 rounded-2xl border-2 border-white/30 shadow-xl"
                    />
                    <p className="max-w-[14rem] truncate text-xl font-black text-white drop-shadow">
                      {names.get(m.b)}
                    </p>
                    <p className="max-w-[14rem] truncate rounded-full bg-black/65 px-3 py-0.5 text-xs font-bold text-zinc-200 ring-1 ring-white/15">
                      {deckB?.name ?? 'Deck'}
                    </p>
                  </div>
                </div>

                {/* Center VS badge */}
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                  <span className="-rotate-12 rounded-2xl bg-black/85 px-3 py-1 text-2xl font-black italic text-white ring-2 ring-white/25 shadow-xl">
                    <span className="text-blood-500">V</span>S
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function TvBracketView({ game, st, names, index, allDecks, command }) {
  const isPool = game.settings?.decks === 'pool';
  const stWithNames = useMemo(() => ({ ...st, rosterMap: names }), [st, names]);
  const tree = useMemo(() => buildBracketTree(game, st, names), [game, st, names]);

  // Choreography state:
  // 'build' -> 'zoom' -> 'spotlight' -> 'zoomout' -> (next match or 'tables' / 'bracket')
  const [phase, setPhase] = useState('build');
  const [queue, setQueue] = useState([]);
  const [activeMatchId, setActiveMatchId] = useState(null);
  const [showBracketView, setShowBracketView] = useState(false);
  const seenRevealedRef = useRef(new Set());
  const lastCmdTsRef = useRef(0);

  // Enqueue any newly dealt live matches for the zoom-in reveal sequence
  const liveIdsKey = st.live.map((m) => m.id).join(',');
  useEffect(() => {
    const fresh = st.live.filter((m) => !seenRevealedRef.current.has(m.id));
    if (fresh.length === 0) return;
    fresh.forEach((m) => seenRevealedRef.current.add(m.id));
    setQueue((prev) => [...prev, ...fresh.map((m) => m.id)]);
  }, [liveIdsKey, st.live]);

  // Host remote commands: 'next' (skip current step) / 'replay' (re-run bracket intro)
  useEffect(() => {
    if (!command || command.ts === lastCmdTsRef.current) return;
    lastCmdTsRef.current = command.ts;
    const t = setTimeout(() => {
      if (command.cmd === 'next') {
        if (phase === 'spotlight' || phase === 'zoom') {
          setPhase('zoomout');
        } else {
          setShowBracketView((v) => !v);
        }
      } else if (command.cmd === 'replay') {
        seenRevealedRef.current.clear();
        const ids = st.live.map((m) => m.id);
        ids.forEach((id) => seenRevealedRef.current.add(id));
        setActiveMatchId(null);
        setQueue(ids);
        setPhase('build');
      }
    }, 0);
    return () => clearTimeout(t);
  }, [command, phase, st.live]);

  // Choreography state machine
  useEffect(() => {
    if (phase === 'build') {
      const t = setTimeout(() => {
        if (queue.length > 0) {
          setActiveMatchId(queue[0]);
          setPhase('zoom');
        } else {
          setPhase('tables');
        }
      }, 1500);
      return () => clearTimeout(t);
    }

    if (phase === 'zoom') {
      const t = setTimeout(() => setPhase('spotlight'), 850);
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
          setPhase('tables');
        }
      }, 750);
      return () => clearTimeout(t);
    }

    if (phase === 'tables' && queue.length > 0) {
      const t = setTimeout(() => {
        setActiveMatchId(queue[0]);
        setPhase('zoom');
      }, 0);
      return () => clearTimeout(t);
    }
  }, [phase, queue]);

  const handleSpotlightDone = useCallback(() => {
    setPhase('zoomout');
  }, []);

  const spotlightMatch = activeMatchId ? st.byId.get(activeMatchId) : null;
  const showingTables = phase === 'tables' && st.live.length > 0 && !showBracketView;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden">
      {/* Subtle view toggle pill when settled */}
      {phase === 'tables' && st.live.length > 0 && (
        <div className="absolute right-6 top-4 z-30 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowBracketView((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full bg-ink-850/90 px-4 py-1.5 text-xs font-black uppercase tracking-wider text-zinc-200 ring-1 ring-white/15 backdrop-blur hover:bg-ink-800"
          >
            {showBracketView ? <Swords className="h-3.5 w-3.5 text-blood-400" /> : <Crown className="h-3.5 w-3.5 text-amber-300" />}
            {showBracketView ? 'Show Live Tables' : 'Show Bracket Tree'}
          </button>
        </div>
      )}

      {showingTables ? (
        <ActiveTablesGrid
          liveMatches={st.live}
          names={names}
          index={index}
          title={st.current?.label || `Round ${st.current?.n ?? 1} · Active Tables`}
        />
      ) : (
        <BracketTreeCanvas
          tree={tree}
          st={stWithNames}
          index={index}
          zoomTargetId={phase === 'zoom' || phase === 'spotlight' ? activeMatchId : null}
          buildReveal={phase === 'build'}
        />
      )}

      {phase === 'spotlight' && spotlightMatch && (
        <TvMatchSpotlight
          key={spotlightMatch.id}
          match={spotlightMatch}
          names={names}
          index={index}
          allDecks={allDecks}
          label={spotlightMatch.table ? `Table ${spotlightMatch.table}` : spotlightMatch.bracket || `Round ${spotlightMatch.round}`}
          subtitle={isPool ? 'Deck Pool Leader Roll' : 'Locked-In Leaders'}
          spin={isPool}
          autoAdvanceMs={3000}
          onDone={handleSpotlightDone}
        />
      )}
    </div>
  );
}
