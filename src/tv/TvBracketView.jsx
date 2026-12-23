import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownRight, Crown, Flame, RotateCcw, Skull, Swords, Trophy } from 'lucide-react';
import { playSfx } from '../lib/sfx';
import { FitText, LeaderArt } from '../components/play/fx';
import { leaderGradient } from '../play/fxUtils';
import { getMatchConfirmStatus } from '../lib/tvCast';
import TvMatchSpotlight from './TvMatchSpotlight';
import TvMatchTimer from './TvMatchTimer';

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

  const winnersCols = [];
  for (let c = 0; c < totalWinnersCols; c++) {
    const slotCount = Math.max(1, bracketSize / Math.pow(2, c + 1));
    const roundData = winnersRounds[c];
    const prevCol = c > 0 ? winnersCols[c - 1] : null;
    const matches = [];
    for (let s = 0; s < slotCount; s++) {
      const m = roundData?.matches?.[s] ?? null;
      const byeUid = !m && c === 0 ? roundData?.byes?.[s - (roundData?.matches?.length || 0)] : null;
      // When a feeder match in the previous column already has a winner (e.g. 1-table or 2-table play),
      // project that winner into the next bracket slot immediately while waiting for their opponent.
      const topFeeder = !m && prevCol ? prevCol.matches[s * 2] : null;
      const botFeeder = !m && prevCol ? prevCol.matches[s * 2 + 1] : null;
      const projAUid = topFeeder?.match?.winner ?? (topFeeder?.isBye ? topFeeder.aUid : null) ?? null;
      const projBUid = botFeeder?.match?.winner ?? (botFeeder?.isBye ? botFeeder.aUid : null) ?? null;
      const aUid = m ? m.a : byeUid || projAUid;
      const bUid = m ? m.b : projBUid;
      matches.push({
        slotKey: `w-c${c}-s${s}`,
        col: c,
        slot: s,
        match: m,
        aUid,
        bUid,
        aName: aUid ? names.get(aUid) ?? 'Player' : null,
        bName: bUid ? names.get(bUid) ?? 'Player' : null,
        isBye: !m && Boolean(byeUid)
      });
    }
    winnersCols.push({
      col: c,
      title: roundData?.label && !isDouble ? roundData.label : roundTitle(c, totalWinnersCols, isDouble ? 'Winners' : ''),
      matches
    });
  }

  const losersCols = [];
  if (isDouble) {
    const baseLoserSlots = Math.max(1, bracketSize / 4);
    const totalLosersCols = Math.max(2, losersRounds.length, totalWinnersCols);

    // Track players who already have 1 loss from Winners Bracket and aren't yet placed in a Losers match
    const inLosersMatch = new Set();
    for (const lr of losersRounds) {
      for (const lm of lr.matches) {
        if (!lm.result) {
          inLosersMatch.add(lm.a);
          inLosersMatch.add(lm.b);
        }
      }
    }
    const waitingDropped = [];
    for (const col of winnersCols) {
      for (const item of col.matches) {
        const wm = item.match;
        if (wm?.loser && !inLosersMatch.has(wm.loser) && (st.rec?.[wm.loser]?.losses ?? 0) === 1 && !waitingDropped.includes(wm.loser)) {
          waitingDropped.push(wm.loser);
        }
      }
    }
    let dropCursor = 0;

    for (let c = 0; c < totalLosersCols; c++) {
      const roundData = losersRounds[c];
      const expectedSlots = Math.max(1, Math.ceil(baseLoserSlots / Math.pow(2, Math.floor(c / 1.25))));
      const slotCount = Math.max(expectedSlots, roundData?.matches?.length ?? 0);
      const prevCol = c > 0 ? losersCols[c - 1] : null;
      const matches = [];
      for (let s = 0; s < slotCount; s++) {
        const m = roundData?.matches?.[s] ?? null;
        let aUid = m ? m.a : null;
        let bUid = m ? m.b : null;
        if (!m && c === 0 && !roundData?.matches?.length) {
          if (dropCursor < waitingDropped.length) aUid = waitingDropped[dropCursor++];
          if (dropCursor < waitingDropped.length) bUid = waitingDropped[dropCursor++];
        } else if (!m && prevCol) {
          const topFeeder = prevCol.matches[s * 2];
          const botFeeder = prevCol.matches[s * 2 + 1];
          aUid = topFeeder?.match?.winner ?? null;
          bUid = botFeeder?.match?.winner ?? null;
        }
        matches.push({
          slotKey: `l-c${c}-s${s}`,
          col: c,
          slot: s,
          match: m,
          aUid,
          bUid,
          aName: aUid ? names.get(aUid) ?? 'Player' : null,
          bName: bUid ? names.get(bUid) ?? 'Player' : null,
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

function MatchNodeCard({
  item,
  pos,
  colW,
  cardH,
  index,
  isFocused,
  buildReveal,
  delayMs,
  accent = 'winners',
  hideLeaders = false,
  isJustDone = false,
  isDouble = false,
  arrivingUids = null,
  advanceConnected = true
}) {
  const m = item.match;
  const isLive = m && m.dealt !== null && !m.result;
  const winner = m?.winner;
  const isLosers = accent === 'losers';
  const isGrand = accent === 'grand';
  const hasProjected = !m && !item.isBye && Boolean(item.aUid || item.bUid);

  // Only treat players as "arriving" in UNFINISHED or PROJECTED next-round slots — never in the match they just won!
  const hasArriving = Boolean(
    !winner &&
      arrivingUids &&
      ((item.aUid && arrivingUids.has(item.aUid)) || (item.bUid && arrivingUids.has(item.bUid)))
  );
  const arrivedGlow = hasArriving && advanceConnected;

  return (
    <div
      className={`absolute flex flex-col justify-between overflow-hidden rounded-2xl bg-ink-850/95 p-1.5 transition-all duration-500 ${
        isFocused
          ? 'z-30 scale-110 ring-4 ring-amber-400 shadow-[0_0_50px_rgba(251,191,36,0.65)]'
          : arrivedGlow
            ? isLosers
              ? 'z-20 ring-2 ring-rose-400 shadow-[0_0_32px_rgba(244,63,94,0.55)]'
              : 'z-20 ring-2 ring-amber-400 shadow-[0_0_32px_rgba(251,191,36,0.55)]'
            : isJustDone
              ? 'z-20 ring-2 ring-amber-400/75 shadow-[0_0_24px_rgba(251,191,36,0.3)]'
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
      {m || hasProjected ? (
        <>
          {[
            { uid: item.aUid, name: item.aName, deck: m?.decks?.[m.a] ?? null },
            { uid: item.bUid, name: item.bName, deck: m?.decks?.[m.b] ?? null }
          ].map((row, idx) => {
            const won = Boolean(winner && row.uid && winner === row.uid);
            const lost = Boolean(winner && row.uid && winner !== row.uid);
            const rowArriving = Boolean(!winner && row.uid && arrivingUids?.has(row.uid));
            const pendingArrival = rowArriving && !advanceConnected;
            const justArrived = rowArriving && advanceConnected;
            const dropsToLosers = lost && isJustDone && isDouble && accent === 'winners';

            return (
              <div
                key={row.uid || `empty-${idx}`}
                className={`flex items-center gap-2 rounded-xl px-2 py-0.5 transition-all duration-300 ${
                  idx === 0 ? 'border-b border-white/[0.06]' : ''
                } ${
                  won
                    ? isJustDone
                      ? 'bg-amber-400/25 text-amber-200 ring-1 ring-amber-400/50'
                      : 'bg-amber-400/15 text-amber-200'
                    : lost
                      ? isJustDone
                        ? 'bg-rose-500/15 text-rose-300/75 line-through'
                        : 'opacity-40 line-through'
                      : justArrived
                        ? isLosers
                          ? 'bg-rose-500/20 text-rose-100 animate-pop-in'
                          : 'bg-amber-400/20 text-amber-100 animate-pop-in'
                        : row.uid
                          ? 'text-white'
                          : 'text-zinc-600'
                }`}
              >
                {pendingArrival ? (
                  <>
                    <span className="grid h-5 w-5 shrink-0 place-items-center rounded bg-white/5 text-[9px] font-black text-zinc-600 animate-pulse">
                      ·
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[11px] font-bold tracking-widest text-zinc-600 animate-pulse">
                      ···
                    </span>
                  </>
                ) : !row.uid ? (
                  <>
                    <span className="grid h-5 w-5 shrink-0 place-items-center rounded bg-white/5 text-[9px] font-black text-zinc-600">
                      ?
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[11px] font-bold uppercase tracking-wider text-zinc-600">
                      TBD
                    </span>
                  </>
                ) : (
                  <>
                    {row.deck && !hideLeaders ? (
                      <LeaderArt deck={row.deck} index={index} className="w-5 shrink-0 rounded" />
                    ) : (
                      <span className="grid h-5 w-5 shrink-0 place-items-center rounded bg-white/5 text-[9px] font-black text-zinc-500">
                        {hideLeaders || !m ? '?' : idx === 0 ? 'A' : 'B'}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate text-xs font-black">{row.name}</span>
                    {won && (
                      <span className={`inline-flex shrink-0 items-center gap-0.5 ${isJustDone ? 'animate-pop-in' : ''}`}>
                        <Trophy className="h-3 w-3 text-amber-300" />
                        {isJustDone && (
                          <span className="rounded bg-amber-400 px-1 py-0.5 text-[8px] font-black uppercase text-ink-950">
                            WIN
                          </span>
                        )}
                      </span>
                    )}
                    {dropsToLosers && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-rose-500/30 px-1 py-0.5 text-[8px] font-black uppercase text-rose-200 ring-1 ring-rose-400/50">
                        <ArrowDownRight className="h-2.5 w-2.5" /> Losers
                      </span>
                    )}
                    {lost && isJustDone && !dropsToLosers && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-zinc-800 px-1 py-0.5 text-[8px] font-black uppercase text-zinc-400">
                        <Skull className="h-2.5 w-2.5" /> Out
                      </span>
                    )}
                    {m && !winner && m.table && idx === 0 && !justArrived && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-black uppercase ${
                          isLosers ? 'bg-rose-500/25 text-rose-200' : 'bg-blood-500/20 text-blood-300'
                        }`}
                      >
                        T{m.table}
                      </span>
                    )}
                  </>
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

function BracketTreeCanvas({
  trees,
  st,
  names,
  index,
  zoomTargetId,
  buildReveal,
  hideLeaderIds,
  justDoneIds,
  arrivingUids,
  advanceConnected,
  advanceKey,
  championLeaders = [],
  championRevealed = true
}) {
  const { isDouble, winnersCols, losersCols, grandFinalMatch } = trees;
  const containerRef = useRef(null);
  const [fitScale, setFitScale] = useState(1);

  const colW = isDouble ? 244 : 276;
  const colGap = isDouble ? 52 : 64;
  const cardH = isDouble ? 70 : 84;
  const rowGap = isDouble ? 14 : 22;

  const wFirstCount = winnersCols[0]?.matches.length || 1;
  const wBandH = Math.max(isDouble ? 245 : 340, wFirstCount * (cardH + rowGap) + 20);
  const sectionGap = isDouble ? 58 : 0;

  const lMaxCount = isDouble ? Math.max(1, ...losersCols.map((c) => c.matches.length)) : 0;
  const lBandH = isDouble ? Math.max(165, lMaxCount * (cardH + rowGap) + 20) : 0;

  const mainCols = Math.max(winnersCols.length, losersCols.length);
  const grandColX = mainCols * (colW + colGap);
  const champX = isDouble ? grandColX + colW + colGap : mainCols * (colW + colGap);
  const showChampion = Boolean(st.champion && championRevealed);
  const hasChampLeaders = Boolean(showChampion && championLeaders.length > 0);
  const champW = st.champion && championLeaders.length > 1 ? 244 : st.champion ? 196 : 160;
  const champH = st.champion && championLeaders.length > 0 ? 172 : 88;
  const totalW = champX + champW + 16;
  const headerH = 34;
  const totalH = headerH + wBandH + (isDouble ? sectionGap + headerH + lBandH : 0) + 16;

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
      const wChampUid = winnersCols[winnersCols.length - 1]?.matches[0]?.match?.winner ?? null;
      const lChampUid = losersCols[losersCols.length - 1]?.matches[0]?.match?.winner ?? null;
      const gfAUid = grandFinalMatch ? grandFinalMatch.a : wChampUid;
      const gfBUid = grandFinalMatch ? grandFinalMatch.b : lChampUid;
      const grandItem = {
        slotKey: 'grand-final',
        match: grandFinalMatch,
        aUid: gfAUid,
        bUid: gfBUid,
        aName: gfAUid ? names.get(gfAUid) ?? 'Winners Champ' : null,
        bName: gfBUid ? names.get(gfBUid) ?? 'Losers Champ' : null,
        isBye: false
      };
      grandPos = { x: grandColX, y: gy, cx: grandColX + colW / 2, cy: gy + cardH / 2, item: grandItem };
      pos.set('grand-final', grandPos);
    }

    const champCy = isDouble && grandPos ? grandPos.cy : wTop + wBandH / 2;
    const champY = champCy - champH / 2;
    return { pos, wTop, lTop, grandPos, champY, champCy };
  }, [winnersCols, losersCols, isDouble, grandFinalMatch, names, headerH, wBandH, lBandH, sectionGap, colW, colGap, cardH, grandColX, champH]);

  // Compute Double-Elim drop-down flights: losers from justDone Winners matches -> their new Losers Bracket match slot!
  const loserDrops = useMemo(() => {
    if (!isDouble || !justDoneIds || justDoneIds.size === 0) return [];
    const drops = [];
    for (const col of winnersCols) {
      for (const item of col.matches) {
        const m = item.match;
        if (!m || !justDoneIds.has(m.id) || !m.loser) continue;
        const from = layout.pos.get(item.slotKey);
        if (!from) continue;

        // Find the newest unfinished or projected Losers slot containing this dropped player
        let targetPos = null;
        for (let lc = losersCols.length - 1; lc >= 0 && !targetPos; lc--) {
          for (const lItem of losersCols[lc].matches) {
            const lm = lItem.match;
            if ((!lm || !lm.result) && (lItem.aUid === m.loser || lItem.bUid === m.loser)) {
              targetPos = layout.pos.get(lItem.slotKey);
              break;
            }
          }
        }
        if (targetPos) {
          drops.push({
            key: `drop-${m.id}-${m.loser}`,
            uid: m.loser,
            name: names.get(m.loser) ?? 'Player',
            from,
            to: targetPos
          });
        }
      }
    }
    return drops;
  }, [isDouble, justDoneIds, winnersCols, losersCols, layout.pos, names]);

  let cameraTransform = `scale(${fitScale})`;
  if (zoomTargetId === '__CHAMPION__') {
    const zoomScale = Math.min(2.0, fitScale * 1.85);
    const dx = totalW / 2 - (champX + champW / 2);
    const dy = totalH / 2 - layout.champCy;
    cameraTransform = `scale(${zoomScale}) translate3d(${dx * 0.65}px, ${dy * 0.65}px, 0px)`;
  } else if (zoomTargetId) {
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
    <div ref={containerRef} className="relative flex h-full w-full items-center justify-center overflow-hidden">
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

        {/* SVG Connecting Bracket Lines + Animated Winner Fill-In + Loser Drop Arcs */}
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
              const d = `M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`;
              const done = Boolean(item.match?.winner);
              const justDone = Boolean(item.match && justDoneIds?.has(item.match.id));

              return (
                <g key={`wl-${item.slotKey}`}>
                  <path
                    d={d}
                    fill="none"
                    stroke={done && !justDone ? 'rgba(251, 191, 36, 0.8)' : 'rgba(255, 255, 255, 0.16)'}
                    strokeWidth={done && !justDone ? 3 : 2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {justDone && (
                    <path
                      key={`wl-anim-${advanceKey}-${item.slotKey}`}
                      d={d}
                      pathLength={100}
                      fill="none"
                      stroke="#fbbf24"
                      strokeWidth={4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="animate-bracket-line drop-shadow-[0_0_8px_rgba(251,191,36,0.95)]"
                    />
                  )}
                </g>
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
                const d = `M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`;
                const done = Boolean(item.match?.winner);
                const justDone = Boolean(item.match && justDoneIds?.has(item.match.id));
                return (
                  <g key={`ll-${item.slotKey}`}>
                    <path
                      d={d}
                      fill="none"
                      stroke={done && !justDone ? 'rgba(244, 63, 94, 0.85)' : 'rgba(244, 63, 94, 0.25)'}
                      strokeWidth={done && !justDone ? 3 : 2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {justDone && (
                      <path
                        key={`ll-anim-${advanceKey}-${item.slotKey}`}
                        d={d}
                        pathLength={100}
                        fill="none"
                        stroke="#fb7185"
                        strokeWidth={4}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="animate-bracket-line drop-shadow-[0_0_8px_rgba(244,63,94,0.95)]"
                      />
                    )}
                  </g>
                );
              });
            })}

          {/* Animated Double-Elim Drop-Down Arcs (Winners Loser -> Losers Bracket Slot) */}
          {loserDrops.map((drop) => {
            const x1 = drop.from.cx;
            const y1 = drop.from.y + cardH;
            const x2 = drop.to.cx;
            const y2 = drop.to.y;
            const midY = (y1 + y2) / 2;
            const d = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
            return (
              <path
                key={`drop-path-${advanceKey}-${drop.key}`}
                d={d}
                pathLength={100}
                fill="none"
                stroke="rgba(251, 113, 133, 0.85)"
                strokeWidth={3}
                strokeLinecap="round"
                className="animate-bracket-line drop-shadow-[0_0_10px_rgba(244,63,94,0.9)]"
              />
            );
          })}

          {/* Final Connectors -> Grand Finals -> Champion */}
          {isDouble && layout.grandPos ? (
            (() => {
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
            })()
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
                isDouble={isDouble}
                hideLeaders={Boolean(hideLeaderIds && item.match && hideLeaderIds.has(item.match.id))}
                isJustDone={Boolean(item.match && justDoneIds?.has(item.match.id))}
                arrivingUids={arrivingUids}
                advanceConnected={advanceConnected}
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
                  isDouble={isDouble}
                  hideLeaders={Boolean(hideLeaderIds && item.match && hideLeaderIds.has(item.match.id))}
                  isJustDone={Boolean(item.match && justDoneIds?.has(item.match.id))}
                  arrivingUids={arrivingUids}
                  advanceConnected={advanceConnected}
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
            isDouble={isDouble}
            hideLeaders={Boolean(hideLeaderIds && layout.grandPos.item.match && hideLeaderIds.has(layout.grandPos.item.match.id))}
            isJustDone={Boolean(layout.grandPos.item.match && justDoneIds?.has(layout.grandPos.item.match.id))}
            arrivingUids={arrivingUids}
            advanceConnected={advanceConnected}
          />
        )}

        {/* Flying Loser Drop Pills (Double Elim) */}
        {loserDrops.map((drop) => (
          <div
            key={`pill-${advanceKey}-${drop.key}`}
            className="pointer-events-none absolute z-40 inline-flex items-center gap-1 rounded-full bg-rose-600/95 px-3 py-1 text-xs font-black text-white shadow-[0_0_24px_rgba(244,63,94,0.9)] ring-2 ring-rose-300/70 animate-loser-drop"
            style={{
              left: drop.from.cx - 64,
              top: drop.from.cy - 14,
              '--drop-dx': `${drop.to.cx - drop.from.cx}px`,
              '--drop-dy': `${drop.to.cy - drop.from.cy}px`
            }}
          >
            <ArrowDownRight className="h-3.5 w-3.5 shrink-0" />
            <span className="max-w-[7rem] truncate">{drop.name}</span>
          </div>
        ))}

        {/* Championship Trophy Node */}
        <div
          className={`absolute flex flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500/30 via-ink-850 to-ink-900 p-3 text-center transition-all duration-700 ${
            zoomTargetId === '__CHAMPION__'
              ? 'z-30 ring-4 ring-amber-400 shadow-[0_0_65px_rgba(251,191,36,0.75)]'
              : showChampion
                ? 'ring-2 ring-amber-400 shadow-[0_0_50px_rgba(251,191,36,0.45)]'
                : 'ring-2 ring-amber-400/50 shadow-[0_0_30px_rgba(251,191,36,0.2)]'
          }`}
          style={{ left: champX, top: layout.champY, width: champW, height: champH }}
        >
          <div className="flex items-center gap-1.5">
            <Trophy className="h-5 w-5 text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.85)]" />
            <span className="text-[10px] font-black uppercase tracking-[0.22em] text-amber-300">
              Champion
            </span>
          </div>
          {showChampion ? (
            <div className="mt-1 flex w-full flex-col items-center animate-pop-in">
              <p className="w-full truncate text-sm font-black text-white drop-shadow">
                {names.get(st.champion) || 'Champion'}
              </p>
              {hasChampLeaders && (
                <div className="mt-2 flex items-center justify-center gap-1.5">
                  {championLeaders.slice(0, 4).map((deck, idx) => (
                    <LeaderArt
                      key={`${deck.key || deck.leader}-${idx}`}
                      deck={deck}
                      index={index}
                      className={`${
                        championLeaders.length === 1
                          ? 'w-16'
                          : championLeaders.length === 2
                            ? 'w-14'
                            : 'w-11'
                      } rounded-lg border-2 border-amber-300/65 shadow-lg`}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="mt-1.5 text-xs font-black uppercase tracking-[0.25em] text-zinc-500">
              {zoomTargetId === '__CHAMPION__' ? 'Crowning…' : 'TBD'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function ActiveTablesGrid({ liveMatches, actions, names, index, title, matchMinutes, overtimeMinutes }) {
  const cols =
    liveMatches.length <= 1
      ? 'grid-cols-1 max-w-4xl'
      : liveMatches.length === 2
        ? 'grid-cols-1 lg:grid-cols-2 max-w-6xl'
        : liveMatches.length <= 4
          ? 'grid-cols-2 max-w-7xl'
          : 'grid-cols-2 xl:grid-cols-3 max-w-[96rem]';

  const timerKey = liveMatches.map((m) => m.id).join(',');

  return (
    <div className="flex h-full w-full flex-col items-center px-6 py-4">
      <div className="mb-4 grid w-full grid-cols-3 items-center gap-3">
        <div className="flex items-center gap-3">
          <Swords className="h-6 w-6 shrink-0 text-blood-400" />
          <h2 className="truncate text-2xl font-black uppercase italic tracking-[0.15em] text-white">
            {title || 'Live Tables'}
          </h2>
          <span className="shrink-0 rounded-full bg-blood-500/20 px-3 py-0.5 text-xs font-black uppercase tracking-wider text-blood-300 ring-1 ring-blood-500/40">
            {liveMatches.length} {liveMatches.length === 1 ? 'Match' : 'Matches'} Live
          </span>
        </div>
        <div className="flex justify-center">
          <TvMatchTimer
            key={timerKey}
            liveMatches={liveMatches}
            actions={actions}
            minutes={matchMinutes}
            overtime={overtimeMinutes}
          />
        </div>
        <div />
      </div>

      <div className={`my-auto grid w-full gap-5 ${cols}`}>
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

export default function TvBracketView({ game, st, actions = [], names, index, allDecks, command }) {
  const isPool = game.settings?.decks === 'pool';
  const trees = useMemo(() => buildBracketTrees(game, st, names), [game, st, names]);

  // Collect every unique leader deck the Champion piloted on their winning run
  // (all rolled leaders in Deck Pool, or their single leader in BYOD).
  const championLeaders = useMemo(() => {
    if (!st.champion) return [];
    const seen = new Set();
    const list = [];
    for (const m of st.matches) {
      if (m.a !== st.champion && m.b !== st.champion) continue;
      const deck = m.decks?.[st.champion];
      if (!deck) continue;
      const dedupeKey = isPool ? deck.key || `${deck.leader}:${deck.name}` : deck.leader;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      list.push(deck);
    }
    if (list.length === 0) {
      const p = (game.roster ?? []).find((r) => r.uid === st.champion);
      if (p?.decks?.[0]) list.push(p.decks[0]);
    }
    return list;
  }, [st.champion, st.matches, isPool, game.roster]);

  // Choreography phases:
  // 'build' -> 'zoom' -> 'spotlight' -> 'zoomout' -> ... -> 'tables'
  // When matches finish: 'advance' -> ('champion-zoomin' if finished, else 'zoom'/'tables')
  // Finale: 'champion-pre' -> 'champion-zoomin' -> 'champion-splash' -> 'champion-reveal' -> 'champion-bracket'
  const [phase, setPhase] = useState(() => (st.finished && st.champion ? 'champion-pre' : 'build'));
  const [queue, setQueue] = useState(() => (st.finished ? [] : st.live.map((m) => m.id)));
  const [activeMatchId, setActiveMatchId] = useState(null);
  const [showBracketView, setShowBracketView] = useState(false);

  // Advancement animation state
  const [justDoneIds, setJustDoneIds] = useState(null);
  const [arrivingUids, setArrivingUids] = useState(null);
  const [advanceConnected, setAdvanceConnected] = useState(true);
  const [advanceKey, setAdvanceKey] = useState(0);

  const seenRevealedRef = useRef(new Set(st.live.map((m) => m.id)));
  const seenDoneRef = useRef(new Set(st.matches.filter((m) => m.winner).map((m) => m.id)));
  const champCelebratedRef = useRef(Boolean(st.finished && st.champion));
  const lastCmdTsRef = useRef(0);

  // Detect newly completed matches -> trigger the bracket win/loss + line-fill + loser-drop animation!
  const doneIdsKey = st.matches
    .filter((m) => m.winner)
    .map((m) => m.id)
    .join(',');
  useEffect(() => {
    const newlyDone = st.matches.filter((m) => m.winner && !seenDoneRef.current.has(m.id));
    if (newlyDone.length === 0) return;
    newlyDone.forEach((m) => seenDoneRef.current.add(m.id));

    const doneSet = new Set(newlyDone.map((m) => m.id));
    const movingUids = new Set();
    for (const m of newlyDone) {
      if (m.winner) movingUids.add(m.winner);
      if (m.loser && game.settings?.doubleElim) movingUids.add(m.loser);
    }

    const t = setTimeout(() => {
      setJustDoneIds(doneSet);
      setArrivingUids(movingUids);
      setAdvanceConnected(false);
      setAdvanceKey((k) => k + 1);
      setActiveMatchId(null);
      setPhase('advance');
    }, 0);
    return () => clearTimeout(t);
  }, [doneIdsKey, st.matches, game.settings?.doubleElim]);

  // If tournament finishes without going through 'advance' (e.g. direct end), start Champion finale from full bracket
  useEffect(() => {
    if (!st.finished || !st.champion || champCelebratedRef.current) return;
    if (
      phase === 'advance' ||
      phase === 'champion-pre' ||
      phase === 'champion-zoomin' ||
      phase === 'champion-splash' ||
      phase === 'champion-reveal' ||
      phase === 'champion-bracket'
    ) {
      return;
    }
    champCelebratedRef.current = true;
    const t = setTimeout(() => setPhase('champion-pre'), 0);
    return () => clearTimeout(t);
  }, [st.finished, st.champion, phase]);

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

  // Host remote commands: 'next' (skip current step) / 'replay' (re-run bracket intro or champion finale)
  useEffect(() => {
    if (!command || command.ts === lastCmdTsRef.current) return;
    lastCmdTsRef.current = command.ts;
    const t = setTimeout(() => {
      if (command.cmd === 'next') {
        if (phase === 'champion-pre' || phase === 'champion-zoomin') {
          setPhase('champion-splash');
        } else if (phase === 'champion-splash') {
          setPhase('champion-reveal');
        } else if (phase === 'champion-reveal') {
          setPhase('champion-bracket');
        } else if (phase === 'build' || phase === 'round-preview' || phase === 'advance') {
          setJustDoneIds(null);
          setArrivingUids(null);
          setAdvanceConnected(true);
          if (st.finished && st.champion) {
            champCelebratedRef.current = true;
            setPhase('champion-zoomin');
          } else if (queue.length > 0) {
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
        if (st.finished && st.champion) {
          setPhase('champion-pre');
          return;
        }
        seenRevealedRef.current.clear();
        const ids = st.live.map((m) => m.id);
        ids.forEach((id) => seenRevealedRef.current.add(id));
        setJustDoneIds(null);
        setArrivingUids(null);
        setAdvanceConnected(true);
        setActiveMatchId(null);
        setQueue(ids);
        setPhase('build');
      }
    }, 0);
    return () => clearTimeout(t);
  }, [command, phase, queue, st.live, st.finished, st.champion]);

  // Choreography state machine
  useEffect(() => {
    if (phase === 'champion-pre') {
      // Briefly show the full bracket before zooming into the Champion node
      const t = setTimeout(() => setPhase('champion-zoomin'), 650);
      return () => clearTimeout(t);
    }

    if (phase === 'champion-zoomin') {
      playSfx('whoosh');
      const t = setTimeout(() => setPhase('champion-splash'), 900);
      return () => clearTimeout(t);
    }

    if (phase === 'champion-splash') {
      playSfx('champion');
      const cheer = setTimeout(() => playSfx('cheer'), 500);
      const closeSplash = setTimeout(() => setPhase('champion-reveal'), 4000);
      return () => {
        clearTimeout(cheer);
        clearTimeout(closeSplash);
      };
    }

    if (phase === 'champion-reveal') {
      // Splash closed while still zoomed in -> Champion node pops in with name & leaders, then zooms out!
      playSfx('lockIn');
      const zoomOut = setTimeout(() => setPhase('champion-bracket'), 1400);
      return () => clearTimeout(zoomOut);
    }

    if (phase === 'advance') {
      const sfxLine = setTimeout(() => playSfx('whoosh'), 450);
      const connect = setTimeout(() => {
        setAdvanceConnected(true);
        playSfx('lockIn');
      }, 1550);
      const done = setTimeout(() => {
        setJustDoneIds(null);
        setArrivingUids(null);
        if (st.finished && st.champion) {
          champCelebratedRef.current = true;
          setPhase('champion-zoomin');
        } else if (queue.length > 0) {
          setActiveMatchId(queue[0]);
          setPhase('zoom');
        } else {
          setPhase('tables');
        }
      }, 3600);
      return () => {
        clearTimeout(sfxLine);
        clearTimeout(connect);
        clearTimeout(done);
      };
    }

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
  }, [phase, queue, st.finished, st.champion]);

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
  const zoomTarget =
    phase === 'champion-zoomin' || phase === 'champion-splash' || phase === 'champion-reveal'
      ? '__CHAMPION__'
      : phase === 'zoom' || phase === 'spotlight'
        ? activeMatchId
        : null;
  const championRevealed = phase === 'champion-reveal' || phase === 'champion-bracket';

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden">
      {phase === 'advance' && (
        <div className="pointer-events-none absolute inset-x-0 top-4 z-30 flex justify-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/50 bg-black/85 px-5 py-1.5 text-xs font-black uppercase tracking-[0.22em] text-amber-300 shadow-[0_0_25px_rgba(251,191,36,0.3)] backdrop-blur animate-pop-in">
            <Trophy className="h-3.5 w-3.5" />
            {advanceConnected ? 'Bracket Updated · Next Round Ready' : 'Advancing Winners…'}
          </div>
        </div>
      )}

      {phase === 'champion-bracket' && st.champion && (
        <div className="absolute right-6 top-4 z-30 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPhase('champion-pre')}
            className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-4 py-1.5 text-xs font-black uppercase tracking-wider text-amber-200 ring-1 ring-amber-400/45 backdrop-blur hover:bg-amber-400/30"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Replay Champion
          </button>
        </div>
      )}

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
          actions={actions}
          names={names}
          index={index}
          title={st.current?.label || `Round ${st.current?.n ?? 1} · Active Tables`}
          matchMinutes={game.settings?.matchMinutes}
          overtimeMinutes={game.settings?.overtimeMinutes}
        />
      ) : (
        <BracketTreeCanvas
          trees={trees}
          st={st}
          names={names}
          index={index}
          zoomTargetId={zoomTarget}
          buildReveal={phase === 'build'}
          hideLeaderIds={hideLeaderIds}
          justDoneIds={justDoneIds}
          arrivingUids={arrivingUids}
          advanceConnected={advanceConnected}
          advanceKey={advanceKey}
          championLeaders={championLeaders}
          championRevealed={championRevealed}
        />
      )}

      {/* Full-Screen Champion Celebration Splash -> zooms out to finished bracket */}
      {phase === 'champion-splash' && st.champion && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center overflow-hidden bg-ink-950/95 p-8 text-center backdrop-blur-md animate-pop-in">
          <div className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[120vw] w-[120vw] -translate-x-1/2 -translate-y-1/2 text-amber-300/20">
            <div className="sunburst h-full w-full rounded-full" />
          </div>
          <div className="flex flex-col items-center gap-5">
            <div className="grid h-24 w-24 place-items-center rounded-full bg-amber-400/20 ring-4 ring-amber-400/65 shadow-[0_0_70px_rgba(251,191,36,0.65)]">
              <Trophy className="h-12 w-12 text-amber-300" />
            </div>
            <h2 className="-skew-x-6 text-5xl lg:text-6xl font-black uppercase italic tracking-wider text-amber-300 drop-shadow-[0_0_40px_rgba(253,224,71,0.9)]">
              Tournament Champion
            </h2>
            <div className="h-24 w-full max-w-2xl rounded-full border-4 border-amber-400 bg-black/75 px-10 py-3 text-white shadow-[0_0_70px_rgba(253,224,71,0.5)] backdrop-blur">
              <FitText text={names.get(st.champion) || 'Champion'} />
            </div>

            {championLeaders.length > 0 && (
              <div className="mt-2 flex flex-col items-center gap-2.5">
                <p className="text-xs font-black uppercase tracking-[0.28em] text-amber-200/80">
                  {championLeaders.length > 1 ? 'Winning Leaders Used' : 'Winning Leader'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {championLeaders.slice(0, 5).map((deck, idx) => (
                    <div
                      key={`champ-splash-${deck.key || deck.leader}-${idx}`}
                      className="flex flex-col items-center gap-1.5 animate-pop-in"
                      style={{ animationDelay: `${idx * 100}ms` }}
                    >
                      <LeaderArt
                        deck={deck}
                        index={index}
                        priority
                        className="w-28 lg:w-36 rounded-2xl border-3 border-amber-300/75 shadow-[0_0_30px_rgba(251,191,36,0.4)]"
                      />
                      <span className="max-w-[9rem] truncate rounded-full bg-black/70 px-3 py-0.5 text-[11px] font-bold text-zinc-200 ring-1 ring-white/15">
                        {deck.name}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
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
          subtitle={isPool ? 'Deck Pool Leader Roll · Confirm on Phone' : 'Locked-In Leaders · Confirm on Phone'}
          spin={isPool}
          waitForConfirm
          confirmStatus={getMatchConfirmStatus(actions, spotlightMatch)}
          onDone={handleSpotlightDone}
        />
      )}
    </div>
  );
}
