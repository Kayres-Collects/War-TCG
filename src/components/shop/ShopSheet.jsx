import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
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
import Sheet from '../Sheet';
import CardImage from '../CardImage';
import { ErrorNote, PrimaryButton } from '../auth/fields';
import { ItemThumb, QtyStepper } from '../inventory/parts';
import { useAuth } from '../../auth/context';
import { useCardDb } from '../../hooks/useCardDb';
import { buildCardIndex } from '../../lib/inventory';
import { matchesSearch } from '../../lib/cardFilter';
import { timeAgo } from '../../lib/share';
import {
  CARDS_PER_SHEET,
  DEFAULT_SHOP_SETTINGS,
  ORDER_STATUS,
  availableSheetsFrom,
  compressProxyImage,
  formatMoney,
  sheetsForCards,
  submitProxyOrder,
  subscribeMyProxyOrders,
  subscribeShopSettings
} from '../../lib/shop';

function makeItemId() {
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function ShopSheet({ onClose }) {
  const { user, profile } = useAuth();
  const { cards } = useCardDb();
  const cardIndex = useMemo(() => buildCardIndex(cards), [cards]);

  const [tab, setTab] = useState('order'); // 'order' | 'orders'
  const [shop, setShop] = useState({ exists: false, ...DEFAULT_SHOP_SETTINGS });
  const [shopLoaded, setShopLoaded] = useState(false);
  const [myOrders, setMyOrders] = useState([]);

  // Cart & add-mode state
  const [cart, setCart] = useState([]); // [{ itemId, kind: 'db'|'custom', cardId?, card?, dataUrl?, name, qty }]
  const [addMode, setAddMode] = useState(null); // null | 'db' | 'custom'
  const [searchText, setSearchText] = useState('');
  const deferredSearch = useDeferredValue(searchText.trim().toLowerCase());
  const [selectedDbCard, setSelectedDbCard] = useState(null);
  const [dbQty, setDbQty] = useState(1);

  const fileRef = useRef(null);
  const [customDraft, setCustomDraft] = useState(null); // { dataUrl, name, qty }
  const [customBusy, setCustomBusy] = useState(false);
  const [customError, setCustomError] = useState('');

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

  useEffect(() => {
    if (!user?.uid) return undefined;
    return subscribeMyProxyOrders(user.uid, setMyOrders);
  }, [user?.uid]);

  const searchResults = useMemo(() => {
    if (deferredSearch.length < 2) return [];
    return cards.filter((c) => matchesSearch(c, deferredSearch)).slice(0, 36);
  }, [cards, deferredSearch]);

  const availableSheets = availableSheetsFrom(shop);
  const maxOrderableCards = availableSheets * CARDS_PER_SHEET;
  const totalCards = useMemo(() => cart.reduce((n, it) => n + it.qty, 0), [cart]);
  const sheetsNeeded = sheetsForCards(totalCards);
  const totalPrice = Number((sheetsNeeded * shop.pricePerSheet).toFixed(2));
  const emptySlotsOnSheet = totalCards > 0 ? (CARDS_PER_SHEET - (totalCards % CARDS_PER_SHEET)) % CARDS_PER_SHEET : 0;

  const outOfStock = shopLoaded && availableSheets <= 0;
  const overStock = shopLoaded && sheetsNeeded > availableSheets;
  const canPlaceOrder = Boolean(shopLoaded && cart.length > 0 && !outOfStock && !overStock && !submitting);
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
    setAddMode(null);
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
    setAddMode(null);
    setSubmitError('');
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
      setAddMode(null);
    } catch (err) {
      setSubmitError(err?.message || 'Couldn’t submit your proxy order. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet label="Proxy Shop" size="lg" onClose={onClose}>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickCustomFile} />

      <div className="space-y-4 pt-1">
        {/* Header */}
        <div className="text-center">
          <div className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-blood-500 to-blood-700 text-white shadow-lg shadow-blood-600/35">
            <Store className="h-5 w-5" />
          </div>
          <h2 className="mt-2.5 text-2xl font-black tracking-tight">Proxy Shop</h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            {formatMoney(shop.pricePerSheet)} per sheet (up to {CARDS_PER_SHEET} cards) · No payment upfront
          </p>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-ink-850 p-1 ring-1 ring-white/10">
          <button
            type="button"
            onClick={() => setTab('order')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-black transition ${
              tab === 'order' ? 'bg-gradient-to-b from-blood-500 to-blood-600 text-white shadow' : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Store className="h-3.5 w-3.5" /> Order Proxies
          </button>
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-black transition ${
              tab === 'orders' ? 'bg-gradient-to-b from-blood-500 to-blood-600 text-white shadow' : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            My Orders
            {activeOrdersCount > 0 && (
              <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-black leading-none text-ink-950">
                {activeOrdersCount}
              </span>
            )}
          </button>
        </div>

        {tab === 'order' ? (
          placedOrder ? (
            <div className="space-y-4 rounded-3xl bg-ink-850 p-6 text-center ring-1 ring-emerald-500/30 animate-fade-in">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
              <div>
                <h3 className="text-lg font-black text-white">Proxy order sent!</h3>
                <p className="mt-1 text-sm text-zinc-300">
                  {placedOrder.totalCards} {placedOrder.totalCards === 1 ? 'card' : 'cards'} · {placedOrder.sheets}{' '}
                  {placedOrder.sheets === 1 ? 'sheet' : 'sheets'} ·{' '}
                  <span className="font-black text-emerald-300">{formatMoney(placedOrder.totalPrice)}</span> due on pickup
                </p>
                <p className="mt-1.5 text-xs text-zinc-500">
                  Your request is now in the shop queue. Check My Orders or your Notifications for status updates.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPlacedOrder(null);
                    setTab('orders');
                  }}
                  className="rounded-2xl bg-ink-800 py-3 text-xs font-bold text-zinc-200 ring-1 ring-white/10 active:scale-95"
                >
                  View my orders
                </button>
                <button
                  type="button"
                  onClick={() => setPlacedOrder(null)}
                  className="rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-3 text-xs font-black text-white ring-1 ring-white/15 active:scale-95"
                >
                  New order
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Live Stock Status Banner */}
              {!shopLoaded ? (
                <div className="skeleton h-12 rounded-2xl" />
              ) : outOfStock ? (
                <div className="flex items-start gap-2.5 rounded-2xl bg-blood-500/15 p-3.5 text-left ring-1 ring-blood-500/40">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-blood-400" />
                  <div>
                    <p className="text-sm font-black text-blood-200">Currently out of stock</p>
                    <p className="mt-0.5 text-xs text-blood-300/90">
                      Not enough paper or pouches in stock right now to take new proxy orders. Check back soon!
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-ink-850 px-3.5 py-2.5 ring-1 ring-white/10">
                  <span className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    In stock · {availableSheets} {availableSheets === 1 ? 'sheet' : 'sheets'} available (up to{' '}
                    {maxOrderableCards} cards)
                  </span>
                  <span className="text-[11px] font-bold text-zinc-400">
                    {formatMoney(shop.pricePerSheet)} / 9 cards
                  </span>
                </div>
              )}

              {/* Add Proxy Card Buttons */}
              {!addMode && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={outOfStock}
                    onClick={() => {
                      setAddMode('db');
                      setSelectedDbCard(null);
                      setSearchText('');
                      setDbQty(1);
                    }}
                    className="flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-ink-850 p-4 text-center ring-1 ring-white/10 transition hover:bg-ink-800 hover:ring-white/20 active:scale-[0.98] disabled:opacity-40"
                  >
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-blood-500/20 text-blood-300 ring-1 ring-blood-500/35">
                      <Search className="h-5 w-5" />
                    </span>
                    <span className="text-xs font-black text-white">From database</span>
                    <span className="text-[11px] text-zinc-500">Pick any One Piece card</span>
                  </button>

                  <button
                    type="button"
                    disabled={outOfStock || customBusy}
                    onClick={() => {
                      setCustomError('');
                      fileRef.current?.click();
                    }}
                    className="flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-ink-850 p-4 text-center ring-1 ring-white/10 transition hover:bg-ink-800 hover:ring-white/20 active:scale-[0.98] disabled:opacity-40"
                  >
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/35">
                      {customBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
                    </span>
                    <span className="text-xs font-black text-white">Upload custom art</span>
                    <span className="text-[11px] text-zinc-500">Use your own image</span>
                  </button>
                </div>
              )}

              {customError && <ErrorNote>{customError}</ErrorNote>}

              {/* Inline Database Picker */}
              {addMode === 'db' && (
                <div className="space-y-3 rounded-3xl bg-ink-850 p-3.5 ring-1 ring-white/15 animate-fade-in">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-zinc-300">Pick a database card</span>
                    <button
                      type="button"
                      onClick={() => {
                        setAddMode(null);
                        setSelectedDbCard(null);
                      }}
                      className="rounded-full p-1 text-zinc-400 hover:bg-white/5 hover:text-white"
                      aria-label="Cancel card picker"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {selectedDbCard ? (
                    <div className="space-y-3">
                      <div className="flex items-center gap-3">
                        <ItemThumb card={selectedDbCard} className="aspect-[63/88] w-16 shrink-0 shadow-lg" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-blood-400">{selectedDbCard.id}</p>
                          <p className="truncate text-base font-black text-white">{selectedDbCard.name}</p>
                          <button
                            type="button"
                            onClick={() => setSelectedDbCard(null)}
                            className="mt-1 text-xs font-bold text-zinc-400 hover:text-white"
                          >
                            Pick a different card
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">Copies</span>
                        <div className="flex items-center gap-2">
                          {[1, 2, 4].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setDbQty(n)}
                              className={`rounded-lg px-2 py-1 text-xs font-black ring-1 ${
                                dbQty === n ? 'bg-white text-ink-900 ring-white' : 'bg-ink-800 text-zinc-300 ring-white/10'
                              }`}
                            >
                              ×{n}
                            </button>
                          ))}
                          <QtyStepper size="sm" value={dbQty} max={99} onChange={setDbQty} />
                        </div>
                      </div>
                      <PrimaryButton type="button" onClick={() => addDbCardToCart(selectedDbCard, dbQty)}>
                        Add {dbQty} to proxy list
                      </PrimaryButton>
                    </div>
                  ) : (
                    <>
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                        <input
                          autoFocus
                          type="search"
                          value={searchText}
                          onChange={(e) => setSearchText(e.target.value)}
                          placeholder="Search card name or ID (OP09-093)"
                          className="w-full rounded-2xl bg-ink-800 py-2.5 pl-10 pr-4 text-sm ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
                        />
                      </div>
                      {deferredSearch.length < 2 ? (
                        <p className="py-4 text-center text-xs text-zinc-500">Type at least 2 characters to search.</p>
                      ) : searchResults.length === 0 ? (
                        <p className="py-4 text-center text-xs text-zinc-500">No cards match “{searchText}”.</p>
                      ) : (
                        <ul className="max-h-60 divide-y divide-white/5 overflow-y-auto overscroll-contain rounded-2xl bg-ink-900 ring-1 ring-white/10">
                          {searchResults.map((c) => (
                            <li key={c.uid}>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDbCard(c);
                                  setDbQty(1);
                                }}
                                className="flex w-full items-center gap-3 p-2 text-left hover:bg-white/5 active:bg-ink-700"
                              >
                                <ItemThumb card={c} className="aspect-[63/88] w-9 shrink-0" />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-xs font-bold text-white">{c.name}</span>
                                  <span className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                                    <span className="font-bold text-blood-400">{c.id}</span>
                                    {c.rarity}
                                    {c.isAlt && (
                                      <span className="inline-flex items-center gap-0.5 text-amber-300">
                                        <Sparkles className="h-2.5 w-2.5" /> Alt
                                      </span>
                                    )}
                                  </span>
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Inline Custom Image Draft */}
              {addMode === 'custom' && customDraft && (
                <div className="space-y-3 rounded-3xl bg-ink-850 p-3.5 ring-1 ring-sky-400/35 animate-fade-in">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-sky-300">Custom proxy image</span>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomDraft(null);
                        setAddMode(null);
                      }}
                      className="rounded-full p-1 text-zinc-400 hover:bg-white/5 hover:text-white"
                      aria-label="Cancel custom upload"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex items-start gap-3">
                    <img
                      src={customDraft.dataUrl}
                      alt={customDraft.name}
                      className="aspect-[63/88] w-20 shrink-0 rounded-xl bg-black object-cover ring-1 ring-white/15"
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        Card label
                        <input
                          type="text"
                          maxLength={80}
                          value={customDraft.name}
                          onChange={(e) => setCustomDraft((d) => ({ ...d, name: e.target.value }))}
                          placeholder="e.g. Custom Luffy Alt"
                          className="mt-1 w-full rounded-xl bg-ink-800 px-3 py-2 text-sm font-semibold text-white ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-sky-400/70"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="text-xs font-bold text-sky-300 hover:underline"
                      >
                        Choose a different image
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">Copies</span>
                    <div className="flex items-center gap-2">
                      {[1, 2, 4].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setCustomDraft((d) => ({ ...d, qty: n }))}
                          className={`rounded-lg px-2 py-1 text-xs font-black ring-1 ${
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

                  <PrimaryButton type="button" onClick={addCustomDraftToCart}>
                    Add {customDraft.qty} to proxy list
                  </PrimaryButton>
                </div>
              )}

              {/* Current Proxy Cart */}
              {cart.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                      Your proxy list ({totalCards} {totalCards === 1 ? 'card' : 'cards'})
                    </span>
                    <button
                      type="button"
                      onClick={() => setCart([])}
                      className="text-[11px] font-bold text-zinc-500 hover:text-blood-300"
                    >
                      Clear list
                    </button>
                  </div>

                  <ul className="space-y-2">
                    {cart.map((it) => (
                      <li
                        key={it.itemId}
                        className="flex items-center gap-3 rounded-2xl bg-ink-850 p-2.5 ring-1 ring-white/10"
                      >
                        {it.kind === 'custom' ? (
                          <img
                            src={it.dataUrl}
                            alt={it.name}
                            className="aspect-[63/88] w-11 shrink-0 rounded-lg bg-black object-cover ring-1 ring-white/15"
                          />
                        ) : (
                          <div className="relative aspect-[63/88] w-11 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/15">
                            <CardImage card={it.card} className="absolute inset-0" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-white">{it.name}</p>
                          <p className="mt-0.5 text-[11px] text-zinc-500">
                            {it.kind === 'custom' ? (
                              <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-bold text-sky-300">Custom image</span>
                            ) : (
                              <span className="font-bold text-blood-400">{it.cardId}</span>
                            )}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateCartQty(it.itemId, -1)}
                            aria-label="Decrease copies"
                            className="grid h-8 w-8 place-items-center rounded-xl bg-ink-800 text-zinc-300 ring-1 ring-white/10 active:scale-95"
                          >
                            {it.qty === 1 ? <Trash2 className="h-3.5 w-3.5 text-blood-300" /> : <Minus className="h-3.5 w-3.5" />}
                          </button>
                          <span className="w-6 text-center text-xs font-black tabular-nums">{it.qty}</span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(it.itemId, 1)}
                            aria-label="Increase copies"
                            className="grid h-8 w-8 place-items-center rounded-xl bg-ink-800 text-white ring-1 ring-white/10 active:scale-95"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeCartItem(it.itemId)}
                            aria-label={`Remove ${it.name}`}
                            className="ml-0.5 grid h-8 w-8 place-items-center rounded-xl text-zinc-500 hover:bg-white/5 hover:text-blood-300"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {/* Sheet Pricing Breakdown */}
                  <div className="space-y-2 rounded-2xl bg-ink-850 p-3.5 ring-1 ring-white/10">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span className="flex items-center gap-1.5">
                        <Layers className="h-3.5 w-3.5 text-blood-400" />
                        {sheetsNeeded} {sheetsNeeded === 1 ? 'sheet' : 'sheets'} × {formatMoney(shop.pricePerSheet)} (9 cards/sheet)
                      </span>
                      <span className="text-base font-black text-white tabular-nums">{formatMoney(totalPrice)}</span>
                    </div>
                    {emptySlotsOnSheet > 0 && !overStock && !outOfStock && (
                      <p className="text-[11px] font-semibold text-emerald-300/90">
                        You have {emptySlotsOnSheet} open {emptySlotsOnSheet === 1 ? 'slot' : 'slots'} left on sheet{' '}
                        {sheetsNeeded} — add up to {emptySlotsOnSheet} more {emptySlotsOnSheet === 1 ? 'card' : 'cards'} for the
                        same {formatMoney(totalPrice)}!
                      </p>
                    )}
                    <p className="text-[11px] text-zinc-500">No payment upfront — pay when you pick up your proxies.</p>
                  </div>

                  {/* Insufficient Stock Warning */}
                  {overStock && !outOfStock && (
                    <div className="flex items-start gap-2.5 rounded-2xl bg-amber-400/15 p-3.5 text-left ring-1 ring-amber-400/40">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                      <p className="text-xs font-semibold text-amber-200">
                        Not enough materials in stock for {sheetsNeeded} sheets. Only {availableSheets}{' '}
                        {availableSheets === 1 ? 'sheet' : 'sheets'} (up to {maxOrderableCards} cards) available right now — reduce
                        your order to continue.
                      </p>
                    </div>
                  )}

                  {/* Optional Note */}
                  <input
                    type="text"
                    maxLength={300}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Optional note (e.g. pickup day, sleeve preference…)"
                    className="w-full rounded-2xl bg-ink-800/90 px-4 py-3 text-sm ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
                  />

                  <ErrorNote>{submitError}</ErrorNote>

                  <PrimaryButton type="button" loading={submitting} disabled={!canPlaceOrder} onClick={placeOrder}>
                    {outOfStock
                      ? 'Out of stock'
                      : overStock
                        ? `Exceeds stock (${availableSheets} ${availableSheets === 1 ? 'sheet' : 'sheets'} max)`
                        : `Finish & place order · ${formatMoney(totalPrice)}`}
                  </PrimaryButton>
                </div>
              )}

              {cart.length === 0 && !addMode && !outOfStock && (
                <p className="py-3 text-center text-xs text-zinc-500">
                  Add cards from the database or upload custom proxy artwork. Every 9 cards = 1 sheet ({formatMoney(shop.pricePerSheet)}).
                </p>
              )}
            </div>
          )
        ) : (
          /* ---- MY ORDERS TAB ---- */
          <div className="space-y-2.5 animate-fade-in">
            {myOrders.length === 0 ? (
              <div className="py-10 text-center">
                <ClipboardList className="mx-auto h-10 w-10 text-zinc-600" />
                <p className="mt-2 text-sm font-bold text-zinc-300">No proxy orders yet</p>
                <p className="mt-0.5 text-xs text-zinc-500">Orders you place will show up here with live status updates.</p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {myOrders.map((o) => {
                  const badge = ORDER_STATUS[o.status] ?? ORDER_STATUS.pending;
                  return (
                    <li key={o.id} className="space-y-2.5 rounded-2xl bg-ink-850 p-3.5 ring-1 ring-white/10">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ring-1 ${badge.cls}`}>
                              {badge.label}
                            </span>
                            <span className="text-[11px] text-zinc-500">{timeAgo(o.createdMs)}</span>
                          </div>
                          <p className="mt-1 text-sm font-black text-white">
                            {o.totalCards} {o.totalCards === 1 ? 'card' : 'cards'} · {o.sheets}{' '}
                            {o.sheets === 1 ? 'sheet' : 'sheets'}
                          </p>
                        </div>
                        <span className="rounded-xl bg-ink-900 px-2.5 py-1 text-sm font-black text-emerald-300 ring-1 ring-white/10 tabular-nums">
                          {formatMoney(o.totalPrice)}
                        </span>
                      </div>

                      <ul className="space-y-1 border-t border-white/5 pt-2 text-xs text-zinc-300">
                        {(o.items ?? []).map((it) => {
                          const dbCard = it.kind === 'db' && it.cardId ? cardIndex.byId.get(it.cardId) : null;
                          return (
                            <li key={it.itemId || `${it.cardId}-${it.name}`} className="flex items-center justify-between gap-2">
                              <span className="truncate">
                                <span className="font-black text-blood-400">×{it.qty}</span>{' '}
                                {dbCard?.name || it.name}
                                {it.kind === 'db' && it.cardId ? (
                                  <span className="ml-1 text-[11px] text-zinc-500">{it.cardId}</span>
                                ) : (
                                  <span className="ml-1 text-[10px] font-bold text-sky-300">(Custom)</span>
                                )}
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
          </div>
        )}
      </div>
    </Sheet>
  );
}
