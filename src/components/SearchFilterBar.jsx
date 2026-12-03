import { SlidersHorizontal, Search, X } from 'lucide-react';
import FilterPanel from './FilterPanel';
import { countActive } from '../lib/cardFilter';

// The card-search bar + filter button + drop-down filter panel, shared by Cards, Inventory, and shared inventories.
export default function SearchFilterBar({
  query,
  onQuery,
  filter,
  onFilter,
  open,
  onOpenChange,
  placeholder,
  filteredPlaceholder = 'Search within filter',
  resultCount,
  suggestionIndex,
  savedFilters,
  showAlts = true,
  extra,
  className = 'mx-auto max-w-4xl px-4 pb-3',
  onPanelClose
}) {
  const activeCount = countActive(filter);
  return (
    <>
      <div className={className}>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="search"
              inputMode="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              placeholder={activeCount ? filteredPlaceholder : placeholder}
              className="w-full rounded-2xl bg-ink-800/90 py-3 pl-11 pr-10 text-base ring-1 ring-white/10 transition placeholder:text-zinc-500 focus:bg-ink-800 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQuery('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-ink-600 p-1 text-zinc-300 active:scale-90 transition"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(!open)}
            aria-expanded={open}
            aria-label={`Filters${activeCount ? ` (${activeCount} active)` : ''}`}
            className={`relative grid w-12 shrink-0 place-items-center rounded-2xl ring-1 transition duration-200 active:scale-95 ${
              open || activeCount
                ? 'bg-gradient-to-b from-blood-500 to-blood-600 text-white ring-white/15 shadow-lg shadow-blood-600/40'
                : 'bg-ink-800/90 text-zinc-300 ring-white/10'
            }`}
          >
            {open ? <X className="h-5 w-5" /> : <SlidersHorizontal className="h-5 w-5" />}
            {activeCount > 0 && !open && (
              <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-white px-1 text-[11px] font-black text-blood-600 shadow animate-fade-in">
                {activeCount}
              </span>
            )}
          </button>
          {extra}
        </div>
      </div>
      <FilterPanel
        open={open}
        filter={filter}
        onChange={onFilter}
        onClose={() => {
          onOpenChange(false);
          onPanelClose?.();
        }}
        resultCount={resultCount}
        suggestionIndex={suggestionIndex}
        savedFilters={savedFilters}
        showAlts={showAlts}
      />
    </>
  );
}
