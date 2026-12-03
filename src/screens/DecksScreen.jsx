import { useMemo, useState } from 'react';
import { ClipboardPaste, Layers, Plus } from 'lucide-react';
import { useCardDb } from '../hooks/useCardDb';
import { buildCardIndex, leaderDisplay } from '../lib/inventory';
import { COLOR_DOT, DECK_SIZE, deckStats } from '../lib/deck';
import { timeAgo } from '../lib/share';
import CardImage from '../components/CardImage';
import LeaderPicker from '../components/deck/LeaderPicker';

export default function DecksScreen({ decksApi, onOpen }) {
  const { cards } = useCardDb();
  const index = useMemo(() => buildCardIndex(cards), [cards]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const { loaded, decks, createDeck } = decksApi;

  const create = async (leader, deckCards = {}) => {
    if (busy) return;
    setBusy(true);
    try {
      const id = await createDeck({ name: `${leader.name} deck`.slice(0, 40), leader: leader.id, cards: deckCards });
      setPicking(false);
      onOpen(id);
    } finally {
      setBusy(false);
    }
  };

  const picker = picking && <LeaderPicker onPick={create} onClose={() => setPicking(false)} />;

  if (!loaded) {
    return <div className="space-y-2 pt-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-24 rounded-2xl" />)}</div>;
  }

  if (!decks.length) {
    return (
      <div className="mt-6 animate-rise overflow-hidden rounded-3xl bg-ink-850 ring-1 ring-white/10">
        <div className="relative px-6 py-10 text-center">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_0%,rgba(239,43,45,0.25),transparent)]" />
          <div className="relative mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-blood-500 to-blood-700 shadow-xl shadow-blood-600/30">
            <Layers className="h-7 w-7 text-white" />
          </div>
          <h2 className="relative mt-4 text-xl font-black tracking-tight">Build your first deck</h2>
          <p className="relative mx-auto mt-1 max-w-xs text-sm text-zinc-400">
            Pick a leader and only the cards that fit it will show up. Tap to add.
          </p>
          <div className="relative mx-auto mt-6 grid max-w-xs gap-2">
            <button
              onClick={() => setPicking(true)}
              className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-3.5 text-[15px] font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 active:scale-[0.98] transition"
            >
              <Plus className="h-5 w-5" /> New deck
            </button>
          </div>
        </div>
        {picker}
      </div>
    );
  }

  return (
    <div className="space-y-3 pt-1 animate-fade-in">
      <button
        onClick={() => setPicking(true)}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-3.5 text-[15px] font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 active:scale-[0.98] transition"
      >
        <Plus className="h-5 w-5" /> New deck
      </button>
      <p className="flex items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
        <span>{decks.length} {decks.length === 1 ? 'deck' : 'decks'}</span>
        <button onClick={() => setPicking(true)} className="flex items-center gap-1 font-bold normal-case tracking-normal text-zinc-400">
          <ClipboardPaste className="h-3.5 w-3.5" /> Paste a list
        </button>
      </p>
      <ul className="space-y-2.5">
        {decks.map((d) => {
          const stats = deckStats(d, index);
          const leader = stats.leader && leaderDisplay(index, d.leader, d.leaderArt);
          return (
            <li key={d.id}>
              <button
                onClick={() => onOpen(d.id)}
                className="relative flex w-full items-center gap-3.5 overflow-hidden rounded-2xl bg-ink-850 p-3 text-left ring-1 ring-white/10 transition active:scale-[0.99]"
              >
                {leader && (
                  <div className="pointer-events-none absolute inset-y-0 right-0 w-2/3 opacity-20 [mask-image:linear-gradient(to_left,black,transparent)]">
                    <CardImage card={leader} className="h-full w-full [&_img]:object-[50%_25%]" />
                  </div>
                )}
                <span className="relative aspect-[63/88] w-14 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/15 shadow-lg shadow-black/50">
                  {leader && <CardImage card={leader} className="absolute inset-0" />}
                </span>
                <span className="relative min-w-0 flex-1">
                  <span className="block truncate text-base font-black">{d.name}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-400">
                    {leader?.colors.map((c) => <span key={c} className={`h-2.5 w-2.5 rounded-full ${COLOR_DOT[c]}`} />)}
                    <span className="truncate">{leader?.name ?? d.leader}</span>
                  </span>
                  <span className="mt-1.5 flex items-center gap-2 text-[11px]">
                    <span
                      className={`rounded-full px-2 py-0.5 font-black tabular-nums ${
                        stats.valid ? 'bg-emerald-500/15 text-emerald-300' : 'bg-ink-700 text-zinc-300'
                      }`}
                    >
                      {stats.total}/{DECK_SIZE}
                      {stats.valid && ' ✓'}
                    </span>
                    <span className="text-zinc-500">{timeAgo(d.updatedAt)}</span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {picker}
    </div>
  );
}
