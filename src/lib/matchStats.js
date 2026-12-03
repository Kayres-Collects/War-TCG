import { leaderDisplay } from './inventory.js';

export const winRate = (wins, games) => (games > 0 ? Math.round((wins / games) * 100) : 0);

// Subtle color cue for win rate text/pills.
export function winRateTone(rate, games = 1) {
  if (!games) return 'text-zinc-400';
  if (rate >= 60) return 'text-emerald-400';
  if (rate <= 40) return 'text-rose-400';
  return 'text-sky-300';
}

export function computeStreak(orderedNewestFirst) {
  if (!orderedNewestFirst.length) return null;
  const type = orderedNewestFirst[0].result;
  let count = 0;
  for (const log of orderedNewestFirst) {
    if (log.result !== type) break;
    count++;
  }
  return { type, count };
}

export const formatStreak = (streak) => (streak ? `${streak.count}${streak.type === 'win' ? 'W' : 'L'}` : '—');

// Normalize any leader id (e.g. OP01-001_p1 → OP01-001) so alt arts stay grouped under the same leader.
export const baseLeaderId = (id, index) => index?.byId.get(id)?.baseId ?? (id ? id.split('_')[0] : '');

function summarizeSplit(wins, losses) {
  const games = wins + losses;
  return { wins, losses, games, winRate: winRate(wins, games) };
}

// Picks best/toughest opponent matchup (prefers opponents with >= 2 games when available).
function pickExtremes(matchups) {
  if (matchups.length < 2) return { best: matchups[0] ?? null, toughest: null };
  const pool = matchups.filter((m) => m.games >= 2);
  const list = pool.length >= 2 ? pool : matchups;
  const best = [...list].sort((a, b) => b.winRate - a.winRate || b.wins - a.wins || b.games - a.games)[0] ?? null;
  const toughest = [...list].sort((a, b) => a.winRate - b.winRate || b.losses - a.losses || b.games - a.games)[0] ?? null;
  if (best && toughest && best.oppLeaderId === toughest.oppLeaderId) return { best, toughest: null };
  return { best, toughest };
}

