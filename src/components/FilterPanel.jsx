import { useMemo, useRef, useState } from 'react';
import { Bookmark, BookmarkPlus, Check, Plus, Sparkles, X, Zap } from 'lucide-react';
import { CATEGORY_NAMES, COLOR_NAMES, EMPTY_FILTER, isEmptyFilter, suggest } from '../lib/cardFilter';
import { useSettings } from '../lib/settings';

const COLOR_DOT = {
  Red: 'bg-red-500',
  Green: 'bg-emerald-500',
  Blue: 'bg-sky-500',
  Purple: 'bg-purple-500',
  Black: 'bg-zinc-300',
  Yellow: 'bg-amber-400'
};

const toggle = (list, value) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

const sameFilter = (a, b) =>
  a.alts === b.alts &&
  Boolean(a.leaked) === Boolean(b.leaked) &&
  (a.don || 'off') === (b.don || 'off') &&
  [a.keywords, a.colors, a.categories].every((list, i) => {
    const other = [b.keywords, b.colors, b.categories][i] ?? [];
    return list.length === other.length && list.every((v) => other.includes(v));
  });

function Section({ title, children, action }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between px-0.5">
        <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Pill({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold ring-1 transition duration-200 active:scale-95 ${
        active ? 'bg-white text-ink-900 ring-white' : 'bg-ink-800 text-zinc-300 ring-white/10'
      }`}
    >
      {children}
    </button>
  );
}

export default function FilterPanel({ open, filter, onChange, onClose, suggestionIndex, savedFilters, showAlts = true }) {
  const { hideLeakedCards } = useSettings();
  const [text, setText] = useState('');
  const [naming, setNaming] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveError, setSaveError] = useState('');
  const inputRef = useRef(null);
  const { saved, save, remove, synced } = savedFilters;

  const suggestions = useMemo(
    () => suggest(suggestionIndex, text, filter.keywords),
    [suggestionIndex, text, filter.keywords]
  );

  const set = (patch) => onChange({ ...filter, ...patch });

  const addKeyword = (raw) => {
    const value = raw.trim().replace(/,$/, '').trim();
    setText('');
    if (!value || filter.keywords.some((k) => k.toLowerCase() === value.toLowerCase())) return;
    set({ keywords: [...filter.keywords, value] });
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addKeyword(text);
    } else if (e.key === 'Backspace' && !text && filter.keywords.length) {
      set({ keywords: filter.keywords.slice(0, -1) });
    }
  };

  const submitSave = async (e) => {
    e.preventDefault();
    if (!saveName.trim()) return;
    try {
      await save(saveName, filter);
      setNaming(false);
      setSaveName('');
      setSaveError('');
    } catch {
      setSaveError('Couldn’t save that filter. Check your connection and try again.');
    }
  };

  const donActive = filter.don === 'include' || filter.don === 'only';

  return (
    <div
      className={`grid transition-[grid-template-rows,opacity] duration-300 ease-smooth ${
        open ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none grid-rows-[0fr] opacity-0'
      }`}
      aria-hidden={!open}
      inert={!open}
    >
      <div className="overflow-hidden">
        <div className="mx-auto max-h-[62dvh] max-w-4xl lg:max-w-7xl space-y-5 overflow-y-auto overscroll-contain no-scrollbar px-4 lg:px-6 pt-1">
          {saved.length > 0 && (
            <Section title={synced ? 'Saved filters' : 'Saved on this device'}>
              <div className="-mx-4 flex gap-2 overflow-x-auto no-scrollbar px-4">
                {saved.map((s) => {
                  const active = sameFilter(filter, s);
                  return (
                    <div
                      key={s.id}
                      className={`flex shrink-0 items-center rounded-full ring-1 transition ${
                        active ? 'bg-blood-500 text-white ring-blood-400' : 'bg-ink-800 text-zinc-200 ring-white/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            keywords: s.keywords ?? [],
                            colors: s.colors ?? [],
                            categories: s.categories ?? [],
                            alts: !!s.alts,
                            don: s.don || 'off',
                            leaked: hideLeakedCards ? false : !!s.leaked
                          })
                        }
                        className="flex items-center gap-1.5 py-2 pl-3.5 pr-1 text-xs font-bold"
                      >
                        <Bookmark className="h-3.5 w-3.5" fill={active ? 'currentColor' : 'none'} />
                        {s.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(s.id)}
                        aria-label={`Delete saved filter ${s.name}`}
                        className="p-2 pr-2.5 opacity-60 active:opacity-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </Section>
          )}

          <Section title="Keywords">
            <div
              onClick={() => inputRef.current?.focus()}
              className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-ink-800/90 p-2 ring-1 ring-white/10 focus-within:ring-2 focus-within:ring-blood-500/70"
            >
              {filter.keywords.map((k) => (
                <span
                  key={k}
                  className="flex items-center gap-1 rounded-full bg-blood-500/15 py-1 pl-3 pr-1 text-xs font-bold text-blood-300 ring-1 ring-blood-500/30 animate-fade-in"
                >
                  {k}
                  <button
                    type="button"
                    onClick={() => set({ keywords: filter.keywords.filter((x) => x !== k) })}
                    aria-label={`Remove ${k}`}
                    className="rounded-full p-0.5 active:bg-blood-500/30"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
              <input
                ref={inputRef}
                value={text}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v.endsWith(',')) addKeyword(v);
                  else setText(v);
                }}
                onKeyDown={onKeyDown}
                enterKeyHint="done"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder={filter.keywords.length ? 'Add another…' : 'OP18, Straw Hat Crew, Event…'}
                className="min-w-[8rem] flex-1 bg-transparent px-2 py-1.5 text-base placeholder:text-zinc-500 focus:outline-none"
              />
              {text.trim() && (
                <button
                  type="button"
                  onClick={() => addKeyword(text)}
                  aria-label="Add keyword"
                  className="rounded-full bg-blood-500 p-1.5 text-white active:scale-90 transition"
                >
                  <Plus className="h-4 w-4" />
                </button>
              )}
            </div>

            {suggestions.length > 0 && (
              <ul className="overflow-hidden rounded-2xl bg-ink-850 ring-1 ring-white/10 animate-fade-in">
                {suggestions.map((s) => (
                  <li key={`${s.kind}-${s.value}`}>
                    <button
                      type="button"
                      onClick={() => {
                        addKeyword(s.value);
                        inputRef.current?.focus();
                      }}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left active:bg-ink-700"
                    >
                      <span className="w-16 shrink-0 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                        {s.kind}
                      </span>
                      <span className="flex-1 truncate text-sm font-semibold">{s.label}</span>
                      <span className="shrink-0 truncate text-xs text-zinc-500 max-w-[45%]">{s.hint}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Color">
            <div className="flex flex-wrap gap-2">
              {COLOR_NAMES.map((c) => (
                <Pill key={c} active={filter.colors.includes(c)} onClick={() => set({ colors: toggle(filter.colors, c) })}>
                  <span className={`h-3 w-3 rounded-full ${COLOR_DOT[c]}`} />
                  {c}
                </Pill>
              ))}
            </div>
          </Section>

          <Section title="Card type">
            <div className="flex flex-wrap gap-2">
              {CATEGORY_NAMES.map((c) => (
                <Pill
                  key={c}
                  active={filter.categories.includes(c)}
                  onClick={() => set({ categories: toggle(filter.categories, c) })}
                >
                  {c}
                </Pill>
              ))}
            </div>
          </Section>

          {showAlts ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => set({ alts: !filter.alts })}
                aria-pressed={filter.alts}
                className="flex w-full items-center justify-between rounded-2xl bg-ink-800/80 px-4 py-3 ring-1 ring-white/10"
              >
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <Sparkles className="h-4 w-4 text-blood-400" />
                  Include alt arts
                </span>
                <span
                  className={`relative h-6 w-11 rounded-full transition ${filter.alts ? 'bg-blood-500' : 'bg-ink-600'}`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ease-smooth ${
                      filter.alts ? 'left-[22px]' : 'left-0.5'
                    }`}
                  />
                </span>
              </button>

              <div className="rounded-2xl bg-ink-800/80 ring-1 ring-white/10">
                <button
                  type="button"
                  onClick={() => set({ don: donActive ? 'off' : 'include' })}
                  aria-pressed={donActive}
                  className="flex w-full items-center justify-between px-4 py-3"
                >
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <Zap className="h-4 w-4 text-amber-400" />
                    Include DON!! cards
                  </span>
                  <span
                    className={`relative h-6 w-11 rounded-full transition ${donActive ? 'bg-blood-500' : 'bg-ink-600'}`}
                  >
                    <span
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ease-smooth ${
                        donActive ? 'left-[22px]' : 'left-0.5'
                      }`}
                    />
                  </span>
                </button>
                {donActive && (
                  <div className="flex items-center justify-between border-t border-white/5 px-4 py-2.5 animate-fade-in">
                    <span className="text-xs font-semibold text-zinc-400">Show only DON!! cards</span>
                    <button
                      type="button"
                      aria-pressed={filter.don === 'only'}
                      onClick={() => set({ don: filter.don === 'only' ? 'include' : 'only' })}
                      className={`rounded-full px-3 py-1 text-xs font-black ring-1 transition active:scale-95 ${
                        filter.don === 'only'
                          ? 'bg-amber-400 text-ink-950 ring-amber-300'
                          : 'bg-ink-900 text-zinc-300 ring-white/10 hover:text-white'
                      }`}
                    >
                      DON!! only
                    </button>
                  </div>
                )}
              </div>
              {!hideLeakedCards && (
                <button
                  type="button"
                  onClick={() => set({ leaked: !filter.leaked })}
                  aria-pressed={Boolean(filter.leaked)}
                  className="flex w-full items-center justify-between rounded-2xl bg-ink-800/80 px-4 py-3 ring-1 ring-white/10"
                >
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <Sparkles className="h-4 w-4 text-fuchsia-400" />
                    Leaked cards only
                  </span>
                  <span
                    className={`relative h-6 w-11 rounded-full transition ${filter.leaked ? 'bg-fuchsia-500' : 'bg-ink-600'}`}
                  >
                    <span
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ease-smooth ${
                        filter.leaked ? 'left-[22px]' : 'left-0.5'
                      }`}
                    />
                  </span>
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-2xl bg-ink-800/80 px-4 py-3 ring-1 ring-white/10">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <Zap className="h-4 w-4 text-amber-400" />
                DON!! cards only
              </span>
              <button
                type="button"
                aria-pressed={filter.don === 'only'}
                onClick={() => set({ don: filter.don === 'only' ? 'off' : 'only' })}
                className={`rounded-full px-3 py-1 text-xs font-black ring-1 transition active:scale-95 ${
                  filter.don === 'only'
                    ? 'bg-amber-400 text-ink-950 ring-amber-300'
                    : 'bg-ink-900 text-zinc-300 ring-white/10 hover:text-white'
                }`}
              >
                DON!! only
              </button>
            </div>
          )}

          <div className="sticky bottom-0 -mx-4 bg-gradient-to-t from-ink-900 from-75% to-transparent px-4 pb-4 pt-4">
            {naming ? (
              <form onSubmit={submitSave} className="space-y-2 animate-fade-in">
                <div className="flex gap-2">
                  <input
                    autoFocus
                    value={saveName}
                    onChange={(e) => setSaveName(e.target.value)}
                    maxLength={40}
                    placeholder="Name this filter"
                    enterKeyHint="done"
                    className="min-w-0 flex-1 rounded-2xl bg-ink-800/90 px-4 py-3 text-base ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
                  />
                  <button
                    type="submit"
                    disabled={!saveName.trim()}
                    aria-label="Save filter"
                    className="rounded-2xl bg-blood-500 px-4 text-white transition active:scale-95 disabled:opacity-50"
                  >
                    <Check className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNaming(false);
                      setSaveError('');
                    }}
                    aria-label="Cancel"
                    className="rounded-2xl bg-ink-800 px-4 text-zinc-300 ring-1 ring-white/10 transition active:scale-95"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                {saveError && <p className="px-1 text-xs text-blood-300">{saveError}</p>}
              </form>
            ) : (
              <div className="grid grid-cols-[auto_auto_1fr] gap-2">
                <button
                  type="button"
                  onClick={() => onChange(EMPTY_FILTER)}
                  disabled={isEmptyFilter(filter)}
                  className="rounded-2xl bg-ink-800 px-4 py-3 text-sm font-bold text-zinc-300 ring-1 ring-white/10 transition active:scale-95 disabled:opacity-40"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setNaming(true)}
                  disabled={isEmptyFilter(filter)}
                  className="flex items-center gap-1.5 rounded-2xl bg-ink-800 px-4 py-3 text-sm font-bold text-zinc-300 ring-1 ring-white/10 transition active:scale-95 disabled:opacity-40"
                >
                  <BookmarkPlus className="h-4 w-4" />
                  Save
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 px-4 py-3 text-sm font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 transition hover:brightness-110 active:scale-[0.98]"
                >
                  Apply
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
