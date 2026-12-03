import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, ArrowUpDown, ChevronDown, MapPin, Download, FileUp, FolderPlus, KeyRound, Plus, Share2 } from 'lucide-react';
import { useCardDb } from '../hooks/useCardDb';
import { useInventory } from '../inventory/context';
import { buildCardIndex, conditionShort, inventoryToCsv, money } from '../lib/inventory';
import AddCardSheet from '../components/inventory/AddCardSheet';
import ImportSheet from '../components/inventory/ImportSheet';
import ItemSheet from '../components/inventory/ItemSheet';
import SectionSheet from '../components/inventory/SectionSheet';
import LocationSheet from '../components/inventory/LocationSheet';
import ShareSheet from '../components/share/ShareSheet';
import EnterCodeSheet from '../components/share/EnterCodeSheet';
import { ItemThumb, QtyStepper } from '../components/inventory/parts';
import SearchFilterBar from '../components/SearchFilterBar';
import { useSavedFilters } from '../hooks/useSavedFilters';
import { EMPTY_FILTER, buildPackLabels, buildSuggestions, isEmptyFilter, matchesItem } from '../lib/cardFilter';

const PAGE = 60;
const SORTS = [
  { id: 'set', label: 'Card number' },
  { id: 'value', label: 'Value' },
  { id: 'qty', label: 'Quantity' },
  { id: 'name', label: 'Name' },
  { id: 'recent', label: 'Recently added' }
];
const byNumber = (a, b) => (a.card || a.num).localeCompare(b.card || b.num, undefined, { numeric: true });
const SORTERS = {
  set: byNumber,
  value: (a, b) => b.qty * b.price - a.qty * a.price || byNumber(a, b),
  qty: (a, b) => b.qty - a.qty || byNumber(a, b),
  name: (a, b) => a.name.localeCompare(b.name) || byNumber(a, b),
  recent: (a, b) => (b.added || '').localeCompare(a.added || '') || byNumber(a, b)
};

function Stat({ label, value }) {
  return (
    <div className="rounded-2xl bg-ink-850 px-2 py-3 text-center ring-1 ring-white/10">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">{label}</p>
      <p className="mt-0.5 text-lg font-black tabular-nums">{value}</p>
    </div>
  );
}

function ActionButton({ icon: Icon, children, primary, ...props }) {
  return (
    <button
      type="button"
      {...props}
      className={`flex items-center justify-center gap-1.5 rounded-2xl px-3 py-3 text-sm font-bold ring-1 transition active:scale-[0.97] ${
        primary
          ? 'bg-gradient-to-b from-blood-500 to-blood-600 text-white ring-white/15 shadow-lg shadow-blood-600/40'
          : 'bg-ink-800 text-zinc-200 ring-white/10'
      }`}
    >
      <Icon className="h-4 w-4" />
      {children}
    </button>
  );
}

