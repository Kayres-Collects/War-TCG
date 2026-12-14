import { useDeferredValue, useMemo, useState } from 'react';
import { ClipboardPaste, Search, Sparkles } from 'lucide-react';
import Sheet from '../Sheet';
import CardImage from '../CardImage';
import { useCardDb } from '../../hooks/useCardDb';
import { useBanlist } from '../../hooks/useBanlist';
import { buildCardIndex } from '../../lib/inventory';
import { COLOR_DOT, hasSpecialRules, parseDecklist } from '../../lib/deck';
import { getCardBlockInfo, getCardRestriction } from '../../lib/regulation';
import { COLOR_NAMES } from '../../lib/cardFilter';
import { ErrorNote, PrimaryButton } from '../auth/fields';

function PasteList({ index, onCreate }) {
  const [text, setText] = useState('');
  const parsed = useMemo(() => (text.trim() ? parseDecklist(text, index) : null), [text, index]);
  const count = parsed ? Object.values(parsed.cards).reduce((n, q) => n + q, 0) : 0;
  return (
    <div className="space-y-3">
      <textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={8}
        placeholder={'1xOP01-001\n4xOP01-016\n4xOP01-025\n…'}
        className="w-full rounded-2xl bg-ink-800/90 p-4 font-mono text-sm ring-1 ring-white/10 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
      />
      {parsed && (
        <p className="px-1 text-xs text-zinc-400">
          {parsed.leader ? <>Leader: <span className="font-bold text-white">{parsed.leader.name}</span> · </> : null}
          {count} cards
          {parsed.unknown.length > 0 && <span className="text-amber-300"> · {parsed.unknown.length} not recognized</span>}
        </p>
      )}
      <ErrorNote>{parsed && !parsed.leader ? 'The list needs a Leader card (e.g. 1xOP01-001).' : ''}</ErrorNote>
      <PrimaryButton type="button" disabled={!parsed?.leader} onClick={() => onCreate(parsed.leader, parsed.cards)}>
        Create deck
      </PrimaryButton>
    </div>
  );
}

