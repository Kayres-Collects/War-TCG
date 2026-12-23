// Game engine for the Play tab.
//
// The host's phone is the dealer: it appends events to the game doc — `round` (pairings), `deal` (which matches
// sit down at which table, with which decks) — and every phone derives the rest (results, eliminations, lives,
// King of the Hill scores, movie wheels, standings) from those events, confirmed results, and player actions.
// Recording deals as events keeps every reveal identical on every phone and stable if results arrive late.

export const MODES = [
  { id: 'lgs', label: 'LGS Match', emoji: '🏪', blurb: '1v1 single round at your LGS. 2 players, 1 table — results auto-save to Local Results.' },
  { id: 'bracket', label: 'Bracket', emoji: '🏆', blurb: 'Elimination bracket. Lose and you’re out (or drop to the losers bracket).' },
  { id: 'swiss', label: 'Swiss', emoji: '🧭', blurb: 'Everyone plays every round. Best record wins.' },
  { id: 'koth', label: 'King of the Hill', emoji: '👑', blurb: 'Winner stays on. First to the target score is crowned.' },
  { id: 'life', label: 'Life Mode', emoji: '❤️', blurb: 'Ironman: the deck pool is split between players. Each leader is a life; lose a match, lose that leader.' },
  { id: 'movie', label: 'Movie Night', emoji: '🎬', blurb: '2 players. After each game the winner spins their movie wheel.' },
  { id: 'casual', label: 'Open 1v1', emoji: '⚔️', blurb: 'Casual games. Free tables fill with whoever is waiting.' }
];

export const modeInfo = (id) => MODES.find((m) => m.id === id) ?? MODES[0];
export const modeLabel = (id) => modeInfo(id).label;
export const defaultSwissRounds = (n) => Math.max(1, Math.ceil(Math.log2(Math.max(2, n))));

export const poolOnly = (mode) => mode === 'life';
export const ownOnly = (mode) => mode === 'lgs';
export const twoPlayerOnly = (mode) => mode === 'movie' || mode === 'lgs';
export const singleTable = (mode) => mode === 'koth' || mode === 'movie' || mode === 'lgs';

export function describeSettings(s) {
  const bits = [modeLabel(s.mode)];
  if (s.mode === 'lgs') bits.push('1v1 · 1 round');
  if (s.mode === 'bracket') bits.push(s.doubleElim ? 'Double elim' : 'Single elim');
  if (s.mode === 'koth') bits.push(`First to ${s.kothTarget}`);
  if (!ownOnly(s.mode)) bits.push(s.decks === 'pool' ? 'Deck Pool' : 'Own decks');
  if (s.leaderElim) bits.push('Leader elim');
  bits.push(`Bo${s.bestOf}`);
  if (!singleTable(s.mode)) bits.push(`${s.tables} ${s.tables === 1 ? 'table' : 'tables'}`);
  if (s.matchMinutes) bits.push(`${s.matchMinutes} min`);
  if (s.stakes === 'bounty') bits.unshift('💰 Bounty');
  return bits.join(' · ');
}

// ---------- seeded randomness ----------
function hash(str) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  return h1 >>> 0;
}