function InventoryBody({ inv, index, packs, setSheet, selected, search }) {
  const { text, setText, filter, setFilter, filterOpen, setFilterOpen, packLabels, suggestionIndex, savedFilters } = search;
  const q = useDeferredValue(text.trim().toLowerCase());
  const deferredFilter = useDeferredValue(filter);
  const filtering = Boolean(q) || !isEmptyFilter({ ...filter, alts: false });
  const [sort, setSort] = useState('set');
  const [visible, setVisible] = useState(PAGE);
  const sentinel = useRef(null);

  const section = inv.sections.find((s) => s.id === selected) ?? null;

  const scoped = useMemo(() => {
    const list = section ? [section] : inv.sections;
    return list.flatMap((s) => s.items.map((it) => ({ ...it, sectionId: s.id, sectionName: s.name })));
  }, [inv.sections, section]);

  const stats = useMemo(
    () => ({
      qty: scoped.reduce((n, i) => n + i.qty, 0),
      unique: scoped.length,
      value: scoped.reduce((n, i) => n + i.qty * i.price, 0)
    }),
    [scoped]
  );

  const rows = useMemo(() => {
    const list = scoped.filter((i) => matchesItem(i, i.card ? index.byId.get(i.card) : null, q, deferredFilter, packLabels));
    return list.sort(SORTERS[sort]);
  }, [scoped, q, deferredFilter, packLabels, index, sort]);

  const shown = rows.slice(0, visible);
  const hasMore = visible < rows.length;

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore) return;
    const obs = new IntersectionObserver(([e]) => e.isIntersecting && setVisible((v) => v + PAGE), { rootMargin: '800px 0px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, shown.length]);

  const exportCsv = async () => {
    const packTitles = Object.fromEntries(packs.map((p) => [p.id, p.title]));
    const csv = inventoryToCsv(section ? [section] : inv.sections, index, packTitles);
    const name = `war-tcg-${section ? section.name.replace(/[^\w-]+/g, '_') : 'inventory'}-${new Date().toISOString().slice(0, 10)}.csv`;
    const file = new File([csv], name, { type: 'text/csv' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        return;
      } catch (err) {
        if (err.name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(file);
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };


  if (!inv.loaded) {
    return (
      <div className="space-y-3 pt-2">
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((i) => <div key={i} className="skeleton h-[70px] rounded-2xl" />)}
        </div>
        {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-20 rounded-2xl" />)}
      </div>
    );
  }

  if (!inv.sections.length) {
    return (
      <div className="mt-6 animate-rise overflow-hidden rounded-3xl bg-ink-850 ring-1 ring-white/10">
        <div className="relative px-6 py-10 text-center">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_0%,rgba(239,43,45,0.25),transparent)]" />
          <div className="relative mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-blood-500 to-blood-700 shadow-xl shadow-blood-600/30">
            <Archive className="h-7 w-7 text-white" />
          </div>
          <h2 className="relative mt-4 text-xl font-black tracking-tight">Your inventory</h2>
          <p className="relative mx-auto mt-1 max-w-xs text-sm text-zinc-400">
            Track every card you own, organized by drawer, binder, or box.
          </p>
          <div className="relative mx-auto mt-6 grid max-w-xs gap-2">
            <ActionButton icon={FileUp} primary onClick={() => setSheet({ type: 'import' })}>
              Import a CSV
            </ActionButton>
            <ActionButton icon={Plus} onClick={() => setSheet({ type: 'add' })}>
              Add cards by hand
            </ActionButton>
            <ActionButton icon={FolderPlus} onClick={() => setSheet({ type: 'section', section: null })}>
              Create a section
            </ActionButton>
            <ActionButton icon={KeyRound} onClick={() => setSheet({ type: 'code' })}>
              View a friend’s inventory
            </ActionButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pt-1 animate-fade-in">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Cards" value={stats.qty.toLocaleString()} />
        <Stat label="Unique" value={stats.unique.toLocaleString()} />
        <Stat label="Value" value={money(stats.value)} />
      </div>

      <button
        onClick={() => setSheet({ type: 'location' })}
        aria-label={`Location: ${section ? section.name : 'All'}. Change location`}
        className="flex w-full items-center gap-3 rounded-2xl bg-ink-850 px-4 py-3 text-left ring-1 ring-white/10 transition active:scale-[0.99]"
      >
        <MapPin className="h-5 w-5 shrink-0 text-blood-400" />
        <span className="min-w-0 flex-1">
          <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">Location</span>
          <span className="block truncate text-base font-black">{section ? section.name : 'All locations'}</span>
        </span>
        <ChevronDown className="h-5 w-5 shrink-0 text-zinc-400" />
      </button>

      <div className="grid grid-cols-[1fr_auto_auto] gap-2">
        <ActionButton icon={Plus} primary onClick={() => setSheet({ type: 'add' })}>
          Add cards
        </ActionButton>
        <ActionButton icon={FileUp} onClick={() => setSheet({ type: 'import' })} aria-label="Import CSV">
          Import
        </ActionButton>
        <ActionButton icon={Download} onClick={exportCsv} aria-label="Export CSV" disabled={!scoped.length}>
          Export
        </ActionButton>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <ActionButton icon={Share2} onClick={() => setSheet({ type: 'share' })}>
          Share
        </ActionButton>
        <ActionButton icon={KeyRound} onClick={() => setSheet({ type: 'code' })}>
          Friend’s code
        </ActionButton>
      </div>

      <div className="-mx-3">
        <SearchFilterBar
          className="px-3"
          query={text}
          onQuery={(v) => {
            setText(v);
            setVisible(PAGE);
          }}
          filter={filter}
          onFilter={(f) => {
            setFilter(f);
            setVisible(PAGE);
          }}
          open={filterOpen}
          onOpenChange={setFilterOpen}
          placeholder={section ? `Search ${section.name}` : 'Search your cards'}
          resultCount={rows.length}
          suggestionIndex={suggestionIndex}
          savedFilters={savedFilters}
          showAlts={false}
          extra={
            <label className="relative grid w-12 shrink-0 place-items-center rounded-2xl bg-ink-800/90 text-zinc-300 ring-1 ring-white/10">
              <ArrowUpDown className="h-5 w-5" />
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by" className="absolute inset-0 cursor-pointer opacity-0">
                {SORTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    Sort: {s.label}
                  </option>
                ))}
              </select>
            </label>
          }
        />
      </div>

      <p className="px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
        {rows.length.toLocaleString()} {rows.length === 1 ? 'entry' : 'entries'} · sorted by {SORTS.find((s) => s.id === sort).label.toLowerCase()}
      </p>

      {rows.length === 0 ? (
        <div className="py-12 text-center">
          <p className="font-bold">{filtering ? 'No matches' : 'This section is empty'}</p>
          <p className="mt-1 text-sm text-zinc-500">{filtering ? 'Try a different search or filter.' : 'Add cards or import a CSV.'}</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {shown.map((it) => {
            const card = it.card ? index.byId.get(it.card) : null;
            return (
              <li key={`${it.sectionId}/${it.key}`}>
                <div className="flex items-center gap-2 rounded-2xl bg-ink-850 p-2.5 ring-1 ring-white/5 transition has-[button:first-child:active]:bg-ink-800">
                  <button
                    type="button"
                    onClick={() => setSheet({ type: 'item', sectionId: it.sectionId, item: it })}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <ItemThumb card={card} item={it} className="aspect-[63/88] w-12 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{card?.name ?? it.name}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-zinc-500">
                        <span className="font-bold text-blood-400">{it.card || it.num}</span>
                        {it.variant === 'Foil' && <span className="rounded bg-amber-400/15 px-1 font-bold text-amber-300">Foil</span>}
                        <span className="rounded bg-ink-700 px-1 font-bold text-zinc-300">{conditionShort(it.cond)}</span>
                        {it.grade && <span className="rounded bg-sky-500/15 px-1 font-bold text-sky-300">{it.grade}</span>}
                        {!section && <span className="truncate">· {it.sectionName}</span>}
                      </p>
                      {it.price > 0 && (
                        <p className="mt-0.5 text-[11px] tabular-nums text-zinc-400">
                          {money(it.price * it.qty)}
                          {it.qty > 1 && <span className="text-zinc-600"> · {money(it.price)} ea</span>}
                        </p>
                      )}
                    </div>
                  </button>
                  <QtyStepper size="sm" value={it.qty} onChange={(v) => inv.setQty(it.sectionId, it, v)} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {hasMore && <div ref={sentinel} className="h-10" />}
    </div>
  );
}

// Sheets live outside the changing body so they aren't remounted when the view switches
// (e.g. from the empty state to the list right after the first import).
export default function InventoryScreen() {
  const { cards, packs } = useCardDb();
  const inv = useInventory();
  const index = useMemo(() => buildCardIndex(cards), [cards]);
  const [sheet, setSheet] = useState(null); // { type, ... }
  const [selected, setSelected] = useState('all');
  const selectedSection = inv.sections.find((s) => s.id === selected) ?? null;
  const onCreated = (id) => setSelected(id);
  const [text, setText] = useState('');
  const [filter, setFilter] = useState(EMPTY_FILTER);
  const [filterOpen, setFilterOpen] = useState(false);
  const savedFilters = useSavedFilters();
  const packLabels = useMemo(() => buildPackLabels(packs), [packs]);
  const suggestionIndex = useMemo(() => buildSuggestions(cards, packs), [cards, packs]);
  const search = { text, setText, filter, setFilter, filterOpen, setFilterOpen, packLabels, suggestionIndex, savedFilters };

  const sheets = (
    <>
      {sheet?.type === 'add' && <AddCardSheet defaultSectionId={selectedSection?.id} onClose={() => setSheet(null)} />}
      {sheet?.type === 'import' && <ImportSheet index={index} onClose={() => setSheet(null)} />}
      {sheet?.type === 'share' && <ShareSheet onClose={() => setSheet(null)} />}
      {sheet?.type === 'location' && (
        <LocationSheet
          sections={inv.sections}
          selected={selected}
          onSelect={(id) => setSelected(id)}
          onEdit={(section) => setSheet({ type: 'section', section })}
          onCreate={() => setSheet({ type: 'section', section: null })}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.type === 'code' && <EnterCodeSheet onClose={() => setSheet(null)} />}
      {sheet?.type === 'section' && (
        <SectionSheet section={sheet.section} onClose={() => setSheet(null)} onCreated={onCreated} />
      )}
      {sheet?.type === 'item' && (
        <ItemSheet sectionId={sheet.sectionId} item={sheet.item} index={index} onClose={() => setSheet(null)} />
      )}
    </>
  );


  return (
    <>
      <InventoryBody
        key={selected}
        inv={inv}
        index={index}
        packs={packs}
        sheet={sheet}
        setSheet={setSheet}
        selected={selected}
        search={search}
      />
      {sheets}
    </>
  );
}
