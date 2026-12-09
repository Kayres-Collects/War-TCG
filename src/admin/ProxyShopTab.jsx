import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Droplets,
  FileText,
  ImagePlus,
  Layers,
  Loader2,
  Minus,
  Package,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Store,
  Trash2,
  X
} from 'lucide-react';
import CardImage from '../components/CardImage';
import { proxyUrl } from '../lib/images';
import {
  CARDS_PER_SHEET,
  INK_LEVELS,
  ORDER_STATUS,
  adminCreateShopProxy,
  adminDeleteProxyOrder,
  adminDeleteShopProxy,
  adminSaveShopSettings,
  adminUpdateProxyOrder,
  adminUpdateShopProxy,
  availableSheetsFrom,
  compressProxyImage,
  fetchOrderImages,
  formatMoney,
  formatOrderListTxt,
  orderHasTxtList,
  subscribeShopProxies
} from '../lib/shop';

function fmtTime(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function downloadDataUrl(dataUrl, filename) {
  const a = Object.assign(document.createElement('a'), { href: dataUrl, download: filename });
  a.click();
}

function downloadTextFile(text, filename) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function MaterialCounter({ icon: Icon, label, sublabel, value, onChange }) {
  return (
    <div className="rounded-2xl bg-ink-900/90 p-3.5 ring-1 ring-white/10">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-ink-800 text-zinc-200 ring-1 ring-white/10">
            <Icon className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-black text-white">{label}</p>
            <p className="text-[11px] text-zinc-500">{sublabel}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label={`Decrease ${label}`}
            onClick={() => onChange(Math.max(0, value - 1))}
            className="grid h-8 w-8 place-items-center rounded-xl bg-ink-800 text-zinc-200 ring-1 ring-white/10 active:scale-95"
          >
            <Minus className="h-4 w-4" />
          </button>
          <input
            type="number"
            min={0}
            value={value}
            onChange={(e) => onChange(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
            aria-label={label}
            className="w-16 rounded-xl bg-ink-800 py-1.5 text-center text-base font-black tabular-nums text-white ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
          />
          <button
            type="button"
            aria-label={`Increase ${label}`}
            onClick={() => onChange(value + 1)}
            className="grid h-8 w-8 place-items-center rounded-xl bg-ink-800 text-white ring-1 ring-white/10 active:scale-95"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function ProxyOrderCard({ order, index, shopProxyMap, adminUid, onSelectUid }) {
  const [expanded, setExpanded] = useState(order.status === 'pending' || order.status === 'printing');
  const [images, setImages] = useState(null);

  const [status, setStatus] = useState(order.status || 'pending');
  const [adminNote, setAdminNote] = useState(order.adminNote || '');
  const [restock, setRestock] = useState(false);
  const [notify, setNotify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [copiedTxt, setCopiedTxt] = useState(false);

  const isCatalog = order.orderType === 'catalog' || Boolean(order.catalogDeducted);
  const hasCustom = useMemo(() => (order.items ?? []).some((it) => it.kind === 'custom'), [order.items]);
  const hasPastedList = useMemo(() => (order.items ?? []).some((it) => it.kind === 'list'), [order.items]);
  const hasTxtList = useMemo(() => orderHasTxtList(order), [order]);
  const loadingImgs = expanded && hasCustom && images === null;
  const badge = ORDER_STATUS[order.status] ?? ORDER_STATUS.pending;
  const canRestock = isCatalog
    ? Boolean(order.catalogDeducted && !order.materialsRestocked && (order.items?.length || 0) > 0)
    : Boolean(order.materialsDeducted && !order.materialsRestocked && (order.sheets || 0) > 0);
  const dirty = status !== (order.status || 'pending') || adminNote.trim() !== (order.adminNote || '') || restock;

  const downloadOrderTxt = () => {
    const safeName = (order.username || 'player').replace(/[^\w-]+/g, '_').toLowerCase();
    downloadTextFile(formatOrderListTxt(order), `${safeName}_proxy_list_${order.totalCards || 0}cards.txt`);
  };

  const copyOrderTxt = async () => {
    try {
      await navigator.clipboard?.writeText?.(formatOrderListTxt(order));
      setCopiedTxt(true);
      setTimeout(() => setCopiedTxt(false), 1800);
    } catch {
      // Clipboard write unavailable; admin can use Download .txt instead.
    }
  };

  useEffect(() => {
    if (!expanded || !hasCustom || images !== null) return;
    let active = true;
    fetchOrderImages(order.id)
      .then((map) => active && setImages(map))
      .catch(() => active && setImages({}));
    return () => {
      active = false;
    };
  }, [expanded, hasCustom, images, order.id]);

  const save = async () => {
    setBusy(true);
    setMsg('');
    try {
      await adminUpdateProxyOrder({
        order,
        status,
        adminNote,
        restock,
        notifyCustomer: notify,
        adminUid
      });
      setRestock(false);
      setNotify(false);
      setMsg(notify ? 'Saved & notified customer.' : 'Order updated.');
    } catch (err) {
      setMsg(err?.message || 'Failed to update order.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="space-y-3 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ring-1 ${badge.cls}`}>
              {badge.label}
            </span>
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black text-emerald-300 ring-1 ring-emerald-500/30 tabular-nums">
              {formatMoney(order.totalPrice)}
            </span>
            {isCatalog ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/20 px-2 py-0.5 text-[10px] font-black text-violet-200 ring-1 ring-violet-400/35 tabular-nums">
                <Sparkles className="h-2.5 w-2.5" /> Shop Proxy · {order.totalCards} {order.totalCards === 1 ? 'card' : 'cards'}
              </span>
            ) : (
              <span className="rounded-full bg-ink-800 px-2 py-0.5 text-[10px] font-bold text-zinc-300 ring-1 ring-white/10 tabular-nums">
                {order.sheets} {order.sheets === 1 ? 'sheet' : 'sheets'} · {order.totalCards} cards
              </span>
            )}
            {hasPastedList && (
              <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-300 ring-1 ring-amber-400/30">
                List
              </span>
            )}
            {order.materialsRestocked && (
              <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-300 ring-1 ring-sky-500/30">
                Restocked
              </span>
            )}
          </div>
          <p className="text-sm font-black text-white">
            <button
              type="button"
              onClick={() => order.uid && onSelectUid(order.uid)}
              className="hover:text-amber-300"
            >
              {order.username || 'Player'}
            </button>
            <span className="ml-2 text-xs font-semibold text-zinc-500">{fmtTime(order.createdMs)}</span>
          </p>
          {order.note && <p className="text-xs text-zinc-300">Note: {order.note}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {hasTxtList && (
            <button
              type="button"
              onClick={downloadOrderTxt}
              title="Download card list as .txt"
              className="inline-flex items-center gap-1 rounded-xl bg-amber-400/15 px-2.5 py-1.5 text-xs font-black text-amber-200 ring-1 ring-amber-400/35 hover:bg-amber-400/25 active:scale-95"
            >
              <Download className="h-3.5 w-3.5" />
              .txt
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="inline-flex items-center gap-1 rounded-xl bg-ink-800 px-2.5 py-1.5 text-xs font-bold text-zinc-300 ring-1 ring-white/10 hover:bg-ink-700"
          >
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            Cards
          </button>
          <button
            type="button"
            aria-label="Delete proxy order"
            onClick={() =>
              confirm(`Delete ${order.username}'s proxy order?`) && adminDeleteProxyOrder(order.id).catch(() => {})
            }
            className="rounded-xl p-2 text-zinc-500 hover:bg-white/5 hover:text-blood-300"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Expandable Card & Custom Art List */}
      {expanded && (
        <div className="space-y-2.5 border-t border-white/5 pt-3">
          {hasTxtList && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-ink-900/90 px-3 py-2 ring-1 ring-white/10">
              <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-300">
                <FileText className="h-3.5 w-3.5 text-amber-300" />
                Card list ready to export
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={copyOrderTxt}
                  className="inline-flex items-center gap-1 rounded-xl bg-ink-800 px-2.5 py-1 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700 active:scale-95"
                >
                  {copiedTxt ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
                  {copiedTxt ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={downloadOrderTxt}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-400/15 px-2.5 py-1 text-[11px] font-black text-amber-200 ring-1 ring-amber-400/35 hover:bg-amber-400/25 active:scale-95"
                >
                  <Download className="h-3 w-3" />
                  Download .txt
                </button>
              </div>
            </div>
          )}

          {loadingImgs && (
            <p className="flex items-center gap-1.5 text-xs text-zinc-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading custom images…
            </p>
          )}
          <ul className="grid gap-2 sm:grid-cols-2">
            {(order.items ?? []).map((it) => {
              const catalogProxy = it.kind === 'catalog' && it.proxyId ? shopProxyMap?.get(it.proxyId) ?? null : null;
              const dbCard =
                it.kind !== 'custom' && it.kind !== 'catalog' && it.cardId
                  ? index.byId.get(it.cardId) ?? index.byBase.get(it.cardId.split('_')[0])?.find((c) => !c.isAlt) ?? null
                  : null;
              const customUrl = it.kind === 'custom' ? images?.[it.itemId] : catalogProxy?.imageDataUrl || null;
              return (
                <li
                  key={it.itemId || `${it.cardId}-${it.name}`}
                  className="flex items-center gap-2.5 rounded-2xl bg-ink-900/90 p-2 ring-1 ring-white/10"
                >
                  {it.kind === 'custom' || it.kind === 'catalog' ? (
                    customUrl ? (
                      <img
                        src={customUrl}
                        alt={it.name}
                        className="aspect-[63/88] w-12 shrink-0 rounded-lg bg-black object-cover ring-1 ring-white/15"
                      />
                    ) : (
                      <div className="grid aspect-[63/88] w-12 shrink-0 place-items-center rounded-lg bg-ink-800 text-[10px] font-bold text-zinc-500">
                        IMG
                      </div>
                    )
                  ) : dbCard ? (
                    <div className="relative aspect-[63/88] w-12 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/15">
                      <CardImage card={dbCard} className="absolute inset-0" />
                    </div>
                  ) : (
                    <div className="grid aspect-[63/88] w-12 shrink-0 place-items-center rounded-lg bg-ink-800 text-amber-300 ring-1 ring-white/10">
                      <FileText className="h-4 w-4" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-black text-white">{dbCard?.name || it.name}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="rounded bg-blood-500/20 px-1.5 py-0.5 font-black text-blood-300 tabular-nums">
                        ×{it.qty}
                      </span>
                      {it.kind === 'catalog' ? (
                        <>
                          <span className="font-bold text-violet-300">Shop proxy</span>
                          {it.unitPrice != null && (
                            <span className="font-bold text-emerald-300 tabular-nums">{formatMoney(it.unitPrice)} ea</span>
                          )}
                          {it.cardId && <span className="font-mono font-bold text-zinc-400">{it.cardId}</span>}
                        </>
                      ) : it.kind === 'custom' ? (
                        <span className="font-bold text-sky-300">Custom art</span>
                      ) : (
                        <>
                          {it.cardId && <span className="font-mono font-bold text-zinc-400">{it.cardId}</span>}
                          {it.kind === 'list' && (
                            <span className="rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                              List
                            </span>
                          )}
                        </>
                      )}
                    </p>
                  </div>

                  {(it.kind === 'custom' || it.kind === 'catalog') && customUrl ? (
                    <button
                      type="button"
                      onClick={() =>
                        downloadDataUrl(
                          customUrl,
                          `${(it.name || 'proxy').replace(/[^\w-]+/g, '_')}_x${it.qty}.jpg`
                        )
                      }
                      aria-label={`Download ${it.name}`}
                      title="Download image"
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-ink-800 text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  ) : dbCard?.img ? (
                    <a
                      href={proxyUrl(dbCard.img, 800)}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Open full image for ${dbCard.id}`}
                      title="Open card image"
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-ink-800 text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Order Status & Admin Actions */}
      <div className="space-y-2.5 border-t border-white/5 pt-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {Object.entries(ORDER_STATUS).map(([id, meta]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setStatus(id);
                if (id === 'cancelled' && canRestock) setRestock(true);
                else if (id !== 'cancelled') setRestock(false);
              }}
              className={`rounded-xl px-2.5 py-1 text-[11px] font-black ring-1 transition ${
                status === id ? meta.cls : 'bg-ink-900 text-zinc-500 ring-white/10 hover:text-zinc-300'
              }`}
            >
              {meta.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          maxLength={300}
          value={adminNote}
          onChange={(e) => setAdminNote(e.target.value)}
          placeholder="Shop note for customer (e.g. Ready at Friday locals!)"
          className="w-full rounded-xl bg-ink-900 px-3 py-2 text-xs text-white ring-1 ring-white/10 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs font-bold text-zinc-400">
              <input
                type="checkbox"
                checked={notify}
                onChange={(e) => setNotify(e.target.checked)}
                className="accent-blood-500"
              />
              Notify customer
            </label>
            {canRestock && status === 'cancelled' && (
              <label className="flex items-center gap-1.5 text-xs font-bold text-sky-300">
                <input
                  type="checkbox"
                  checked={restock}
                  onChange={(e) => setRestock(e.target.checked)}
                  className="accent-sky-400"
                />
                <RotateCcw className="h-3 w-3" />
                {isCatalog
                  ? `Restock +${order.totalCards} custom ${order.totalCards === 1 ? 'proxy' : 'proxies'}`
                  : `Restock +${order.sheets} paper & pouches`}
              </label>
            )}
          </div>

          <button
            type="button"
            disabled={busy || (!dirty && !notify)}
            onClick={save}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-blood-500 to-blood-600 px-3.5 py-1.5 text-xs font-black text-white ring-1 ring-white/15 active:scale-95 disabled:opacity-40"
          >
            <Check className="h-3.5 w-3.5" />
            {busy ? 'Saving…' : 'Save update'}
          </button>
        </div>
        {msg && <p className="text-xs font-bold text-emerald-300">{msg}</p>}
      </div>
    </li>
  );
}

function ShopCustomProxiesManager({ proxies, adminUid }) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState('');
  const [cardId, setCardId] = useState('');
  const [note, setNote] = useState('');
  const [priceStr, setPriceStr] = useState('3');
  const [quantity, setQuantity] = useState(4);
  const [acceptingOrders, setAcceptingOrders] = useState(true);
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [imgBusy, setImgBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const resetForm = () => {
    setShowForm(false);
    setEditingId(null);
    setName('');
    setCardId('');
    setNote('');
    setPriceStr('3');
    setQuantity(4);
    setAcceptingOrders(true);
    setImageDataUrl('');
    setError('');
  };

  const openNew = () => {
    resetForm();
    setShowForm(true);
  };

  const openEdit = (p) => {
    setEditingId(p.id);
    setName(p.name || '');
    setCardId(p.cardId || '');
    setNote(p.note || '');
    setPriceStr(String(p.price ?? 0));
    setQuantity(p.quantity ?? 0);
    setAcceptingOrders(p.acceptingOrders !== false);
    setImageDataUrl(p.imageDataUrl || '');
    setError('');
    setShowForm(true);
  };

  const onPickImage = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImgBusy(true);
    setError('');
    try {
      const dataUrl = await compressProxyImage(file);
      setImageDataUrl(dataUrl);
      if (!name.trim()) {
        setName(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 60));
      }
    } catch (err) {
      setError(err?.message || 'Could not process image.');
    } finally {
      setImgBusy(false);
    }
  };

  const saveProxy = async (e) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Enter a card name.');
      return;
    }
    if (!imageDataUrl) {
      setError('Upload custom card artwork first.');
      return;
    }
    const parsedPrice = Math.max(0, Number.isFinite(parseFloat(priceStr)) ? parseFloat(priceStr) : 0);
    setSaving(true);
    try {
      if (editingId) {
        await adminUpdateShopProxy(
          editingId,
          {
            name,
            cardId,
            note,
            price: parsedPrice,
            quantity,
            acceptingOrders,
            imageDataUrl
          },
          { name, logDetail: `Updated shop proxy (${formatMoney(parsedPrice)}, qty ${quantity})`, adminUid }
        );
      } else {
        await adminCreateShopProxy({
          name,
          cardId,
          note,
          price: parsedPrice,
          quantity,
          acceptingOrders,
          imageDataUrl,
          adminUid
        });
      }
      resetForm();
    } catch (err) {
      setError(err?.message || 'Could not save custom proxy. Make sure firestore.rules are published.');
    } finally {
      setSaving(false);
    }
  };

  const quickAdjustQty = async (p, nextQty) => {
    const clean = Math.max(0, Math.floor(Number(nextQty) || 0));
    if (clean === p.quantity || busyId === p.id) return;
    setBusyId(p.id);
    try {
      await adminUpdateShopProxy(p.id, { quantity: clean }, { name: p.name, adminUid });
    } catch (err) {
      alert(err?.message || 'Could not update stock.');
    } finally {
      setBusyId(null);
    }
  };

  const quickToggleAccepting = async (p) => {
    if (busyId === p.id) return;
    const next = !p.acceptingOrders;
    setBusyId(p.id);
    try {
      await adminUpdateShopProxy(
        p.id,
        { acceptingOrders: next },
        { name: p.name, logDetail: next ? 'Opened orders for custom proxy' : 'Paused orders for custom proxy', adminUid }
      );
    } catch (err) {
      alert(err?.message || 'Could not toggle order status.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-4 rounded-3xl bg-ink-850 p-4 sm:p-5 ring-1 ring-white/10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-500/20 text-violet-300 ring-1 ring-violet-400/35">
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-black">
              Shop Custom Proxies{' '}
              <span className="text-sm font-bold text-zinc-500">({proxies.length})</span>
            </h2>
            <p className="text-xs text-zinc-400">
              Add specific custom card arts with individual stock quantities and per-card order toggles.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => (showForm && !editingId ? resetForm() : openNew())}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-violet-500 to-blood-500 px-3.5 py-2 text-xs font-black text-white shadow-md shadow-violet-600/20 ring-1 ring-white/15 transition hover:brightness-110 active:scale-95"
        >
          <Plus className="h-4 w-4" />
          Add Custom Proxy
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={saveProxy}
          className="space-y-4 rounded-2xl bg-ink-900/90 p-4 ring-2 ring-violet-400/35 animate-fade-in"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-violet-200">
              {editingId ? 'Edit Custom Proxy' : 'New Shop Custom Proxy'}
            </h3>
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg p-1 text-zinc-400 hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-[150px_1fr]">
            {/* Artwork Upload */}
            <div className="space-y-2">
              <label className="group relative flex aspect-[63/88] w-full cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-white/15 bg-ink-950 text-center transition hover:border-violet-400/60">
                <input type="file" accept="image/*" className="hidden" onChange={onPickImage} />
                {imageDataUrl ? (
                  <img src={imageDataUrl} alt="Custom proxy preview" className="h-full w-full object-cover" />
                ) : (
                  <div className="space-y-1.5 p-3">
                    {imgBusy ? (
                      <Loader2 className="mx-auto h-6 w-6 animate-spin text-violet-300" />
                    ) : (
                      <ImagePlus className="mx-auto h-6 w-6 text-violet-300" />
                    )}
                    <p className="text-[11px] font-bold text-zinc-300">{imgBusy ? 'Compressing…' : 'Upload Card Art'}</p>
                  </div>
                )}
              </label>
              {imageDataUrl && (
                <label className="block cursor-pointer text-center text-[11px] font-bold text-violet-300 hover:underline">
                  <input type="file" accept="image/*" className="hidden" onChange={onPickImage} />
                  Change artwork
                </label>
              )}
            </div>

            {/* Details & Inventory Fields */}
            <div className="space-y-3">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">Card Name *</span>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value.slice(0, 80))}
                    placeholder="e.g. Gear 5 Luffy Custom Alt"
                    className="w-full rounded-xl bg-ink-850 px-3 py-2 text-xs font-bold text-white ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-400/70"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
                    Card ID / Tag (optional)
                  </span>
                  <input
                    value={cardId}
                    onChange={(e) => setCardId(e.target.value.slice(0, 40))}
                    placeholder="e.g. OP05-119 or DON!!"
                    className="w-full rounded-xl bg-ink-850 px-3 py-2 text-xs font-bold text-white ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-400/70"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
                  Short description / finish (optional)
                </span>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value.slice(0, 160))}
                  placeholder="e.g. Gold foil finish · Limited print run"
                  className="w-full rounded-xl bg-ink-850 px-3 py-2 text-xs text-zinc-200 ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-400/70"
                />
              </label>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
                    Price per card (USD)
                  </span>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-black text-zinc-400">
                      $
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.50"
                      value={priceStr}
                      onChange={(e) => setPriceStr(e.target.value)}
                      className="w-full rounded-xl bg-ink-850 py-2 pl-7 pr-3 text-xs font-black tabular-nums text-white ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-violet-400/70"
                    />
                  </div>
                </label>

                <label className="space-y-1">
                  <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
                    Quantity in stock
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(0, q - 1))}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-ink-850 text-zinc-200 ring-1 ring-white/10"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      value={quantity}
                      onChange={(e) => setQuantity(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                      className="min-w-0 flex-1 rounded-xl bg-ink-850 py-1.5 text-center text-xs font-black tabular-nums text-white ring-1 ring-white/10"
                    />
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => q + 1)}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-ink-850 text-white ring-1 ring-white/10"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </label>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl bg-ink-850 px-3 py-2.5 ring-1 ring-white/10">
                <input
                  type="checkbox"
                  checked={acceptingOrders}
                  onChange={(e) => setAcceptingOrders(e.target.checked)}
                  className="h-4 w-4 accent-emerald-400"
                />
                <span className="text-xs font-bold text-zinc-200">
                  Accepting orders for this custom proxy
                  <span className="ml-1.5 font-normal text-zinc-500">(uncheck to pause without deleting)</span>
                </span>
              </label>

              {error && <p className="text-xs font-bold text-blood-300">{error}</p>}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-xl bg-ink-800 px-3.5 py-2 text-xs font-bold text-zinc-300 ring-1 ring-white/10 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || imgBusy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-black text-ink-950 transition hover:brightness-95 disabled:opacity-40"
                >
                  <Check className="h-3.5 w-3.5" />
                  {saving ? 'Saving…' : editingId ? 'Save changes' : 'Add to shop'}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {proxies.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-white/10 bg-ink-900/50 px-4 py-7 text-center text-xs text-zinc-500">
          No custom shop proxies listed yet. Click “Add Custom Proxy” to upload specific card art players can order.
        </p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {proxies.map((p) => {
            const soldOut = p.quantity <= 0;
            const paused = !p.acceptingOrders;
            const isBusy = busyId === p.id;
            return (
              <li
                key={p.id}
                className={`flex gap-3 rounded-2xl bg-ink-900/90 p-3 ring-1 ${
                  paused ? 'ring-amber-400/30 opacity-85' : soldOut ? 'ring-blood-500/30' : 'ring-white/10'
                }`}
              >
                <img
                  src={p.imageDataUrl}
                  alt={p.name}
                  className="aspect-[63/88] w-20 shrink-0 self-start rounded-xl bg-black object-cover ring-1 ring-white/15"
                />
                <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                  <div>
                    <div className="flex items-start justify-between gap-1">
                      <p className="truncate text-sm font-black text-white">{p.name}</p>
                      <span className="shrink-0 rounded-lg bg-emerald-500/15 px-2 py-0.5 text-[11px] font-black text-emerald-300 ring-1 ring-emerald-500/30 tabular-nums">
                        {formatMoney(p.price)}
                      </span>
                    </div>
                    {p.cardId && <p className="font-mono text-[11px] font-bold text-blood-400">{p.cardId}</p>}
                    {p.note && <p className="mt-0.5 line-clamp-2 text-[11px] text-zinc-400">{p.note}</p>}
                  </div>

                  <div className="space-y-2">
                    {/* Quick Stock Stepper */}
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ring-1 ${
                          paused
                            ? 'bg-amber-400/15 text-amber-200 ring-amber-400/35'
                            : soldOut
                              ? 'bg-blood-500/15 text-blood-300 ring-blood-500/35'
                              : 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/35'
                        }`}
                      >
                        {paused ? 'Paused' : soldOut ? 'Sold out' : `${p.quantity} left`}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy || p.quantity <= 0}
                          onClick={() => quickAdjustQty(p, p.quantity - 1)}
                          aria-label={`Decrease stock for ${p.name}`}
                          className="grid h-7 w-7 place-items-center rounded-lg bg-ink-800 text-zinc-200 ring-1 ring-white/10 active:scale-95 disabled:opacity-40"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-7 text-center text-xs font-black tabular-nums text-white">{p.quantity}</span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => quickAdjustQty(p, p.quantity + 1)}
                          aria-label={`Increase stock for ${p.name}`}
                          className="grid h-7 w-7 place-items-center rounded-lg bg-ink-800 text-white ring-1 ring-white/10 active:scale-95 disabled:opacity-40"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {/* Per-Proxy Accepting Toggle + Edit + Delete */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => quickToggleAccepting(p)}
                        className={`inline-flex flex-1 items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-black ring-1 transition ${
                          p.acceptingOrders
                            ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30 hover:bg-emerald-500/25'
                            : 'bg-amber-400/15 text-amber-200 ring-amber-400/35 hover:bg-amber-400/25'
                        }`}
                      >
                        {p.acceptingOrders ? (
                          <>
                            <Pause className="h-3 w-3" /> Accepting
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3" /> Paused
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        title="Edit custom proxy"
                        aria-label={`Edit ${p.name}`}
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-ink-800 text-zinc-300 ring-1 ring-white/10 hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          confirm(`Remove "${p.name}" from the shop?`) &&
                          adminDeleteShopProxy(p.id, { name: p.name, adminUid }).catch((e) => alert(e.message))
                        }
                        title="Remove custom proxy"
                        aria-label={`Remove ${p.name}`}
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-ink-800 text-zinc-400 ring-1 ring-white/10 hover:text-blood-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function ProxyShopTab({ shop, orders, index, adminUid, onSelectUid }) {
  const [draft, setDraft] = useState(null);
  const [savingInv, setSavingInv] = useState(false);
  const [invMsg, setInvMsg] = useState('');
  const [filter, setFilter] = useState('all');
  const [shopProxies, setShopProxies] = useState([]);

  useEffect(() => subscribeShopProxies(setShopProxies), []);
  const shopProxyMap = useMemo(() => new Map(shopProxies.map((p) => [p.id, p])), [shopProxies]);

  const paper = draft?.paper ?? shop.paper;
  const pouches = draft?.pouches ?? shop.pouches;
  const ink = draft?.ink ?? shop.ink;
  const priceStr = draft?.priceStr ?? String(shop.pricePerSheet);
  const ordersClosed = draft?.ordersClosed ?? Boolean(shop.ordersClosed);

  const patchDraft = (patch) =>
    setDraft((prev) => ({
      paper: prev?.paper ?? shop.paper,
      pouches: prev?.pouches ?? shop.pouches,
      ink: prev?.ink ?? shop.ink,
      priceStr: prev?.priceStr ?? String(shop.pricePerSheet),
      ordersClosed: prev?.ordersClosed ?? Boolean(shop.ordersClosed),
      ...patch
    }));

  const setPaper = (v) => patchDraft({ paper: v });
  const setPouches = (v) => patchDraft({ pouches: v });
  const setInk = (v) => patchDraft({ ink: v });
  const setPriceStr = (v) => patchDraft({ priceStr: v });
  const setOrdersClosed = (v) => patchDraft({ ordersClosed: Boolean(v) });

  const parsedPrice = Math.max(0, Number.isFinite(parseFloat(priceStr)) ? parseFloat(priceStr) : 0);
  const invDirty =
    !shop.exists ||
    paper !== shop.paper ||
    pouches !== shop.pouches ||
    ink !== shop.ink ||
    ordersClosed !== Boolean(shop.ordersClosed) ||
    Number(parsedPrice.toFixed(2)) !== shop.pricePerSheet;

  const availSheets = availableSheetsFrom({ paper, pouches });

  const saveInventory = async () => {
    setSavingInv(true);
    setInvMsg('');
    try {
      await adminSaveShopSettings({
        paper,
        pouches,
        ink,
        pricePerSheet: parsedPrice,
        ordersClosed,
        adminUid
      });
      setDraft(null);
      setInvMsg(ordersClosed ? 'Saved — proxy orders are now paused.' : 'Saved shop inventory & pricing.');
    } catch (err) {
      setInvMsg(err?.message || 'Couldn’t save. Check Firestore rules are published.');
    } finally {
      setSavingInv(false);
    }
  };

  const pendingCount = useMemo(() => orders.filter((o) => o.status === 'pending').length, [orders]);
  const visibleOrders = useMemo(
    () => (filter === 'all' ? orders : orders.filter((o) => o.status === filter)),
    [orders, filter]
  );

  return (
    <div className="space-y-6">
      {/* ---- Materials & Pricing Inventory ---- */}
      <section className="space-y-4 rounded-3xl bg-ink-850 p-4 sm:p-5 ring-1 ring-white/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-blood-500/20 text-blood-400 ring-1 ring-blood-500/35">
              <Store className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-black">Proxy Materials & Pricing</h2>
              <p className="text-xs text-zinc-400">
                1 Paper + 1 Pouch = 1 sheet (up to {CARDS_PER_SHEET} cards). Orders auto-deduct stock when placed.
              </p>
            </div>
          </div>

          <div
            className={`rounded-full px-3 py-1 text-xs font-black ring-1 ${
              ordersClosed
                ? 'bg-amber-400/15 text-amber-200 ring-amber-400/40'
                : availSheets > 0
                  ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/35'
                  : 'bg-blood-500/15 text-blood-300 ring-blood-500/35'
            }`}
          >
            {ordersClosed
              ? `Orders paused · ${availSheets} ${availSheets === 1 ? 'sheet' : 'sheets'} in stock`
              : availSheets > 0
                ? `In stock: ${availSheets} ${availSheets === 1 ? 'sheet' : 'sheets'} (${availSheets * CARDS_PER_SHEET} cards)`
                : 'Out of stock'}
          </div>
        </div>

        {availSheets === 0 && !ordersClosed && (
          <div className="flex items-start gap-2 rounded-2xl bg-blood-500/10 p-3 text-xs text-blood-300 ring-1 ring-blood-500/30">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Shop is currently blocked from taking orders because Paper or Pouches is at 0. Add stock below and save to open
              orders.
            </span>
          </div>
        )}

        <label
          className={`flex cursor-pointer items-start gap-3 rounded-2xl p-3.5 ring-1 transition ${
            ordersClosed
              ? 'bg-amber-400/15 ring-amber-400/45'
              : 'bg-ink-900/90 ring-white/10 hover:ring-white/20'
          }`}
        >
          <input
            type="checkbox"
            checked={ordersClosed}
            onChange={(e) => setOrdersClosed(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-amber-400"
          />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-black text-white">Not taking proxy orders at this time</span>
            <span className="mt-0.5 block text-xs text-zinc-400">
              {ordersClosed
                ? 'Checked — customers cannot place new print-on-demand sheet orders until you uncheck this and save.'
                : 'Check this to temporarily pause all new print-on-demand sheet requests without changing your material counts.'}
            </span>
          </span>
        </label>

        <div className="grid gap-3 md:grid-cols-2">
          <MaterialCounter
            icon={FileText}
            label="Paper"
            sublabel="1 sheet per 9 cards"
            value={paper}
            onChange={setPaper}
          />
          <MaterialCounter
            icon={Package}
            label="Pouches"
            sublabel="1 pouch per 9 cards"
            value={pouches}
            onChange={setPouches}
          />
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {/* Ink Level (High / Medium / Low — informational only) */}
          <div className="rounded-2xl bg-ink-900/90 p-3.5 ring-1 ring-white/10">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-sm font-black text-white">
                <Droplets className="h-4 w-4 text-sky-400" /> Ink level
              </span>
              <span className="text-[11px] text-zinc-500">Tracking only · doesn’t block orders</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {INK_LEVELS.map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => setInk(lvl.id)}
                  className={`rounded-xl py-2 text-xs font-black ring-1 transition ${
                    ink === lvl.id ? lvl.cls : 'bg-ink-800 text-zinc-400 ring-white/10 hover:text-zinc-200'
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
          </div>

          {/* Price per Sheet */}
          <div className="rounded-2xl bg-ink-900/90 p-3.5 ring-1 ring-white/10">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-sm font-black text-white">
                <Layers className="h-4 w-4 text-emerald-400" /> Price per sheet (USD)
              </span>
              <span className="text-[11px] text-zinc-500">9 cards = {formatMoney(parsedPrice)}, 10 = {formatMoney(parsedPrice * 2)}</span>
            </div>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-black text-zinc-400">
                $
              </span>
              <input
                type="number"
                min={0}
                step="0.50"
                value={priceStr}
                onChange={(e) => setPriceStr(e.target.value)}
                aria-label="Price per sheet in dollars"
                className="w-full rounded-xl bg-ink-800 py-2 pl-8 pr-4 text-base font-black tabular-nums text-white ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {invMsg ? <p className="text-xs font-bold text-emerald-300">{invMsg}</p> : <span />}
          <button
            type="button"
            disabled={savingInv || !invDirty}
            onClick={saveInventory}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 px-5 py-2.5 text-xs font-black text-white shadow-lg shadow-blood-600/35 ring-1 ring-white/15 transition active:scale-95 disabled:opacity-40"
          >
            <Check className="h-4 w-4" />
            {savingInv ? 'Saving…' : 'Save inventory & pricing'}
          </button>
        </div>
      </section>

      {/* ---- Shop Custom Proxies (Specific Custom Arts with Stock & Per-Card Toggle) ---- */}
      <ShopCustomProxiesManager proxies={shopProxies} adminUid={adminUid} />

      {/* ---- Incoming Proxy Orders Queue ---- */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-black">
            Proxy Requests{' '}
            <span className="text-sm font-bold text-zinc-500">
              ({orders.length} total{pendingCount ? ` · ${pendingCount} pending` : ''})
            </span>
          </h2>
          <div className="flex flex-wrap gap-1">
            {['all', ...Object.keys(ORDER_STATUS)].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilter(st)}
                className={`rounded-xl px-2.5 py-1 text-xs font-bold ring-1 transition ${
                  filter === st
                    ? 'bg-white text-ink-900 ring-white'
                    : 'bg-ink-850 text-zinc-400 ring-white/10 hover:text-zinc-200'
                }`}
              >
                {st === 'all' ? 'All' : ORDER_STATUS[st].label}
              </button>
            ))}
          </div>
        </div>

        {visibleOrders.length === 0 ? (
          <p className="rounded-3xl bg-ink-850 p-8 text-center text-sm text-zinc-500 ring-1 ring-white/10">
            No {filter === 'all' ? '' : `${ORDER_STATUS[filter].label.toLowerCase()} `}proxy requests yet.
          </p>
        ) : (
          <ul className="space-y-3">
            {visibleOrders.map((o) => (
              <ProxyOrderCard
                key={o.id}
                order={o}
                index={index}
                shopProxyMap={shopProxyMap}
                adminUid={adminUid}
                onSelectUid={onSelectUid}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
