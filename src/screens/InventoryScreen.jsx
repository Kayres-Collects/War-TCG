import { useDeferredValue, useMemo, useState } from 'react';
import { Archive, ArrowUpDown, ChevronDown, MapPin, Download, FileUp, FolderPlus, KeyRound, Pencil, Plus, ScanLine, Share2 } from 'lucide-react';
import { useCardDb } from '../hooks/useCardDb';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll';
import { inventoryUnitPrice, usePrices } from '../hooks/usePrices';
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
import CardScanner from '../components/CardScanner';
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
  value: (a, b) => b.qty * b.unitPrice - a.qty * a.unitPrice || byNumber(a, b),
  qty: (a, b) => b.qty - a.qty || byNumber(a, b),
  name: (a, b) => a.name.localeCompare(b.name) || byNumber(a, b),
  recent: (a, b) => (b.added || '').localeCompare(a.added || '') || byNumber(a, b)
};

function Stat({ label, value }) {
  return (
    <div className="rounded-2xl bg-ink-850 px-2 py-3 lg:px-4 lg:py-3.5 text-center ring-1 ring-white/10">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">{label}</p>
      <p className="mt-0.5 text-lg lg:text-2xl font-black tabular-nums">{value}</p>
    </div>
  );
}

function ActionButton({ icon: Icon, children, primary, className = '', ...props }) {
  return (
    <button
      type="button"
      {...props}
      className={`flex items-center justify-center gap-1.5 rounded-2xl px-3 py-3 text-sm font-bold ring-1 transition active:scale-[0.97] disabled:opacity-40 ${
        primary
          ? 'bg-gradient-to-b from-blood-500 to-blood-600 text-white ring-white/15 shadow-lg shadow-blood-600/40 hover:brightness-110'
          : 'bg-ink-800 text-zinc-200 ring-white/10 hover:bg-ink-700'
      } ${className}`}
    >
      <Icon className="h-4 w-4" />
      {children}
    </button>
  );
}

