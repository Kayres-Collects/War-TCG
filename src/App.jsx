import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Search, Layers, Swords, Coins, X, SlidersHorizontal, Archive, Bell } from 'lucide-react';
import { useCardDb } from './hooks/useCardDb';
import { useAuth } from './auth/context';
import Avatar from './components/auth/Avatar';
import AccountSheet from './components/auth/AccountSheet';
import CardImage from './components/CardImage';
import CardSheet from './components/CardSheet';
import FilterPanel from './components/FilterPanel';
import AddCardSheet from './components/inventory/AddCardSheet';
import InventoryScreen from './screens/InventoryScreen';
import DecksScreen from './screens/DecksScreen';
import DeckBuilder from './screens/DeckBuilder';
import { useDecks } from './hooks/useDecks';
import PlayScreen from './screens/PlayScreen';
import GameView from './screens/GameView';
import { closeGame, useOpenGame } from './play/pendingGame';
import SharedInventoryView from './screens/SharedInventoryView';
import RequestsSheet from './components/share/RequestsSheet';
import { useShareRequests } from './hooks/useShareRequests';
import { clearPendingShare, usePendingShare } from './share/pendingShare';
import { cleanupExpiredShares } from './lib/share';
import { useSavedFilters } from './hooks/useSavedFilters';
import {
  EMPTY_FILTER,
  buildPackLabels,
  buildSuggestions,
  countActive,
  matchesFilter,
  matchesSearch
} from './lib/cardFilter';

const PAGE_SIZE = 48;
const PRIORITY_COUNT = 9;

const TABS = [
  { id: 'cards', label: 'Cards', icon: Search, blurb: '' },
  { id: 'inventory', label: 'Inventory', icon: Archive, blurb: '' },
  { id: 'play', label: 'Play', icon: Swords, blurb: '' },
  { id: 'decks', label: 'Decks', icon: Layers, blurb: 'Build, save, and share decklists.' },
  { id: 'bounties', label: 'Bounties', icon: Coins, blurb: 'Earn Berries and climb the wanted board.' }
];

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <img
        src={`${import.meta.env.BASE_URL}logo.webp`}
        alt=""
        width={40}
        height={40}
        fetchPriority="high"
        className="h-10 w-10 object-contain drop-shadow-[0_4px_14px_rgba(239,43,45,0.45)]"
      />
      <h1 className="text-[17px] font-black leading-none tracking-tight">
        WAR <span className="text-blood-500">TCG</span>
      </h1>
    </div>
  );
}

function CardGrid({ cards, onSelect }) {
  return (
    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5 sm:gap-3">
      {cards.map((card, i) => (
        <button
          key={card.uid}
          onClick={() => onSelect(card)}
          style={{ animationDelay: `${(i % PAGE_SIZE) * 12}ms` }}
          className="group relative aspect-[63/88] rounded-xl text-left animate-rise transition-transform duration-200 ease-smooth active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-blood-500"
        >
          <CardImage
            card={card}
            priority={i < PRIORITY_COUNT}
            className="absolute inset-0 rounded-xl ring-1 ring-white/10 shadow-lg shadow-black/50"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 rounded-b-xl bg-gradient-to-t from-black via-black/70 to-transparent px-1.5 pb-1.5 pt-6">
            <p className="text-[9px] font-black tracking-wider text-blood-400">{card.id}</p>
            <p className="truncate text-[11px] font-semibold text-white">{card.name}</p>
          </div>
        </button>
      ))}
    </div>
  );
}

function ComingSoon({ tab }) {
  const Icon = tab.icon;
  return (
    <div className="mt-10 animate-rise overflow-hidden rounded-3xl bg-ink-850 ring-1 ring-white/10">
      <div className="relative px-6 py-10 text-center">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_0%,rgba(239,43,45,0.25),transparent)]" />
        <div className="relative mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-blood-500 to-blood-700 shadow-xl shadow-blood-600/30">
          <Icon className="h-7 w-7 text-white" />
        </div>
        <h2 className="relative mt-4 text-xl font-black tracking-tight">{tab.label}</h2>
        <p className="relative mt-1 text-sm text-zinc-400">{tab.blurb}</p>
        <span className="relative mt-5 inline-block rounded-full bg-blood-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-blood-300 ring-1 ring-blood-500/30">
          Coming soon
        </span>
      </div>
    </div>
  );
}

