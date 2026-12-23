import { useEffect, useMemo, useState } from 'react';
import { Cast, CheckCircle2, Crown, FlaskConical, Play, Radio, RotateCcw, SkipForward, Trophy, Users } from 'lucide-react';
import { useCardDb } from '../hooks/useCardDb';
import { buildCardIndex, leaderDisplay } from '../lib/inventory';
import { deriveGame, describeSettings, modeInfo } from '../lib/play';
import { gameLink } from '../lib/games';
import { installGameSfx, playSfx } from '../lib/sfx';
import { connectTvReceiver } from '../lib/tvCast';
import CardImage from '../components/CardImage';
import QrCode from '../components/QrCode';
import { FitText } from '../components/play/fx';
import TvBracketView from './TvBracketView';
import TvSwissView from './TvSwissView';
import TvKothView from './TvKothView';
import TvLifeView from './TvLifeView';
import TvMovieView from './TvMovieView';
import { advanceDemoRound, confirmNextDemoSwissTable, createDemoState, getDemoPendingLifeStep, getDemoPendingSwissStart } from './tvDemoData';

function TvStandby({ status, code, isCast }) {
  return (
    <div className="flex h-screen w-screen flex-col items-center justify-center bg-ink-950 p-8 text-center text-white">
      <div className="mb-6 grid h-20 w-20 place-items-center rounded-3xl bg-blood-500/20 text-blood-400 ring-2 ring-blood-500/40 shadow-[0_0_50px_rgba(239,68,68,0.25)]">
        <Cast className="h-10 w-10" />
      </div>
      <h1 className="text-4xl font-black uppercase italic tracking-[0.18em] text-white">War TCG · TV Broadcast</h1>
      <p className="mt-3 max-w-md text-sm font-semibold text-zinc-400">
        {isCast
          ? 'Ready for Google Cast. Start a Bracket, Swiss, King of the Hill, Life Mode, or Movie Night game on the host device.'
          : `Waiting for live state from host tab${code ? ` (Game ${code})` : ''}…`}
      </p>
      <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-ink-850 px-4 py-2 text-xs font-bold text-zinc-300 ring-1 ring-white/10">
        <Radio className="h-3.5 w-3.5 animate-pulse text-emerald-400" />
        {status}
      </div>
    </div>
  );
}

