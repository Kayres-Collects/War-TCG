import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Flame, Swords, Trophy } from 'lucide-react';
import { LeaderArt } from '../components/play/fx';
import { leaderGradient } from '../play/fxUtils';
import TvMatchSpotlight from './TvMatchSpotlight';

function nextPow2(n) {
  let p = 2;
  while (p < n) p *= 2;
  return Math.min(32, p);
}

function roundTitle(rIdx, totalCols, prefix = '') {
  const fromEnd = totalCols - 1 - rIdx;
  if (prefix === 'Losers') {
    if (fromEnd === 0) return 'Losers Final';
    return `Losers R${rIdx + 1}`;
  }
  if (fromEnd === 0) return prefix ? `${prefix} Final` : 'Finals';
  if (fromEnd === 1) return prefix ? `${prefix} Semis` : 'Semifinals';
  if (fromEnd === 2) return 'Quarterfinals';
  return `Round ${rIdx + 1}`;
}

// Build Single-Elim or Double-Elim (Winners + Losers + Grand Finals) SVG bracket trees.
function buildBracketTrees(game, st, names) {
  const isDouble = Boolean(game.settings?.doubleElim);
  const rosterCount = Math.max(2, (game.roster ?? []).length);
  const bracketSize = nextPow2(rosterCount);
  const totalWinnersCols = Math.max(1, Math.round(Math.log2(bracketSize)));

  // Group real matches by bracket type per round
  const winnersRounds = [];
  const losersRounds = [];
  let grandFinalMatch = null;

  for (const r of st.rounds) {
    const w = [];
    const l = [];
    for (const m of r.matches) {
      if (m.bracket === 'Losers') l.push(m);
      else if (m.bracket === 'Grand Finals' || m.bracket === 'Grand Final' || m.bracket === 'Reset') {
        grandFinalMatch = m;
      } else if (m.bracket === 'Crossover') {
        l.push(m);
      } else {
        w.push(m);
      }
    }
    if (w.length > 0 || (r.n === 1 && !isDouble)) {
      winnersRounds.push({ label: r.label, byes: r.byes ?? [], matches: w });
    }
    if (l.length > 0) {
      losersRounds.push({ label: r.label, matches: l });
    }
  }

  // Winners columns
  const winnersCols = [];
  for (let c = 0; c < totalWinnersCols; c++) {
    const slotCount = Math.max(1, bracketSize / Math.pow(2, c + 1));
    const roundData = winnersRounds[c];
    const matches = [];
    for (let s = 0; s < slotCount; s++) {
      const m = roundData?.matches?.[s] ?? null;
      const byeUid = !m && c === 0 ? roundData?.byes?.[s - (roundData?.matches?.length || 0)] : null;
      matches.push({
        slotKey: `w-c${c}-s${s}`,
        col: c,
        slot: s,
        match: m,
        aName: m ? names.get(m.a) ?? 'Player' : byeUid ? names.get(byeUid) : null,
        bName: m ? names.get(m.b) ?? 'Player' : null,
        isBye: !m && Boolean(byeUid)
      });
    }
    winnersCols.push({
      col: c,
      title: roundData?.label && !isDouble ? roundData.label : roundTitle(c, totalWinnersCols, isDouble ? 'Winners' : ''),
      matches
    });
  }

  // Losers columns (only in Double Elim):
  // Standard double elim has roughly (totalWinnersCols * 2 - 2) or at least 2 columns leading up to Losers Final -> Grand Finals
  const losersCols = [];
  if (isDouble) {
    const baseLoserSlots = Math.max(1, bracketSize / 4);
    const totalLosersCols = Math.max(2, losersRounds.length, totalWinnersCols);
    for (let c = 0; c < totalLosersCols; c++) {
      const roundData = losersRounds[c];
      const expectedSlots = Math.max(1, Math.ceil(baseLoserSlots / Math.pow(2, Math.floor(c / 1.25))));
      const slotCount = Math.max(expectedSlots, roundData?.matches?.length ?? 0);
      const matches = [];
      for (let s = 0; s < slotCount; s++) {
        const m = roundData?.matches?.[s] ?? null;
        matches.push({
          slotKey: `l-c${c}-s${s}`,
          col: c,
          slot: s,
          match: m,
          aName: m ? names.get(m.a) ?? 'Player' : null,
          bName: m ? names.get(m.b) ?? 'Player' : null,
          isBye: false
        });
      }
      losersCols.push({
        col: c,
        title: roundTitle(c, totalLosersCols, 'Losers'),
        matches
      });
    }
  }

  return { isDouble, winnersCols, losersCols, grandFinalMatch, bracketSize };
}

