import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  ClipboardPaste,
  FileText,
  ImagePlus,
  Layers,
  Loader2,
  Minus,
  Plus,
  Search,
  Sparkles,
  Store,
  Trash2,
  X
} from 'lucide-react';
import CardImage from '../components/CardImage';
import { ErrorNote, PrimaryButton } from '../components/auth/fields';
import { ItemThumb, QtyStepper } from '../components/inventory/parts';
import { useAuth } from '../auth/context';
import { useBackClose } from '../hooks/useBackClose';
import { useCardDb } from '../hooks/useCardDb';
import { buildCardIndex } from '../lib/inventory';
import { matchesSearch } from '../lib/cardFilter';
import { timeAgo } from '../lib/share';
import {
  CARDS_PER_SHEET,
  DEFAULT_SHOP_SETTINGS,
  ORDER_STATUS,
  availableSheetsFrom,
  compressProxyImage,
  formatMoney,
  parseProxyList,
  sheetsForCards,
  submitCatalogProxyOrder,
  submitProxyOrder,
  subscribeMyProxyOrders,
  subscribeShopProxies,
  subscribeShopSettings
} from '../lib/shop';

function makeItemId() {
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

// Structured as a dedicated multi-section storefront so future shop categories
// (e.g. sleeves, singles, playmats, merch) can plug straight into SHOP_SECTIONS.
export default function ShopScreen({ onBack }) {
  useBackClose(onBack);

  const { user, profile } = useAuth();
  const { cards } = useCardDb();
  const cardIndex = useMemo(() => buildCardIndex(cards), [cards]);

  const [section, setSection] = useState('proxies'); // 'proxies' | 'catalog' | 'orders'
  const [shop, setShop] = useState({ exists: false, ...DEFAULT_SHOP_SETTINGS });
  const [shopLoaded, setShopLoaded] = useState(false);
  const [shopProxies, setShopProxies] = useState([]);
  const [myOrders, setMyOrders] = useState([]);

  // Curated Shop Custom Proxies cart & lightbox state
  const [catalogCart, setCatalogCart] = useState([]); // [{ proxyId, qty }]
  const [catalogNote, setCatalogNote] = useState('');
  const [catalogSubmitting, setCatalogSubmitting] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [zoomProxy, setZoomProxy] = useState(null);

  // Proxy order builder state
  const [cart, setCart] = useState([]); // [{ itemId, kind: 'db'|'custom'|'list', cardId?, card?, dataUrl?, name, qty }]
  const [addMode, setAddMode] = useState('db'); // 'db' | 'custom' | 'list'
  const [searchText, setSearchText] = useState('');
  const deferredSearch = useDeferredValue(searchText.trim().toLowerCase());
  const [selectedDbCard, setSelectedDbCard] = useState(null);
  const [dbQty, setDbQty] = useState(1);

  const fileRef = useRef(null);
  const [customDraft, setCustomDraft] = useState(null); // { dataUrl, name, qty }
  const [customBusy, setCustomBusy] = useState(false);
  const [customError, setCustomError] = useState('');

  const [listText, setListText] = useState('');
  const [listNotice, setListNotice] = useState('');

  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [placedOrder, setPlacedOrder] = useState(null);

  useEffect(() => {
    return subscribeShopSettings((data) => {
      setShop(data);
      setShopLoaded(true);
    });
  }, []);

  useEffect(() => subscribeShopProxies(setShopProxies), []);

  useEffect(() => {
    if (!user?.uid) return undefined;
    return subscribeMyProxyOrders(user.uid, setMyOrders);
  }, [user?.uid]);

  const shopProxyMap = useMemo(() => new Map(shopProxies.map((p) => [p.id, p])), [shopProxies]);
  const openCatalogCount = useMemo(
    () => shopProxies.filter((p) => p.acceptingOrders && p.quantity > 0).length,
    [shopProxies]
  );

  const resolvedCatalogCart = useMemo(() => {
    return catalogCart
      .map((entry) => {
        const proxy = shopProxyMap.get(entry.proxyId);
        if (!proxy) return null;
        return {
          proxyId: proxy.id,
          proxy,
          name: proxy.name,
          unitPrice: proxy.price,
          qty: entry.qty,
          unavailable: !proxy.acceptingOrders || proxy.quantity <= 0,
          overStock: entry.qty > proxy.quantity
        };
      })
      .filter(Boolean);
  }, [catalogCart, shopProxyMap]);

  const catalogTotalCards = useMemo(() => resolvedCatalogCart.reduce((s, it) => s + it.qty, 0), [resolvedCatalogCart]);
  const catalogTotalPrice = useMemo(
    () => Number(resolvedCatalogCart.reduce((s, it) => s + it.unitPrice * it.qty, 0).toFixed(2)),
    [resolvedCatalogCart]
  );
  const catalogHasIssue = useMemo(
    () => resolvedCatalogCart.some((it) => it.unavailable || it.overStock),
    [resolvedCatalogCart]
  );
  const canPlaceCatalogOrder = Boolean(resolvedCatalogCart.length > 0 && !catalogHasIssue && !catalogSubmitting);

  const searchResults = useMemo(() => {
    if (deferredSearch.length < 2) return [];
    return cards.filter((c) => matchesSearch(c, deferredSearch)).slice(0, 48);
  }, [cards, deferredSearch]);

  const parsedList = useMemo(() => parseProxyList(listText, cardIndex), [listText, cardIndex]);
  const listSheets = sheetsForCards(parsedList.totalCards);
  const listPrice = Number((listSheets * shop.pricePerSheet).toFixed(2));

  const availableSheets = availableSheetsFrom(shop);
  const maxOrderableCards = availableSheets * CARDS_PER_SHEET;
  const totalCards = useMemo(() => cart.reduce((n, it) => n + it.qty, 0), [cart]);
  const sheetsNeeded = sheetsForCards(totalCards);
  const totalPrice = Number((sheetsNeeded * shop.pricePerSheet).toFixed(2));
  const emptySlotsOnSheet = totalCards > 0 ? (CARDS_PER_SHEET - (totalCards % CARDS_PER_SHEET)) % CARDS_PER_SHEET : 0;

  const ordersClosed = shopLoaded && Boolean(shop.ordersClosed);
  const outOfStock = shopLoaded && availableSheets <= 0;
  const ordersBlocked = ordersClosed || outOfStock;
  const overStock = shopLoaded && sheetsNeeded > availableSheets;
  const listOverStock = shopLoaded && sheetsForCards(totalCards + parsedList.totalCards) > availableSheets;
  const canPlaceOrder = Boolean(shopLoaded && cart.length > 0 && !ordersBlocked && !overStock && !submitting);
  const activeOrdersCount = useMemo(
    () => myOrders.filter((o) => o.status === 'pending' || o.status === 'printing' || o.status === 'ready').length,
    [myOrders]
  );

  const addDbCardToCart = (card, qty) => {
    const cleanQty = Math.max(1, Math.min(99, qty));
    setCart((prev) => {
      const existing = prev.find((it) => it.kind === 'db' && it.cardId === card.id);
      if (existing) {
        return prev.map((it) =>
          it.itemId === existing.itemId ? { ...it, qty: Math.min(99, it.qty + cleanQty) } : it
        );
      }
      return [
        ...prev,
        {
          itemId: makeItemId(),
          kind: 'db',
          cardId: card.id,
          card,
          name: card.name,
          qty: cleanQty
        }
      ];
    });
    setSelectedDbCard(null);
    setDbQty(1);
    setSearchText('');
    setSubmitError('');
  };

  const onPickCustomFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCustomBusy(true);
    setCustomError('');
    try {
      const dataUrl = await compressProxyImage(file);
      const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 60) || 'Custom proxy';
      setCustomDraft({ dataUrl, name: baseName, qty: 1 });
      setAddMode('custom');
    } catch (err) {
      setCustomError(err?.message || 'Couldn’t process that image.');
    } finally {
      setCustomBusy(false);
    }
  };

  const addCustomDraftToCart = () => {
    if (!customDraft?.dataUrl) return;
    const cleanName = customDraft.name.trim().slice(0, 80) || 'Custom proxy';
    const cleanQty = Math.max(1, Math.min(99, customDraft.qty));
    setCart((prev) => [
      ...prev,
      {
        itemId: makeItemId(),
        kind: 'custom',
        dataUrl: customDraft.dataUrl,
        name: cleanName,
        qty: cleanQty
      }
    ]);
    setCustomDraft(null);
    setSubmitError('');
  };

  const addParsedListToCart = () => {
    if (!parsedList.entries.length) return;
    setCart((prev) => {
      const next = [...prev];
      for (const entry of parsedList.entries) {
        const idx = next.findIndex((it) =>
          entry.cardId
            ? it.kind !== 'custom' && it.cardId === entry.cardId
            : it.kind === 'list' && !it.cardId && it.name.toLowerCase() === entry.name.toLowerCase()
        );
        if (idx >= 0) {
          next[idx] = { ...next[idx], qty: Math.min(99, next[idx].qty + entry.qty) };
        } else {
          next.push({
            itemId: makeItemId(),
            kind: 'list',
            cardId: entry.cardId,
            card: entry.card,
            name: entry.name,
            qty: entry.qty
          });
        }
      }
      return next;
    });
    setListNotice(
      `Added ${parsedList.totalCards} ${parsedList.totalCards === 1 ? 'card' : 'cards'} (${listSheets} ${listSheets === 1 ? 'sheet' : 'sheets'}) to your order.`
    );
    setListText('');
    setSubmitError('');
  };

  const pasteListFromClipboard = async () => {
    try {
      const clip = await navigator.clipboard?.readText?.();
      if (clip) {
        setListText((prev) => (prev.trim() ? `${prev.trim()}\n${clip}` : clip));
        setListNotice('');
      }
    } catch {
      // Clipboard permission denied — user can paste directly into the textarea.
    }
  };

  const updateCartQty = (itemId, delta) => {
    setCart((prev) =>
      prev
        .map((it) => (it.itemId === itemId ? { ...it, qty: Math.min(99, it.qty + delta) } : it))
        .filter((it) => it.qty > 0)
    );
  };

  const removeCartItem = (itemId) => {
    setCart((prev) => prev.filter((it) => it.itemId !== itemId));
  };

  const placeOrder = async () => {
    if (!canPlaceOrder) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const result = await submitProxyOrder({
        uid: user.uid,
        username: profile?.username || 'Player',
        items: cart,
        note
      });
      setPlacedOrder(result);
      setCart([]);
      setNote('');
    } catch (err) {
      setSubmitError(err?.message || 'Couldn’t submit your proxy order. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const updateCatalogQty = (proxyId, delta) => {
    const proxy = shopProxyMap.get(proxyId);
    const maxQty = proxy ? Math.max(0, proxy.quantity) : 0;
    setCatalogError('');
    setCatalogCart((prev) => {
      const existing = prev.find((it) => it.proxyId === proxyId);
      if (!existing) {
        if (delta <= 0 || maxQty <= 0 || !proxy?.acceptingOrders) return prev;
        return [...prev, { proxyId, qty: Math.min(maxQty, delta) }];
      }
      const nextQty = Math.min(maxQty, existing.qty + delta);
      if (nextQty <= 0) return prev.filter((it) => it.proxyId !== proxyId);
      return prev.map((it) => (it.proxyId === proxyId ? { ...it, qty: nextQty } : it));
    });
  };

  const removeCatalogItem = (proxyId) => {
    setCatalogCart((prev) => prev.filter((it) => it.proxyId !== proxyId));
  };

  const placeCatalogOrder = async () => {
    if (!canPlaceCatalogOrder) return;
    setCatalogSubmitting(true);
    setCatalogError('');
    try {
      const result = await submitCatalogProxyOrder({
        uid: user.uid,
        username: profile?.username || 'Player',
        items: resolvedCatalogCart.map((it) => ({ proxyId: it.proxyId, name: it.name, qty: it.qty })),
        note: catalogNote
      });
      setPlacedOrder(result);
      setCatalogCart([]);
      setCatalogNote('');
    } catch (err) {
      setCatalogError(err?.message || 'Couldn’t place your order. Please try again.');
    } finally {
      setCatalogSubmitting(false);
    }
  };

  const SHOP_SECTIONS = [
    { id: 'catalog', label: 'Shop Proxies', icon: Sparkles, badge: openCatalogCount },
    { id: 'proxies', label: 'Custom Sheets', icon: Layers },
    { id: 'orders', label: 'My Orders', icon: ClipboardList, badge: activeOrdersCount }
  ];

  return (
    <div className="space-y-5 pt-1 animate-fade-in">
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickCustomFile} />

      {/* Storefront Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-ink-850 p-5 lg:p-6 ring-1 ring-white/10">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_90%_at_90%_0%,color-mix(in_srgb,var(--color-blood-500)_22%,transparent),transparent_65%)]" />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-ink-800 text-zinc-300 ring-1 ring-white/10 transition hover:bg-ink-700 hover:text-white active:scale-95"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-blood-500 to-blood-700 text-white shadow-lg shadow-blood-600/35">
                <Store className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-xl lg:text-2xl font-black tracking-tight text-white">War TCG Shop</h2>
                <p className="text-xs text-zinc-400">
                  Custom proxies · {formatMoney(shop.pricePerSheet)}/sheet (9 cards) · No payment upfront
                </p>
              </div>
            </div>
          </div>

          {!shopLoaded ? (
            <div className="skeleton h-8 w-32 rounded-full" />
          ) : ordersClosed ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1.5 text-xs font-black text-amber-200 ring-1 ring-amber-400/40">
              <AlertTriangle className="h-3.5 w-3.5" /> Sheet orders paused
            </span>
          ) : outOfStock ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blood-500/15 px-3 py-1.5 text-xs font-black text-blood-300 ring-1 ring-blood-500/40">
              <AlertTriangle className="h-3.5 w-3.5" /> Sheets out of stock
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3.5 py-1.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/35">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              In stock · {availableSheets} {availableSheets === 1 ? 'sheet' : 'sheets'} (up to {maxOrderableCards} cards)
            </span>
          )}
        </div>
      </section>

      {/* Shop Section Switcher (extensible for future shop categories) */}
      <nav aria-label="Shop sections" className="flex gap-1.5 overflow-x-auto no-scrollbar rounded-2xl bg-ink-850 p-1.5 ring-1 ring-white/10">
        {SHOP_SECTIONS.map(({ id, label, icon: Icon, badge }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSection(id);
                setPlacedOrder(null);
              }}
              className={`flex flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black transition ${
                active
                  ? 'bg-gradient-to-b from-blood-500 to-blood-600 text-white shadow-md shadow-blood-600/35 ring-1 ring-white/15'
                  : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-100'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
              {badge > 0 && (
                <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-black leading-none text-ink-950">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* ---- ORDER PLACED CONFIRMATION ---- */}
      {placedOrder ? (
        <section className="mx-auto max-w-lg space-y-4 rounded-3xl bg-ink-850 p-7 text-center ring-1 ring-emerald-500/30 animate-rise">
          <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-400" />
          <div>
            <h3 className="text-xl font-black text-white">Proxy order sent!</h3>
            <p className="mt-1.5 text-sm text-zinc-300">
              {placedOrder.orderType === 'catalog' ? (
                <>
                  {placedOrder.totalCards} custom {placedOrder.totalCards === 1 ? 'proxy' : 'proxies'} ·{' '}
                  <span className="font-black text-emerald-300">{formatMoney(placedOrder.totalPrice)}</span> due on pickup
                </>
              ) : (
                <>
                  {placedOrder.totalCards} {placedOrder.totalCards === 1 ? 'card' : 'cards'} · {placedOrder.sheets}{' '}
                  {placedOrder.sheets === 1 ? 'sheet' : 'sheets'} ·{' '}
                  <span className="font-black text-emerald-300">{formatMoney(placedOrder.totalPrice)}</span> due on pickup
                </>
              )}
            </p>
            <p className="mt-2 text-xs text-zinc-500">
              Your order is now in the shop queue. Check My Orders or your Notifications bell for status updates.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                setPlacedOrder(null);
                setSection('orders');
              }}
              className="rounded-2xl bg-ink-800 py-3 text-xs font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700 active:scale-95"
            >
              View my orders
            </button>
            <button
              type="button"
              onClick={() => setPlacedOrder(null)}
              className="rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-3 text-xs font-black text-white ring-1 ring-white/15 active:scale-95"
            >
              Start another order
            </button>
          </div>
        </section>
      ) : section === 'catalog' ? (
        /* ---- SHOP CUSTOM PROXIES GALLERY ---- */
        <div className="space-y-5 lg:grid lg:grid-cols-[1fr_360px] lg:items-start lg:gap-6 lg:space-y-0">
          <section className="space-y-3 rounded-3xl bg-ink-850 p-4 lg:p-5 ring-1 ring-white/10">
            <div>
              <h3 className="flex items-center gap-2 text-base font-black text-white">
                <Sparkles className="h-4 w-4 text-violet-300" /> Shop Custom Proxies
              </h3>
              <p className="text-xs text-zinc-400">
                Limited-run custom card arts added by the shop. Tap any card to view full art.
              </p>
            </div>

            {shopProxies.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 bg-ink-900/50 px-4 py-12 text-center">
                <Sparkles className="mx-auto h-8 w-8 text-zinc-600" />
                <p className="mt-2 text-sm font-bold text-zinc-300">No custom shop proxies available yet</p>
                <p className="mt-1 text-xs text-zinc-500">
                  Check back soon, or switch to Custom Sheets to print cards from the database or upload your own art.
                </p>
              </div>
            ) : (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {shopProxies.map((p) => {
                  const paused = !p.acceptingOrders;
                  const soldOut = p.quantity <= 0;
                  const orderable = !paused && !soldOut;
                  const inCartQty = catalogCart.find((c) => c.proxyId === p.id)?.qty ?? 0;
                  return (
                    <li
                      key={p.id}
                      className={`flex flex-col overflow-hidden rounded-2xl bg-ink-900/90 ring-1 transition ${
                        inCartQty > 0
                          ? 'ring-violet-400/55'
                          : paused || soldOut
                            ? 'ring-white/5 opacity-75'
                            : 'ring-white/10 hover:ring-white/20'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setZoomProxy(p)}
                        className="relative aspect-[63/88] w-full overflow-hidden bg-black text-left"
                      >
                        <img src={p.imageDataUrl} alt={p.name} className="h-full w-full object-cover" />
                        <span className="absolute right-2 top-2 rounded-lg bg-ink-950/85 px-2 py-0.5 text-xs font-black text-emerald-300 ring-1 ring-white/15 backdrop-blur-sm tabular-nums">
                          {formatMoney(p.price)}
                        </span>
                        <span
                          className={`absolute bottom-2 left-2 rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ring-1 backdrop-blur-sm ${
                            paused
                              ? 'bg-ink-950/85 text-amber-200 ring-amber-400/45'
                              : soldOut
                                ? 'bg-ink-950/85 text-blood-300 ring-blood-500/45'
                                : 'bg-ink-950/85 text-emerald-300 ring-emerald-500/45'
                          }`}
                        >
                          {paused ? 'Paused' : soldOut ? 'Sold out' : `${p.quantity} left`}
                        </span>
                      </button>

                      <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-black text-white">{p.name}</p>
                          {p.cardId && <p className="truncate font-mono text-[10px] font-bold text-blood-400">{p.cardId}</p>}
                          {p.note && <p className="mt-0.5 line-clamp-2 text-[11px] text-zinc-400">{p.note}</p>}
                        </div>

                        {!orderable ? (
                          <div className="rounded-xl bg-ink-850 py-2 text-center text-[11px] font-bold text-zinc-500 ring-1 ring-white/5">
                            {paused ? 'Not taking orders' : 'Sold out'}
                          </div>
                        ) : inCartQty > 0 ? (
                          <div className="flex items-center justify-between gap-1 rounded-xl bg-ink-850 p-1 ring-1 ring-violet-400/35">
                            <button
                              type="button"
                              onClick={() => updateCatalogQty(p.id, -1)}
                              aria-label={`Remove one ${p.name}`}
                              className="grid h-7 w-7 place-items-center rounded-lg bg-ink-800 text-zinc-200 ring-1 ring-white/10 active:scale-95"
                            >
                              {inCartQty === 1 ? <Trash2 className="h-3.5 w-3.5 text-blood-300" /> : <Minus className="h-3.5 w-3.5" />}
                            </button>
                            <span className="text-xs font-black tabular-nums text-white">{inCartQty}</span>
                            <button
                              type="button"
                              disabled={inCartQty >= p.quantity}
                              onClick={() => updateCatalogQty(p.id, 1)}
                              aria-label={`Add one ${p.name}`}
                              className="grid h-7 w-7 place-items-center rounded-lg bg-ink-800 text-white ring-1 ring-white/10 active:scale-95 disabled:opacity-35"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => updateCatalogQty(p.id, 1)}
                            className="inline-flex w-full items-center justify-center gap-1 rounded-xl bg-gradient-to-b from-blood-500 to-blood-600 py-2 text-xs font-black text-white ring-1 ring-white/15 transition active:scale-95"
                          >
                            <Plus className="h-3.5 w-3.5" /> Add to order
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Right Column: Curated Shop Proxy Checkout */}
          <aside className="space-y-3 rounded-3xl bg-ink-850 p-4 lg:sticky lg:top-24 lg:p-5 ring-1 ring-white/10">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white">
                Shop Proxy Order{' '}
                {catalogTotalCards > 0 && <span className="text-sm font-bold text-zinc-400">({catalogTotalCards})</span>}
              </h3>
              {resolvedCatalogCart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCatalogCart([])}
                  className="text-xs font-bold text-zinc-500 hover:text-blood-300"
                >
                  Clear
                </button>
              )}
            </div>

            {resolvedCatalogCart.length === 0 ? (
              <div className="rounded-2xl bg-ink-900/60 px-4 py-8 text-center ring-1 ring-white/5">
                <Sparkles className="mx-auto h-8 w-8 text-zinc-600" />
                <p className="mt-2 text-sm font-bold text-zinc-300">No shop proxies selected</p>
                <p className="mt-1 text-xs text-zinc-500">
                  Add any available custom art card on the left to reserve it for pickup.
                </p>
              </div>
            ) : (
              <>
                <ul className="max-h-72 space-y-2 overflow-y-auto overscroll-contain pr-0.5">
                  {resolvedCatalogCart.map((it) => (
                    <li
                      key={it.proxyId}
                      className={`flex items-center gap-2.5 rounded-2xl bg-ink-900/90 p-2 ring-1 ${
                        it.unavailable || it.overStock ? 'ring-amber-400/45' : 'ring-white/10'
                      }`}
                    >
                      <img
                        src={it.proxy.imageDataUrl}
                        alt={it.name}
                        className="aspect-[63/88] w-10 shrink-0 rounded-lg bg-black object-cover ring-1 ring-white/15"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-white">{it.name}</p>
                        <p className="mt-0.5 text-[11px] font-bold text-emerald-300 tabular-nums">
                          {formatMoney(it.unitPrice)} each
                          {it.unavailable ? (
                            <span className="ml-1.5 text-amber-300">· Unavailable</span>
                          ) : it.overStock ? (
                            <span className="ml-1.5 text-amber-300">· Only {it.proxy.quantity} left</span>
                          ) : null}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => updateCatalogQty(it.proxyId, -1)}
                          aria-label="Decrease copies"
                          className="grid h-7 w-7 place-items-center rounded-lg bg-ink-800 text-zinc-300 ring-1 ring-white/10 active:scale-95"
                        >
                          {it.qty === 1 ? <Trash2 className="h-3.5 w-3.5 text-blood-300" /> : <Minus className="h-3.5 w-3.5" />}
                        </button>
                        <span className="w-5 text-center text-xs font-black tabular-nums">{it.qty}</span>
                        <button
                          type="button"
                          disabled={it.qty >= it.proxy.quantity || it.unavailable}
                          onClick={() => updateCatalogQty(it.proxyId, 1)}
                          aria-label="Increase copies"
                          className="grid h-7 w-7 place-items-center rounded-lg bg-ink-800 text-white ring-1 ring-white/10 active:scale-95 disabled:opacity-35"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeCatalogItem(it.proxyId)}
                          aria-label={`Remove ${it.name}`}
                          className="grid h-7 w-7 place-items-center rounded-lg text-zinc-500 hover:bg-white/5 hover:text-blood-300"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="space-y-1.5 rounded-2xl bg-ink-900/90 p-3.5 ring-1 ring-white/10">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>
                      {catalogTotalCards} custom {catalogTotalCards === 1 ? 'proxy' : 'proxies'}
                    </span>
                    <span className="text-lg font-black text-white tabular-nums">{formatMoney(catalogTotalPrice)}</span>
                  </div>
                  <p className="text-[11px] text-zinc-500">Pay on pickup · no payment required upfront.</p>
                </div>

                {catalogHasIssue && (
                  <div className="flex items-start gap-2 rounded-2xl bg-amber-400/15 p-3 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/40">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                    <span>One or more items changed stock or paused. Adjust quantities above to place your order.</span>
                  </div>
                )}

                <input
                  type="text"
                  maxLength={300}
                  value={catalogNote}
                  onChange={(e) => setCatalogNote(e.target.value)}
                  placeholder="Optional note (pickup day, requests…)"
                  className="w-full rounded-2xl bg-ink-800/90 px-3.5 py-2.5 text-sm ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
                />

                <ErrorNote>{catalogError}</ErrorNote>

                <PrimaryButton
                  type="button"
                  loading={catalogSubmitting}
                  disabled={!canPlaceCatalogOrder}
                  onClick={placeCatalogOrder}
                >
                  Place order · {formatMoney(catalogTotalPrice)}
                </PrimaryButton>
              </>
            )}
          </aside>
        </div>
      ) : section === 'proxies' ? (
        /* ---- CUSTOM SHEETS SECTION ---- */
        <div className="space-y-5 lg:grid lg:grid-cols-[1fr_380px] lg:items-start lg:gap-6 lg:space-y-0">
            {/* Left Column: Add Cards Workspace */}
            <div className="space-y-4">
              {ordersClosed ? (
                <div className="flex items-start gap-3 rounded-3xl bg-amber-400/15 p-4 ring-1 ring-amber-400/40">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
                  <div>
                    <p className="text-sm font-black text-amber-100">Not taking proxy orders at this time</p>
                    <p className="mt-0.5 text-xs text-amber-200/90">
                      Proxy requests are temporarily paused right now. Please check back later — you can still view your
                      existing orders under My Orders.
                    </p>
                  </div>
                </div>
              ) : outOfStock ? (
                <div className="flex items-start gap-3 rounded-3xl bg-blood-500/15 p-4 ring-1 ring-blood-500/40">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-blood-400" />
                  <div>
                    <p className="text-sm font-black text-blood-200">Currently out of stock</p>
                    <p className="mt-0.5 text-xs text-blood-300/90">
                      The shop doesn’t have enough paper or pouches right now to accept new proxy orders. Check back soon!
                    </p>
                  </div>
                </div>
              ) : null}

              {/* Source Mode Switcher */}
              <div className="rounded-3xl bg-ink-850 p-4 lg:p-5 ring-1 ring-white/10 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-black text-white">Add proxies to your order</h3>
                    <p className="text-xs text-zinc-400">Pick from the database, upload custom art, or paste a decklist.</p>
                  </div>
                  <div className="grid w-full grid-cols-3 gap-1 rounded-2xl bg-ink-900 p-1 ring-1 ring-white/10 sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setAddMode('db')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black transition ${
                        addMode === 'db' ? 'bg-white text-ink-900' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Search className="h-3.5 w-3.5" /> Database
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddMode('custom')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black transition ${
                        addMode === 'custom' ? 'bg-white text-ink-900' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <ImagePlus className="h-3.5 w-3.5" /> Custom Art
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddMode('list');
                        setListNotice('');
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black transition ${
                        addMode === 'list' ? 'bg-white text-ink-900' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <ClipboardPaste className="h-3.5 w-3.5" /> Paste List
                    </button>
                  </div>
                </div>

                {addMode === 'db' ? (
                  selectedDbCard ? (
                    <div className="space-y-4 rounded-2xl bg-ink-900/90 p-4 ring-1 ring-white/10 animate-fade-in">
                      <div className="flex items-center gap-4">
                        <ItemThumb card={selectedDbCard} className="aspect-[63/88] w-20 shrink-0 shadow-xl" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-blood-400">{selectedDbCard.baseId}</p>
                          <h4 className="truncate text-lg font-black text-white">{selectedDbCard.name}</h4>
                          <p className="text-xs text-zinc-500">{selectedDbCard.rarity}</p>
                          <button
                            type="button"
                            onClick={() => setSelectedDbCard(null)}
                            className="mt-1.5 text-xs font-bold text-zinc-400 hover:text-white"
                          >
                            ← Pick a different card
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">Quantity</span>
                        <div className="flex items-center gap-2">
                          {[1, 2, 4].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setDbQty(n)}
                              className={`rounded-xl px-2.5 py-1.5 text-xs font-black ring-1 ${
                                dbQty === n ? 'bg-white text-ink-900 ring-white' : 'bg-ink-800 text-zinc-300 ring-white/10'
                              }`}
                            >
                              ×{n}
                            </button>
                          ))}
                          <QtyStepper size="sm" value={dbQty} max={99} onChange={setDbQty} />
                        </div>
                      </div>
                      <PrimaryButton type="button" disabled={ordersBlocked} onClick={() => addDbCardToCart(selectedDbCard, dbQty)}>
                        Add {dbQty} to proxy order
                      </PrimaryButton>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                        <input
                          type="search"
                          disabled={ordersBlocked}
                          value={searchText}
                          onChange={(e) => setSearchText(e.target.value)}
                          placeholder="Search card name or ID (e.g. OP09-093, Luffy, Shanks)"
                          className="w-full rounded-2xl bg-ink-800/90 py-3 pl-11 pr-10 text-sm ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70 disabled:opacity-40"
                        />
                        {searchText && (
                          <button
                            type="button"
                            onClick={() => setSearchText('')}
                            aria-label="Clear search"
                            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-ink-600 p-1 text-zinc-300 hover:bg-ink-500"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      {deferredSearch.length < 2 ? (
                        <div className="rounded-2xl border border-dashed border-white/10 bg-ink-900/50 px-4 py-8 text-center">
                          <Search className="mx-auto h-7 w-7 text-zinc-600" />
                          <p className="mt-2 text-sm font-bold text-zinc-300">Search the One Piece card database</p>
                          <p className="mt-0.5 text-xs text-zinc-500">
                            Type at least 2 characters to pick standard or alternate-art printings.
                          </p>
                        </div>
                      ) : searchResults.length === 0 ? (
                        <p className="py-8 text-center text-sm text-zinc-500">No cards match “{searchText}”.</p>
                      ) : (
                        <ul className="grid max-h-[420px] grid-cols-1 gap-1.5 overflow-y-auto overscroll-contain sm:grid-cols-2">
                          {searchResults.map((c) => (
                            <li key={c.uid}>
                              <button
                                type="button"
                                disabled={ordersBlocked}
                                onClick={() => {
                                  setSelectedDbCard(c);
                                  setDbQty(1);
                                }}
                                className="flex w-full items-center gap-3 rounded-2xl bg-ink-900/90 p-2 text-left ring-1 ring-white/5 transition hover:bg-ink-800 hover:ring-white/15 active:scale-[0.98] disabled:opacity-40"
                              >
                                <ItemThumb card={c} className="aspect-[63/88] w-11 shrink-0" />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-xs font-bold text-white">{c.name}</span>
                                  <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-500">
                                    <span className="font-bold text-blood-400">{c.baseId}</span>
                                    {c.rarity}
                                    {c.isAlt && (
                                      <span className="inline-flex items-center gap-0.5 text-amber-300">
                                        <Sparkles className="h-2.5 w-2.5" /> Alt
                                      </span>
                                    )}
                                  </span>
                                </span>
                                <span className="shrink-0 rounded-xl bg-ink-800 p-1.5 text-zinc-300 ring-1 ring-white/10">
                                  <Plus className="h-3.5 w-3.5" />
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )
                ) : addMode === 'custom' ? (
                  customDraft ? (
                    <div className="space-y-4 rounded-2xl bg-ink-900/90 p-4 ring-1 ring-sky-400/30 animate-fade-in">
                      <div className="flex items-start gap-4">
                        <img
                          src={customDraft.dataUrl}
                          alt={customDraft.name}
                          className="aspect-[63/88] w-24 shrink-0 rounded-xl bg-black object-cover ring-1 ring-white/15 shadow-lg"
                        />
                        <div className="min-w-0 flex-1 space-y-2.5">
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                            Card name / label
                            <input
                              type="text"
                              maxLength={80}
                              value={customDraft.name}
                              onChange={(e) => setCustomDraft((d) => ({ ...d, name: e.target.value }))}
                              placeholder="e.g. Custom Alt Art Luffy"
                              className="mt-1 w-full rounded-xl bg-ink-800 px-3 py-2.5 text-sm font-semibold text-white ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-sky-400/70"
                            />
                          </label>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => fileRef.current?.click()}
                              className="text-xs font-bold text-sky-300 hover:underline"
                            >
                              Pick different image
                            </button>
                            <button
                              type="button"
                              onClick={() => setCustomDraft(null)}
                              className="text-xs font-bold text-zinc-500 hover:text-zinc-300"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">Quantity</span>
                        <div className="flex items-center gap-2">
                          {[1, 2, 4].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setCustomDraft((d) => ({ ...d, qty: n }))}
                              className={`rounded-xl px-2.5 py-1.5 text-xs font-black ring-1 ${
                                customDraft.qty === n ? 'bg-white text-ink-900 ring-white' : 'bg-ink-800 text-zinc-300 ring-white/10'
                              }`}
                            >
                              ×{n}
                            </button>
                          ))}
                          <QtyStepper
                            size="sm"
                            value={customDraft.qty}
                            max={99}
                            onChange={(v) => setCustomDraft((d) => ({ ...d, qty: v }))}
                          />
                        </div>
                      </div>

                      <PrimaryButton type="button" disabled={ordersBlocked} onClick={addCustomDraftToCart}>
                        Add {customDraft.qty} to proxy order
                      </PrimaryButton>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <button
                        type="button"
                        disabled={ordersBlocked || customBusy}
                        onClick={() => {
                          setCustomError('');
                          fileRef.current?.click();
                        }}
                        className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-white/15 bg-ink-900/60 px-4 py-10 text-center transition hover:border-sky-400/50 hover:bg-ink-900 active:scale-[0.99] disabled:opacity-40"
                      >
                        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/35">
                          {customBusy ? <Loader2 className="h-6 w-6 animate-spin" /> : <ImagePlus className="h-6 w-6" />}
                        </span>
                        <span className="text-sm font-black text-white">
                          {customBusy ? 'Preparing image…' : 'Upload custom proxy image'}
                        </span>
                        <span className="text-xs text-zinc-500">PNG, JPG, or WEBP · You can add multiple images to one order</span>
                      </button>
                      {customError && <ErrorNote>{customError}</ErrorNote>}
                    </div>
                  )
                ) : (
                  <div className="space-y-3 animate-fade-in">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="proxy-list-input" className="text-xs font-bold text-zinc-300">
                        Paste a decklist or card list <span className="font-normal text-zinc-500">(e.g. 4xOP01-001)</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={ordersBlocked}
                          onClick={pasteListFromClipboard}
                          className="inline-flex items-center gap-1 rounded-xl bg-ink-800 px-2.5 py-1 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700 active:scale-95 disabled:opacity-40"
                        >
                          <ClipboardPaste className="h-3 w-3" /> Paste
                        </button>
                        {listText && (
                          <button
                            type="button"
                            onClick={() => {
                              setListText('');
                              setListNotice('');
                            }}
                            className="rounded-xl px-2 py-1 text-[11px] font-bold text-zinc-500 hover:text-zinc-200"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>

                    <textarea
                      id="proxy-list-input"
                      rows={7}
                      disabled={ordersBlocked}
                      value={listText}
                      onChange={(e) => {
                        setListText(e.target.value);
                        setListNotice('');
                      }}
                      placeholder={'1xOP01-001\n4xOP01-016\n4xOP01-025\n4xST01-012'}
                      className="w-full rounded-2xl bg-ink-900/90 p-3.5 font-mono text-xs leading-relaxed text-white ring-1 ring-white/10 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-blood-500/70 disabled:opacity-40"
                    />

                    {listNotice && (
                      <div className="flex items-center gap-2 rounded-2xl bg-emerald-500/15 px-3.5 py-2.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/35">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>{listNotice}</span>
                      </div>
                    )}

                    {parsedList.totalCards > 0 ? (
                      <div className="space-y-3 rounded-2xl bg-ink-900/90 p-3.5 ring-1 ring-white/10">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-black text-white tabular-nums">
                              {parsedList.totalCards} {parsedList.totalCards === 1 ? 'card' : 'cards'} detected
                            </p>
                            <p className="text-[11px] text-zinc-400">
                              {parsedList.entries.length} {parsedList.entries.length === 1 ? 'line' : 'lines'} · {listSheets}{' '}
                              {listSheets === 1 ? 'sheet' : 'sheets'} ({CARDS_PER_SHEET} cards/sheet)
                            </p>
                          </div>
                          <span className="rounded-xl bg-emerald-500/15 px-3 py-1 text-base font-black text-emerald-300 ring-1 ring-emerald-500/30 tabular-nums">
                            {formatMoney(listPrice)}
                          </span>
                        </div>

                        <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto overscroll-contain border-t border-white/5 pt-2.5">
                          {parsedList.entries.map((entry) => (
                            <span
                              key={entry.cardId || entry.name}
                              className="inline-flex items-center gap-1 rounded-lg bg-ink-800 px-2 py-1 text-[11px] ring-1 ring-white/10"
                            >
                              <span className="font-black text-blood-400 tabular-nums">{entry.qty}×</span>
                              <span className="font-mono font-bold text-white">
                                {entry.cardId ? entry.cardId.split('_')[0] : entry.name}
                              </span>
                              {entry.cardId && entry.name !== entry.cardId && (
                                <span className="max-w-28 truncate text-zinc-400">{entry.name}</span>
                              )}
                            </span>
                          ))}
                        </div>

                        {parsedList.ignoredLines.length > 0 && (
                          <p className="text-[11px] text-amber-300/90">
                            Skipped {parsedList.ignoredLines.length}{' '}
                            {parsedList.ignoredLines.length === 1 ? 'unrecognized line' : 'unrecognized lines'} (e.g. “
                            {parsedList.ignoredLines[0].slice(0, 32)}”). Use formats like <code className="font-mono">4xOP01-001</code>.
                          </p>
                        )}

                        {listOverStock && !ordersBlocked && (
                          <div className="flex items-start gap-2 rounded-xl bg-amber-400/15 p-2.5 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/40">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                            <span>
                              This list brings your order to {sheetsForCards(totalCards + parsedList.totalCards)} sheets, which exceeds the{' '}
                              {availableSheets} {availableSheets === 1 ? 'sheet' : 'sheets'} currently in stock.
                            </span>
                          </div>
                        )}

                        <PrimaryButton type="button" disabled={ordersBlocked} onClick={addParsedListToCart}>
                          Add {parsedList.totalCards} {parsedList.totalCards === 1 ? 'card' : 'cards'} to proxy order ·{' '}
                          {formatMoney(listPrice)}
                        </PrimaryButton>
                      </div>
                    ) : listText.trim() ? (
                      <p className="rounded-2xl bg-amber-400/10 px-3.5 py-2.5 text-xs text-amber-200 ring-1 ring-amber-400/30">
                        No card quantities found yet. Format lines like <code className="font-mono font-bold">4xOP01-001</code> or{' '}
                        <code className="font-mono font-bold">1xOP09-093</code>.
                      </p>
                    ) : (
                      <p className="text-[11px] text-zinc-500">
                        Paste a decklist from OPTCGSim, War TCG Decks, or any deck site.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column (Sticky on Desktop): Proxy Order Summary & Checkout */}
            <aside className="space-y-3 rounded-3xl bg-ink-850 p-4 lg:sticky lg:top-24 lg:p-5 ring-1 ring-white/10">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-black text-white">
                  Your Proxy Order{' '}
                  {totalCards > 0 && <span className="text-sm font-bold text-zinc-400">({totalCards})</span>}
                </h3>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="text-xs font-bold text-zinc-500 hover:text-blood-300"
                  >
                    Clear
                  </button>
                )}
              </div>

              {cart.length === 0 ? (
                <div className="rounded-2xl bg-ink-900/60 px-4 py-8 text-center ring-1 ring-white/5">
                  <Layers className="mx-auto h-8 w-8 text-zinc-600" />
                  <p className="mt-2 text-sm font-bold text-zinc-300">No cards added yet</p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Every {CARDS_PER_SHEET} cards fills 1 sheet ({formatMoney(shop.pricePerSheet)}). Search the database, upload custom art, or paste a decklist to begin.
                  </p>
                </div>
              ) : (
                <>
                  <ul className="max-h-72 space-y-2 overflow-y-auto overscroll-contain pr-0.5">
                    {cart.map((it) => (
                      <li
                        key={it.itemId}
                        className="flex items-center gap-2.5 rounded-2xl bg-ink-900/90 p-2 ring-1 ring-white/10"
                      >
                        {it.kind === 'custom' ? (
                          <img
                            src={it.dataUrl}
                            alt={it.name}
                            className="aspect-[63/88] w-10 shrink-0 rounded-lg bg-black object-cover ring-1 ring-white/15"
                          />
                        ) : it.card ? (
                          <div className="relative aspect-[63/88] w-10 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/15">
                            <CardImage card={it.card} className="absolute inset-0" />
                          </div>
                        ) : (
                          <div className="grid aspect-[63/88] w-10 shrink-0 place-items-center rounded-lg bg-ink-800 text-amber-300 ring-1 ring-white/15">
                            <FileText className="h-4 w-4" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-white">{it.name}</p>
                          <p className="mt-0.5 flex items-center gap-1 text-[10px]">
                            {it.kind === 'custom' ? (
                              <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-bold text-sky-300">Custom</span>
                            ) : it.kind === 'list' ? (
                              <>
                                {it.cardId && <span className="font-mono font-bold text-blood-400">{it.cardId.split('_')[0]}</span>}
                                <span className="rounded bg-amber-400/15 px-1.5 py-0.5 font-bold text-amber-300">List</span>
                              </>
                            ) : (
                              <span className="font-bold text-blood-400">{it.cardId?.split('_')[0]}</span>
                            )}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateCartQty(it.itemId, -1)}
                            aria-label="Decrease copies"
                            className="grid h-7 w-7 place-items-center rounded-lg bg-ink-800 text-zinc-300 ring-1 ring-white/10 active:scale-95"
                          >
                            {it.qty === 1 ? <Trash2 className="h-3.5 w-3.5 text-blood-300" /> : <Minus className="h-3.5 w-3.5" />}
                          </button>
                          <span className="w-5 text-center text-xs font-black tabular-nums">{it.qty}</span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(it.itemId, 1)}
                            aria-label="Increase copies"
                            className="grid h-7 w-7 place-items-center rounded-lg bg-ink-800 text-white ring-1 ring-white/10 active:scale-95"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeCartItem(it.itemId)}
                            aria-label={`Remove ${it.name}`}
                            className="grid h-7 w-7 place-items-center rounded-lg text-zinc-500 hover:bg-white/5 hover:text-blood-300"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {/* Sheet & Price Breakdown */}
                  <div className="space-y-2 rounded-2xl bg-ink-900/90 p-3.5 ring-1 ring-white/10">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span>
                        {sheetsNeeded} {sheetsNeeded === 1 ? 'sheet' : 'sheets'} × {formatMoney(shop.pricePerSheet)}
                      </span>
                      <span className="text-lg font-black text-white tabular-nums">{formatMoney(totalPrice)}</span>
                    </div>
                    {emptySlotsOnSheet > 0 && !overStock && !ordersBlocked && (
                      <p className="text-[11px] font-semibold text-emerald-300/90">
                        {emptySlotsOnSheet} open {emptySlotsOnSheet === 1 ? 'slot' : 'slots'} left on sheet {sheetsNeeded} — add up
                        to {emptySlotsOnSheet} more for the same {formatMoney(totalPrice)}!
                      </p>
                    )}
                    <p className="text-[11px] text-zinc-500">Pay on pickup · no payment required upfront.</p>
                  </div>

                  {overStock && !ordersBlocked && (
                    <div className="flex items-start gap-2 rounded-2xl bg-amber-400/15 p-3 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/40">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                      <span>
                        Not enough stock for {sheetsNeeded} sheets. Only {availableSheets}{' '}
                        {availableSheets === 1 ? 'sheet' : 'sheets'} (up to {maxOrderableCards} cards) available right now.
                      </span>
                    </div>
                  )}

                  <input
                    type="text"
                    maxLength={300}
                    disabled={ordersBlocked}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Optional note (pickup day, requests…)"
                    className="w-full rounded-2xl bg-ink-800/90 px-3.5 py-2.5 text-sm ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70 disabled:opacity-40"
                  />

                  <ErrorNote>{submitError}</ErrorNote>

                  <PrimaryButton type="button" loading={submitting} disabled={!canPlaceOrder} onClick={placeOrder}>
                    {ordersClosed
                      ? 'Not taking orders right now'
                      : outOfStock
                        ? 'Out of stock'
                        : overStock
                          ? `Exceeds stock (${availableSheets} ${availableSheets === 1 ? 'sheet' : 'sheets'} max)`
                          : `Finish & place order · ${formatMoney(totalPrice)}`}
                  </PrimaryButton>
                </>
              )}
            </aside>
          </div>
      ) : (
        /* ---- MY ORDERS SECTION ---- */
        <section className="space-y-3 animate-fade-in">
          {myOrders.length === 0 ? (
            <div className="rounded-3xl bg-ink-850 px-6 py-12 text-center ring-1 ring-white/10">
              <ClipboardList className="mx-auto h-11 w-11 text-zinc-600" />
              <p className="mt-3 text-base font-black text-white">No proxy orders yet</p>
              <p className="mt-1 text-sm text-zinc-500">Orders you place will show up here with live status updates.</p>
              <button
                type="button"
                onClick={() => setSection('proxies')}
                className="mt-5 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 px-5 py-2.5 text-xs font-black text-white ring-1 ring-white/15 active:scale-95"
              >
                Order proxies
              </button>
            </div>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {myOrders.map((o) => {
                const badge = ORDER_STATUS[o.status] ?? ORDER_STATUS.pending;
                const isCatalogOrder = o.orderType === 'catalog' || Boolean(o.catalogDeducted);
                return (
                  <li key={o.id} className="space-y-2.5 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ring-1 ${badge.cls}`}>
                            {badge.label}
                          </span>
                          {isCatalogOrder && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/20 px-2 py-0.5 text-[10px] font-black text-violet-200 ring-1 ring-violet-400/35">
                              <Sparkles className="h-2.5 w-2.5" /> Shop Proxy
                            </span>
                          )}
                          <span className="text-[11px] text-zinc-500">{timeAgo(o.createdMs)}</span>
                        </div>
                        <p className="mt-1 text-base font-black text-white">
                          {isCatalogOrder ? (
                            <>
                              {o.totalCards} custom {o.totalCards === 1 ? 'proxy' : 'proxies'}
                            </>
                          ) : (
                            <>
                              {o.totalCards} {o.totalCards === 1 ? 'card' : 'cards'} · {o.sheets}{' '}
                              {o.sheets === 1 ? 'sheet' : 'sheets'}
                            </>
                          )}
                        </p>
                      </div>
                      <span className="rounded-xl bg-ink-900 px-3 py-1 text-sm font-black text-emerald-300 ring-1 ring-white/10 tabular-nums">
                        {formatMoney(o.totalPrice)}
                      </span>
                    </div>

                    <ul className="max-h-56 space-y-1 overflow-y-auto overscroll-contain border-t border-white/5 pt-2.5 text-xs text-zinc-300">
                      {(o.items ?? []).map((it) => {
                        const dbCard =
                          it.kind !== 'custom' && it.kind !== 'catalog' && it.cardId
                            ? cardIndex.byId.get(it.cardId) ??
                              cardIndex.byBase.get(it.cardId.split('_')[0])?.find((c) => !c.isAlt) ??
                              null
                            : null;
                        return (
                          <li key={it.itemId || `${it.cardId}-${it.name}`} className="flex items-center justify-between gap-2">
                            <span className="truncate">
                              <span className="font-black text-blood-400">×{it.qty}</span>{' '}
                              {dbCard?.name || it.name}
                              {it.kind === 'catalog' ? (
                                <span className="ml-1 text-[10px] font-bold text-violet-300">
                                  ({formatMoney(it.unitPrice)} ea)
                                </span>
                              ) : it.kind === 'custom' ? (
                                <span className="ml-1 text-[10px] font-bold text-sky-300">(Custom)</span>
                              ) : it.cardId && (dbCard?.name || it.name) !== it.cardId ? (
                                <span className="ml-1 font-mono text-[11px] text-zinc-500">{it.cardId.split('_')[0]}</span>
                              ) : null}
                            </span>
                          </li>
                        );
                      })}
                    </ul>

                    {o.note && <p className="text-[11px] text-zinc-500">Your note: {o.note}</p>}
                    {o.adminNote && (
                      <p className="rounded-xl bg-ink-900 px-3 py-2 text-xs text-emerald-200 ring-1 ring-emerald-500/25">
                        <span className="font-black text-emerald-300">Shop note:</span> {o.adminNote}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* Full-Art Preview Lightbox for Shop Custom Proxies */}
      {zoomProxy && (
        <div
          onClick={() => setZoomProxy(null)}
          className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-4 backdrop-blur-sm animate-fade-in"
        >
          <div className="w-full max-w-sm space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2 text-white">
              <div className="min-w-0">
                <p className="truncate text-sm font-black">{zoomProxy.name}</p>
                {zoomProxy.cardId && <p className="font-mono text-xs font-bold text-blood-400">{zoomProxy.cardId}</p>}
              </div>
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setZoomProxy(null)}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-ink-800 text-white ring-1 ring-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={zoomProxy.imageDataUrl}
              alt={zoomProxy.name}
              className="aspect-[63/88] w-full rounded-2xl bg-black object-cover shadow-2xl ring-1 ring-white/15"
            />
            {zoomProxy.note && <p className="text-center text-xs text-zinc-300">{zoomProxy.note}</p>}
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-ink-850 px-4 py-3 ring-1 ring-white/10">
              <div>
                <p className="text-sm font-black text-emerald-300">{formatMoney(zoomProxy.price)} each</p>
                <p className="text-[11px] text-zinc-400">
                  {!zoomProxy.acceptingOrders
                    ? 'Not taking orders right now'
                    : zoomProxy.quantity <= 0
                      ? 'Sold out'
                      : `${zoomProxy.quantity} in stock`}
                </p>
              </div>
              {zoomProxy.acceptingOrders && zoomProxy.quantity > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    updateCatalogQty(zoomProxy.id, 1);
                    setZoomProxy(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-blood-500 to-blood-600 px-4 py-2 text-xs font-black text-white ring-1 ring-white/15 active:scale-95"
                >
                  <Plus className="h-3.5 w-3.5" /> Add to order
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
