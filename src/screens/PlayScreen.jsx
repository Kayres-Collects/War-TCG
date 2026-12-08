import { useCallback, useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { ChevronRight, ClipboardList, Crown, History, Plus, QrCode, Swords, Trophy, Users } from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../auth/context';
import { useCardDb } from '../hooks/useCardDb';
import { useMyGames } from '../hooks/useGame';
import { useMatchLogs } from '../hooks/useMatchLogs';
import { forgetGame } from '../lib/games';
import { syncLgsFromGameDoc } from '../lib/lgsLog';
import { buildCardIndex } from '../lib/inventory';
import { computeMatchStats } from '../lib/matchStats';
import { describeSettings } from '../lib/play';
import { CODE_LENGTH, codeFromScan, isValidCode, normalizeCode } from '../lib/share';
import { openGame } from '../play/pendingGame';
import Sheet from '../components/Sheet';
import QrScanner from '../components/QrScanner';
import HostSheet from '../components/play/HostSheet';
import LogResultSheet from '../components/play/LogResultSheet';
import MatchHistorySheet from '../components/play/MatchHistorySheet';
import LeaderStatsSection from '../components/play/LeaderStatsSection';
import LiveEventBanner from '../components/LiveEventBanner';
import { PrimaryButton } from '../components/auth/fields';

function JoinSheet({ onClose }) {
  const [code, setCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const valid = isValidCode(code);
  const onScan = useCallback(
    (text) => {
      const scanned = codeFromScan(text, 'g');
      setScanning(false);
      if (isValidCode(scanned)) {
        openGame(scanned);
        onClose();
      } else setScanError('That QR code isn’t a War TCG game. Try again or type the code.');
    },
    [onClose]
  );
  return (
    <Sheet label="Join a game" onClose={onClose}>
      {scanning && <QrScanner onResult={onScan} onClose={() => setScanning(false)} />}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          openGame(code);
          onClose();
        }}
        className="space-y-5 pt-2 text-center"
      >
        <div>
          <h2 className="text-2xl font-black tracking-tight">Join a game</h2>
          <p className="mt-1 text-sm text-zinc-400">Scan the host’s QR code, or type their {CODE_LENGTH}-character code.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setScanError('');
            setScanning(true);
          }}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-4 text-base font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 transition active:scale-[0.98]"
        >
          <QrCode className="h-5 w-5" /> Scan QR code
        </button>
        {scanError && <p className="text-sm text-amber-300">{scanError}</p>}
        <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
          <span className="h-px flex-1 bg-white/10" /> or enter code <span className="h-px flex-1 bg-white/10" />
        </div>
        <input
          value={code}
          onChange={(e) => setCode(normalizeCode(e.target.value))}
          placeholder="ABC234"
          aria-label="Game code"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          className="w-full rounded-2xl bg-ink-800/90 py-4 text-center font-mono text-3xl font-black uppercase tracking-[0.35em] ring-1 ring-white/10 placeholder:text-zinc-700 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
        />
        <PrimaryButton type="submit" disabled={!valid}>
          Join
        </PrimaryButton>
      </form>
    </Sheet>
  );
}

const STATUS = {
  lobby: ['Lobby', 'bg-sky-500/15 text-sky-300'],
  running: ['Live', 'bg-emerald-500/15 text-emerald-300'],
  done: ['Finished', 'bg-ink-700 text-zinc-400']
};