function MatchNodeCard({ item, pos, colW, cardH, index, isFocused, buildReveal, delayMs, accent = 'winners', hideLeaders = false }) {
  const m = item.match;
  const isLive = m && m.dealt !== null && !m.result;
  const winner = m?.winner;
  const isLosers = accent === 'losers';
  const isGrand = accent === 'grand';

  return (
    <div
      className={`absolute flex flex-col justify-between overflow-hidden rounded-2xl bg-ink-850/95 p-1.5 transition-all duration-500 ${
        isFocused
          ? 'z-30 scale-110 ring-4 ring-amber-400 shadow-[0_0_50px_rgba(251,191,36,0.65)]'
          : isLive
            ? isLosers
              ? 'ring-2 ring-rose-500/80 shadow-[0_0_24px_rgba(244,63,94,0.3)]'
              : 'ring-2 ring-blood-500/80 shadow-[0_0_24px_rgba(239,68,68,0.28)]'
            : isGrand
              ? 'ring-2 ring-amber-400/55 shadow-[0_0_30px_rgba(251,191,36,0.2)]'
              : isLosers
                ? 'ring-1 ring-rose-400/25'
                : 'ring-1 ring-white/12'
      } ${buildReveal ? 'animate-pop-in' : ''}`}
      style={{
        left: pos.x,
        top: pos.y,
        width: colW,
        height: cardH,
        animationDelay: buildReveal ? `${delayMs}ms` : undefined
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
                className={`flex items-center gap-2 rounded-xl px-2 py-0.5 ${
                  idx === 0 ? 'border-b border-white/[0.06]' : ''
                } ${won ? 'bg-amber-400/15 text-amber-200' : lost ? 'opacity-40' : 'text-white'}`}
              >
                {row.deck && !hideLeaders ? (
                  <LeaderArt deck={row.deck} index={index} className="w-5 shrink-0 rounded" />
                ) : (
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded bg-white/5 text-[9px] font-black text-zinc-500">
                    {hideLeaders ? '?' : idx === 0 ? 'A' : 'B'}
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate text-xs font-black">{row.name}</span>
                {won && <Trophy className="h-3 w-3 shrink-0 text-amber-300" />}
                {!winner && m.table && idx === 0 && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] font-black uppercase ${
                      isLosers ? 'bg-rose-500/25 text-rose-200' : 'bg-blood-500/20 text-blood-300'
                    }`}
                  >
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
          <span className="rounded-md bg-white/5 px-2 py-0.5 text-[9px] uppercase tracking-wider text-zinc-500">
            BYE
          </span>
        </div>
      ) : (
        <div className="flex h-full items-center justify-center text-[11px] font-bold uppercase tracking-widest text-zinc-600">
          {isGrand ? 'Grand Finals' : isLosers ? 'Drops from Winners' : 'TBD'}
        </div>
      )}
    </div>
  );
}

function BracketTreeCanvas({ trees, st, names, index, zoomTargetId, buildReveal, hideLeaderIds }) {
  const { isDouble, winnersCols, losersCols, grandFinalMatch } = trees;
  const containerRef = useRef(null);
  const [fitScale, setFitScale] = useState(1);

  const colW = isDouble ? 236 : 272;
  const colGap = isDouble ? 50 : 62;
  const cardH = isDouble ? 68 : 84;
  const rowGap = isDouble ? 14 : 22;

  const wFirstCount = winnersCols[0]?.matches.length || 1;
  const wBandH = Math.max(isDouble ? 240 : 340, wFirstCount * (cardH + rowGap) + 20);
  const sectionGap = isDouble ? 56 : 0;

  const lMaxCount = isDouble ? Math.max(1, ...losersCols.map((c) => c.matches.length)) : 0;
  const lBandH = isDouble ? Math.max(160, lMaxCount * (cardH + rowGap) + 20) : 0;

  const mainCols = Math.max(winnersCols.length, losersCols.length);
  const grandColX = mainCols * (colW + colGap);
  const champX = isDouble ? grandColX + colW + colGap : mainCols * (colW + colGap);
  const champW = 160;
  const totalW = champX + champW + 16;
  const headerH = 34;
  const totalH = headerH + wBandH + (isDouble ? sectionGap + headerH + lBandH : 0) + 16;

  // Auto-fit entire SVG bracket cleanly inside TV viewport
  useEffect(() => {
    const updateScale = () => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const s = Math.min(1, (rect.width - 32) / totalW, (rect.height - 24) / totalH);
      setFitScale(Math.max(0.45, s));
    };
    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [totalW, totalH]);

  // Compute exact node coordinates for Winners, Losers, and Grand Finals
  const layout = useMemo(() => {
    const pos = new Map();
    const wTop = headerH;
    for (let c = 0; c < winnersCols.length; c++) {
      const count = winnersCols[c].matches.length;
      const step = wBandH / count;
      for (let s = 0; s < count; s++) {
        const x = c * (colW + colGap);
        const y = wTop + step * s + step / 2 - cardH / 2;
        pos.set(winnersCols[c].matches[s].slotKey, { x, y, cx: x + colW / 2, cy: y + cardH / 2, item: winnersCols[c].matches[s] });
      }
    }

    const lTop = headerH + wBandH + sectionGap + headerH;
    for (let c = 0; c < losersCols.length; c++) {
      const count = losersCols[c].matches.length;
      const step = lBandH / count;
      for (let s = 0; s < count; s++) {
        const x = c * (colW + colGap);
        const y = lTop + step * s + step / 2 - cardH / 2;
        pos.set(losersCols[c].matches[s].slotKey, { x, y, cx: x + colW / 2, cy: y + cardH / 2, item: losersCols[c].matches[s] });
      }
    }

    let grandPos = null;
    if (isDouble) {
      const gy = (wTop + wBandH / 2 + lTop + lBandH / 2) / 2 - cardH / 2;
      const grandItem = {
        slotKey: 'grand-final',
        match: grandFinalMatch,
        aName: grandFinalMatch ? names.get(grandFinalMatch.a) ?? 'Winners Champ' : null,
        bName: grandFinalMatch ? names.get(grandFinalMatch.b) ?? 'Losers Champ' : null,
        isBye: false
      };
      grandPos = { x: grandColX, y: gy, cx: grandColX + colW / 2, cy: gy + cardH / 2, item: grandItem };
      pos.set('grand-final', grandPos);
    }

    const champY = isDouble && grandPos ? grandPos.cy - 44 : wTop + wBandH / 2 - 44;
    return { pos, wTop, lTop, grandPos, champY };
  }, [winnersCols, losersCols, isDouble, grandFinalMatch, names, headerH, wBandH, lBandH, sectionGap, colW, colGap, cardH, grandColX]);

  // Camera zoom transform: base fitScale normally, or smooth zoom straight into focused match node!
  let cameraTransform = `scale(${fitScale})`;
  if (zoomTargetId) {
    for (const p of layout.pos.values()) {
      if (p.item.match?.id === zoomTargetId) {
        const zoomScale = Math.min(2.1, fitScale * 1.95);
        const dx = totalW / 2 - p.cx;
        const dy = totalH / 2 - p.cy;
        cameraTransform = `scale(${zoomScale}) translate3d(${dx * 0.65}px, ${dy * 0.65}px, 0px)`;
        break;
      }
    }
  }

  return (
    <div
      ref={containerRef}
      className="relative flex h-full w-full items-center justify-center overflow-hidden"
    >
      <div
        className="relative origin-center transition-transform duration-700 ease-in-out will-change-transform"
        style={{ width: totalW, height: totalH, transform: cameraTransform }}
      >
        {/* Winners Bracket Label & Column Headers */}
        {isDouble && (
          <div
            className="absolute left-0 flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.22em] text-amber-300"
            style={{ top: 0 }}
          >
            <Crown className="h-3.5 w-3.5" /> Winners Bracket
          </div>
        )}
        {winnersCols.map((col, c) => (
          <div
            key={`wh-${col.col}`}
            className="absolute flex items-center justify-center text-[11px] font-black uppercase tracking-[0.2em] text-zinc-400"
            style={{ left: c * (colW + colGap), top: isDouble ? 16 : 6, width: colW }}
          >
            {col.title}
          </div>
        ))}

        {/* Losers Bracket Label & Column Headers */}
        {isDouble && (
          <>
            <div
              className="absolute left-0 flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.22em] text-rose-400"
              style={{ top: layout.lTop - headerH + 2 }}
            >
              <Flame className="h-3.5 w-3.5" /> Losers Bracket · Crawl Back to Grand Finals
            </div>
            {losersCols.map((col, c) => (
              <div
                key={`lh-${col.col}`}
                className="absolute flex items-center justify-center text-[11px] font-black uppercase tracking-[0.2em] text-rose-300/80"
                style={{ left: c * (colW + colGap), top: layout.lTop - 18, width: colW }}
              >
                {col.title}
              </div>
            ))}
            <div
              className="absolute flex items-center justify-center text-[11px] font-black uppercase tracking-[0.2em] text-amber-300"
              style={{ left: grandColX, top: (layout.grandPos?.y ?? 0) - 22, width: colW }}
            >
              Grand Finals
            </div>
          </>
        )}

        {/* SVG Connecting Bracket Lines for Winners + Losers + Crawl-Out to Grand Finals */}
        <svg width={totalW} height={totalH} className="pointer-events-none absolute inset-0 overflow-visible">
          {/* Winners Bracket Lines */}
          {winnersCols.map((col, c) => {
            if (c >= winnersCols.length - 1) return null;
            return col.matches.map((item, s) => {
              const from = layout.pos.get(item.slotKey);
              const nextSlot = Math.floor(s / 2);
              const to = layout.pos.get(`w-c${c + 1}-s${nextSlot}`);
              if (!from || !to) return null;
              const x1 = from.x + colW;
              const y1 = from.cy;
              const x2 = to.x;
              const y2 = to.cy;
              const midX = x1 + colGap / 2;
              const done = Boolean(item.match?.winner);
              return (
                <path
                  key={`wl-${item.slotKey}`}
                  d={`M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`}
                  fill="none"
                  stroke={done ? 'rgba(251, 191, 36, 0.8)' : 'rgba(255, 255, 255, 0.18)'}
                  strokeWidth={done ? 3 : 2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            });
          })}

          {/* Losers Bracket Lines */}
          {isDouble &&
            losersCols.map((col, c) => {
              if (c >= losersCols.length - 1) return null;
              const nextColLen = losersCols[c + 1].matches.length;
              return col.matches.map((item, s) => {
                const from = layout.pos.get(item.slotKey);
                const nextSlot = Math.min(nextColLen - 1, Math.floor((s * nextColLen) / col.matches.length));
                const to = layout.pos.get(`l-c${c + 1}-s${nextSlot}`);
                if (!from || !to) return null;
                const x1 = from.x + colW;
                const y1 = from.cy;
                const x2 = to.x;
                const y2 = to.cy;
                const midX = x1 + colGap / 2;
                const done = Boolean(item.match?.winner);
                return (
                  <path
                    key={`ll-${item.slotKey}`}
                    d={`M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`}
                    fill="none"
                    stroke={done ? 'rgba(244, 63, 94, 0.85)' : 'rgba(244, 63, 94, 0.28)'}
                    strokeWidth={done ? 3 : 2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                );
              });
            })}

          {/* Final Connectors -> Grand Finals -> Champion */}
          {isDouble && layout.grandPos ? (
            <>
              {(() => {
                const wFinal = layout.pos.get(winnersCols[winnersCols.length - 1]?.matches[0]?.slotKey);
                const lFinal = layout.pos.get(losersCols[losersCols.length - 1]?.matches[0]?.slotKey);
                const gf = layout.grandPos;
                const midX = gf.x - colGap / 2;
                return (
                  <>
                    {wFinal && (
                      <path
                        d={`M ${wFinal.x + colW} ${wFinal.cy} H ${midX} V ${gf.cy - 12} H ${gf.x}`}
                        fill="none"
                        stroke="rgba(251, 191, 36, 0.75)"
                        strokeWidth={3}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                    {lFinal && (
                      <path
                        d={`M ${lFinal.x + colW} ${lFinal.cy} H ${midX} V ${gf.cy + 12} H ${gf.x}`}
                        fill="none"
                        stroke="rgba(244, 63, 94, 0.85)"
                        strokeWidth={3}
                        strokeDasharray={lFinal.item.match?.winner ? undefined : '6 5'}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                    <path
                      d={`M ${gf.x + colW} ${gf.cy} H ${champX}`}
                      fill="none"
                      stroke={st.champion ? 'rgba(251, 191, 36, 0.95)' : 'rgba(251, 191, 36, 0.4)'}
                      strokeWidth={3}
                      strokeDasharray={st.champion ? undefined : '6 6'}
                    />
                  </>
                );
              })()}
            </>
          ) : (
            (() => {
              const lastCol = winnersCols[winnersCols.length - 1];
              const finalNode = lastCol ? layout.pos.get(lastCol.matches[0]?.slotKey) : null;
              if (!finalNode) return null;
              return (
                <path
                  d={`M ${finalNode.x + colW} ${finalNode.cy} H ${champX}`}
                  fill="none"
                  stroke={st.champion ? 'rgba(251, 191, 36, 0.95)' : 'rgba(251, 191, 36, 0.4)'}
                  strokeWidth={3}
                  strokeDasharray={st.champion ? undefined : '6 6'}
                />
              );
            })()
          )}
        </svg>

        {/* Winners Match Nodes */}
        {winnersCols.map((col, c) =>
          col.matches.map((item, s) => {
            const p = layout.pos.get(item.slotKey);
            if (!p) return null;
            return (
              <MatchNodeCard
                key={item.slotKey}
                item={item}
                pos={p}
                colW={colW}
                cardH={cardH}
                index={index}
                isFocused={Boolean(zoomTargetId && item.match?.id === zoomTargetId)}
                buildReveal={buildReveal}
                delayMs={c * 130 + s * 65}
                accent="winners"
                hideLeaders={Boolean(hideLeaderIds && item.match && hideLeaderIds.has(item.match.id))}
              />
            );
          })
        )}

        {/* Losers Match Nodes */}
        {isDouble &&
          losersCols.map((col, c) =>
            col.matches.map((item, s) => {
              const p = layout.pos.get(item.slotKey);
              if (!p) return null;
              return (
                <MatchNodeCard
                  key={item.slotKey}
                  item={item}
                  pos={p}
                  colW={colW}
                  cardH={cardH}
                  index={index}
                  isFocused={Boolean(zoomTargetId && item.match?.id === zoomTargetId)}
                  buildReveal={buildReveal}
                  delayMs={240 + c * 130 + s * 65}
                  accent="losers"
                  hideLeaders={Boolean(hideLeaderIds && item.match && hideLeaderIds.has(item.match.id))}
                />
              );
            })
          )}

        {/* Grand Finals Node (Double Elim) */}
        {isDouble && layout.grandPos && (
          <MatchNodeCard
            item={layout.grandPos.item}
            pos={layout.grandPos}
            colW={colW}
            cardH={cardH}
            index={index}
            isFocused={Boolean(zoomTargetId && layout.grandPos.item.match?.id === zoomTargetId)}
            buildReveal={buildReveal}
            delayMs={500}
            accent="grand"
            hideLeaders={Boolean(hideLeaderIds && layout.grandPos.item.match && hideLeaderIds.has(layout.grandPos.item.match.id))}
          />
        )}

        {/* Championship Trophy Node */}
        <div
          className="absolute flex flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500/25 via-ink-850 to-ink-900 p-3 text-center ring-2 ring-amber-400/55 shadow-[0_0_35px_rgba(251,191,36,0.25)]"
          style={{ left: champX, top: layout.champY, width: champW, height: 88 }}
        >
          <Trophy className="h-7 w-7 text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.75)]" />
          <p className="mt-1 w-full truncate text-xs font-black uppercase tracking-wider text-amber-200">
            {st.champion ? names.get(st.champion) || 'Champion' : 'Champion'}
          </p>
        </div>
      </div>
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
          const isLosers = m.bracket === 'Losers';
          return (
            <div
              key={m.id}
              className={`relative overflow-hidden rounded-3xl bg-ink-850 shadow-2xl animate-pop-in ${
                isLosers ? 'ring-2 ring-rose-500/45' : 'ring-1 ring-white/15'
              }`}
            >
              <div className="flex items-center justify-between border-b border-white/10 bg-black/45 px-5 py-2.5">
                <span className={`text-sm font-black uppercase tracking-[0.2em] ${isLosers ? 'text-rose-300' : 'text-amber-300'}`}>
                  {m.table ? `Table ${m.table}` : 'Match'}
                  {m.bracket ? ` · ${m.bracket}` : ''}
                </span>
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                  {m.report ? 'Result reported · confirming…' : `Round ${m.round}`}
                </span>
              </div>

              <div className="relative grid grid-cols-2">
                {[
                  { uid: m.a, deck: deckA, card: cardA },
                  { uid: m.b, deck: deckB, card: cardB }
                ].map((side) => (
                  <div
                    key={side.uid}
                    className="relative flex flex-col items-center gap-3 p-5 text-center"
                    style={leaderGradient(side.card)}
                  >
                    <div className="pointer-events-none absolute inset-0 bg-black/45" />
                    <div className="relative z-10 flex flex-col items-center gap-2.5">
                      <LeaderArt
                        deck={side.deck}
                        index={index}
                        className="w-28 sm:w-32 lg:w-36 rounded-2xl border-2 border-white/30 shadow-xl"
                      />
                      <p className="max-w-[14rem] truncate text-xl font-black text-white drop-shadow">
                        {names.get(side.uid)}
                      </p>
                      <p className="max-w-[14rem] truncate rounded-full bg-black/65 px-3 py-0.5 text-xs font-bold text-zinc-200 ring-1 ring-white/15">
                        {side.deck?.name ?? 'Deck'}
                      </p>
                    </div>
                  </div>
                ))}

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
  const trees = useMemo(() => buildBracketTrees(game, st, names), [game, st, names]);

  // Choreography state:
  // 'build' -> 'zoom' -> 'spotlight' -> 'zoomout' -> (next match or 'tables')
  const [phase, setPhase] = useState('build');
  const [queue, setQueue] = useState(() => st.live.map((m) => m.id));
  const [activeMatchId, setActiveMatchId] = useState(null);
  const [showBracketView, setShowBracketView] = useState(false);
  const seenRevealedRef = useRef(new Set(st.live.map((m) => m.id)));
  const lastCmdTsRef = useRef(0);

  // Enqueue any newly dealt live matches for the zoom-in reveal sequence
  const liveIdsKey = st.live.map((m) => m.id).join(',');
  useEffect(() => {
    const fresh = st.live.filter((m) => !seenRevealedRef.current.has(m.id));
    if (fresh.length === 0) return;
    fresh.forEach((m) => seenRevealedRef.current.add(m.id));
    const t = setTimeout(() => {
      setQueue((prev) => [...prev, ...fresh.map((m) => m.id)]);
    }, 0);
    return () => clearTimeout(t);
  }, [liveIdsKey, st.live]);

  // Host remote commands: 'next' (skip current step) / 'replay' (re-run bracket intro)
  useEffect(() => {
    if (!command || command.ts === lastCmdTsRef.current) return;
    lastCmdTsRef.current = command.ts;
    const t = setTimeout(() => {
      if (command.cmd === 'next') {
        if (phase === 'build' || phase === 'round-preview') {
          if (queue.length > 0) {
            setActiveMatchId(queue[0]);
            setPhase('zoom');
          } else {
            setPhase('tables');
          }
        } else if (phase === 'spotlight' || phase === 'zoom') {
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
  }, [command, phase, queue, st.live]);

  // Choreography state machine
  useEffect(() => {
    if (phase === 'build' || phase === 'round-preview') {
      const t = setTimeout(
        () => {
          if (queue.length > 0) {
            setActiveMatchId(queue[0]);
            setPhase('zoom');
          } else {
            setPhase('tables');
          }
        },
        phase === 'build' ? 3200 : 3000
      );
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
        setActiveMatchId(null);
        setPhase('round-preview');
      }, 0);
      return () => clearTimeout(t);
    }
  }, [phase, queue]);

  const handleSpotlightDone = useCallback(() => {
    setPhase('zoomout');
  }, []);

  // In Deck Pool mode, keep leaders hidden (?) on the bracket tree until their roll finishes.
  const hideLeaderIds = useMemo(() => {
    if (!isPool) return null;
    return new Set(queue);
  }, [isPool, queue]);

  const spotlightMatch = activeMatchId ? st.byId.get(activeMatchId) : null;
  const showingTables = phase === 'tables' && st.live.length > 0 && !showBracketView;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden">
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
          trees={trees}
          st={st}
          names={names}
          index={index}
          zoomTargetId={phase === 'zoom' || phase === 'spotlight' ? activeMatchId : null}
          buildReveal={phase === 'build'}
          hideLeaderIds={hideLeaderIds}
        />
      )}

      {phase === 'spotlight' && spotlightMatch && (
        <TvMatchSpotlight
          key={spotlightMatch.id}
          match={spotlightMatch}
          names={names}
          index={index}
          allDecks={allDecks}
          label={
            spotlightMatch.table
              ? `Table ${spotlightMatch.table}${spotlightMatch.bracket ? ` · ${spotlightMatch.bracket}` : ''}`
              : spotlightMatch.bracket || `Round ${spotlightMatch.round}`
          }
          subtitle={isPool ? 'Deck Pool Leader Roll' : 'Locked-In Leaders'}
          spin={isPool}
          autoAdvanceMs={2800}
          onDone={handleSpotlightDone}
        />
      )}
    </div>
  );
}
