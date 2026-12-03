import { useState } from 'react';
import { Check, Crown, RotateCcw, ShieldCheck } from 'lucide-react';
import Sheet from '../Sheet';
import CardImage from '../CardImage';
import { clearResult, confirmResult, hostSetResult, reportResult } from '../../lib/games';
import { leaderDisplay } from '../../lib/inventory';
import { ErrorNote, PrimaryButton } from '../auth/fields';
import { ChoicePills, FieldLabel } from '../inventory/parts';

export function PoolDeck({ deck, leader, small }) {
  if (!deck) return null;
  return (
    <span className={`flex items-center gap-2 ${small ? '' : 'rounded-xl bg-black/25 p-1.5'}`}>
      <span className={`relative aspect-[63/88] shrink-0 overflow-hidden rounded ring-1 ring-white/10 ${small ? 'w-5' : 'w-8'}`}>
        {leader && <CardImage card={leader} className="absolute inset-0" />}
      </span>
      {!small && (
        <span className="min-w-0 text-left">
          <span className="block truncate text-xs font-bold">{deck.name}</span>
          <span className="block truncate text-[10px] text-zinc-500">{deck.ownerName}’s deck</span>
        </span>
      )}
    </span>
  );
}

export default function MatchSheet({ code, match, names, me, isHost, bestOf, index, onClose }) {
  const report = match.report;
  const result = match.result;
  const inMatch = match.a === me || match.b === me;
  const opp = match.a === me ? match.b : match.a;
  const reportedByOpp = report && report.reporter !== me && inMatch;
  const [editing, setEditing] = useState(!result && !reportedByOpp && (inMatch || isHost));
  const [winner, setWinner] = useState(report?.winner ?? result?.winner ?? null);
  const [score, setScore] = useState(report?.score || result?.score || (bestOf === 3 ? '2-0' : ''));
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');

  const run = async (kind, fn) => {
    setBusy(kind);
    setError('');
    try {
      await fn();
      onClose();
    } catch {
      setError('Couldn’t save that. Check your connection and try again.');
      setBusy(null);
    }
  };

  const name = (u) => names.get(u) ?? 'Player';
  const deckFor = (u) => match.decks?.[u] ?? null;
  const label = match.bracket ? `${match.bracket} · ` : '';
  const title = `Round ${match.round}`;

  const player = (u) => {
    const deck = deckFor(u);
    const won = (result?.winner ?? null) === u;
    return (
      <div className={`flex-1 rounded-2xl p-3 text-center ring-1 ${won ? 'bg-emerald-500/10 ring-emerald-500/40' : 'bg-ink-850 ring-white/10'}`}>
        {won && <Crown className="mx-auto mb-1 h-4 w-4 text-amber-300" />}
        <p className="truncate text-sm font-black">{name(u)}</p>
        {u === me && <p className="text-[10px] font-bold uppercase tracking-wider text-blood-400">You</p>}
        {deck && (
          <div className="mt-2 flex justify-center">
            <PoolDeck deck={deck} leader={leaderDisplay(index, deck.leader, deck.art)} />
          </div>
        )}
      </div>
    );
  };

  return (
    <Sheet label={title} onClose={onClose}>
      <div className="space-y-5 pt-2">
        <div className="text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
            {label}
            {match.table ? `Table ${match.table}` : result ? 'Finished' : 'Waiting for a table'} · Best of {bestOf}
          </p>
          <h2 className="mt-1 text-2xl font-black tracking-tight">{title}</h2>
        </div>

        <div className="flex items-stretch gap-2">
          {player(match.a)}
          <span className="self-center text-xs font-black text-zinc-600">VS</span>
          {player(match.b)}
        </div>

        {result && !editing && (
          <div className="rounded-2xl bg-emerald-500/10 p-4 text-center ring-1 ring-emerald-500/30">
            <p className="flex items-center justify-center gap-1.5 text-sm font-bold text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              {result.auto ? `${name(result.winner)} advances (opponent dropped)` : `${name(result.winner)} won${result.score ? ` ${result.score}` : ''}`}
            </p>
          </div>
        )}

        {!result && report && !editing && (
          <div className="space-y-3 rounded-2xl bg-ink-850 p-4 text-center ring-1 ring-white/10">
            <p className="text-sm">
              <span className="font-bold">{report.reporter === me ? 'You' : name(report.reporter)}</span> reported{' '}
              <span className="font-bold">{report.winner === me ? 'you' : name(report.winner)}</span> won
              {report.score ? ` ${report.score}` : ''}.
            </p>
            {reportedByOpp ? (
              <>
                <PrimaryButton type="button" loading={busy === 'confirm'} onClick={() => run('confirm', () => confirmResult(code, match.id, me))}>
                  <Check className="h-4 w-4" /> Confirm
                </PrimaryButton>
                <button type="button" onClick={() => setEditing(true)} className="w-full py-1 text-sm font-bold text-zinc-400">
                  That’s not right
                </button>
              </>
            ) : (
              <p className="text-xs text-zinc-500">Waiting for {inMatch ? name(opp) : 'the other player'} to confirm.</p>
            )}
          </div>
        )}

        {editing && (
          <div className="space-y-4">
            <div>
              <FieldLabel>Who won?</FieldLabel>
              <div className="grid grid-cols-2 gap-2">
                {[match.a, match.b].map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setWinner(u)}
                    aria-pressed={winner === u}
                    className={`truncate rounded-2xl px-3 py-3.5 text-sm font-black ring-1 transition active:scale-[0.98] ${
                      winner === u ? 'bg-white text-ink-900 ring-white' : 'bg-ink-800 text-zinc-200 ring-white/10'
                    }`}
                  >
                    {u === me ? 'I won' : `${name(u)} won`}
                  </button>
                ))}
              </div>
            </div>
            {bestOf === 3 && (
              <div>
                <FieldLabel>Score</FieldLabel>
                <ChoicePills options={['2-0', '2-1']} value={score} onChange={setScore} />
              </div>
            )}
            <ErrorNote>{error}</ErrorNote>
            <PrimaryButton
              type="button"
              disabled={!winner}
              loading={busy === 'report'}
              onClick={() =>
                run('report', () =>
                  isHost && !inMatch
                    ? hostSetResult(code, match, winner, bestOf === 3 ? score : '', me)
                    : reportResult(code, match, winner, bestOf === 3 ? score : '', me)
                )
              }
            >
              {isHost && !inMatch ? 'Save result' : 'Report result'}
            </PrimaryButton>
            {inMatch && !isHost && <p className="text-center text-xs text-zinc-500">{name(opp)} will be asked to confirm.</p>}
          </div>
        )}

        {isHost && !editing && (
          <div className="space-y-2 border-t border-white/5 pt-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">Host</p>
            {report && !result && (
              <button
                type="button"
                onClick={() => run('approve', () => hostSetResult(code, match, report.winner, report.score ?? '', me))}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-ink-800 py-3 text-sm font-bold ring-1 ring-white/10 active:scale-[0.98]"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-400" /> Approve reported result
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="w-full rounded-2xl bg-ink-800 py-3 text-sm font-bold ring-1 ring-white/10 active:scale-[0.98]"
            >
              {result || report ? 'Change result' : 'Enter result'}
            </button>
            {(result || report) && !result?.auto && (
              <button
                type="button"
                onClick={() => run('clear', () => clearResult(code, match.id))}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-ink-800 py-3 text-sm font-bold text-blood-300 ring-1 ring-white/10 active:scale-[0.98]"
              >
                <RotateCcw className="h-4 w-4" /> Clear result
              </button>
            )}
            <ErrorNote>{!editing ? error : ''}</ErrorNote>
          </div>
        )}
      </div>
    </Sheet>
  );
}
