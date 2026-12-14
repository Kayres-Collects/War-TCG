import { useMemo, useState } from 'react';
import { ClipboardPaste, Layers, Plus, QrCode } from 'lucide-react';
import { useCardDb } from '../hooks/useCardDb';
import { useBanlist } from '../hooks/useBanlist';
import { buildCardIndex, leaderDisplay } from '../lib/inventory';
import { COLOR_DOT, DECK_SIZE, deckStats } from '../lib/deck';
import { getDeckLegalBadge } from '../lib/regulation';
import { timeAgo } from '../lib/share';
import CardImage from '../components/CardImage';
import LeaderPicker from '../components/deck/LeaderPicker';
import EnterDeckCodeSheet from '../components/deck/EnterDeckCodeSheet';

const LEADER_TINT_RGB = {
  Red: '239, 68, 68',
  Green: '16, 185, 129',
  Blue: '56, 189, 248',
  Purple: '168, 85, 247',
  Black: '161, 161, 170',
  Yellow: '250, 204, 21'
};

function leaderTintStyle(colors) {
  const list = (colors ?? []).filter((c) => LEADER_TINT_RGB[c]);
  if (!list.length) return undefined;
  const alpha = (c) => (c === 'Black' ? 0.11 : 0.16);
  if (list.length === 1) {
    const c = list[0];
    return { backgroundColor: `rgba(${LEADER_TINT_RGB[c]}, ${alpha(c)})` };
  }
  const stops = list.map((c, i) => {
    const pct = Math.round((i / (list.length - 1)) * 100);
    return `rgba(${LEADER_TINT_RGB[c]}, ${alpha(c)}) ${pct}%`;
  });
  return { backgroundImage: `linear-gradient(115deg, ${stops.join(', ')})` };
}