function GameRow({ code, role, uid }) {
  const [game, setGame] = useState(undefined);
  useEffect(
    () =>
      onSnapshot(
        doc(db, 'games', code),
        (snap) => setGame(snap.exists() ? snap.data() : null),
        () => setGame(null)
      ),
    [code]
  );
  useEffect(() => {
    if (game === null) forgetGame(uid, code).catch(() => {});
  }, [game, uid, code]);
  useEffect(() => {
    if (game?.settings?.mode === 'lgs' && game.status === 'done') {
      syncLgsFromGameDoc(code, game, uid).catch(() => {});
    }
  }, [game, code, uid]);
  if (!game) return game === undefined ? <li className="skeleton h-20 rounded-2xl" /> : null;
  const [label, cls] = STATUS[game.status] ?? STATUS.done;
  const s = game.settings;
  return (
    <li>
      <button
        type="button"
        onClick={() => openGame(code)}
        className="flex w-full items-center gap-3 rounded-2xl bg-ink-850 p-3.5 text-left ring-1 ring-white/10 transition active:scale-[0.99]"
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-ink-700">
          {game.status === 'done' ? <Trophy className="h-5 w-5 text-zinc-400" /> : <Swords className="h-5 w-5 text-blood-400" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="font-mono text-base font-black tracking-[0.15em]">{code}</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${cls}`}>{label}</span>
            {role === 'host' && <Crown className="h-3.5 w-3.5 text-amber-300" />}
          </span>
          <span className="block truncate text-xs text-zinc-400">
            {describeSettings(s)} · {role === 'host' ? 'You’re hosting' : `Host ${game.hostName}`}
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-zinc-500" />
      </button>
    </li>
  );
}

export default function PlayScreen({ decks = [] }) {
  const { user } = useAuth();
  const { cards } = useCardDb();
  const games = useMyGames();
  const matchApi = useMatchLogs();
  const [sheet, setSheet] = useState(null); // 'host' | 'join' | 'log' | 'history' | null
  const [logLeader, setLogLeader] = useState(null);

  const index = useMemo(() => buildCardIndex(cards), [cards]);
  const stats = useMemo(
    () => computeMatchStats(matchApi.logs, decks, matchApi.hiddenSet, index),
    [matchApi.logs, decks, matchApi.hiddenSet, index]
  );

  const openLogSheet = useCallback((leaderId = null) => {
    setLogLeader(leaderId);
    setSheet('log');
  }, []);

  return (
    <div className="space-y-5 lg:space-y-6 pt-1 animate-fade-in">
      <LiveEventBanner index={index} />
      <div className="space-y-5 lg:grid lg:grid-cols-2 lg:gap-6 lg:space-y-0">
        <div className="relative flex flex-col justify-between overflow-hidden rounded-3xl bg-ink-850 px-5 py-6 lg:px-7 lg:py-7 text-center ring-1 ring-white/10">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_0%,color-mix(in_srgb,var(--color-blood-500)_30%,transparent),transparent)]" />
          <div className="relative">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-blood-500 to-blood-700 shadow-xl shadow-blood-600/30">
              <Swords className="h-7 w-7 text-white" />
            </div>
            <h2 className="mt-3 text-xl lg:text-2xl font-black tracking-tight">Play</h2>
            <p className="mx-auto mt-1 max-w-xs lg:max-w-sm text-sm text-zinc-400">
              LGS 1v1, Brackets, Swiss, King of the Hill, Life Mode, Movie Night and more, live on everyone’s phone.
            </p>
          </div>
          <div className="relative mt-5 grid gap-2.5 lg:grid-cols-2">
            <button
              type="button"
              onClick={() => setSheet('host')}
              className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-4 lg:py-3.5 text-lg lg:text-base font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 transition hover:brightness-110 active:scale-[0.98]"
            >
              <Plus className="h-5 w-5" /> Host
            </button>
            <button
              type="button"
              onClick={() => setSheet('join')}
              className="flex items-center justify-center gap-2 rounded-2xl bg-ink-800 py-4 lg:py-3.5 text-lg lg:text-base font-black ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.98]"
            >
              <Users className="h-5 w-5" /> Join
            </button>
          </div>
        </div>

        <div className="relative flex flex-col justify-between overflow-hidden rounded-3xl bg-ink-850 px-5 py-6 lg:px-7 lg:py-7 text-center ring-1 ring-white/10">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_0%,rgba(56,189,248,0.3),transparent)]" />
          <div className="relative">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-sky-500 to-blue-700 shadow-xl shadow-blue-600/30">
              <ClipboardList className="h-7 w-7 text-white" />
            </div>
            <h2 className="mt-3 text-xl lg:text-2xl font-black tracking-tight">Local Results</h2>
            <p className="mx-auto mt-1 max-w-xs lg:max-w-sm text-sm text-zinc-400">
              Log your wins and losses with any deck against any leader to track your matchup stats.
            </p>
          </div>
          <div className="relative mt-5 grid gap-2.5 lg:grid-cols-2">
            <button
              type="button"
              onClick={() => openLogSheet(null)}
              className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-sky-500 to-blue-600 py-4 lg:py-3.5 text-lg lg:text-base font-black text-white shadow-lg shadow-blue-600/40 ring-1 ring-white/15 transition hover:brightness-110 active:scale-[0.98]"
            >
              <Plus className="h-5 w-5" /> Log result
            </button>
            <button
              type="button"
              onClick={() => setSheet('history')}
              className="flex items-center justify-center gap-2 rounded-2xl bg-ink-800 py-4 lg:py-3.5 text-lg lg:text-base font-black ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.98]"
            >
              <History className="h-5 w-5" /> History
              {matchApi.logs.length > 0 && (
                <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-xs font-black text-sky-300 tabular-nums">
                  {matchApi.logs.length}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      <div className={games.length > 0 ? 'space-y-5 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 lg:space-y-0' : ''}>
        {games.length > 0 && (
          <section className="lg:order-2 lg:col-span-4 lg:sticky lg:top-24">
            <h3 className="mb-2 px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">Your games</h3>
            <ul className="space-y-2">
              {games.map((g) => (
                <GameRow key={g.code} code={g.code} role={g.role} uid={user.uid} />
              ))}
            </ul>
          </section>
        )}

        <div className={games.length > 0 ? 'lg:order-1 lg:col-span-8' : ''}>
          <LeaderStatsSection
            stats={stats}
            loaded={matchApi.loaded}
            error={matchApi.error}
            wide={games.length === 0}
            onLogForLeader={openLogSheet}
            onHideLeader={matchApi.hideLeader}
            onUnhideLeader={matchApi.unhideLeader}
          />
        </div>
      </div>

      {sheet === 'host' && (
        <HostSheet
          onClose={() => setSheet(null)}
          onCreated={(code) => {
            setSheet(null);
            openGame(code);
          }}
        />
      )}
      {sheet === 'join' && <JoinSheet onClose={() => setSheet(null)} />}
      {sheet === 'log' && (
        <LogResultSheet
          decks={decks}
          recentOpponents={stats.recentOpponents}
          initialLeader={logLeader}
          onSave={matchApi.logMatch}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'history' && (
        <MatchHistorySheet logs={matchApi.logs} onDelete={matchApi.deleteMatch} onClose={() => setSheet(null)} />
      )}
    </div>
  );
}
