import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Layers,
  Swords,
  Coins,
  Archive,
  Bell,
  Camera,
  Eye,
  Megaphone,
  Sparkles,
  Store,
  TrendingDown,
  TrendingUp,
  X,
  Zap
} from 'lucide-react';
import { useCardDb } from './hooks/useCardDb';
import { useInfiniteScroll } from './hooks/useInfiniteScroll';
import { useMediaQuery } from './hooks/useMediaQuery';
import { useTabSwipe } from './hooks/useTabSwipe';
import { formatCompactPrice, formatPrice, getCardPrice, pickCardPrice, usePrices } from './hooks/usePrices';
import { usePriceWatch } from './hooks/usePriceWatch';
import { useBanlist } from './hooks/useBanlist';
import { formatPriceDelta } from './lib/priceWatch';
import { getCardBlockInfo, getCardRestriction } from './lib/regulation';
import { useSettings } from './lib/settings';
import { useAuth } from './auth/context';
import Avatar from './components/auth/Avatar';
import AccountSheet from './components/auth/AccountSheet';
import CardImage from './components/CardImage';
import CardScanner from './components/CardScanner';
import CardSheet from './components/CardSheet';
import PriceWatchSheet from './components/PriceWatchSheet';
import SearchFilterBar from './components/SearchFilterBar';
import AddCardSheet from './components/inventory/AddCardSheet';
import InventoryScreen from './screens/InventoryScreen';
import DecksScreen from './screens/DecksScreen';
import DeckBuilder from './screens/DeckBuilder';
import { useDecks } from './hooks/useDecks';
import PlayScreen from './screens/PlayScreen';
import BountiesScreen from './screens/BountiesScreen';
import ShopScreen from './screens/ShopScreen';
import SettingsScreen from './screens/SettingsScreen';
import GameView from './screens/GameView';
import { closeGame, openGame, useOpenGame } from './play/pendingGame';
import SharedInventoryView from './screens/SharedInventoryView';
import SharedDeckView from './screens/SharedDeckView';
import RequestsSheet from './components/share/RequestsSheet';
import ShareSheet from './components/share/ShareSheet';
import AddFriendModal from './components/friends/AddFriendModal';
import { useShareRequests } from './hooks/useShareRequests';
import { useNotifications } from './hooks/useNotifications';
import { useFriends } from './hooks/useFriends';
import { useFriendInvites } from './hooks/useFriendInvites';
import { clearPendingShare, setPendingShare, usePendingShare } from './share/pendingShare';
import { clearPendingDeckShare, setPendingDeckShare, usePendingDeckShare } from './share/pendingDeckShare';
import { clearPendingFriend, usePendingFriend } from './share/pendingFriend';
import { cleanupExpiredShares } from './lib/share';
import { cleanupExpiredDeckShares } from './lib/deckShare';
import { useSavedFilters } from './hooks/useSavedFilters';
import { useTheme } from './lib/themes';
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
  const { logoSrc } = useTheme();
  const isTest = Boolean(import.meta.env.VITE_IS_TEST);
  return (
    <div className="flex items-center gap-2.5">
      <img
        src={logoSrc}
        alt=""
        width={40}
        height={40}
        fetchPriority="high"
        className="h-10 w-10 object-contain drop-shadow-[0_4px_14px_color-mix(in_srgb,var(--color-blood-500)_45%,transparent)]"
      />
      <div className="flex items-center gap-1.5">
        <h1 className="text-[17px] font-black leading-none tracking-tight">
          WAR <span className="text-blood-500">TCG</span>
        </h1>
        {isTest && (
          <span className="rounded-md bg-amber-400 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-ink-950 shadow-sm">
            Test
          </span>
        )}
      </div>
    </div>
  );
}