function TvLobby({ code, game, players, index }) {
  const s = game.settings;
  const info = modeInfo(s.mode);
  const link = gameLink(code);

  return (
    <div className="grid h-full w-full grid-cols-1 gap-8 px-8 py-6 lg:grid-cols-[380px_1fr]">
      {/* Left: Join QR & Room Code */}
      <div className="flex flex-col items-center justify-center gap-5 rounded-3xl bg-ink-850/95 p-7 text-center ring-1 ring-white/15 shadow-2xl">
        <span className="inline-flex items-center gap-2 rounded-full bg-blood-500/20 px-4 py-1 text-xs font-black uppercase tracking-[0.22em] text-blood-300 ring-1 ring-blood-500/40">
          {info.emoji} {info.label}
        </span>
        <div className="rounded-3xl bg-white p-3.5 shadow-xl">
          <QrCode value={link} label={`Join game ${code}`} className="w-52" />
        </div>
        <div>
          <p className="text-xs font-black uppercase tracking-[0.28em] text-zinc-400">Join Code</p>
          <p className="mt-1 font-mono text-6xl font-black tracking-[0.22em] text-white">{code}</p>
        </div>
        <p className="text-xs font-bold text-zinc-400">{describeSettings(s)}</p>
      </div>

      {/* Right: Sliding Player Roster */}
      <div className="flex min-w-0 flex-col justify-between rounded-3xl bg-ink-850/85 p-7 ring-1 ring-white/10">
        <div>
          <div className="mb-5 flex items-center justify-between">
            <h2 className="flex items-center gap-2.5 text-2xl font-black uppercase italic tracking-[0.14em] text-white">
              <Users className="h-6 w-6 text-blood-400" />
              Players Joined ({players.length}/{s.maxPlayers})
            </h2>
            <span className="rounded-full bg-amber-400/15 px-4 py-1 text-xs font-black uppercase tracking-widest text-amber-300 ring-1 ring-amber-400/35">
              Waiting for host to start…
            </span>
          </div>

          {players.length === 0 ? (
            <div className="flex h-56 items-center justify-center rounded-2xl border-2 border-dashed border-white/10 text-lg font-bold text-zinc-500">
              Scan the QR code or enter code {code} to join!
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {players.map((p, i) => {
                const ready = (p.decks?.length ?? 0) > 0;
                const firstDeck = p.decks?.[0];
                const leader = firstDeck ? leaderDisplay(index, firstDeck.leader, firstDeck.art) : null;
                return (
                  <div
                    key={p.uid}
                    className="flex items-center gap-3 rounded-2xl bg-ink-900/90 p-3.5 ring-1 ring-white/10 animate-pop-in"
                    style={{ animationDelay: `${i * 70}ms` }}
                  >
                    <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-lg bg-ink-800 ring-1 ring-white/15">
                      {leader ? (
                        <CardImage card={leader} className="absolute inset-0" />
                      ) : (
                        <span className="grid h-full w-full place-items-center text-xs font-black text-zinc-600">?</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-lg font-black text-white">{p.name}</p>
                      <p className={`truncate text-xs font-bold ${ready ? 'text-emerald-300' : 'text-amber-300'}`}>
                        {ready
                          ? p.decks.length > 1
                            ? `${p.decks.length} decks added`
                            : firstDeck.name
                          : 'Picking deck…'}
                      </p>
                    </div>
                    {ready && <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <p className="mt-4 text-right text-xs font-bold uppercase tracking-widest text-zinc-500">
          Host: {game.hostName}
        </p>
      </div>
    </div>
  );
}

function TvChampion({ st, names, mode }) {
  useEffect(() => {
    playSfx('champion');
    const t = setTimeout(() => playSfx('cheer'), 500);
    return () => clearTimeout(t);
  }, []);

  const champName = st.champion ? names.get(st.champion) : 'Tournament Complete';
  const title = mode === 'movie' ? 'That’s a Wrap!' : mode === 'koth' ? 'King of the Hill' : 'Tournament Champion';

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden p-8 text-center">
      <div className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[120vw] w-[120vw] -translate-x-1/2 -translate-y-1/2 text-amber-300/20">
        <div className="sunburst h-full w-full rounded-full" />
      </div>
      <div className="space-y-5 animate-pop-in">
        <div className="mx-auto grid h-24 w-24 place-items-center rounded-full bg-amber-400/20 ring-4 ring-amber-400/60 shadow-[0_0_70px_rgba(251,191,36,0.6)]">
          {mode === 'koth' ? <Crown className="h-12 w-12 text-amber-300" /> : <Trophy className="h-12 w-12 text-amber-300" />}
        </div>
        <h2 className="-skew-x-6 text-5xl lg:text-6xl font-black uppercase italic tracking-wider text-amber-300 drop-shadow-[0_0_40px_rgba(253,224,71,0.9)]">
          {title}
        </h2>
        <div className="mx-auto h-24 w-full max-w-2xl rounded-full border-4 border-amber-400 bg-black/75 px-10 py-3 text-white shadow-[0_0_70px_rgba(253,224,71,0.5)] backdrop-blur">
          <FitText text={champName} />
        </div>

        {/* Top standings */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {st.standings.slice(0, 6).map((x, i) => (
            <div
              key={x.uid}
              className={`flex items-center gap-2 rounded-2xl px-4 py-2 text-sm font-black ring-1 ${
                i === 0
                  ? 'bg-amber-400/25 text-amber-200 ring-amber-400/50'
                  : 'bg-ink-850/90 text-zinc-200 ring-white/10'
              }`}
            >
              <span className="text-xs text-zinc-400">#{i + 1}</span>
              <span>{names.get(x.uid)}</span>
              <span className="text-xs tabular-nums text-zinc-400">
                {x.wins}-{x.losses}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const DEMO_MODES = [
  { id: 'bracket', label: 'Bracket (8p)' },
  { id: 'swiss', label: 'Swiss (8p)' },
  { id: 'koth', label: 'King of Hill (6p)' },
  { id: 'life', label: 'Life Mode (4p)' },
  { id: 'movie', label: 'Movie Night (2p)' }
];

const IS_TEST_BUILD = import.meta.env.MODE !== 'production';

export default function TvReceiverApp({ code: initialCode, isCast = false }) {
  const isDemo = IS_TEST_BUILD && !isCast && initialCode === 'DEMO';
  const { cards } = useCardDb();
  const index = useMemo(() => buildCardIndex(cards), [cards]);

  const [demoMode, setDemoMode] = useState('bracket');
  const [demoDecks, setDemoDecks] = useState('pool');
  const [demoDoubleElim, setDemoDoubleElim] = useState(false);
  const [demoTables, setDemoTables] = useState(4);
  const [demoLongDraft, setDemoLongDraft] = useState(true);
  const [demoStage, setDemoStage] = useState('running');
  const [demoSeedNonce, setDemoSeedNonce] = useState(0);
  const [demoOverride, setDemoOverride] = useState(null);

  const [livePayload, setLivePayload] = useState(null);
  const [command, setCommand] = useState(null);
  const [status, setStatus] = useState(isCast ? 'Initializing Google Cast…' : 'Connecting to host…');

  useEffect(() => installGameSfx(), []);

  useEffect(() => {
    if (isDemo) return;
    return connectTvReceiver({
      code: initialCode,
      isCast,
      onState: (data) => setLivePayload(data),
      onCommand: (cmd) => setCommand(cmd),
      onStatus: (msg) => setStatus(msg)
    });
  }, [initialCode, isCast, isDemo]);

  const demoBasePayload = useMemo(() => {
    if (!isDemo || cards.length === 0) return null;
    return createDemoState({ mode: demoMode, decksMode: demoDecks, doubleElim: demoDoubleElim, tables: demoTables, longDraft: demoLongDraft, stage: demoStage, cards });
  }, [isDemo, demoMode, demoDecks, demoDoubleElim, demoTables, demoLongDraft, demoStage, cards]);

  const payload = isDemo ? demoOverride || demoBasePayload : livePayload;

  const game = payload?.game ?? null;
  const code = payload?.code || initialCode || '';
  const players = useMemo(() => payload?.players ?? [], [payload?.players]);
  const results = useMemo(() => payload?.results ?? {}, [payload?.results]);
  const actions = useMemo(() => payload?.actions ?? [], [payload?.actions]);

  const st = useMemo(() => {
    if (!game || game.status === 'lobby') return null;
    return deriveGame(game, results, actions);
  }, [game, results, actions]);

  const names = useMemo(() => {
    const src = game?.roster?.length ? game.roster : players;
    return new Map(src.map((p) => [p.uid, p.name]));
  }, [game, players]);

  const allDecks = useMemo(() => (st ? [...st.deckMap.values()] : []), [st]);

  const switchDemo = (
    nextMode,
    nextDecks = demoDecks,
    nextStage = demoStage,
    nextDouble = demoDoubleElim,
    nextTables = demoTables,
    nextLongDraft = demoLongDraft
  ) => {
    setDemoOverride(null);
    setDemoMode(nextMode);
    setDemoDecks(nextDecks);
    setDemoDoubleElim(nextDouble);
    setDemoTables(nextTables);
    setDemoLongDraft(nextLongDraft);
    setDemoStage(nextStage);
    setDemoSeedNonce((n) => n + 1);
  };

  if (!game) {
    return <TvStandby status={isDemo ? 'Loading card database for simulator…' : status} code={code} isCast={isCast} />;
  }

  const mode = game.settings?.mode;
  const info = modeInfo(mode);
  const stageKey = isDemo
    ? `${demoMode}-${demoDecks}-${demoDoubleElim ? 'de' : 'se'}-t${demoTables}-ld${demoLongDraft ? 1 : 0}-${demoStage}-${demoSeedNonce}`
    : `${code}-${mode}`;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-ink-950 text-white select-none">
      {/* Slim Broadcast Top Bar */}
      <header className="flex shrink-0 items-center justify-between border-b border-white/[0.08] bg-black/50 px-6 py-2.5 backdrop-blur">
        <div className="flex items-center gap-3">
          <span className="text-base font-black uppercase italic tracking-[0.16em] text-white">
            WAR <span className="text-blood-500">TCG</span>
          </span>
          <span className="h-4 w-px bg-white/15" />
          <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-zinc-300">
            {info.emoji} {info.label}
          </span>
          {isDemo && (
            <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-500/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-fuchsia-200 ring-1 ring-fuchsia-400/40">
              <FlaskConical className="h-3 w-3" /> Simulator
            </span>
          )}
        </div>
        <div className="flex items-center gap-4">
          <span className="rounded-lg bg-ink-850 px-3 py-1 font-mono text-xs font-black tracking-[0.2em] text-amber-300 ring-1 ring-white/10">
            {code}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            {isDemo ? 'DEMO' : 'LIVE'}
          </span>
        </div>
      </header>

      {/* Main Broadcast Stage */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        {game.status === 'lobby' ? (
          <TvLobby code={code} game={game} players={players} index={index} />
        ) : st?.finished && mode !== 'bracket' ? (
          <TvChampion key={stageKey} st={st} names={names} mode={mode} />
        ) : mode === 'bracket' ? (
          <TvBracketView key={stageKey} game={game} st={st} actions={actions} names={names} index={index} allDecks={allDecks} command={command} />
        ) : mode === 'swiss' ? (
          <TvSwissView key={stageKey} game={game} st={st} actions={actions} names={names} index={index} allDecks={allDecks} command={command} />
        ) : mode === 'koth' ? (
          <TvKothView key={stageKey} game={game} st={st} actions={actions} names={names} index={index} allDecks={allDecks} command={command} />
        ) : mode === 'life' ? (
          <TvLifeView key={stageKey} game={game} st={st} actions={actions} names={names} index={index} allDecks={allDecks} command={command} />
        ) : mode === 'movie' ? (
          <TvMovieView key={stageKey} game={game} st={st} actions={actions} names={names} index={index} allDecks={allDecks} command={command} />
        ) : (
          <TvStandby status="This mode does not use TV Broadcast." code={code} isCast={isCast} />
        )}
      </main>

      {/* Interactive Simulator Dock (ONLY visible on ?tv=DEMO) */}
      {isDemo && (
        <footer className="relative z-50 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-black/90 px-4 py-2.5 backdrop-blur">
          <div className="flex flex-wrap items-center gap-1.5">
            {DEMO_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => switchDemo(m.id, demoDecks, 'running')}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-black transition ${
                  demoMode === m.id
                    ? 'bg-blood-500 text-white shadow-sm'
                    : 'bg-ink-850 text-zinc-300 ring-1 ring-white/10 hover:bg-ink-800 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}

            {demoMode === 'bracket' && (
              <button
                type="button"
                onClick={() => switchDemo('bracket', demoDecks, 'running', !demoDoubleElim)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-black ring-1 transition ${
                  demoDoubleElim
                    ? 'bg-rose-500/25 text-rose-200 ring-rose-400/45 hover:bg-rose-500/35'
                    : 'bg-ink-850 text-zinc-300 ring-white/10 hover:bg-ink-800 hover:text-white'
                }`}
              >
                {demoDoubleElim ? 'Double Elim (Winners + Losers)' : 'Single Elim'}
              </button>
            )}

            {demoMode === 'life' && (
              <button
                type="button"
                onClick={() => switchDemo('life', demoDecks, 'running', demoDoubleElim, demoTables, !demoLongDraft)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-black ring-1 transition ${
                  demoLongDraft
                    ? 'bg-rose-500/25 text-rose-200 ring-rose-400/45 hover:bg-rose-500/35'
                    : 'bg-amber-400/20 text-amber-200 ring-amber-400/45 hover:bg-amber-400/30'
                }`}
              >
                {demoLongDraft ? 'Long Draft: ON' : 'Long Draft: OFF (Quick)'}
              </button>
            )}

            {demoMode !== 'life' && (
              <button
                type="button"
                onClick={() => switchDemo(demoMode, demoDecks === 'pool' ? 'own' : 'pool', 'running')}
                className="rounded-lg bg-sky-500/20 px-2.5 py-1.5 text-[11px] font-black text-sky-200 ring-1 ring-sky-400/35 hover:bg-sky-500/30"
              >
                {demoDecks === 'pool' ? 'Deck Pool (Spin)' : 'Own Decks (BYOD)'}
              </button>
            )}

            {(demoMode === 'bracket' || demoMode === 'swiss' || demoMode === 'life') && (
              <label className="inline-flex items-center gap-2 rounded-lg bg-ink-850 px-2.5 py-1 text-[11px] font-black text-zinc-200 ring-1 ring-white/10">
                <span className="text-zinc-400">Tables:</span>
                <input
                  type="range"
                  min={1}
                  max={demoMode === 'life' ? 2 : 4}
                  step={1}
                  value={Math.min(demoTables, demoMode === 'life' ? 2 : 4)}
                  onChange={(e) => switchDemo(demoMode, demoDecks, 'running', demoDoubleElim, Number(e.target.value))}
                  className="h-1.5 w-16 accent-amber-400 cursor-pointer"
                />
                <span className="w-3 text-center tabular-nums text-amber-300">
                  {Math.min(demoTables, demoMode === 'life' ? 2 : 4)}
                </span>
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => switchDemo(demoMode, demoDecks, demoStage === 'lobby' ? 'running' : 'lobby')}
              className="inline-flex items-center gap-1 rounded-lg bg-ink-850 px-2.5 py-1.5 text-[11px] font-black text-zinc-200 ring-1 ring-white/10 hover:bg-ink-800"
            >
              <Play className="h-3 w-3 text-emerald-400" />
              {demoStage === 'lobby' ? 'Start Game' : 'Show Lobby'}
            </button>

            {demoStage === 'running' && (() => {
              const curPayload = demoOverride || demoBasePayload;
              const pendingSwissRound = demoMode === 'swiss' ? getDemoPendingSwissStart(curPayload) : null;
              const pendingLife = demoMode === 'life' ? getDemoPendingLifeStep(curPayload) : null;
              return (
                <button
                  type="button"
                  onClick={() => setDemoOverride((cur) => confirmNextDemoSwissTable(cur || demoBasePayload))}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-[11px] font-black text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {pendingSwissRound
                    ? `Start Round ${pendingSwissRound} (Host)`
                    : pendingLife
                      ? pendingLife.quick
                        ? `Confirm Decks (${pendingLife.name} · ${pendingLife.readyCount}/${pendingLife.totalCount})`
                        : `Confirm Life #${pendingLife.lifeNum} (${pendingLife.name})`
                      : 'Confirm Match on Phones'}
                </button>
              );
            })()}

            {demoStage === 'running' && demoMode === 'koth' && (
              <>
                <button
                  type="button"
                  onClick={() => setDemoOverride((cur) => advanceDemoRound(cur || demoBasePayload, { upset: false }))}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-400/20 px-2.5 py-1.5 text-[11px] font-black text-amber-200 ring-1 ring-amber-400/40 hover:bg-amber-400/30"
                >
                  <Crown className="h-3.5 w-3.5" />
                  King Defends
                </button>
                <button
                  type="button"
                  onClick={() => setDemoOverride((cur) => advanceDemoRound(cur || demoBasePayload, { upset: true }))}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1.5 text-[11px] font-black text-rose-200 ring-1 ring-rose-400/40 hover:bg-rose-500/30"
                >
                  <Trophy className="h-3.5 w-3.5" />
                  Upset (Dethrone!)
                </button>
              </>
            )}

            {demoStage === 'running' && demoMode !== 'koth' && (
              <button
                type="button"
                onClick={() => setDemoOverride((cur) => advanceDemoRound(cur || demoBasePayload, { upset: false }))}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-400/20 px-2.5 py-1.5 text-[11px] font-black text-amber-200 ring-1 ring-amber-400/40 hover:bg-amber-400/30"
              >
                <Trophy className="h-3.5 w-3.5" />
                Finish Round → Next
              </button>
            )}

            <button
              type="button"
              onClick={() => switchDemo(demoMode, demoDecks, 'champion')}
              className="rounded-lg bg-ink-850 px-2.5 py-1.5 text-[11px] font-black text-amber-300 ring-1 ring-white/10 hover:bg-ink-800"
            >
              Champion
            </button>

            <button
              type="button"
              onClick={() => setCommand({ type: 'command', cmd: 'next', ts: Date.now() })}
              className="inline-flex items-center gap-1 rounded-lg bg-ink-850 px-2.5 py-1.5 text-[11px] font-black text-zinc-200 ring-1 ring-white/10 hover:bg-ink-800"
            >
              <SkipForward className="h-3.5 w-3.5" /> Next
            </button>

            <button
              type="button"
              onClick={() => switchDemo(demoMode, demoDecks, 'running')}
              className="inline-flex items-center gap-1 rounded-lg bg-ink-850 px-2.5 py-1.5 text-[11px] font-black text-zinc-200 ring-1 ring-white/10 hover:bg-ink-800"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Replay
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
