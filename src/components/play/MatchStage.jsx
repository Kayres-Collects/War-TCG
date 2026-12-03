import { useState } from 'react';
import { Check, Hourglass } from 'lucide-react';
import { confirmResult, reportResult } from '../../lib/games';
import { playSfx } from '../../lib/sfx';
import { leaderGradient } from '../../play/fxUtils';
import { FitText, LeaderArt, MatchClock } from './fx';

function Panel({ uid, name, deck, index, you, crown, onDeclare, disabled }) {
  const card = deck ? index.byId.get(deck.leader) : null;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onDeclare(uid)}
      className="group relative flex w-full items-center gap-3 overflow-hidden p-4 text-left transition active:scale-[0.98] disabled:active:scale-100"
      style={leaderGradient(card)}
    >
      <span className="absolute inset-0 bg-black/45" />
      <LeaderArt deck={deck} index={index} className="relative w-24 shrink-0 border-2 border-white/30 shadow-[0_0_30px_rgba(0,0,0,0.8)]" />
      <span className="relative min-w-0 flex-1">
        {crown && <span className="block text-[10px] font-black uppercase tracking-[0.3em] text-amber-300">King 👑</span>}
        {you && <span className="block text-[10px] font-black uppercase tracking-[0.3em] text-white/70">You</span>}
        <span className="block h-10 -skew-x-12 text-white drop-shadow-[0_3px_3px_rgba(0,0,0,0.9)]">
          <FitText text={name} />
        </span>
        <span className="mt-1 block truncate text-xs font-bold text-white/85">{deck?.name}</span>
        {!disabled && (
          <span className="mt-2 inline-block rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-amber-300 ring-1 ring-amber-300/40">
            Tap if {you ? 'you' : 'they'} won
          </span>
        )}
      </span>
    </button>
  );
}

export default function MatchStage({ code, game, match, names, me, index, kingUid }) {
  const [declare, setDeclare] = useState(null);
  const [score, setScore] = useState('2-0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bestOf = game.settings.bestOf;
  const top = match.a === me ? match.b : match.a;
  const bottom = top === match.a ? match.b : match.a;
  const report = match.report;
  const mine = report && report.reporter === me;
  const theirs = report && report.reporter !== me;

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      setDeclare(null);
    } catch {
      setError('Couldn’t save that. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <span className="rounded-full bg-amber-400/15 px-3 py-1 text-xs font-black uppercase italic tracking-widest text-amber-300 ring-1 ring-amber-400/40">
          {match.bracket ? `${match.bracket} · ` : ''}Table {match.table}
        </span>
        <MatchClock dealtAt={match.dealtAt} minutes={game.settings.matchMinutes} overtime={game.settings.overtimeMinutes} alarm />
      </div>

      <div className="relative overflow-hidden rounded-3xl ring-2 ring-white/10 shadow-2xl shadow-black/60">
        <Panel uid={top} name={names.get(top)} deck={match.decks?.[top]} index={index} crown={top === kingUid} onDeclare={setDeclare} disabled={Boolean(report) || busy} />
        <div className="relative z-10 h-1.5 bg-ink-950">
          <span className="absolute left-1/2 top-1/2 grid h-14 w-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-4 border-ink-700 bg-ink-950 text-xl font-black italic text-zinc-400">
            VS
          </span>
        </div>
        <Panel uid={bottom} name={names.get(bottom)} deck={match.decks?.[bottom]} index={index} you crown={bottom === kingUid} onDeclare={setDeclare} disabled={Boolean(report) || busy} />

        {mine && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/80 p-6 text-center backdrop-blur-sm animate-fade-in">
            <Hourglass className="h-8 w-8 animate-pulse text-amber-300" />
            <p className="mt-2 text-2xl font-black uppercase italic text-amber-300">Winner logged</p>
            <p className="mt-1 text-sm text-zinc-300">
              You said <span className="font-bold text-white">{report.winner === me ? 'you' : names.get(report.winner)}</span> won{report.score ? ` ${report.score}` : ''}. Waiting for{' '}
              {names.get(top)} to confirm.
            </p>
          </div>
        )}
      </div>

      {theirs && (
        <div className="space-y-3 rounded-3xl bg-gradient-to-br from-amber-400/20 to-blood-600/20 p-4 text-center ring-2 ring-amber-400/50 animate-pop-in">
          <p className="text-sm text-zinc-200">
            <span className="font-black text-white">{names.get(report.reporter)}</span> says{' '}
            <span className="font-black text-amber-300">{report.winner === me ? 'you' : names.get(report.winner)}</span> won{report.score ? ` ${report.score}` : ''}.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setDeclare(top)}
              className="rounded-2xl bg-ink-800 py-3 text-sm font-bold ring-1 ring-white/10 active:scale-[0.98]"
            >
              Not right
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await confirmResult(code, match.id, me);
                  playSfx('winner');
                })
              }
              className="flex items-center justify-center gap-1.5 rounded-2xl bg-amber-400 py-3 text-sm font-black uppercase text-ink-950 shadow-lg shadow-amber-500/40 active:scale-[0.98]"
            >
              <Check className="h-4 w-4" /> Confirm
            </button>
          </div>
        </div>
      )}
      {error && <p className="px-1 text-center text-sm text-blood-300">{error}</p>}

      {declare && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/90 p-5 backdrop-blur-sm animate-fade-in" onClick={() => setDeclare(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-3xl border-4 border-amber-400 bg-ink-900 p-6 text-center shadow-[0_0_80px_rgba(234,179,8,0.35)] animate-pop-in">
            <p className="text-lg font-bold text-zinc-300">Declare</p>
            <div className="my-2 h-16 -skew-x-6 text-amber-300 drop-shadow-[0_0_20px_rgba(234,179,8,0.5)]">
              <FitText text={declare === me ? 'YOU' : names.get(declare)} />
            </div>
            <p className="text-lg font-bold text-zinc-300">the winner?</p>
            {bestOf === 3 && (
              <div className="mt-4 grid grid-cols-2 gap-2">
                {['2-0', '2-1'].map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setScore(sc)}
                    className={`rounded-xl py-2.5 text-lg font-black ring-1 ${score === sc ? 'bg-white text-ink-900 ring-white' : 'bg-ink-800 text-zinc-300 ring-white/10'}`}
                  >
                    {sc}
                  </button>
                ))}
              </div>
            )}
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setDeclare(null)} className="rounded-2xl bg-ink-700 py-3.5 text-base font-black uppercase">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    playSfx('winner');
                    setTimeout(() => playSfx('cheer'), 200);
                    await reportResult(code, match, declare, bestOf === 3 ? score : '', me);
                  })
                }
                className="rounded-2xl bg-amber-400 py-3.5 text-base font-black uppercase text-ink-950 shadow-[0_0_30px_rgba(234,179,8,0.6)]"
              >
                Yes, confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