function InventoryBody({ inv, index, packs, prices, setSheet, selected, onSelect, search }) {
  const { text, setText, filter, setFilter, filterOpen, setFilterOpen, packLabels, suggestionIndex, savedFilters } = search;
  const q = useDeferredValue(text.trim().toLowerCase());
  const deferredFilter = useDeferredValue(filter);
  const filtering = Boolean(q) || !isEmptyFilter({ ...filter, alts: false });
  const [sort, setSort] = useState('set');
  const [visible, setVisible] = useState(PAGE);

  const section = inv.sections.find((s) => s.id === selected) ?? null;

  const scoped = useMemo(() => {
    const list = section ? [section] : inv.sections;
    return list.flatMap((s) =>
      s.items.map((it) => {
        const { unitPrice, isLive } = inventoryUnitPrice(prices, it);
        return { ...it, unitPrice, isLivePrice: isLive, sectionId: s.id, sectionName: s.name };
      })
    );
  }, [inv.sections, section, prices]);

  const totalAllQty = useMemo(
    () => inv.sections.reduce((n, s) => n + s.items.reduce((m, it) => m + it.qty, 0), 0),
    [inv.sections]
  );

  const stats = useMemo(
    () => ({
      qty: scoped.reduce((n, i) => n + i.qty, 0),
      unique: scoped.length,
      value: scoped.reduce((n, i) => n + i.qty * i.unitPrice, 0)
    }),
    [scoped]
  );

  const rows = useMemo(() => {
    const list = scoped.filter((i) => matchesItem(i, i.card ? index.byId.get(i.card) : null, q, deferredFilter, packLabels));
    return list.sort(SORTERS[sort]);
  }, [scoped, q, deferredFilter, packLabels, index, sort]);

  const shown = rows.slice(0, visible);
  const hasMore = visible < rows.length;

  const sentinel = useInfiniteScroll({
    hasMore: inv.loaded && hasMore,
    onLoadMore: () => setVisible((v) => v + PAGE),
    rootMargin: 800,
    triggerKey: shown.length
  });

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
      <div className="mt-6 lg:mx-auto lg:max-w-lg animate-rise overflow-hidden rounded-3xl bg-ink-850 ring-1 ring-white/10">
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
            <ActionButton icon={ScanLine} primary onClick={() => setSheet({ type: 'scan' })}>
              Scan cards
            </ActionButton>
            <ActionButton icon={FileUp} onClick={() => setSheet({ type: 'import' })}>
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

  const activeSortLabel = SORTS.find((s) => s.id === sort).label;

  return (
    <div className="pt-1 animate-fade-in lg:grid lg:grid-cols-[260px_1fr] lg:items-start lg:gap-6">
      {/* Desktop sidebar: locations & actions */}
      <aside className="hidden lg:flex lg:flex-col lg:gap-4 lg:sticky lg:top-24">
        <div className="rounded-3xl bg-ink-850 p-3.5 ring-1 ring-white/10">
          <div className="mb-2 flex items-center justify-between px-1.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">Locations</span>
            <button
              type="button"
              onClick={() => setSheet({ type: 'section', section: null })}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-blood-400 transition hover:bg-blood-500/10"
            >
              <FolderPlus className="h-3.5 w-3.5" /> New
            </button>
          </div>
          <ul className="space-y-1">
            <li>
              <button
                type="button"
                onClick={() => onSelect('all')}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-bold transition ${
                  selected === 'all' ? 'bg-blood-500/15 text-white ring-1 ring-blood-500/40' : 'text-zinc-300 hover:bg-white/5'
                }`}
              >
                <span className="truncate">All locations</span>
                <span className="ml-2 text-[11px] font-bold text-zinc-500 tabular-nums">{totalAllQty.toLocaleString()}</span>
              </button>
            </li>
            {inv.sections.map((s) => {
              const on = selected === s.id;
              const qty = s.items.reduce((n, it) => n + it.qty, 0);
              return (
                <li key={s.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onSelect(s.id)}
                    className={`flex min-w-0 flex-1 items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-bold transition ${
                      on ? 'bg-blood-500/15 text-white ring-1 ring-blood-500/40' : 'text-zinc-300 hover:bg-white/5'
                    }`}
                  >
                    <span className="truncate">{s.name}</span>
                    <span className="ml-2 text-[11px] font-bold text-zinc-500 tabular-nums">{qty.toLocaleString()}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheet({ type: 'section', section: s })}
                    aria-label={`Edit ${s.name}`}
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-zinc-600 opacity-0 transition hover:bg-white/5 hover:text-zinc-200 group-hover:opacity-100 focus:opacity-100"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="space-y-2 rounded-3xl bg-ink-850 p-3.5 ring-1 ring-white/10">
          <p className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">Actions</p>
          <ActionButton icon={Plus} primary onClick={() => setSheet({ type: 'add' })} className="w-full">
            Add cards
          </ActionButton>
          <ActionButton icon={ScanLine} onClick={() => setSheet({ type: 'scan' })} className="w-full">
            Bulk scan
          </ActionButton>
          <div className="grid grid-cols-2 gap-2">
            <ActionButton icon={FileUp} onClick={() => setSheet({ type: 'import' })}>
              Import
            </ActionButton>
            <ActionButton icon={Download} onClick={exportCsv} disabled={!scoped.length}>
              Export
            </ActionButton>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <ActionButton icon={Share2} onClick={() => setSheet({ type: 'share' })}>
              Share
            </ActionButton>
            <ActionButton icon={KeyRound} onClick={() => setSheet({ type: 'code' })}>
              Friend
            </ActionButton>
          </div>
        </div>
      </aside>

      {/* Main inventory column (mobile unchanged, desktop right pane) */}
      <div className="min-w-0 space-y-4">
        <div className="grid grid-cols-3 gap-2 lg:gap-3">
          <Stat label="Cards" value={stats.qty.toLocaleString()} />
          <Stat label="Unique" value={stats.unique.toLocaleString()} />
          <Stat label="Value" value={money(stats.value)} />
        </div>

        <button
          onClick={() => setSheet({ type: 'location' })}
          aria-label={`Location: ${section ? section.name : 'All'}. Change location`}
          className="flex lg:hidden w-full items-center gap-3 rounded-2xl bg-ink-850 px-4 py-3 text-left ring-1 ring-white/10 transition active:scale-[0.99]"
        >
          <MapPin className="h-5 w-5 shrink-0 text-blood-400" />
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">Location</span>
            <span className="block truncate text-base font-black">{section ? section.name : 'All locations'}</span>
          </span>
          <ChevronDown className="h-5 w-5 shrink-0 text-zinc-400" />
        </button>

        <div className="grid lg:hidden grid-cols-2 gap-2">
          <ActionButton icon={Plus} primary onClick={() => setSheet({ type: 'add' })}>
            Add cards
          </ActionButton>
          <ActionButton icon={ScanLine} onClick={() => setSheet({ type: 'scan' })}>
            Bulk scan
          </ActionButton>
        </div>

        <div className="grid lg:hidden grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() => setSheet({ type: 'import' })}
            aria-label="Import CSV"
            className="flex flex-col items-center justify-center gap-1 rounded-2xl bg-ink-800 px-2 py-2.5 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.97]"
          >
            <FileUp className="h-4 w-4 text-zinc-300" />
            Import
          </button>
          <button
            type="button"
            onClick={exportCsv}
            aria-label="Export CSV"
            disabled={!scoped.length}
            className="flex flex-col items-center justify-center gap-1 rounded-2xl bg-ink-800 px-2 py-2.5 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.97] disabled:opacity-40"
          >
            <Download className="h-4 w-4 text-zinc-300" />
            Export
          </button>
          <button
            type="button"
            onClick={() => setSheet({ type: 'share' })}
            className="flex flex-col items-center justify-center gap-1 rounded-2xl bg-ink-800 px-2 py-2.5 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.97]"
          >
            <Share2 className="h-4 w-4 text-zinc-300" />
            Share
          </button>
          <button
            type="button"
            onClick={() => setSheet({ type: 'code' })}
            className="flex flex-col items-center justify-center gap-1 rounded-2xl bg-ink-800 px-2 py-2.5 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.97]"
          >
            <KeyRound className="h-4 w-4 text-zinc-300" />
            Friend
          </button>
        </div>

        <div className="-mx-3 lg:mx-0">
          <SearchFilterBar
            className="px-3 lg:px-0"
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
            suggestionIndex={suggestionIndex}
            savedFilters={savedFilters}
            showAlts={false}
            extra={
              <label className="relative grid w-12 lg:w-auto lg:flex lg:items-center lg:gap-1.5 lg:px-3.5 shrink-0 place-items-center rounded-2xl bg-ink-800/90 text-zinc-300 ring-1 ring-white/10 transition hover:bg-ink-800 hover:text-white">
                <ArrowUpDown className="h-5 w-5 lg:h-4 lg:w-4" />
                <span className="hidden lg:inline text-xs font-bold">{activeSortLabel}</span>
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
          {section && <span className="hidden lg:inline text-zinc-300">{section.name} · </span>}
          {rows.length.toLocaleString()} {rows.length === 1 ? 'entry' : 'entries'} · sorted by {activeSortLabel.toLowerCase()}
        </p>

        {rows.length === 0 ? (
          <div className="py-12 text-center">
            <p className="font-bold">{filtering ? 'No matches' : 'This section is empty'}</p>
            <p className="mt-1 text-sm text-zinc-500">{filtering ? 'Try a different search or filter.' : 'Add cards or import a CSV.'}</p>
          </div>
        ) : (
          <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-2.5 lg:space-y-0">
            {shown.map((it) => {
              const card = it.card ? index.byId.get(it.card) : null;
              return (
                <li key={`${it.sectionId}/${it.key}`}>
                  <div className="flex items-center gap-2 rounded-2xl bg-ink-850 p-2.5 ring-1 ring-white/5 transition lg:hover:bg-ink-800/80 lg:hover:ring-white/15 has-[button:first-child:active]:bg-ink-800">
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
                        {it.unitPrice > 0 && (
                          <p className="mt-0.5 text-[11px] tabular-nums text-zinc-400">
                            {money(it.unitPrice * it.qty)}
                            {it.qty > 1 && <span className="text-zinc-600"> · {money(it.unitPrice)} ea</span>}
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
    </div>
  );
}

// Sheets live outside the changing body so they aren't remounted when the view switches
// (e.g. from the empty state to the list right after the first import).
export default function InventoryScreen() {
  const { cards, packs } = useCardDb();
  const { prices } = usePrices();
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
      {sheet?.type === 'scan' && (
        <CardScanner mode="bulk" defaultSectionId={selectedSection?.id} onClose={() => setSheet(null)} />
      )}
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
        prices={prices}
        sheet={sheet}
        setSheet={setSheet}
        selected={selected}
        onSelect={setSelected}
        search={search}
      />
      {sheets}
    </>
  );
}
