// Builds real, playable multi-player simulated game payloads for ?tv=DEMO
// using the actual play.js engine (dealLives, initialEvents, planEvents, deriveGame).
import { dealLives, deriveGame, initialEvents, planEvents } from '../lib/play';

const DEMO_NAMES = ['Kayre', 'ZoroMain', 'NamiTCG', 'LawPilot', 'ShanksFan', 'AceCrew', 'ViviGG', 'CrocBoss'];
const PREFERRED_LEADERS = [
  'OP09-001',
  'OP05-060',
  'OP01-001',
  'OP07-051',
  'OP06-086',
  'ST13-003',
  'OP05-098',
  'OP01-002',
  'OP08-001',
  'OP09-042',
  'OP09-061',
  'OP09-081'
];

function pickDemoLeaders(cards = []) {
  const leaders = cards.filter((c) => c.category === 'Leader' && !c.isAlt);
  const byId = new Map(leaders.map((c) => [c.id, c]));
  const picked = [];
  for (const id of PREFERRED_LEADERS) {
    if (byId.has(id)) picked.push(byId.get(id));
  }
  for (const c of leaders) {
    if (picked.length >= 16) break;
    if (!picked.some((x) => x.id === c.id)) picked.push(c);
  }
  return picked;
}

export function createDemoState({ mode = 'bracket', decksMode = 'pool', doubleElim = false, tables = null, stage = 'running', cards = [] }) {
  const leaders = pickDemoLeaders(cards);
  const playerCount = mode === 'movie' ? 2 : mode === 'life' ? 4 : mode === 'koth' ? 6 : 8;
  const code = 'DEMO88';
  const seed = `demo-${mode}-${decksMode}-${doubleElim ? 'de' : 'se'}`;

  const players = DEMO_NAMES.slice(0, playerCount).map((name, i) => {
    const decksPerPlayer = mode === 'life' ? 3 : 2;
    const decks = [];
    for (let d = 0; d < decksPerPlayer; d++) {
      const card = leaders[(i * decksPerPlayer + d) % Math.max(1, leaders.length)];
      decks.push({
        id: `d-${i}-${d}`,
        name: card ? `${card.name}` : `Leader ${i + 1}`,
        leader: card?.id ?? 'OP01-001',
        art: null,
        total: 50,
        valid: true
      });
    }
    return {
      uid: `demo-p${i + 1}`,
      name,
      decks,
      movies: mode === 'movie' ? ['One Piece Film: Red', 'Spirited Away', 'Akira', 'Spider-Verse', 'The Matrix'] : [],
      joinedAt: Date.now() - (playerCount - i) * 10000
    };
  });

  const defaultTables = mode === 'koth' || mode === 'movie' ? 1 : Math.max(1, Math.floor(playerCount / 2));
  const settings = {
    mode,
    decks: mode === 'life' ? 'pool' : decksMode,
    maxPlayers: playerCount,
    tables: mode === 'koth' || mode === 'movie' ? 1 : Math.max(1, Math.min(4, tables || defaultTables)),
    bestOf: 1,
    swissRounds: 3,
    doubleElim: mode === 'bracket' ? doubleElim : false,
    leaderElim: false,
    kothTarget: 3,
    longDraft: true,
    movieChoose: false,
    loserSpins: false,
    matchMinutes: 35,
    overtimeMinutes: 5,
    stakes: 'fun'
  };

  if (stage === 'lobby') {
    return {
      type: 'state',
      code,
      game: {
        host: players[0].uid,
        hostName: players[0].name,
        settings,
        status: 'lobby',
        roster: [],
        rosterUids: [],
        dropped: [],
        events: []
      },
      players,
      results: {},
      actions: [],
      ts: Date.now()
    };
  }

  const roster = players.map((p) => ({
    uid: p.uid,
    name: p.name,
    decks: p.decks,
    movies: p.movies
  }));

  const game = {
    host: roster[0].uid,
    hostName: roster[0].name,
    settings,
    status: 'running',
    seed,
    roster,
    rosterUids: roster.map((p) => p.uid),
    dropped: [],
    startedAt: Date.now()
  };

  if (settings.decks === 'pool' || mode === 'life') {
    game.pool = roster.flatMap((p) =>
      p.decks.map((d) => ({
        key: `${p.uid}:${d.id}`,
        owner: p.uid,
        ownerName: p.name,
        id: d.id,
        name: d.name,
        leader: d.leader,
        art: d.art ?? null
      }))
    );
  }
  if (mode === 'life') {
    game.lives = dealLives(roster, game.pool, seed).lives;
  }

  // Create initial pairings AND deal the first wave of tables so live zoom-in & spin animations play!
  game.events = initialEvents(game);
  if (mode === 'bracket' || mode === 'swiss') {
    const dealEv = planEvents(game, deriveGame(game), 'deal');
    if (dealEv.length) game.events = [...game.events, ...dealEv];
  } else if (mode === 'koth') {
    // KOTH initialEvents is empty until host starts Match 1; planEvents('round') creates [round, deal].
    const kothEv = planEvents(game, deriveGame(game), 'round');
    if (kothEv.length) game.events = [...game.events, ...kothEv];
  }

  const results = {};
  const actions = [];

  if (stage === 'champion') {
    let guard = 0;
    while (guard++ < 25) {
      const st = deriveGame(game, results, actions);
      if (st.finished) break;
      if (st.live.length > 0) {
        for (const m of st.live) {
          results[m.id] = {
            a: m.a,
            b: m.b,
            winner: m.a,
            score: '1-0',
            reporter: m.a,
            confirmed: true,
            confirmedBy: m.b,
            at: Date.now() + guard * 100
          };
        }
      } else {
        const dealEv = planEvents(game, st, 'deal');
        if (dealEv.length) {
          game.events = [...game.events, ...dealEv];
          continue;
        }
        const nextEv = planEvents(game, st, 'round');
        if (!nextEv.length) break;
        game.events = [...game.events, ...nextEv];
      }
    }
    game.status = 'done';
    game.endedAt = Date.now();
  }

  return {
    type: 'state',
    code,
    game,
    players,
    results,
    actions,
    ts: Date.now()
  };
}