// Compute overall + per-leader + per-opponent matchup stats from newest-first match logs.
export function computeMatchStats(logs, decks, hiddenSet, index) {
  const decksByLeader = new Map();
  for (const d of decks) {
    const base = baseLeaderId(d.leader, index);
    if (!base) continue;
    const list = decksByLeader.get(base) ?? [];
    list.push(d);
    decksByLeader.set(base, list);
  }

  const byLeader = new Map();
  const oppCounts = new Map();

  for (const log of logs) {
    const leaderId = baseLeaderId(log.leader, index);
    const oppId = baseLeaderId(log.oppLeader, index);
    if (!leaderId || !oppId) continue;

    oppCounts.set(oppId, (oppCounts.get(oppId) ?? 0) + 1);

    let entry = byLeader.get(leaderId);
    if (!entry) {
      entry = {
        leaderId,
        logs: [],
        wins: 0,
        losses: 0,
        firstW: 0,
        firstL: 0,
        secondW: 0,
        secondL: 0,
        lastArt: null,
        lastPlayedMs: 0,
        lastPlayedAt: '',
        oppMap: new Map(),
        deckMap: new Map()
      };
      byLeader.set(leaderId, entry);
    }

    const isWin = log.result === 'win';
    entry.logs.push(log);
    if (isWin) entry.wins++;
    else entry.losses++;

    if (log.turnOrder === 'first') {
      if (isWin) entry.firstW++;
      else entry.firstL++;
    } else if (log.turnOrder === 'second') {
      if (isWin) entry.secondW++;
      else entry.secondL++;
    }

    if (!entry.lastArt && log.leaderArt) entry.lastArt = log.leaderArt;
    const ts = log.createdMs || 0;
    if (ts >= entry.lastPlayedMs) {
      entry.lastPlayedMs = ts;
      entry.lastPlayedAt = log.playedAt || '';
    }

    // Opponent breakdown under this leader
    let opp = entry.oppMap.get(oppId);
    if (!opp) {
      opp = { oppLeaderId: oppId, wins: 0, losses: 0, firstW: 0, firstL: 0, secondW: 0, secondL: 0, lastPlayedMs: 0 };
      entry.oppMap.set(oppId, opp);
    }
    if (isWin) opp.wins++;
    else opp.losses++;
    if (log.turnOrder === 'first') {
      if (isWin) opp.firstW++;
      else opp.firstL++;
    } else if (log.turnOrder === 'second') {
      if (isWin) opp.secondW++;
      else opp.secondL++;
    }
    if (ts > opp.lastPlayedMs) opp.lastPlayedMs = ts;

    // Deck-name breakdown under this leader (useful if player ran multiple builds of the same leader)
    const dName = (log.deckName || '').trim() || index.byId.get(leaderId)?.name || leaderId;
    let dk = entry.deckMap.get(dName);
    if (!dk) {
      dk = { name: dName, wins: 0, losses: 0 };
      entry.deckMap.set(dName, dk);
    }
    if (isWin) dk.wins++;
    else dk.losses++;
  }

  // Visible logs (used for active overall summary + play-share percentages)
  const visibleLogs = logs.filter((l) => !hiddenSet.has(baseLeaderId(l.leader, index)));
  const visibleGames = visibleLogs.length;
  let ovWins = 0;
  let ovFirstW = 0;
  let ovFirstL = 0;
  let ovSecondW = 0;
  let ovSecondL = 0;
  for (const l of visibleLogs) {
    const isWin = l.result === 'win';
    if (isWin) ovWins++;
    if (l.turnOrder === 'first') {
      if (isWin) ovFirstW++;
      else ovFirstL++;
    } else if (l.turnOrder === 'second') {
      if (isWin) ovSecondW++;
      else ovSecondL++;
    }
  }

  const allLeaders = [...byLeader.values()].map((e) => {
    const games = e.wins + e.losses;
    const activeDecks = decksByLeader.get(e.leaderId) ?? [];
    const art = activeDecks[0]?.leaderArt ?? e.lastArt ?? null;
    const card = index.byId.get(e.leaderId) ?? null;
    const displayCard = leaderDisplay(index, e.leaderId, art) ?? card;
    const hidden = hiddenSet.has(e.leaderId);

    const matchups = [...e.oppMap.values()]
      .map((m) => {
        const mg = m.wins + m.losses;
        return {
          oppLeaderId: m.oppLeaderId,
          card: index.byId.get(m.oppLeaderId) ?? null,
          wins: m.wins,
          losses: m.losses,
          games: mg,
          winRate: winRate(m.wins, mg),
          first: summarizeSplit(m.firstW, m.firstL),
          second: summarizeSplit(m.secondW, m.secondL),
          lastPlayedMs: m.lastPlayedMs
        };
      })
      .sort((a, b) => b.games - a.games || b.winRate - a.winRate || a.oppLeaderId.localeCompare(b.oppLeaderId));

    const { best, toughest } = pickExtremes(matchups);

    const deckBreakdown = [...e.deckMap.values()]
      .map((d) => ({
        name: d.name,
        wins: d.wins,
        losses: d.losses,
        games: d.wins + d.losses,
        winRate: winRate(d.wins, d.wins + d.losses)
      }))
      .sort((a, b) => b.games - a.games);

    return {
      leaderId: e.leaderId,
      card,
      displayCard,
      activeDecks,
      hidden,
      games,
      wins: e.wins,
      losses: e.losses,
      winRate: winRate(e.wins, games),
      playShare: !hidden && visibleGames > 0 ? Math.round((games / visibleGames) * 100) : 0,
      streak: computeStreak(e.logs),
      recentForm: e.logs.slice(0, 5).map((l) => l.result),
      first: summarizeSplit(e.firstW, e.firstL),
      second: summarizeSplit(e.secondW, e.secondL),
      lastPlayedMs: e.lastPlayedMs,
      lastPlayedAt: e.lastPlayedAt,
      matchups,
      bestMatchup: best,
      toughestMatchup: toughest,
      deckBreakdown
    };
  });

  const visibleLeaders = allLeaders.filter((l) => !l.hidden);
  const hiddenLeaders = allLeaders
    .filter((l) => l.hidden)
    .sort((a, b) => b.lastPlayedMs - a.lastPlayedMs || b.games - a.games);

  // Recent distinct opponent leaders (newest faced first) for quick-pick chips in LogResultSheet.
  const recentOpponents = [];
  const seenOpp = new Set();
  for (const log of logs) {
    const oppId = baseLeaderId(log.oppLeader, index);
    if (!oppId || seenOpp.has(oppId)) continue;
    seenOpp.add(oppId);
    recentOpponents.push(oppId);
    if (recentOpponents.length >= 6) break;
  }

  return {
    overall: {
      games: visibleGames,
      wins: ovWins,
      losses: visibleGames - ovWins,
      winRate: winRate(ovWins, visibleGames),
      streak: computeStreak(visibleLogs),
      recentForm: visibleLogs.slice(0, 5).map((l) => l.result),
      first: summarizeSplit(ovFirstW, ovFirstL),
      second: summarizeSplit(ovSecondW, ovSecondL),
      leaderCount: visibleLeaders.length
    },
    allTotal: logs.length,
    visibleLeaders,
    hiddenLeaders,
    recentOpponents
  };
}

export function sortLeaders(list, sortBy) {
  const copy = [...list];
  if (sortBy === 'winrate') {
    return copy.sort((a, b) => b.winRate - a.winRate || b.games - a.games || b.lastPlayedMs - a.lastPlayedMs);
  }
  if (sortBy === 'recent') {
    return copy.sort((a, b) => b.lastPlayedMs - a.lastPlayedMs || b.games - a.games);
  }
  // default: 'most'
  return copy.sort((a, b) => b.games - a.games || b.winRate - a.winRate || b.lastPlayedMs - a.lastPlayedMs);
}

export function sortMatchups(list, sortBy) {
  const copy = [...list];
  if (sortBy === 'best') {
    return copy.sort((a, b) => b.winRate - a.winRate || b.wins - a.wins || b.games - a.games);
  }
  if (sortBy === 'worst') {
    return copy.sort((a, b) => a.winRate - b.winRate || b.losses - a.losses || b.games - a.games);
  }
  return copy.sort((a, b) => b.games - a.games || b.winRate - a.winRate);
}