export function seededRandom(seedStr) {
  let a = hash(seedStr);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const normalizeMovie = (t) => String(t).trim().toLowerCase();
export const ownDeckKey = (uid, deckId) => `own:${uid}:${deckId}`;

// Every deck that can appear in the game: the shared pool plus each player's own deck(s).
export function buildDeckMap(game) {
  const map = new Map();
  for (const d of game.pool ?? []) map.set(d.key, d);
  for (const p of game.roster ?? []) {
    for (const d of p.decks ?? []) {
      const key = ownDeckKey(p.uid, d.id);
      if (!map.has(key)) map.set(key, { key, owner: p.uid, ownerName: p.name, id: d.id, name: d.name, leader: d.leader, art: d.art ?? null });
    }
  }
  return map;
}

// ---------- derive the whole game state ----------
export function deriveGame(game, results = {}, actions = []) {
  const s = game.settings;
  const mode = s.mode;
  const roster = game.roster ?? [];
  const uids = roster.map((p) => p.uid);
  const deckMap = buildDeckMap(game);
  const droppedAt = new Map((game.dropped ?? []).map((d) => [d.uid, d.at]));
  const isDropped = (u) => droppedAt.has(u);
  const events = game.events ?? [];
  const tables = singleTable(mode) ? 1 : Math.max(1, s.tables || 1);

  const rounds = [];
  const byId = new Map();
  const order = [];
  let lastDealIdx = -1;
  events.forEach((e, i) => {
    if (e.t === 'round') {
      const r = { n: rounds.length + 1, label: e.label ?? null, byes: e.byes ?? [], matches: [] };
      for (const pm of e.matches ?? []) {
        if (byId.has(pm.id)) continue;
        const m = { id: pm.id, a: pm.a, b: pm.b, bracket: pm.bracket ?? null, round: r.n, table: null, decks: null, deckKeys: null, dealt: null, dealtAt: null };
        byId.set(m.id, m);
        order.push(m);
        r.matches.push(m);
      }
      rounds.push(r);
    } else if (e.t === 'deal') {
      for (const seat of e.seats ?? []) {
        const m = byId.get(seat.id);
        if (!m || m.dealt !== null) continue;
        m.table = seat.table;
        m.deckKeys = seat.decks ?? null;
        m.decks = seat.decks ? Object.fromEntries(Object.entries(seat.decks).map(([u, k]) => [u, deckMap.get(k) ?? null])) : null;
        m.dealt = i;
        m.dealtAt = e.at ?? 0;
      }
      lastDealIdx = i;
    }
  });

  for (const m of order) {
    const r = results[m.id];
    const valid = r && r.a === m.a && r.b === m.b && (r.winner === m.a || r.winner === m.b);
    m.report = null;
    if (valid && r.confirmed && m.dealt !== null) {
      m.result = { winner: r.winner, score: r.score ?? '', at: r.at ?? 0, auto: false };
    } else if (isDropped(m.a) || isDropped(m.b)) {
      const da = droppedAt.get(m.a);
      const db = droppedAt.get(m.b);
      const aOut = da !== undefined && (db === undefined || da <= db);
      m.result = { winner: aOut ? m.b : m.a, score: '', at: Math.min(da ?? Infinity, db ?? Infinity), auto: true };
    } else {
      m.result = null;
      if (valid && !r.confirmed && m.dealt !== null) m.report = r;
    }
    m.winner = m.result?.winner ?? null;
    m.loser = m.result ? (m.winner === m.a ? m.b : m.a) : null;
    m.status = m.result ? 'done' : m.dealt === null ? 'waiting' : m.report ? 'reported' : 'playing';
  }

  // Order in which results happened (for eliminations, lives, King of the Hill).
  const resolved = order
    .filter((m) => m.result)
    .sort((x, y) => (x.result.at || 0) - (y.result.at || 0) || order.indexOf(x) - order.indexOf(y));

  const rec = Object.fromEntries(
    uids.map((u, i) => [u, { uid: u, seed: i, wins: 0, losses: 0, byes: 0, played: 0, opps: [], lastPlayed: -1, out: null, lives: null }])
  );
  const elimLimit = mode === 'bracket' ? (s.doubleElim ? 2 : 1) : Infinity;
  for (const m of order) {
    if (!m.result) continue;
    const w = rec[m.winner];
    const l = rec[m.loser];
    if (!w || !l) continue;
    w.wins++;
    l.losses++;
    w.played++;
    l.played++;
    w.opps.push(m.loser);
    l.opps.push(m.winner);
    if (l.losses >= elimLimit && l.out === null) l.out = m.round;
  }
  for (const m of order) {
    if (m.dealt === null) continue;
    if (rec[m.a]) rec[m.a].lastPlayed = Math.max(rec[m.a].lastPlayed, m.dealt);
    if (rec[m.b]) rec[m.b].lastPlayed = Math.max(rec[m.b].lastPlayed, m.dealt);
  }
  for (const r of rounds) {
    for (const u of r.byes) {
      if (!rec[u]) continue;
      rec[u].byes++;
      if (mode === 'swiss') rec[u].wins++;
    }
  }

  // Decks eliminated by Leader Elimination (pool decks only), in the order they lost.
  const eliminated = [];
  if (s.leaderElim && s.decks === 'pool') {
    for (const m of resolved) {
      if (m.result.auto) continue;
      const k = m.deckKeys?.[m.loser];
      if (k && !eliminated.some((e) => e.key === k)) eliminated.push({ key: k, deck: deckMap.get(k), matchId: m.id });
    }
  }

  // Life Mode: each player's remaining leaders.
  let lives = null;
  const lostLives = [];
  if (mode === 'life') {
    lives = Object.fromEntries(uids.map((u) => [u, [...(game.lives?.[u] ?? [])]]));
    for (const m of resolved) {
      if (m.result.auto) continue;
      const k = m.deckKeys?.[m.loser];
      const list = lives[m.loser];
      const idx = list ? list.indexOf(k) : -1;
      if (idx >= 0) {
        list.splice(idx, 1);
        lostLives.push({ key: k, deck: deckMap.get(k), owner: m.loser, matchId: m.id });
      }
      if (list && !list.length && rec[m.loser].out === null) rec[m.loser].out = m.round;
    }
    for (const u of uids) rec[u].lives = lives[u].length;
  }

  // King of the Hill.
  let koth = null;
  if (mode === 'koth') {
    let king = null;
    let kingDeck = null;
    let dethroned = false;
    for (const m of resolved) {
      dethroned = Boolean(king && king !== m.winner);
      king = m.winner;
      kingDeck = m.deckKeys?.[m.winner] ?? null;
    }
    koth = {
      king,
      kingDeck: kingDeck ? deckMap.get(kingDeck) : null,
      kingDeckKey: kingDeck,
      dethroned,
      target: s.kothTarget || 3,
      lastMatchId: resolved.at(-1)?.id ?? null
    };
  }

  // Movie Night.
  let movie = null;
  if (mode === 'movie') {
    const wheels = Object.fromEntries(roster.map((p) => [p.uid, (p.movies ?? []).filter((t) => typeof t === 'string')]));
    const rows = [];
    const locked = new Set();
    for (const r of rounds) {
      const m = r.matches[0];
      if (!m) continue;
      const spinner = m.result ? (s.loserSpins ? m.loser : m.winner) : null;
      const acts = actions.filter((a) => a.round === r.n);
      const allowed = (a) => a.uid === spinner || a.uid === game.host;
      const spins = acts.filter((a) => a.type === 'spin' && allowed(a));
      const lock = acts.filter((a) => a.type === 'lock' && allowed(a)).at(-1) ?? null;
      const remaining = spinner ? (wheels[spinner] ?? []).filter((t) => !locked.has(normalizeMovie(t))) : [];
      let film = null;
      if (lock && m.result) {
        film = lock.data?.movie && remaining.some((t) => normalizeMovie(t) === normalizeMovie(lock.data.movie)) ? lock.data.movie : null;
        if (film) locked.add(normalizeMovie(film));
      }
      const picks = {};
      for (const a of acts.filter((x) => x.type === 'pick' && (x.uid === m.a || x.uid === m.b))) picks[a.uid] = a.data?.deck ?? null;
      rows.push({
        round: r.n,
        match: m,
        spinner,
        spin: spins.at(-1) ?? null,
        spinCount: spins.length,
        locked: Boolean(lock && m.result),
        lockedAt: lock?.at ?? 0,
        movie: film,
        remaining,
        picks
      });
    }
    const remainingFor = (u) => (wheels[u] ?? []).filter((t) => !locked.has(normalizeMovie(t)));
    movie = { wheels, rows, current: rows.at(-1) ?? null, remainingFor };
  }

  // ---- finished / champion ----
  const live = order.filter((m) => m.dealt !== null && !m.result);
  const current = rounds.at(-1) ?? null;
  const currentDone = !current || current.matches.every((m) => m.result);
  const activeUids = uids.filter((u) => !isDropped(u));
  let finished = game.status === 'done';
  let champion = null;
  let totalRounds = null;
  if (mode === 'bracket') {
    const alive = activeUids.filter((u) => rec[u].losses < elimLimit);
    if (current && currentDone && alive.length <= 1) {
      finished = true;
      champion = alive[0] ?? null;
    }
  } else if (mode === 'swiss') {
    totalRounds = s.swissRounds || defaultSwissRounds(uids.length);
    if (currentDone && (rounds.length >= totalRounds || activeUids.length < 2) && rounds.length > 0) finished = true;
  } else if (mode === 'koth') {
    if (koth.king && rec[koth.king]?.wins >= koth.target && !live.length) {
      finished = true;
      champion = koth.king;
    } else if (activeUids.length < 2 && !live.length && order.length) finished = true;
  } else if (mode === 'life') {
    const left = activeUids.filter((u) => lives[u].length > 0);
    if (!live.length && left.length <= 1 && rounds.length > 0) {
      finished = true;
      champion = left[0] ?? null;
    }
  } else if (mode === 'lgs') {
    if (current && currentDone && rounds.length >= 1) {
      finished = true;
      champion = current.matches[0]?.winner ?? null;
    }
  }

  // ---- standings ----
  const omw = (u) => {
    const opps = rec[u].opps;
    if (!opps.length) return 0;
    const pct = (r) => Math.max(1 / 3, r.wins + r.losses ? r.wins / (r.wins + r.losses) : 0);
    return opps.reduce((sum, o) => sum + pct(rec[o]), 0) / opps.length;
  };
  const standings = uids.map((u) => ({ ...rec[u], omw: omw(u), dropped: isDropped(u) }));
  const alive = (x) => (x.out === null && !x.dropped ? 1 : 0);
  const sorters = {
    swiss: (x, y) => y.wins - x.wins || y.omw - x.omw || x.losses - y.losses || x.seed - y.seed,
    bracket: (x, y) =>
      (y.uid === champion) - (x.uid === champion) ||
      alive(y) - alive(x) ||
      (alive(x) ? x.losses - y.losses : (y.out ?? 0) - (x.out ?? 0)) ||
      y.wins - x.wins ||
      x.seed - y.seed,
    life: (x, y) =>
      (y.uid === champion) - (x.uid === champion) || y.lives - x.lives || (y.out ?? Infinity) - (x.out ?? Infinity) || y.wins - x.wins || x.seed - y.seed,
    points: (x, y) => y.wins - x.wins || x.losses - y.losses || x.seed - y.seed
  };
  const sorter = sorters[mode] ?? sorters.points;
  standings.sort(sorter);
  if (finished && !champion && mode !== 'bracket' && mode !== 'life') {
    const top = standings.filter((x) => !x.dropped);
    if (top[0] && (top.length < 2 || sorter(top[0], top[1]) < 0)) champion = top[0].uid;
  }

  return {
    mode,
    tables,
    rounds,
    current,
    currentDone,
    matches: order,
    byId,
    live,
    lastDealIdx,
    eliminated,
    lives,
    lostLives,
    koth,
    movie,
    standings,
    rec,
    finished,
    champion,
    totalRounds,
    deckMap,
    activeUids
  };
}

// ---------- host planning ----------

// What the host's big button should do right now.
export function hostAction(game, st) {
  if (st.finished) return null;
  const free = st.tables - st.live.length;
  const cur = st.current;
  const undealt = cur ? cur.matches.filter((m) => m.dealt === null && !m.result) : [];
  const many = (n) => (n > 1 ? 'Start next matches' : 'Start next match');

  switch (st.mode) {
    case 'bracket':
    case 'swiss': {
      if (undealt.length) return free > 0 ? { kind: 'deal', label: many(Math.min(free, undealt.length)) } : { kind: 'wait', label: 'All tables busy' };
      if (st.currentDone) return { kind: 'round', label: st.mode === 'bracket' ? 'Advance bracket' : 'Next round' };
      return { kind: 'wait', label: 'Waiting for results' };
    }
    case 'life':
      if (st.live.length) return { kind: 'wait', label: 'Waiting for results' };
      return { kind: 'round', label: st.rounds.length ? 'Start next matches' : 'Start matches' };
    case 'koth':
      if (st.live.length) return { kind: 'wait', label: 'Waiting for the result' };
      return { kind: 'round', label: st.rounds.length ? 'Next challenger' : 'Start first match' };
    case 'movie': {
      const row = st.movie.current;
      if (row && !row.match.result) {
        if (row.match.dealt !== null) return { kind: 'wait', label: 'Match in progress' };
        const both = row.picks[row.match.a] && row.picks[row.match.b];
        return both ? { kind: 'deal', label: 'Lock in decks' } : { kind: 'wait', label: 'Waiting for leader picks' };
      }
      if (row && !row.locked) return { kind: 'wait', label: 'Waiting for the spin' };
      return { kind: 'round', label: st.rounds.length ? 'Next round' : 'Start movie night' };
    }
    case 'casual': {
      const busy = new Set(st.live.flatMap((m) => [m.a, m.b]));
      const idle = st.activeUids.filter((u) => !busy.has(u));
      if (free > 0 && idle.length >= 2) return { kind: 'round', label: many(Math.min(free, Math.floor(idle.length / 2))) };
      return { kind: 'wait', label: free > 0 ? 'Waiting for players' : 'All tables busy' };
    }
    case 'lgs':
      if (st.live.length) return { kind: 'wait', label: 'Waiting for the result' };
      return st.rounds.length === 0 ? { kind: 'round', label: 'Start match' } : null;
    default:
      return null;
  }
}

function takeBye(list, rec) {
  if (list.length % 2 === 0) return null;
  const min = Math.min(...list.map((u) => rec[u].byes));
  for (let i = list.length - 1; i >= 0; i--) if (rec[list[i]].byes === min) return list.splice(i, 1)[0];
  return null;
}

function pairUp(list, rec) {
  const rest = [...list];
  const pairs = [];
  while (rest.length >= 2) {
    const a = rest.shift();
    let idx = rest.findIndex((b) => !rec[a].opps.includes(b));
    if (idx < 0) idx = 0;
    pairs.push([a, rest.splice(idx, 1)[0]]);
  }
  return pairs;
}

// Chooses decks for newly seated matches. Avoids decks in use at other tables, decks a player has already
// been given, and (with Leader Elimination) eliminated decks; repeats only when the pool runs out.
function chooseDecks(game, st, matches, rand) {
  const s = game.settings;
  const out = {};
  const own = (u) => {
    const d = game.roster.find((p) => p.uid === u)?.decks?.[0];
    return d ? ownDeckKey(u, d.id) : null;
  };
  if (st.mode === 'life') {
    for (const m of matches) out[m.id] = Object.fromEntries([m.a, m.b].map((u) => [u, seededShuffle(st.lives[u], rand)[0] ?? null]));
    return out;
  }
  if (s.decks !== 'pool' || !game.pool?.length) {
    for (const m of matches) out[m.id] = { [m.a]: own(m.a), [m.b]: own(m.b) };
    return out;
  }
  if (st.mode === 'movie' && s.movieChoose) {
    const row = st.movie.current;
    for (const m of matches) out[m.id] = { [m.a]: row?.picks[m.a] ?? null, [m.b]: row?.picks[m.b] ?? null };
    return out;
  }
  const gone = new Set(st.eliminated.map((e) => e.key));
  let avail = game.pool.map((d) => d.key).filter((k) => !gone.has(k));
  if (!avail.length) avail = game.pool.map((d) => d.key);
  const used = new Set(st.live.flatMap((m) => Object.values(m.deckKeys ?? {})));
  const history = {};
  for (const m of st.matches) for (const [u, k] of Object.entries(m.deckKeys ?? {})) (history[u] ??= new Set()).add(k);
  const pick = (u, exclude = new Set()) => {
    const keys = seededShuffle(avail, rand);
    const ok = (k) => !exclude.has(k);
    const k =
      keys.find((x) => ok(x) && !used.has(x) && !history[u]?.has(x)) ??
      keys.find((x) => ok(x) && !used.has(x)) ??
      keys.find((x) => ok(x) && !history[u]?.has(x)) ??
      keys.find(ok) ??
      keys[0];
    used.add(k);
    (history[u] ??= new Set()).add(k);
    return k;
  };
  for (const m of matches) {
    const king = st.mode === 'koth' ? st.koth.king : null;
    if (king && st.koth.kingDeckKey && (m.a === king || m.b === king)) {
      const challenger = m.a === king ? m.b : m.a;
      used.add(st.koth.kingDeckKey);
      out[m.id] = { [king]: st.koth.kingDeckKey, [challenger]: pick(challenger, new Set([st.koth.kingDeckKey])) };
    } else {
      const ka = pick(m.a);
      out[m.id] = { [m.a]: ka, [m.b]: pick(m.b, new Set([ka])) };
    }
  }
  return out;
}

function seat(game, st, matches, rand, at) {
  const busy = new Set(st.live.map((m) => m.table));
  const freeTables = [];
  for (let t = 1; t <= st.tables && freeTables.length < matches.length; t++) if (!busy.has(t)) freeTables.push(t);
  const chosen = matches.slice(0, freeTables.length);
  const decks = chooseDecks(game, st, chosen, rand);
  return { t: 'deal', at, seats: chosen.map((m, i) => ({ id: m.id, table: freeTables[i], decks: decks[m.id] })) };
}

function planRound(game, st, rand) {
  const s = game.settings;
  const n = st.rounds.length + 1;
  const rec = st.rec;
  const active = st.activeUids;

  if (st.mode === 'bracket' || st.mode === 'swiss') {
    let pairs = [];
    const byes = [];
    const labels = [];
    if (st.mode === 'swiss') {
      const order = [...active].sort((x, y) => rec[y].wins - rec[x].wins || rec[x].seed - rec[y].seed);
      const bye = takeBye(order, rec);
      if (bye) byes.push(bye);
      pairs = pairUp(order, rec);
      pairs.forEach(() => labels.push(null));
    } else {
      const limit = s.doubleElim ? 2 : 1;
      const alive = active.filter((u) => rec[u].losses < limit);
      if (alive.length < 2) return null;
      const bySeed = (x, y) => rec[x].seed - rec[y].seed;
      if (!s.doubleElim) {
        const order = [...alive].sort(bySeed);
        const bye = takeBye(order, rec);
        if (bye) byes.push(bye);
        pairs = pairUp(order, rec);
        pairs.forEach(() => labels.push(alive.length === 2 ? 'Final' : null));
      } else {
        const w = alive.filter((u) => rec[u].losses === 0).sort(bySeed);
        const l = seededShuffle(alive.filter((u) => rec[u].losses === 1).sort(bySeed), rand);
        let cross = null;
        if (w.length % 2 === 1 && l.length % 2 === 1) cross = [w.pop(), l.shift()];
        for (const [group, label] of [
          [w, 'Winners'],
          [l, 'Losers']
        ]) {
          const bye = takeBye(group, rec);
          if (bye) byes.push(bye);
          for (const p of pairUp(group, rec)) {
            pairs.push(p);
            labels.push(label);
          }
        }
        if (cross) {
          pairs.push(cross);
          labels.push(alive.length === 2 ? 'Grand Finals' : 'Crossover');
        }
      }
    }
    if (!pairs.length) return null;
    const label = labels.includes('Grand Finals') ? 'Grand Finals' : labels.every((l) => l === 'Final') ? 'Final' : null;
    return { t: 'round', label, byes, matches: pairs.map(([a, b], i) => ({ id: `R${n}-${i + 1}`, a, b, bracket: labels[i] })) };
  }

  if (st.mode === 'life') {
    const alive = active.filter((u) => st.lives[u].length > 0);
    const lastByes = new Set(st.rounds.at(-1)?.byes ?? []);
    const prioritized = [
      ...seededShuffle(
        alive.filter((u) => lastByes.has(u)),
        rand
      ),
      ...seededShuffle(
        alive.filter((u) => !lastByes.has(u)),
        rand
      )
    ];
    const count = Math.min(prioritized.length - (prioritized.length % 2), st.tables * 2);
    if (count < 2) return null;
    const playing = seededShuffle(prioritized.slice(0, count), rand);
    const byes = prioritized.slice(count);
    const matches = [];
    for (let i = 0; i < playing.length; i += 2) matches.push({ id: `L${n}-${i / 2 + 1}`, a: playing[i], b: playing[i + 1] });
    return { t: 'round', label: null, byes, matches };
  }

  if (st.mode === 'koth') {
    if (active.length < 2) return null;
    let a;
    let b;
    const king = st.koth.king && active.includes(st.koth.king) ? st.koth.king : null;
    if (!king) {
      [a, b] = seededShuffle(active, rand);
    } else {
      a = king;
      const challengers = seededShuffle(
        active.filter((u) => u !== king),
        rand
      );
      challengers.sort((x, y) => rec[x].lastPlayed - rec[y].lastPlayed || rec[x].played - rec[y].played);
      b = challengers[0];
    }
    return { t: 'round', label: null, byes: [], matches: [{ id: `K${n}`, a, b }] };
  }

  if (st.mode === 'movie') {
    const [a, b] = (game.roster ?? []).map((p) => p.uid);
    if (!a || !b) return null;
    return { t: 'round', label: null, byes: [], matches: [{ id: `M${n}`, a, b }] };
  }

  if (st.mode === 'casual') {
    const busy = new Set(st.live.flatMap((m) => [m.a, m.b]));
    const idle = active
      .filter((u) => !busy.has(u))
      .sort((x, y) => rec[x].lastPlayed - rec[y].lastPlayed || rec[x].played - rec[y].played || rec[x].seed - rec[y].seed);
    const free = st.tables - st.live.length;
    const take = Math.min(free * 2, idle.length - (idle.length % 2));
    if (take < 2) return null;
    const pool = idle.slice(0, take);
    const lastOpp = (u) => rec[u].opps.at(-1);
    const matches = [];
    while (pool.length >= 2) {
      const x = pool.shift();
      let idx = pool.findIndex((y) => lastOpp(x) !== y);
      if (idx < 0) idx = 0;
      matches.push({ id: `C${n}-${matches.length + 1}`, a: x, b: pool.splice(idx, 1)[0] });
    }
    return { t: 'round', label: null, byes: [], matches };
  }
  if (st.mode === 'lgs') {
    const [a, b] = (game.roster ?? []).map((p) => p.uid);
    if (!a || !b || st.rounds.length >= 1) return null;
    return { t: 'round', label: null, byes: [], matches: [{ id: 'G1', a, b, bracket: s.stakes === 'bounty' ? 'LGS Bounty' : 'LGS Match' }] };
  }
  return null;
}

// Builds the events the host appends for its next action (`deal` or `round`).
export function planEvents(game, st, kind, at = Date.now()) {
  const rand = seededRandom(`${game.seed}|e${(game.events ?? []).length}`);
  if (kind === 'deal') {
    const undealt = st.current ? st.current.matches.filter((m) => m.dealt === null && !m.result) : [];
    const ev = seat(game, st, undealt, rand, at);
    return ev.seats.length ? [ev] : [];
  }
  if (kind === 'round') {
    const round = planRound(game, st, rand);
    if (!round) return [];
    // Modes where a new round sits down right away (one tap per round, like the original app).
    const instant =
      st.mode === 'lgs' || st.mode === 'life' || st.mode === 'koth' || st.mode === 'casual' || (st.mode === 'movie' && !game.settings.movieChoose);
    if (!instant) return [round];
    const next = deriveGame({ ...game, events: [...(game.events ?? []), round] });
    return [round, seat(game, { ...st, current: next.current }, next.current.matches, rand, at)];
  }
  return [];
}

// Pairings for round 1 (bracket, Swiss, LGS, and Movie Night), created when the host starts the game.
export function initialEvents(game) {
  if (!['bracket', 'swiss', 'lgs', 'movie'].includes(game.settings.mode)) return [];
  const g = { ...game, events: [] };
  return planEvents(g, deriveGame(g), 'round');
}

// Life Mode: the pool is shuffled and dealt evenly round-robin, one leader at a time (also drives the draft animation).
// Any leftover decks that cannot be evenly distributed across all players are randomly left out (`bench`).
export function dealLives(roster, pool, seed) {
  const rand = seededRandom(`${seed}|lives`);
  const order = seededShuffle(
    pool.map((d) => d.key),
    rand
  );
  const perPlayer = roster.length ? Math.floor(order.length / roster.length) : 0;
  const usableCount = perPlayer * roster.length;
  const dealtOrder = order.slice(0, usableCount);
  const bench = order.slice(usableCount);
  const lives = Object.fromEntries(roster.map((p) => [p.uid, []]));
  const draft = dealtOrder.map((key, i) => {
    const uid = roster[i % roster.length].uid;
    lives[uid].push(key);
    return { uid, key, life: Math.floor(i / roster.length) + 1 };
  });
  return { lives, draft, bench };
}

// What this player should be looking at right now.
export function myStage(st, uid) {
  if (st.finished) return { kind: 'finished' };
  const mine = st.live.find((m) => m.a === uid || m.b === uid);
  if (mine) return { kind: 'match', match: mine };
  if (st.mode === 'movie') {
    const row = st.movie.current;
    if (row && row.match.result && !row.locked) return { kind: 'spin', row };
    if (row && !row.match.result && row.match.dealt === null && (row.match.a === uid || row.match.b === uid)) return { kind: 'pick', row };
  }
  const me = st.standings.find((x) => x.uid === uid);
  if (!me) return { kind: 'spectator' };
  if (me.dropped) return { kind: 'dropped' };
  if (me.out !== null) return { kind: 'eliminated' };
  const pending = st.current?.matches.find((m) => !m.result && (m.a === uid || m.b === uid));
  if (pending) return { kind: 'queued', match: pending };
  if (st.current?.byes.includes(uid) && !st.currentDone) return { kind: 'bye' };
  return { kind: 'waiting' };
}