// Simulate finishing all currently live matches and dealing the next round (or triggering a KOTH dethrone).
export function advanceDemoRound(payload, { upset = false } = {}) {
  if (!payload?.game || payload.game.status !== 'running') return payload;
  const game = { ...payload.game, events: [...(payload.game.events ?? [])] };
  const results = { ...(payload.results ?? {}) };
  const actions = [...(payload.actions ?? [])];

  const st = deriveGame(game, results, actions);
  if (st.live.length > 0) {
    st.live.forEach((m, idx) => {
      const winner = upset ? m.b : idx % 2 === 0 ? m.a : m.b;
      results[m.id] = {
        a: m.a,
        b: m.b,
        winner,
        score: '1-0',
        reporter: winner,
        confirmed: true,
        confirmedBy: winner === m.a ? m.b : m.a,
        at: Date.now() + idx * 50
      };
    });
  }

  const after = deriveGame(game, results, actions);
  if (!after.finished) {
    // First try dealing any waiting matches in the current round; otherwise generate the next round & deal it.
    let nextEv = planEvents(game, after, 'deal');
    if (!nextEv.length) {
      nextEv = planEvents(game, after, 'round');
      if (nextEv.length) {
        game.events = [...game.events, ...nextEv];
        const afterRound = deriveGame(game, results, actions);
        const dealEv = planEvents(game, afterRound, 'deal');
        if (dealEv.length) game.events = [...game.events, ...dealEv];
      }
    } else {
      game.events = [...game.events, ...nextEv];
    }
  } else {
    game.status = 'done';
    game.endedAt = Date.now();
  }

  return { ...payload, game, results, actions, ts: Date.now() };
}

// Simulate both competitors on the first unconfirmed live Swiss table tapping "Let's go" on their phones.
export function confirmNextDemoSwissTable(payload) {
  if (!payload?.game || payload.game.status !== 'running') return payload;
  const actions = [...(payload.actions ?? [])];
  const st = deriveGame(payload.game, payload.results ?? {}, actions);

  const confirmedByMatch = new Map();
  for (const a of actions) {
    if (a.type === 'lock' && a.data?.tvReady && a.data?.matchId) {
      if (!confirmedByMatch.has(a.data.matchId)) confirmedByMatch.set(a.data.matchId, new Set());
      confirmedByMatch.get(a.data.matchId).add(a.uid);
    }
  }

  const nextMatch = st.live.find((m) => {
    const set = confirmedByMatch.get(m.id);
    return !(set?.has(m.a) && set?.has(m.b));
  });
  if (!nextMatch) return payload;

  const now = Date.now();
  actions.push(
    { id: `demo-a-${now}`, uid: nextMatch.a, type: 'lock', round: nextMatch.round, data: { tvReady: true, matchId: nextMatch.id }, at: now },
    { id: `demo-b-${now}`, uid: nextMatch.b, type: 'lock', round: nextMatch.round, data: { tvReady: true, matchId: nextMatch.id }, at: now + 1 }
  );

  return { ...payload, actions, ts: now };
}
