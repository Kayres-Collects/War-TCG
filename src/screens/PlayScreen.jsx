import { useCallback, useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { ChevronRight, Crown, Plus, QrCode, Swords, Trophy, Users } from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../auth/context';
import { useMyGames } from '../hooks/useGame';
import { forgetGame } from '../lib/games';
import { describeSettings } from '../lib/play';
import { CODE_LENGTH, codeFromScan, isValidCode, normalizeCode } from '../lib/share';
import { openGame } from '../play/pendingGame';
import Sheet from '../components/Sheet';
import QrScanner from '../components/QrScanner';
import HostSheet from '../components/play/HostSheet';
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

export default function PlayScreen() {
  const { user } = useAuth();
  const games = useMyGames();
  const [sheet, setSheet] = useState(null);

  return (
    <div className="space-y-5 pt-1 animate-fade-in">
      <div className="relative overflow-hidden rounded-3xl bg-ink-850 px-5 py-6 text-center ring-1 ring-white/10">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_0%,rgba(239,43,45,0.3),transparent)]" />
        <div className="relative mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-blood-500 to-blood-700 shadow-xl shadow-blood-600/30">
          <Swords className="h-7 w-7 text-white" />
        </div>
        <h2 className="relative mt-3 text-xl font-black tracking-tight">Play</h2>
        <p className="relative mx-auto mt-1 max-w-xs text-sm text-zinc-400">Brackets, Swiss, King of the Hill, Life Mode, Movie Night and more, live on everyone’s phone.</p>
        <div className="relative mt-5 grid gap-2.5">
          <button
            type="button"
            onClick={() => setSheet('host')}
            className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-4 text-lg font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 transition active:scale-[0.98]"
          >
            <Plus className="h-5 w-5" /> Host
          </button>
          <button
            type="button"
            onClick={() => setSheet('join')}
            className="flex items-center justify-center gap-2 rounded-2xl bg-ink-800 py-4 text-lg font-black ring-1 ring-white/10 transition active:scale-[0.98]"
          >
            <Users className="h-5 w-5" /> Join
          </button>
        </div>
      </div>

      {games.length > 0 && (
        <section>
          <h3 className="mb-2 px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">Your games</h3>
          <ul className="space-y-2">
            {games.map((g) => (
              <GameRow key={g.code} code={g.code} role={g.role} uid={user.uid} />
            ))}
          </ul>
        </section>
      )}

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
    </div>
  );
}