function CardGrid({ cards, prices, banlist, watchedMap, onSelect }) {
  const { dbPriceMode } = useSettings();
  return (
    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-2.5 sm:gap-3 lg:gap-4">
      {cards.map((card, i) => {
        const tag = formatCompactPrice(pickCardPrice(getCardPrice(prices, card.id), dbPriceMode));
        const blockInfo = getCardBlockInfo(card, banlist);
        const restr = getCardRestriction(card, banlist);
        const watching = Boolean(watchedMap?.[card.id]);
        return (
          <button
            key={card.uid}
            onClick={() => onSelect(card)}
            style={{ animationDelay: `${(i % PAGE_SIZE) * 12}ms` }}
            className="group relative aspect-[63/88] rounded-xl text-left animate-rise transition-transform duration-200 ease-smooth lg:hover:-translate-y-1.5 lg:hover:z-10 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-blood-500"
          >
            <CardImage
              card={card}
              priority={i < PRIORITY_COUNT}
              className="absolute inset-0 rounded-xl ring-1 ring-white/10 shadow-lg shadow-black/50 transition lg:group-hover:ring-white/30 lg:group-hover:shadow-2xl lg:group-hover:shadow-black/80"
            />
            {card.isLeaked ? (
              <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-fuchsia-500/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shadow-md backdrop-blur-sm ring-1 ring-white/25">
                Leaked
              </span>
            ) : restr.status === 'banned' ? (
              <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-red-600/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shadow-md backdrop-blur-sm ring-1 ring-red-300/40">
                Banned
              </span>
            ) : restr.status === 'restricted' ? (
              <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-amber-500/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-ink-950 shadow-md backdrop-blur-sm ring-1 ring-white/25">
                Limit 1
              </span>
            ) : restr.status === 'pair' ? (
              <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-orange-500/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shadow-md backdrop-blur-sm ring-1 ring-white/25">
                Pair Ban
              </span>
            ) : null}
            {tag && (
              <span className="pointer-events-none absolute right-1.5 top-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-black text-emerald-300 tabular-nums backdrop-blur-sm ring-1 ring-white/10">
                {tag}
              </span>
            )}
            {watching && (
              <span
                title="Price Watch active"
                className={`pointer-events-none absolute right-1.5 grid h-5 w-5 place-items-center rounded-full bg-sky-500/90 text-white shadow-md ring-1 ring-white/30 backdrop-blur-sm ${
                  tag ? 'top-7' : 'top-1.5'
                }`}
              >
                <Eye className="h-3 w-3" />
              </span>
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 rounded-b-xl bg-gradient-to-t from-black via-black/70 to-transparent px-1.5 pb-1.5 pt-6">
              <p className="flex items-center justify-between gap-1">
                <span className="text-[9px] font-black tracking-wider text-blood-400">{card.baseId}</span>
                {blockInfo && (
                  <span
                    className={`rounded px-1 py-[1px] text-[8px] font-black tracking-wider ${
                      blockInfo.isBlockX
                        ? 'bg-amber-400/25 text-amber-300'
                        : blockInfo.isUpgraded
                          ? 'bg-emerald-500/25 text-emerald-300'
                          : blockInfo.rotated
                            ? 'bg-orange-500/25 text-orange-300'
                            : 'bg-white/10 text-zinc-300'
                    }`}
                  >
                    {blockInfo.shortLabel}
                  </span>
                )}
              </p>
              <p className="truncate text-[11px] font-semibold text-white">{card.name}</p>
            </div>
          </button>
        );
      })}
    </div>
  );
}


export default function App() {
  const { cards, packs, loading, error } = useCardDb();
  const { prices } = usePrices();
  const banlist = useBanlist();
  const priceWatch = usePriceWatch();
  const { status, user, profile, signOut } = useAuth();
  const isGuest = status === 'guest';
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [selectedTab, setActiveTab] = useState('cards');
  const [swipeDir, setSwipeDir] = useState(null); // 'left' | 'right' | null
  const activeTab = isGuest ? 'cards' : selectedTab;
  const [showAccount, setShowAccount] = useState(false);
  const [showRequests, setShowRequests] = useState(false);
  const [showPriceWatch, setShowPriceWatch] = useState(false);
  const [showQuickShare, setShowQuickShare] = useState(false);
  const prevTabRef = useRef('cards');
  const shareRequests = useShareRequests();
  const notifications = useNotifications();
  const friends = useFriends();
  const friendInvites = useFriendInvites();
  const totalUnread =
    shareRequests.unread +
    notifications.unread +
    friends.incoming.length +
    friendInvites.unread +
    priceWatch.unread;
  const latestUnreadInvite = useMemo(() => friendInvites.list.find((i) => !i.read) ?? null, [friendInvites.list]);
  const latestUnreadPriceAlert = useMemo(() => priceWatch.alerts.find((a) => !a.read) ?? null, [priceWatch.alerts]);
  const latestUnreadNotif = useMemo(() => notifications.list.find((n) => !n.read) ?? null, [notifications.list]);
  const pendingShare = usePendingShare();
  const pendingDeckShare = usePendingDeckShare();
  const pendingFriend = usePendingFriend();
  const decksApi = useDecks();
  const openGameCode = useOpenGame();
  const [openDeckId, setOpenDeckId] = useState(null);
  const openDeck = decksApi.decks.find((d) => d.id === openDeckId) ?? null;

  const goToTab = (id, dir = null) => {
    setSwipeDir(dir);
    setActiveTab(id);
    window.scrollTo({ top: 0 });
  };

  const toggleShop = () => {
    if (activeTab === 'shop') {
      goToTab(prevTabRef.current || 'cards');
    } else {
      prevTabRef.current = activeTab;
      goToTab('shop');
    }
  };

  const closeShop = () => {
    goToTab(prevTabRef.current || 'cards');
  };

  const openFriendInvite = (inv) => {
    if (!inv) return;
    friendInvites.markRead(inv.id).catch(() => {});
    setShowRequests(false);
    if (inv.kind === 'game' && inv.code) openGame(inv.code);
    else if (inv.kind === 'inventory' && inv.code) setPendingShare(inv.code);
    else if (inv.kind === 'deck' && inv.code) setPendingDeckShare(inv.code);
    else if (inv.kind === 'inventory_request') setShowQuickShare(true);
  };

  const uid = user?.uid;
  useEffect(() => {
    if (status === 'signedIn' && uid) {
      cleanupExpiredShares(uid).catch(() => {});
      cleanupExpiredDeckShares(uid).catch(() => {});
    }
  }, [status, uid]);

  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [filter, setFilterState] = useState(EMPTY_FILTER);
  const deferredFilter = useDeferredValue(filter);
  const [filterOpen, setFilterOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [inspectCard, setInspectCard] = useState(null);
  const [addCard, setAddCard] = useState(null);
  const [showCardScanner, setShowCardScanner] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const savedFilters = useSavedFilters();

  const swipeEnabled =
    !isDesktop &&
    !isGuest &&
    activeTab !== 'shop' &&
    !filterOpen &&
    !inspectCard &&
    !addCard &&
    !showCardScanner &&
    !showAccount &&
    !showSettings &&
    !showRequests &&
    !showPriceWatch &&
    !showQuickShare &&
    !openDeck &&
    !openGameCode &&
    !pendingShare &&
    !pendingDeckShare &&
    !pendingFriend;

  const { dragX, dragging } = useTabSwipe({
    enabled: swipeEnabled,
    tabs: TABS,
    activeTab,
    onSwipe: goToTab
  });

  const setFilter = (next) => {
    setFilterState(next);
    setVisibleCount(PAGE_SIZE);
  };

  const { hideLeakedCards } = useSettings();
  const effectiveFilter = useMemo(
    () => (hideLeakedCards && filter.leaked ? { ...filter, leaked: false } : filter),
    [filter, hideLeakedCards]
  );
  const effectiveDeferredFilter = useMemo(
    () => (hideLeakedCards && deferredFilter.leaked ? { ...deferredFilter, leaked: false } : deferredFilter),
    [deferredFilter, hideLeakedCards]
  );

  const packLabels = useMemo(() => buildPackLabels(packs), [packs]);
  const suggestionIndex = useMemo(() => buildSuggestions(cards, packs), [cards, packs]);
  const activeCount = countActive(effectiveFilter);

  const filteredCards = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return cards.filter((card) => matchesFilter(card, effectiveDeferredFilter, packLabels) && matchesSearch(card, q));
  }, [cards, deferredQuery, effectiveDeferredFilter, packLabels]);

  const displayedCards = filteredCards.slice(0, visibleCount);
  const hasMore = visibleCount < filteredCards.length;
  const loadMoreCards = () => setVisibleCount((c) => Math.min(filteredCards.length, c + PAGE_SIZE));

  const sentinelRef = useInfiniteScroll({
    hasMore: activeTab === 'cards' && !loading && hasMore,
    onLoadMore: loadMoreCards,
    rootMargin: 1200,
    triggerKey: displayedCards.length
  });


  return (
    <div className={`min-h-dvh overflow-x-clip text-zinc-100 ${isGuest ? 'pb-10' : 'pb-28 lg:pb-12'}`}>
      <header className="glass sticky top-0 z-30 border-b border-white/5 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-4xl lg:max-w-7xl items-center justify-between gap-4 px-4 lg:px-6 py-3">
          <button
            type="button"
            onClick={() => goToTab('cards')}
            className="text-left focus-visible:outline-none"
          >
            <Logo />
          </button>

          {!isGuest && (
            <nav aria-label="Primary" className="hidden lg:flex items-center gap-1 rounded-2xl bg-ink-850/90 p-1 ring-1 ring-white/10">
              {TABS.map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => goToTab(id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold tracking-wide transition duration-200 ${
                      active
                        ? 'bg-gradient-to-b from-blood-500 to-blood-600 text-white shadow-md shadow-blood-600/35 ring-1 ring-white/15'
                        : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-100'
                    }`}
                  >
                    <Icon className="h-4 w-4" strokeWidth={active ? 2.4 : 2} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>
          )}

          <div className="flex items-center gap-2 lg:gap-2.5">
            {isGuest ? (
              <button
                onClick={signOut}
                className="rounded-full bg-gradient-to-b from-blood-500 to-blood-600 px-4 py-2 text-xs font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 transition hover:brightness-110 active:scale-95"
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
                  type="button"
                  onClick={toggleShop}
                  aria-label="Shop"
                  aria-current={activeTab === 'shop' ? 'page' : undefined}
                  title="Shop"
                  className={`grid h-9 w-9 place-items-center rounded-full transition active:scale-90 lg:flex lg:w-auto lg:items-center lg:gap-1.5 lg:px-3 ${
                    activeTab === 'shop'
                      ? 'bg-gradient-to-b from-blood-500 to-blood-600 text-white shadow-md shadow-blood-600/35 ring-1 ring-white/15'
                      : 'bg-ink-800 text-zinc-300 ring-1 ring-white/10 hover:bg-ink-700 hover:text-white'
                  }`}
                >
                  <Store className="h-[18px] w-[18px] lg:h-4 lg:w-4" strokeWidth={activeTab === 'shop' ? 2.4 : 2} />
                  <span className="hidden lg:inline text-xs font-bold">Shop</span>
                </button>
                <button
                  onClick={() => setShowRequests(true)}
                  aria-label={totalUnread ? `Notifications (${totalUnread} new)` : 'Notifications'}
                  className="relative grid h-9 w-9 place-items-center rounded-full bg-ink-800 text-zinc-300 ring-1 ring-white/10 transition hover:bg-ink-700 hover:text-white active:scale-90"
                >
                  <Bell className="h-[18px] w-[18px]" />
                  {totalUnread > 0 && (
                    <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-blood-500 px-1 text-[11px] font-black text-white ring-2 ring-ink-900 animate-fade-in">
                      {totalUnread > 9 ? '9+' : totalUnread}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setShowAccount(true)}
                  aria-label="Account"
                  className="rounded-full transition active:scale-90 lg:flex lg:items-center lg:gap-2 lg:bg-ink-800 lg:py-0.5 lg:pl-0.5 lg:pr-3 lg:ring-1 lg:ring-white/10 lg:hover:bg-ink-700"
                >
                  <Avatar profile={profile} />
                  {profile?.username && (
                    <span className="hidden lg:inline max-w-28 truncate text-xs font-bold text-zinc-200">
                      {profile.username}
                    </span>
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        {activeTab === 'cards' && (
          <SearchFilterBar
            query={query}
            onQuery={(v) => {
              setQuery(v);
              setVisibleCount(PAGE_SIZE);
            }}
            filter={effectiveFilter}
            onFilter={setFilter}
            open={filterOpen}
            onOpenChange={setFilterOpen}
            onPanelClose={() => window.scrollTo({ top: 0 })}
            placeholder="Search name, ID, or effect"
            suggestionIndex={suggestionIndex}
            savedFilters={savedFilters}
            extra={
              <button
                type="button"
                onClick={() => {
                  setFilterOpen(false);
                  setShowCardScanner(true);
                }}
                aria-label="Scan card"
                className="grid w-12 lg:w-auto lg:flex lg:items-center lg:gap-2 lg:px-4 shrink-0 place-items-center rounded-2xl bg-ink-800/90 text-zinc-300 ring-1 ring-white/10 transition duration-200 hover:bg-ink-800 hover:text-white active:scale-95"
              >
                <Camera className="h-5 w-5 lg:h-4 lg:w-4" />
                <span className="hidden lg:inline text-xs font-bold">Scan</span>
              </button>
            }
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

      <main
        style={dragX !== 0 ? { transform: `translate3d(${dragX}px, 0, 0)` } : undefined}
        className={`mx-auto max-w-4xl lg:max-w-7xl px-3 lg:px-6 pt-4 lg:pt-6 ${dragging ? '' : 'transition-transform duration-200 ease-smooth'}`}
      >
        {!isGuest && !showRequests && latestUnreadInvite ? (
          <div className="mb-4 flex items-start gap-3 rounded-2xl bg-gradient-to-r from-ink-850 via-ink-850 to-ink-800 p-3.5 ring-1 ring-blood-500/45 shadow-lg shadow-black/40 animate-fade-in">
            <button
              type="button"
              onClick={() => openFriendInvite(latestUnreadInvite)}
              className="flex min-w-0 flex-1 items-start gap-3 text-left"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-blood-500/20 text-blood-300">
                {latestUnreadInvite.kind === 'game' ? (
                  <Swords className="h-4 w-4" />
                ) : latestUnreadInvite.kind === 'deck' ? (
                  <Layers className="h-4 w-4" />
                ) : (
                  <Archive className="h-4 w-4" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm font-black text-white">{latestUnreadInvite.title}</span>
                  {friendInvites.unread > 1 && (
                    <span className="shrink-0 rounded-full bg-blood-500/20 px-1.5 py-0.5 text-[10px] font-black text-blood-300">
                      +{friendInvites.unread - 1} more
                    </span>
                  )}
                </span>
                <span className="mt-0.5 line-clamp-1 block text-xs text-zinc-300">
                  {latestUnreadInvite.subtitle || 'Tap to open'}
                </span>
              </span>
            </button>
            <button
              type="button"
              aria-label="Mark invite read"
              onClick={() => friendInvites.markRead(latestUnreadInvite.id).catch(() => {})}
              className="shrink-0 rounded-full p-1 text-zinc-400 hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : !isGuest && !showRequests && latestUnreadPriceAlert ? (
          <div
            className={`mb-4 flex items-start gap-3 rounded-2xl bg-gradient-to-r from-ink-850 via-ink-850 to-ink-800 p-3.5 ring-1 shadow-lg shadow-black/40 animate-fade-in ${
              latestUnreadPriceAlert.direction === 'up' ? 'ring-emerald-500/45' : 'ring-rose-500/45'
            }`}
          >
            <button
              type="button"
              onClick={() => setShowRequests(true)}
              className="flex min-w-0 flex-1 items-start gap-3 text-left"
            >
              <span
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${
                  latestUnreadPriceAlert.direction === 'up'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {latestUnreadPriceAlert.direction === 'up' ? (
                  <TrendingUp className="h-4 w-4" />
                ) : (
                  <TrendingDown className="h-4 w-4" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm font-black text-white">
                    Price Watch · {latestUnreadPriceAlert.name}
                  </span>
                  {priceWatch.unread > 1 && (
                    <span className="shrink-0 rounded-full bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-black text-sky-300">
                      +{priceWatch.unread - 1} more
                    </span>
                  )}
                </span>
                <span className="mt-0.5 line-clamp-1 block text-xs text-zinc-300 tabular-nums">
                  Low {latestUnreadPriceAlert.direction === 'up' ? 'up' : 'dropped'}{' '}
                  {formatPriceDelta(latestUnreadPriceAlert.diff)} ({formatPrice(latestUnreadPriceAlert.prevLow)} →{' '}
                  {formatPrice(latestUnreadPriceAlert.currentLow)})
                </span>
              </span>
            </button>
            <button
              type="button"
              aria-label="Mark price alerts read"
              onClick={() => priceWatch.markAllRead().catch(() => {})}
              className="shrink-0 rounded-full p-1 text-zinc-400 hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : !isGuest && latestUnreadNotif && !showRequests ? (
          <div className="mb-4 flex items-start gap-3 rounded-2xl bg-gradient-to-r from-ink-850 via-ink-850 to-ink-800 p-3.5 ring-1 ring-amber-400/40 shadow-lg shadow-black/40 animate-fade-in">
            <button
              type="button"
              onClick={() => setShowRequests(true)}
              className="flex min-w-0 flex-1 items-start gap-3 text-left"
            >
              <span
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${
                  latestUnreadNotif.kind === 'event'
                    ? 'bg-amber-400/20 text-amber-300'
                    : latestUnreadNotif.kind === 'feature'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-sky-500/20 text-sky-300'
                }`}
              >
                {latestUnreadNotif.kind === 'event' ? (
                  <Sparkles className="h-4 w-4" />
                ) : latestUnreadNotif.kind === 'feature' ? (
                  <Zap className="h-4 w-4" />
                ) : (
                  <Megaphone className="h-4 w-4" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm font-black text-white">{latestUnreadNotif.title}</span>
                  {notifications.unread > 1 && (
                    <span className="shrink-0 rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-black text-amber-300">
                      +{notifications.unread - 1} more
                    </span>
                  )}
                </span>
                <span className="mt-0.5 line-clamp-2 block text-xs text-zinc-300">{latestUnreadNotif.body}</span>
              </span>
            </button>
            <button
              type="button"
              aria-label="Mark notification read"
              onClick={() => notifications.markRead(latestUnreadNotif.id).catch(() => {})}
              className="shrink-0 rounded-full p-1 text-zinc-400 hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}
        <div
          key={activeTab}
          className={
            swipeDir === 'left'
              ? 'animate-slide-from-right'
              : swipeDir === 'right'
                ? 'animate-slide-from-left'
                : undefined
          }
        >
          {activeTab === 'cards' ? (
            <>
              {error && (
                <div className="mb-4 rounded-2xl bg-blood-500/10 p-4 text-sm text-blood-300 ring-1 ring-blood-500/30">
                  {error}
                </div>
              )}

              {loading ? (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-2.5 sm:gap-3 lg:gap-4">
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
                      className="mt-4 rounded-full bg-ink-800 px-4 py-2 text-sm font-bold text-blood-300 ring-1 ring-white/10 hover:bg-ink-700"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {activeCount > 0 && (
                    <div className="mb-2.5 lg:mb-3 flex items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                      <span className="text-blood-400">Filtered</span>
                      <button onClick={() => setFilter(EMPTY_FILTER)} className="font-bold text-zinc-400 hover:text-white active:text-white">
                        Clear filters
                      </button>
                    </div>
                  )}
                  <CardGrid
                    cards={displayedCards}
                    prices={prices}
                    banlist={banlist}
                    watchedMap={priceWatch.watchedMap}
                    onSelect={setInspectCard}
                  />
                  {hasMore && (
                    <div ref={sentinelRef} className="flex justify-center py-8">
                      <button
                        type="button"
                        onClick={loadMoreCards}
                        aria-label="Load more cards"
                        className="flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-zinc-400 hover:text-zinc-200"
                      >
                        <span className="h-5 w-5 animate-spin rounded-full border-2 border-blood-500/30 border-t-blood-500" />
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          ) : activeTab === 'inventory' ? (
            <InventoryScreen />
          ) : activeTab === 'play' ? (
            <PlayScreen decks={decksApi.decks} />
          ) : activeTab === 'decks' ? (
            <DecksScreen decksApi={decksApi} onOpen={setOpenDeckId} />
          ) : activeTab === 'shop' ? (
            <ShopScreen onBack={closeShop} />
          ) : (
            <BountiesScreen />
          )}
        </div>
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

      {showCardScanner && (
        <CardScanner
          mode="lookup"
          onInspect={setInspectCard}
          onAddToInventory={isGuest ? null : setAddCard}
          onClose={() => setShowCardScanner(false)}
        />
      )}

      {showAccount && (
        <AccountSheet
          onClose={() => setShowAccount(false)}
          onOpenSettings={() => {
            setShowAccount(false);
            setShowSettings(true);
          }}
          onOpenPriceWatch={() => {
            setShowAccount(false);
            setShowPriceWatch(true);
          }}
        />
      )}

      {showPriceWatch && !isGuest && (
        <PriceWatchSheet
          onInspectCard={setInspectCard}
          onClose={() => setShowPriceWatch(false)}
        />
      )}

      {showSettings && <SettingsScreen onClose={() => setShowSettings(false)} />}

      {showRequests && (
        <RequestsSheet
          requests={{ list: shareRequests.requests, markAllRead: shareRequests.markAllRead, dismiss: shareRequests.dismiss }}
          notifications={notifications}
          invites={friendInvites}
          priceWatch={priceWatch}
          friendRequests={friends.incoming}
          onOpenInvite={openFriendInvite}
          onInspectCard={setInspectCard}
          onOpenPriceWatch={() => setShowPriceWatch(true)}
          onClose={() => setShowRequests(false)}
        />
      )}

      {showQuickShare && !isGuest && <ShareSheet onClose={() => setShowQuickShare(false)} />}

      {pendingFriend && !isGuest && <AddFriendModal key={pendingFriend} code={pendingFriend} onClose={clearPendingFriend} />}

      {openDeck && !isGuest && (
        <DeckBuilder key={openDeck.id} deck={openDeck} decksApi={decksApi} onClose={() => setOpenDeckId(null)} />
      )}

      {openGameCode && !isGuest && <GameView key={openGameCode} code={openGameCode} onClose={closeGame} />}

      {pendingShare && !isGuest && <SharedInventoryView key={pendingShare} code={pendingShare} onClose={clearPendingShare} />}

      {pendingDeckShare && !isGuest && (
        <SharedDeckView
          key={pendingDeckShare}
          code={pendingDeckShare}
          decksApi={decksApi}
          onCopied={(newId) => {
            clearPendingDeckShare();
            goToTab('decks');
            setOpenDeckId(newId);
          }}
          onClose={clearPendingDeckShare}
        />
      )}

      {!isGuest && (
        <nav className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
          <div className="glass mx-auto grid max-w-md grid-cols-5 rounded-[22px] p-1.5 ring-1 ring-white/10 shadow-2xl shadow-black/60">
            {TABS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => goToTab(id)}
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