export default function DecksScreen({ decksApi, onOpen }) {
  const { cards } = useCardDb();
  const banlist = useBanlist();
  const index = useMemo(() => buildCardIndex(cards), [cards]);
  const [picking, setPicking] = useState(false);
  const [enteringCode, setEnteringCode] = useState(false);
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

  const sheets = (
    <>
      {picking && <LeaderPicker onPick={create} onClose={() => setPicking(false)} />}
      {enteringCode && <EnterDeckCodeSheet onClose={() => setEnteringCode(false)} />}
    </>
  );

  if (!loaded) {
    return <div className="space-y-2 pt-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-24 rounded-2xl" />)}</div>;
  }

  if (!decks.length) {
    return (
      <div className="mt-6 lg:mx-auto lg:max-w-lg animate-rise overflow-hidden rounded-3xl bg-ink-850 ring-1 ring-white/10">
        <div className="relative px-6 py-10 text-center">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_0%,color-mix(in_srgb,var(--color-blood-500)_25%,transparent),transparent)]" />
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
              className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-3.5 text-[15px] font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 hover:brightness-110 active:scale-[0.98] transition"
            >
              <Plus className="h-5 w-5" /> New deck
            </button>
            <button
              onClick={() => setEnteringCode(true)}
              className="flex items-center justify-center gap-2 rounded-2xl bg-ink-800 py-3.5 text-[15px] font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700 active:scale-[0.98] transition"
            >
              <QrCode className="h-4 w-4" /> View a shared deck
            </button>
          </div>
        </div>
        {sheets}
      </div>
    );
  }

  return (
    <div className="space-y-3 lg:space-y-5 pt-1 animate-fade-in">
      {/* Desktop header toolbar */}
      <div className="hidden lg:flex items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black tracking-tight">Your decks</h2>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500">
            {decks.length} {decks.length === 1 ? 'deck' : 'decks'}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setEnteringCode(true)}
            className="flex items-center gap-2 rounded-2xl bg-ink-800 px-4 py-2.5 text-sm font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.98]"
          >
            <QrCode className="h-4 w-4" /> View shared deck
          </button>
          <button
            onClick={() => setPicking(true)}
            className="flex items-center gap-2 rounded-2xl bg-ink-800 px-4 py-2.5 text-sm font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.98]"
          >
            <ClipboardPaste className="h-4 w-4" /> Paste a list
          </button>
          <button
            onClick={() => setPicking(true)}
            className="flex items-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 px-5 py-2.5 text-sm font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 transition hover:brightness-110 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" /> New deck
          </button>
        </div>
      </div>

      {/* Mobile header */}
      <div className="grid grid-cols-[1fr_auto] gap-2 lg:hidden">
        <button
          onClick={() => setPicking(true)}
          className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-3.5 text-[15px] font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 active:scale-[0.98] transition"
        >
          <Plus className="h-5 w-5" /> New deck
        </button>
        <button
          onClick={() => setEnteringCode(true)}
          className="flex items-center justify-center gap-1.5 rounded-2xl bg-ink-800 px-4 py-3.5 text-sm font-bold text-zinc-200 ring-1 ring-white/10 active:scale-[0.98] transition"
        >
          <QrCode className="h-4 w-4" /> View deck
        </button>
      </div>
      <p className="flex lg:hidden items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
        <span>{decks.length} {decks.length === 1 ? 'deck' : 'decks'}</span>
        <button onClick={() => setPicking(true)} className="flex items-center gap-1 font-bold normal-case tracking-normal text-zinc-400">
          <ClipboardPaste className="h-3.5 w-3.5" /> Paste a list
        </button>
      </p>

      <ul className="space-y-2.5 lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-4 lg:space-y-0">
        {decks.map((d) => {
          const stats = deckStats(d, index, banlist);
          const legal = getDeckLegalBadge(stats);
          const leader = stats.leader && leaderDisplay(index, d.leader, d.leaderArt);
          const tintStyle = leaderTintStyle(leader?.colors);
          const pillTone =
            legal.tone === 'emerald'
              ? 'bg-emerald-500/20 text-emerald-300'
              : legal.tone === 'amber'
                ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/35'
                : legal.tone === 'red'
                  ? 'bg-red-500/25 text-red-200 ring-1 ring-red-400/45'
                  : legal.tone === 'orange'
                    ? 'bg-orange-500/25 text-orange-200 ring-1 ring-orange-400/45'
                    : 'bg-ink-900/75 text-zinc-200 ring-1 ring-white/10';
          return (
            <li key={d.id}>
              <button
                onClick={() => onOpen(d.id)}
                className="group relative flex w-full items-center gap-3.5 overflow-hidden rounded-2xl bg-ink-850 p-3 lg:p-4 text-left ring-1 ring-white/10 transition lg:hover:-translate-y-0.5 lg:hover:ring-white/25 lg:hover:shadow-xl lg:hover:shadow-black/50 active:scale-[0.99]"
              >
                {tintStyle && <div style={tintStyle} className="pointer-events-none absolute inset-0" />}
                {leader && (
                  <div className="pointer-events-none absolute inset-y-0 right-0 w-2/3 opacity-35 transition-opacity lg:group-hover:opacity-45 [mask-image:linear-gradient(to_left,rgba(0,0,0,0.95)_0%,rgba(0,0,0,0.55)_55%,transparent_100%)]">
                    <CardImage card={leader} className="h-full w-full [&_img]:object-[50%_25%]" />
                  </div>
                )}
                <span className="relative aspect-[63/88] w-14 lg:w-16 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/15 shadow-lg shadow-black/50">
                  {leader && <CardImage card={leader} className="absolute inset-0" />}
                </span>
                <span className="relative min-w-0 flex-1">
                  <span className="block truncate text-base font-black drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">{d.name}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                    {leader?.colors.map((c) => <span key={c} className={`h-2.5 w-2.5 rounded-full ${COLOR_DOT[c]}`} />)}
                    <span className="truncate">{leader?.name ?? d.leader}</span>
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className={`rounded-full px-2 py-0.5 font-black tabular-nums backdrop-blur-xs ${pillTone}`}>
                      {stats.total}/{DECK_SIZE}
                      {legal.kind === 'standard' && ' · Standard ✓'}
                      {legal.kind === 'extra_only' && ' · Extra Only'}
                      {(legal.kind === 'banned' || legal.kind === 'pair' || legal.kind === 'restricted') && ` · ${legal.shortLabel}`}
                    </span>
                    <span className="text-zinc-400 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">{timeAgo(d.updatedAt)}</span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {sheets}
    </div>
  );
}