export default function LeaderPicker({ title = 'Pick a leader', allowPaste = true, allowAlt = true, showSpecialRules = true, accent = 'red', onPick, onClose }) {
  const { cards } = useCardDb();
  const banlist = useBanlist();
  const index = useMemo(() => buildCardIndex(cards), [cards]);
  const [mode, setMode] = useState('pick');
  const [text, setText] = useState('');
  const q = useDeferredValue(text.trim().toLowerCase());
  const [colors, setColors] = useState([]);
  const [alts, setAlts] = useState(false);

  const leaders = useMemo(() => {
    const seen = new Set();
    return cards
      .filter((c) => {
        if (c.category !== 'Leader' || seen.has(c.id) || ((!allowAlt || !alts) && c.isAlt)) return false;
        seen.add(c.id);
        if (colors.length && !colors.every((col) => c.colors.includes(col))) return false;
        return !q || c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q) || c.types.some((t) => t.toLowerCase().includes(q));
      })
      .sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }));
  }, [cards, q, colors, alts, allowAlt]);

  return (
    <Sheet label={title} accent={accent} size="lg" onClose={onClose}>
      <div className="space-y-4 pt-2">
        <h2 className="text-center text-2xl font-black tracking-tight">{title}</h2>

        {allowPaste && (
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-ink-800 p-1 ring-1 ring-white/10">
            {[
              ['pick', 'Choose leader'],
              ['paste', 'Paste a list']
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMode(id)}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-sm font-bold transition ${
                  mode === id ? 'bg-white text-ink-900' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {id === 'paste' && <ClipboardPaste className="h-4 w-4" />}
                {label}
              </button>
            ))}
          </div>
        )}

        {mode === 'paste' ? (
          <PasteList index={index} onCreate={(leader, deckCards) => onPick(leader, deckCards)} />
        ) : (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="search"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Search leaders"
                className={`w-full rounded-2xl bg-ink-800/90 py-3 pl-11 pr-4 text-base ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 ${
                  accent === 'blue' ? 'focus:ring-sky-500/70' : 'focus:ring-blood-500/70'
                }`}
              />
            </div>
            <div className="-mx-5 flex items-center gap-2 overflow-x-auto no-scrollbar px-5">
              {COLOR_NAMES.map((c) => {
                const on = colors.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setColors((p) => (on ? p.filter((x) => x !== c) : [...p, c]))}
                    className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition ${
                      on ? 'bg-white text-ink-900 ring-white' : 'bg-ink-800 text-zinc-300 ring-white/10 hover:bg-ink-700'
                    }`}
                  >
                    <span className={`h-2.5 w-2.5 rounded-full ${COLOR_DOT[c]}`} />
                    {c}
                  </button>
                );
              })}
              {allowAlt && (
                <button
                  type="button"
                  aria-pressed={alts}
                  onClick={() => setAlts((a) => !a)}
                  className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition ${
                    alts ? 'bg-blood-500 text-white ring-blood-400' : 'bg-ink-800 text-zinc-300 ring-white/10 hover:bg-ink-700'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" /> Alt art
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 lg:grid-cols-4 gap-2.5 lg:gap-3">
              {leaders.map((l) => {
                const special = showSpecialRules && hasSpecialRules(l);
                const restr = showSpecialRules ? getCardRestriction(l, banlist) : { status: 'legal' };
                const blockInfo = showSpecialRules ? getCardBlockInfo(l, banlist) : null;
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => onPick(l)}
                    className="group text-left transition active:scale-95"
                  >
                    <div className="relative aspect-[63/88] overflow-hidden rounded-xl ring-1 ring-white/10 shadow-lg shadow-black/50">
                      <CardImage card={l} className="absolute inset-0" />
                      {l.isLeaked ? (
                        <span
                          className={`pointer-events-none absolute left-1.5 rounded-md bg-fuchsia-500/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shadow-md backdrop-blur-sm ring-1 ring-white/25 ${
                            special ? 'bottom-1.5' : 'top-1.5'
                          }`}
                        >
                          Leaked
                        </span>
                      ) : restr.status === 'banned' ? (
                        <span
                          className={`pointer-events-none absolute left-1.5 rounded-md bg-red-600/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shadow-md backdrop-blur-sm ring-1 ring-red-300/40 ${
                            special ? 'bottom-1.5' : 'top-1.5'
                          }`}
                        >
                          Banned
                        </span>
                      ) : restr.status === 'pair' ? (
                        <span
                          className={`pointer-events-none absolute left-1.5 rounded-md bg-orange-500/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shadow-md backdrop-blur-sm ring-1 ring-white/25 ${
                            special ? 'bottom-1.5' : 'top-1.5'
                          }`}
                        >
                          Pair Ban
                        </span>
                      ) : null}
                      {special && (
                        <span className="pointer-events-none absolute inset-x-1 top-1 rounded-md bg-black/80 px-1 py-0.5 text-center text-[9px] font-bold text-amber-300 ring-1 ring-amber-400/35 backdrop-blur-xs">
                          Special rules
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-[11px] font-bold">{l.name}</p>
                    <p className="flex items-center gap-1 text-[10px] text-zinc-500">
                      {l.colors.map((c) => (
                        <span key={c} className={`h-2 w-2 rounded-full ${COLOR_DOT[c]}`} />
                      ))}
                      <span>{l.baseId}</span>
                      {blockInfo && (
                        <span
                          className={`ml-auto rounded px-1 py-[0.5px] text-[8px] font-black ${
                            blockInfo.rotated ? 'bg-amber-500/20 text-amber-300' : 'bg-white/5 text-zinc-400'
                          }`}
                        >
                          {blockInfo.shortLabel}
                        </span>
                      )}
                    </p>
                  </button>
                );
              })}
            </div>
            {leaders.length === 0 && <p className="py-8 text-center text-sm text-zinc-500">No leaders match.</p>}
          </>
        )}
      </div>
    </Sheet>
  );
}
