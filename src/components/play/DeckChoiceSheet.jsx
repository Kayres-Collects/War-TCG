import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Layers } from 'lucide-react';
import Sheet from '../Sheet';
import CardImage from '../CardImage';
import { useCardDb } from '../../hooks/useCardDb';
import { buildCardIndex, leaderDisplay } from '../../lib/inventory';
import { DECK_SIZE, deckStats } from '../../lib/deck';
import { deckSnapshot } from '../../lib/games';
import { PrimaryButton } from '../auth/fields';

// Pick one deck (or several for a Deck Pool). Unfinished decks are allowed after a warning.
export default function DeckChoiceSheet({ decks, multi, initial = [], title, onSave, onClose }) {
  const { cards } = useCardDb();
  const index = useMemo(() => buildCardIndex(cards), [cards]);
  const [picked, setPicked] = useState(() => initial.filter((id) => decks.some((d) => d.id === id)));
  const [confirmIncomplete, setConfirmIncomplete] = useState(false);
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => decks.map((d) => ({ deck: d, stats: deckStats(d, index) })), [decks, index]);
  const chosen = rows.filter((r) => picked.includes(r.deck.id));
  const unfinished = chosen.filter((r) => !r.stats.valid);

  const toggle = (id) => {
    setConfirmIncomplete(false);
    setPicked((p) => (multi ? (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]) : [id]));
  };

  const save = async () => {
    if (unfinished.length && !confirmIncomplete) return setConfirmIncomplete(true);
    setBusy(true);
    try {
      await onSave(chosen.map((r) => deckSnapshot(r.deck, r.stats.total, r.stats.valid)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet label={title} onClose={onClose}>
      <div className="space-y-4 pt-2">
        <div className="text-center">
          <h2 className="text-2xl font-black tracking-tight">{title}</h2>
          <p className="mt-1 text-sm text-zinc-400">
            {multi ? 'Pick every deck you want to put into the pool.' : 'Pick the deck you’ll play.'}
          </p>
        </div>

        {!decks.length ? (
          <div className="py-8 text-center text-zinc-500">
            <Layers className="mx-auto h-8 w-8" />
            <p className="mt-2 text-sm">You don’t have any decks yet. Build one in the Decks tab first.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {rows.map(({ deck, stats }) => {
              const on = picked.includes(deck.id);
              return (
                <li key={deck.id}>
                  <button
                    type="button"
                    onClick={() => toggle(deck.id)}
                    aria-pressed={on}
                    className={`flex w-full items-center gap-3 rounded-2xl p-2.5 text-left ring-1 transition active:scale-[0.99] ${
                      on ? 'bg-blood-500/15 ring-blood-500/60' : 'bg-ink-850 ring-white/10'
                    }`}
                  >
                    <span className="relative aspect-[63/88] w-11 shrink-0 overflow-hidden rounded-md ring-1 ring-white/10">
                      {stats.leader && <CardImage card={leaderDisplay(index, deck.leader, deck.leaderArt)} className="absolute inset-0" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{deck.name}</span>
                      <span className="block truncate text-xs text-zinc-500">{stats.leader?.name ?? deck.leader}</span>
                      <span className={`text-[11px] font-bold ${stats.valid ? 'text-emerald-400' : 'text-amber-300'}`}>
                        {stats.total}/{DECK_SIZE}
                        {stats.valid ? ' ✓' : stats.total === DECK_SIZE ? ' · not legal' : ' · unfinished'}
                      </span>
                    </span>
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ring-1 ${
                        on ? 'bg-blood-500 text-white ring-blood-400' : 'ring-white/20'
                      }`}
                    >
                      {on && <Check className="h-4 w-4" />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {confirmIncomplete && (
          <p className="flex items-start gap-2 rounded-2xl bg-amber-500/10 p-3 text-sm text-amber-200 ring-1 ring-amber-500/30 animate-fade-in">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {unfinished.length === 1
              ? unfinished[0].stats.total === DECK_SIZE
                ? `“${unfinished[0].deck.name}” has cards that aren’t legal for its leader.`
                : `“${unfinished[0].deck.name}” isn’t finished (${unfinished[0].stats.total}/${DECK_SIZE}).`
              : `${unfinished.length} decks aren’t finished or legal.`}{' '}
            Use {unfinished.length === 1 ? 'it' : 'them'} anyway?
          </p>
        )}

        <PrimaryButton type="button" loading={busy} disabled={!chosen.length} onClick={save}>
          {confirmIncomplete ? 'Use anyway' : multi ? `Use ${chosen.length} ${chosen.length === 1 ? 'deck' : 'decks'}` : 'Use this deck'}
        </PrimaryButton>
      </div>
    </Sheet>
  );
}