export default function App() {
  const { cards, packs, loading, error } = useCardDb();
  const { status, user, profile, signOut } = useAuth();
  const isGuest = status === 'guest';
  const [selectedTab, setActiveTab] = useState('cards');
  const activeTab = isGuest ? 'cards' : selectedTab;
  const [showAccount, setShowAccount] = useState(false);
  const [showRequests, setShowRequests] = useState(false);
  const shareRequests = useShareRequests();
  const pendingShare = usePendingShare();
  const decksApi = useDecks();
  const openGameCode = useOpenGame();
  const [openDeckId, setOpenDeckId] = useState(null);
  const openDeck = decksApi.decks.find((d) => d.id === openDeckId) ?? null;

  const uid = user?.uid;
  useEffect(() => {
    if (status === 'signedIn' && uid) cleanupExpiredShares(uid).catch(() => {});
  }, [status, uid]);

  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [filter, setFilterState] = useState(EMPTY_FILTER);
  const deferredFilter = useDeferredValue(filter);
  const [filterOpen, setFilterOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [inspectCard, setInspectCard] = useState(null);
  const [addCard, setAddCard] = useState(null);
  const sentinelRef = useRef(null);
  const savedFilters = useSavedFilters();

  const setFilter = (next) => {
    setFilterState(next);
    setVisibleCount(PAGE_SIZE);
  };

  const packLabels = useMemo(() => buildPackLabels(packs), [packs]);
  const suggestionIndex = useMemo(() => buildSuggestions(cards, packs), [cards, packs]);
  const activeCount = countActive(filter);

  const filteredCards = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return cards.filter((card) => matchesFilter(card, deferredFilter, packLabels) && matchesSearch(card, q));
  }, [cards, deferredQuery, deferredFilter, packLabels]);

  const displayedCards = filteredCards.slice(0, visibleCount);
  const hasMore = visibleCount < filteredCards.length;

  // Infinite scroll: load the next page well before the user reaches the end.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return;
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setVisibleCount((c) => c + PAGE_SIZE),
      { rootMargin: '1200px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, displayedCards.length]);

  const currentTab = TABS.find((t) => t.id === activeTab);

  return (
    <div className={`min-h-dvh text-zinc-100 ${isGuest ? 'pb-10' : 'pb-28'}`}>
      <header className="glass sticky top-0 z-30 border-b border-white/5 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
          <Logo />
          <div className="flex items-center gap-2">
            <span className="hidden text-[11px] font-medium text-zinc-500 sm:inline">
              {loading ? 'Loading…' : `${cards.length.toLocaleString()} cards`}
            </span>
            {isGuest ? (
              <button
                onClick={signOut}
                className="rounded-full bg-gradient-to-b from-blood-500 to-blood-600 px-4 py-2 text-xs font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 transition active:scale-95"
              >
                Sign up
              </button>
            ) : (
              <>
                <div className="flex items-center gap-1.5 rounded-full bg-ink-800 px-3 py-1.5 text-xs font-bold ring-1 ring-white/10">
                  <span className="text-blood-400">฿</span>
                  <span className="tabular-nums">{(profile?.berries ?? 0).toLocaleString()}</span>
                </div>
                <button
                  onClick={() => setShowRequests(true)}
                  aria-label={shareRequests.unread ? `Requests (${shareRequests.unread} new)` : 'Requests'}
                  className="relative grid h-9 w-9 place-items-center rounded-full bg-ink-800 text-zinc-300 ring-1 ring-white/10 transition active:scale-90"
                >
                  <Bell className="h-[18px] w-[18px]" />
                  {shareRequests.unread > 0 && (
                    <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-blood-500 px-1 text-[11px] font-black text-white ring-2 ring-ink-900 animate-fade-in">
                      {shareRequests.unread > 9 ? '9+' : shareRequests.unread}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setShowAccount(true)}
                  aria-label="Account"
                  className="rounded-full transition active:scale-90"
                >
                  <Avatar profile={profile} />
                </button>
              </>
            )}
          </div>
        </div>

        {activeTab === 'cards' && (
          <div className="mx-auto max-w-4xl px-4 pb-3">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="search"
                  inputMode="search"
                  enterKeyHint="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  placeholder={activeCount ? 'Search within filter' : 'Search name, ID, or effect'}
                  className="w-full rounded-2xl bg-ink-800/90 py-3 pl-11 pr-10 text-base ring-1 ring-white/10 transition placeholder:text-zinc-500 focus:bg-ink-800 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
                />
                {query && (
                  <button
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-ink-600 p-1 text-zinc-300 active:scale-90 transition"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                onClick={() => setFilterOpen((o) => !o)}
                aria-expanded={filterOpen}
                aria-label={`Filters${activeCount ? ` (${activeCount} active)` : ''}`}
                className={`relative grid w-12 shrink-0 place-items-center rounded-2xl ring-1 transition duration-200 active:scale-95 ${
                  filterOpen || activeCount
                    ? 'bg-gradient-to-b from-blood-500 to-blood-600 text-white ring-white/15 shadow-lg shadow-blood-600/40'
                    : 'bg-ink-800/90 text-zinc-300 ring-white/10'
                }`}
              >
                {filterOpen ? <X className="h-5 w-5" /> : <SlidersHorizontal className="h-5 w-5" />}
                {activeCount > 0 && !filterOpen && (
                  <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-white px-1 text-[11px] font-black text-blood-600 shadow animate-fade-in">
                    {activeCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        )}

        {activeTab === 'cards' && (
          <FilterPanel
            open={filterOpen}
            filter={filter}
            onChange={setFilter}
            onClose={() => {
              setFilterOpen(false);
              window.scrollTo({ top: 0 });
            }}
            resultCount={filteredCards.length}
            suggestionIndex={suggestionIndex}
            savedFilters={savedFilters}
          />
        )}
      </header>

      {filterOpen && activeTab === 'cards' && (
        <div
          onClick={() => setFilterOpen(false)}
          className="fixed inset-0 z-20 bg-black/60 backdrop-blur-[2px] animate-fade-in"
          aria-hidden="true"
        />
      )}

      <main className="mx-auto max-w-4xl px-3 pt-4">
        {activeTab === 'cards' ? (
          <>
            {error && (
              <div className="mb-4 rounded-2xl bg-blood-500/10 p-4 text-sm text-blood-300 ring-1 ring-blood-500/30">
                {error}
              </div>
            )}

            {loading ? (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5 sm:gap-3">
                {Array.from({ length: 15 }).map((_, i) => (
                  <div key={i} className="skeleton aspect-[63/88] rounded-xl" />
                ))}
              </div>
            ) : filteredCards.length === 0 ? (
              <div className="mt-16 text-center animate-fade-in">
                <p className="text-base font-bold">No cards found</p>
                <p className="mt-1 text-sm text-zinc-500">Try a different search or filter.</p>
                {activeCount > 0 && (
                  <button
                    onClick={() => setFilter(EMPTY_FILTER)}
                    className="mt-4 rounded-full bg-ink-800 px-4 py-2 text-sm font-bold text-blood-300 ring-1 ring-white/10"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="mb-2.5 flex items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500 tabular-nums">
                  <span>
                    {filteredCards.length.toLocaleString()} {filteredCards.length === 1 ? 'card' : 'cards'}
                    {activeCount > 0 && <span className="text-blood-400"> · Filtered</span>}
                  </span>
                  {activeCount > 0 && (
                    <button onClick={() => setFilter(EMPTY_FILTER)} className="font-bold text-zinc-400 active:text-white">
                      Clear filters
                    </button>
                  )}
                </div>
                <CardGrid cards={displayedCards} onSelect={setInspectCard} />
                {hasMore && (
                  <div ref={sentinelRef} className="flex justify-center py-8">
                    <span className="h-6 w-6 animate-spin rounded-full border-2 border-blood-500/30 border-t-blood-500" />
                  </div>
                )}
              </>
            )}
          </>
        ) : activeTab === 'inventory' ? (
          <InventoryScreen />
        ) : activeTab === 'play' ? (
          <PlayScreen />
        ) : activeTab === 'decks' ? (
          <DecksScreen decksApi={decksApi} onOpen={setOpenDeckId} />
        ) : (
          <ComingSoon tab={currentTab} />
        )}
      </main>

      {inspectCard && (
        <CardSheet
          key={inspectCard.uid}
          card={inspectCard}
          onClose={() => setInspectCard(null)}
          onAddToInventory={isGuest ? null : () => setAddCard(inspectCard)}
        />
      )}

      {addCard && <AddCardSheet key={`add-${addCard.uid}`} initialCard={addCard} onClose={() => setAddCard(null)} />}

      {showAccount && <AccountSheet onClose={() => setShowAccount(false)} />}

      {showRequests && (
        <RequestsSheet
          requests={{ list: shareRequests.requests, markAllRead: shareRequests.markAllRead, dismiss: shareRequests.dismiss }}
          onClose={() => setShowRequests(false)}
        />
      )}

      {openDeck && !isGuest && (
        <DeckBuilder key={openDeck.id} deck={openDeck} decksApi={decksApi} onClose={() => setOpenDeckId(null)} />
      )}

      {openGameCode && !isGuest && <GameView key={openGameCode} code={openGameCode} onClose={closeGame} />}

      {pendingShare && !isGuest && <SharedInventoryView key={pendingShare} code={pendingShare} onClose={clearPendingShare} />}

      {!isGuest && (
        <nav className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="glass mx-auto grid max-w-md grid-cols-5 rounded-[22px] p-1.5 ring-1 ring-white/10 shadow-2xl shadow-black/60">
            {TABS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => {
                    setActiveTab(id);
                    window.scrollTo({ top: 0 });
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex flex-col items-center justify-center gap-0.5 rounded-2xl py-2 transition duration-300 ease-smooth ${
                    active
                      ? 'bg-gradient-to-b from-blood-500 to-blood-600 text-white shadow-lg shadow-blood-600/40'
                      : 'text-zinc-500 active:scale-95'
                  }`}
                >
                  <Icon className="h-5 w-5" strokeWidth={active ? 2.5 : 2} />
                  <span className="text-[10px] font-bold tracking-wide">{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
