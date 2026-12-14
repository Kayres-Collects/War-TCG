import { useMemo, useState } from 'react';
import { Check, ChevronRight, Layers, Loader2, Search, Trophy, XCircle } from 'lucide-react';
import Sheet from '../Sheet';
import CardImage from '../CardImage';
import LeaderPicker from '../deck/LeaderPicker';
import { ErrorNote } from '../auth/fields';
import { useCardDb } from '../../hooks/useCardDb';
import { buildCardIndex, leaderDisplay } from '../../lib/inventory';
import { COLOR_DOT } from '../../lib/deck';
import { baseLeaderId } from '../../lib/matchStats';

export default function LogResultSheet({
  decks = [],
  recentOpponents = [],
  initialLeader = null,
  initialResult = 'win',
  onSave,
  onClose
}) {
  const { cards } = useCardDb();
  const index = useMemo(() => buildCardIndex(cards), [cards]);

  const initialSelection = useMemo(() => {
    if (initialLeader) {
      const matchDeck = decks.find((d) => baseLeaderId(d.leader, index) === initialLeader);
      if (matchDeck) return { mode: 'deck', deckId: matchDeck.id, customLeader: null };
      const card = index.byId.get(initialLeader) ?? null;
      return { mode: 'leader', deckId: null, customLeader: card };
    }
    if (decks.length > 0) return { mode: 'deck', deckId: decks[0].id, customLeader: null };
    return { mode: 'leader', deckId: null, customLeader: null };
  }, [decks, initialLeader, index]);

  const [result, setResult] = useState(initialResult);
  const [deckId, setDeckId] = useState(initialSelection.deckId);
  const [customLeader, setCustomLeader] = useState(initialSelection.customLeader);
  const [oppLeader, setOppLeader] = useState(null);
  const [turnOrder, setTurnOrder] = useState('');
  const [note, setNote] = useState('');
  const [picking, setPicking] = useState(null); // 'self' | 'opp' | null
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const selectedDeck = decks.find((d) => d.id === deckId) ?? null;
  const selfLeaderId = selectedDeck
    ? baseLeaderId(selectedDeck.leader, index)
    : customLeader
      ? baseLeaderId(customLeader.id, index)
      : '';
  const selfDisplay = selectedDeck
    ? leaderDisplay(index, selectedDeck.leader, selectedDeck.leaderArt)
    : customLeader;

  const recentOppCards = useMemo(
    () => recentOpponents.map((id) => index.byId.get(id)).filter(Boolean),
    [recentOpponents, index]
  );

  const canSave = Boolean(selfLeaderId && oppLeader && !busy);

  const submit = async (e) => {
    e.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setError('');
    try {
      await onSave({
        leader: selfLeaderId,
        leaderArt: selectedDeck?.leaderArt ?? (customLeader?.isAlt ? customLeader.id : null),
        deckId: selectedDeck?.id ?? null,
        deckName: selectedDeck?.name ?? customLeader?.name ?? selfLeaderId,
        oppLeader: baseLeaderId(oppLeader.id, index),
        result,
        turnOrder,
        note
      });
      onClose();
    } catch (err) {
      setError(
        err.code === 'permission-denied'
          ? 'Firestore denied this write. Make sure the updated firestore.rules are published.'
          : 'Could not save result. Try again.'
      );
      setBusy(false);
    }
  };

  return (
    <Sheet label="Log local result" accent="blue" onClose={onClose}>
      <form onSubmit={submit} className="space-y-5 pt-2">
        <div className="text-center">
          <h2 className="text-2xl font-black tracking-tight">Log result</h2>
          <p className="mt-1 text-sm text-zinc-400">Record a local or practice game for your matchup stats.</p>
        </div>

        {/* Win / Loss toggle */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            aria-pressed={result === 'win'}
            onClick={() => setResult('win')}
            className={`flex items-center justify-center gap-2 rounded-2xl py-3.5 text-base font-black ring-1 transition active:scale-[0.98] ${
              result === 'win'
                ? 'bg-emerald-500/20 text-emerald-300 ring-emerald-400/70 shadow-lg shadow-emerald-600/20'
                : 'bg-ink-800/90 text-zinc-400 ring-white/10'
            }`}
          >
            <Trophy className="h-5 w-5" /> Won
          </button>
          <button
            type="button"
            aria-pressed={result === 'loss'}
            onClick={() => setResult('loss')}
            className={`flex items-center justify-center gap-2 rounded-2xl py-3.5 text-base font-black ring-1 transition active:scale-[0.98] ${
              result === 'loss'
                ? 'bg-rose-500/20 text-rose-300 ring-rose-400/70 shadow-lg shadow-rose-600/20'
                : 'bg-ink-800/90 text-zinc-400 ring-white/10'
            }`}
          >
            <XCircle className="h-5 w-5" /> Lost
          </button>
        </div>

        {/* Your deck / leader */}
        <div>
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">Your deck</span>
            <button
              type="button"
              onClick={() => setPicking('self')}
              className="text-xs font-bold text-sky-400 transition active:opacity-70"
            >
              {selectedDeck || customLeader ? 'Pick any leader' : 'Browse leaders'}
            </button>
          </div>

          {decks.length > 0 ? (
            <div className="-mx-5 flex gap-2 overflow-x-auto no-scrollbar px-5 pb-1">
              {decks.map((d) => {
                const on = selectedDeck?.id === d.id;
                const art = leaderDisplay(index, d.leader, d.leaderArt);
                return (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setDeckId(d.id);
                      setCustomLeader(null);
                    }}
                    className={`flex w-44 shrink-0 items-center gap-2.5 rounded-2xl p-2 text-left ring-1 transition active:scale-[0.98] ${
                      on ? 'bg-sky-500/15 ring-sky-400/70' : 'bg-ink-850 ring-white/10'
                    }`}
                  >
                    <span className="relative aspect-[63/88] w-10 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/10">
                      {art && <CardImage card={art} className="absolute inset-0" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-white">{d.name}</span>
                      <span className="block truncate text-[11px] text-zinc-400">{art?.name ?? d.leader}</span>
                    </span>
                    {on && (
                      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-sky-500 text-white">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            !customLeader && (
              <button
                type="button"
                onClick={() => setPicking('self')}
                className="flex w-full items-center gap-3 rounded-2xl bg-ink-800/90 p-3 text-left ring-1 ring-white/10 transition active:scale-[0.99]"
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-ink-700 text-zinc-400">
                  <Layers className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">Choose your leader</span>
                  <span className="block text-xs text-zinc-500">No saved decks yet — pick any leader to log</span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-zinc-500" />
              </button>
            )
          )}

          {/* Custom leader banner when chosen outside saved decks */}
          {!selectedDeck && selfDisplay && (
            <div className="mt-2 flex items-center gap-3 rounded-2xl bg-sky-500/15 p-2.5 ring-1 ring-sky-400/60">
              <span className="relative aspect-[63/88] w-10 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/10">
                <CardImage card={selfDisplay} className="absolute inset-0" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{selfDisplay.name}</p>
                <p className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                  {selfDisplay.colors.map((c) => (
                    <span key={c} className={`h-2 w-2 rounded-full ${COLOR_DOT[c]}`} />
                  ))}
                  {selfDisplay.baseId} · No saved deck
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPicking('self')}
                className="rounded-xl bg-ink-800 px-2.5 py-1.5 text-xs font-bold text-zinc-200 ring-1 ring-white/10"
              >
                Change
              </button>
            </div>
          )}
        </div>

        {/* Opponent's leader */}
        <div>
          <span className="mb-2 block px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">
            Opponent’s leader
          </span>

          {oppLeader ? (
            <div className="flex items-center gap-3 rounded-2xl bg-ink-850 p-2.5 ring-1 ring-sky-400/50">
              <span className="relative aspect-[63/88] w-11 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/10">
                <CardImage card={oppLeader} className="absolute inset-0" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{oppLeader.name}</p>
                <p className="flex items-center gap-1.5 text-xs text-zinc-400">
                  {oppLeader.colors.map((c) => (
                    <span key={c} className={`h-2 w-2 rounded-full ${COLOR_DOT[c]}`} />
                  ))}
                  {oppLeader.baseId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPicking('opp')}
                className="rounded-xl bg-ink-800 px-3 py-1.5 text-xs font-bold text-zinc-200 ring-1 ring-white/10 transition active:scale-95"
              >
                Change
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPicking('opp')}
              className="flex w-full items-center gap-3 rounded-2xl bg-ink-800/90 p-3.5 text-left ring-1 ring-white/10 transition active:scale-[0.99]"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-500/15 text-sky-400">
                <Search className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-white">Choose opponent’s leader</span>
                <span className="block text-xs text-zinc-500">Search by name, color, or set ID</span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-zinc-500" />
            </button>
          )}

          {recentOppCards.length > 0 && (
            <div className="mt-2.5">
              <p className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">Recent opponents</p>
              <div className="-mx-5 flex gap-1.5 overflow-x-auto no-scrollbar px-5">
                {recentOppCards.map((c) => {
                  const active = oppLeader?.baseId === c.baseId;
                  return (
                    <button
                      key={c.baseId}
                      type="button"
                      onClick={() => setOppLeader(c)}
                      className={`flex shrink-0 items-center gap-1.5 rounded-full py-1 pl-1 pr-2.5 text-xs font-bold ring-1 transition active:scale-95 ${
                        active ? 'bg-sky-500/20 text-sky-200 ring-sky-400/70' : 'bg-ink-800 text-zinc-300 ring-white/10'
                      }`}
                    >
                      <span className="relative h-6 w-6 overflow-hidden rounded-full ring-1 ring-white/15">
                        <CardImage card={c} className="absolute inset-0" />
                      </span>
                      <span className="max-w-28 truncate">{c.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Optional turn order + note */}
        <div className="space-y-3 rounded-2xl bg-ink-850/80 p-3.5 ring-1 ring-white/5">
          <div>
            <span className="mb-2 block text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">
              Turn order (optional)
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-ink-900/90 p-1 ring-1 ring-white/10">
              {[
                ['', 'Skip'],
                ['first', 'Went 1st'],
                ['second', 'Went 2nd']
              ].map(([val, label]) => (
                <button
                  key={val || 'none'}
                  type="button"
                  onClick={() => setTurnOrder(val)}
                  className={`rounded-lg py-1.5 text-xs font-bold transition ${
                    turnOrder === val ? 'bg-sky-500 text-white shadow' : 'text-zinc-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={120}
            placeholder="Optional note (e.g. Locals R3, close game)"
            aria-label="Match note"
            className="w-full rounded-xl bg-ink-900/90 px-3.5 py-2.5 text-sm ring-1 ring-white/10 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-sky-500/70"
          />
        </div>

        <ErrorNote>{error}</ErrorNote>

        <button
          type="submit"
          disabled={!canSave}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-sky-500 to-blue-600 py-4 text-base font-black text-white shadow-lg shadow-blue-600/40 ring-1 ring-white/15 transition active:scale-[0.98] disabled:opacity-40"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {result === 'win' ? 'Save Win' : 'Save Loss'}
        </button>
      </form>

      {picking === 'self' && (
        <LeaderPicker
          title="Your leader"
          allowPaste={false}
          showSpecialRules={false}
          accent="blue"
          onPick={(leader) => {
            setDeckId(null);
            setCustomLeader(leader);
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      )}

      {picking === 'opp' && (
        <LeaderPicker
          title="Opponent’s leader"
          allowPaste={false}
          allowAlt={false}
          showSpecialRules={false}
          accent="blue"
          onPick={(leader) => {
            setOppLeader(leader);
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </Sheet>
  );
}
