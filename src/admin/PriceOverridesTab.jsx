import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ExternalLink,
  Flag,
  Link2,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X
} from 'lucide-react';
import CardImage from '../components/CardImage';
import { formatPrice, formatPriceDate, getCardPrice, usePrices } from '../hooks/usePrices';
import { matchesSearch } from '../lib/cardFilter';
import {
  adminClearSyncedTempPrices,
  adminRemovePriceOverride,
  adminResolvePriceReports,
  adminSavePriceOverride,
  parsePriceReportCardId,
  parseTcgplayerProductId
} from '../lib/priceOverrides';

const SYNC_WORKFLOW_URL = 'https://github.com/Kayres-Collects/War-TCG/actions/workflows/sync-prices.yml';

function tcgSearchUrl(card) {
  const q = encodeURIComponent(`${card?.name ?? ''} ${card?.baseId ?? ''}`.trim());
  return `https://www.tcgplayer.com/search/one-piece-card-game/product?q=${q}`;
}

export default function PriceOverridesTab({ cards, index, reports = [], adminUid }) {
  const { prices, rawPrices, overrides, updatedAt, loaded, reload } = usePrices();

  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());
  const [scope, setScope] = useState('alts'); // 'alts' | 'don' | 'all'
  const [refreshing, setRefreshing] = useState(false);

  const [selectedCard, setSelectedCard] = useState(null);
  const [urlInput, setUrlInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [tempMarket, setTempMarket] = useState('');
  const [tempLow, setTempLow] = useState('');
  const [busy, setBusy] = useState(false);
  const [resolvingId, setResolvingId] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const clearedTempRef = useRef(new Set());

  useEffect(() => {
    reload().catch(() => {});
  }, [reload]);

  // Auto-clear temporary Market/Low prices from Firestore once the nightly/manual sync has picked up the pinned productId.
  useEffect(() => {
    if (!loaded) return;
    const toClear = [];
    for (const [cardId, ov] of Object.entries(overrides || {})) {
      if (!ov?.productId) continue;
      if (ov.market == null && ov.low == null) continue;
      if (rawPrices?.[cardId]?.id !== ov.productId) continue;
      const key = `${cardId}:${ov.productId}:${ov.updatedAtMs || 0}`;
      if (clearedTempRef.current.has(key)) continue;
      clearedTempRef.current.add(key);
      toClear.push(cardId);
    }
    if (!toClear.length) return;
    adminClearSyncedTempPrices({ cardIds: toClear, adminUid }).catch(() => {});
  }, [loaded, overrides, rawPrices, adminUid]);

  const handleRefreshPrices = async () => {
    setRefreshing(true);
    try {
      const fresh = await reload();
      if (selectedCard && fresh?.rawPrices?.[selectedCard.id]?.id === overrides?.[selectedCard.id]?.productId) {
        setTempMarket('');
        setTempLow('');
      }
    } finally {
      setRefreshing(false);
    }
  };

  // Group open player price reports by exact cardId (so duplicate flags collapse into 1 row).
  const openReportGroups = useMemo(() => {
    const byCard = new Map();
    for (const r of reports) {
      if (r.status !== 'open') continue;
      const cid = parsePriceReportCardId(r);
      if (!cid) continue;
      const existing = byCard.get(cid);
      if (existing) {
        existing.items.push(r);
        if (r.username && !existing.reporters.includes(r.username)) existing.reporters.push(r.username);
        if ((r.createdMs || 0) > existing.latestMs) existing.latestMs = r.createdMs || 0;
      } else {
        byCard.set(cid, {
          cardId: cid,
          card: index.byId.get(cid) ?? null,
          items: [r],
          reporters: r.username ? [r.username] : [],
          latestMs: r.createdMs || 0
        });
      }
    }
    return [...byCard.values()].sort((a, b) => b.latestMs - a.latestMs);
  }, [reports, index]);

  const openEditor = (card) => {
    const existing = overrides[card.id];
    const currentId = existing?.productId ?? rawPrices[card.id]?.id ?? '';
    const alreadySynced = Boolean(existing?.productId && rawPrices?.[card.id]?.id === existing.productId);
    setSelectedCard(card);
    setUrlInput(currentId ? String(currentId) : '');
    setNoteInput(existing?.note ?? '');
    setTempMarket(!alreadySynced && existing?.market != null ? String(existing.market) : '');
    setTempLow(!alreadySynced && existing?.low != null ? String(existing.low) : '');
    setMsg('');
    setErr('');
  };

  const searchResults = useMemo(() => {
    if (scope !== 'don' && deferredQuery.length < 2) return [];
    const out = [];
    for (const c of cards) {
      if (scope === 'alts' && !c.isAlt) continue;
      if (scope === 'don' && c.category !== 'DON!!') continue;
      if (!deferredQuery || matchesSearch(c, deferredQuery)) {
        out.push(c);
        if (out.length >= 60) break;
      }
    }
    return out;
  }, [cards, deferredQuery, scope]);

  const overrideList = useMemo(() => {
    return Object.entries(overrides || {})
      .map(([cardId, ov]) => ({
        cardId,
        ...ov,
        card: index.byId.get(cardId) ?? null,
        synced: rawPrices?.[cardId]?.id === ov.productId,
        live: getCardPrice(prices, cardId)
      }))
      .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0) || a.cardId.localeCompare(b.cardId));
  }, [overrides, index, rawPrices, prices]);

  const parsedPid = parseTcgplayerProductId(urlInput);
  const selectedCurrent = selectedCard ? getCardPrice(prices, selectedCard.id) : null;
  const selectedOverride = selectedCard ? overrides[selectedCard.id] ?? null : null;

  const saveOverride = async (e) => {
    e.preventDefault();
    if (!selectedCard || !parsedPid) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await adminSavePriceOverride({
        cardId: selectedCard.id,
        cardName: selectedCard.name,
        productId: parsedPid,
        market: tempMarket.trim() === '' ? null : Number(tempMarket),
        low: tempLow.trim() === '' ? null : Number(tempLow),
        note: noteInput,
        adminUid
      });
      // Automatically resolve any open player price reports for this card.
      const matchingGroup = openReportGroups.find((g) => g.cardId === selectedCard.id);
      if (matchingGroup?.items.length) {
        await adminResolvePriceReports({
          reports: matchingGroup.items,
          status: 'resolved',
          adminNote: `Pinned to TCGplayer #${parsedPid}`,
          adminUid
        }).catch(() => {});
      }
      setMsg(`Pinned ${selectedCard.id} to TCGplayer #${parsedPid}. Link updated live; prices auto-sync nightly.`);
    } catch (e2) {
      setErr(e2?.message || 'Could not save override. Check Firestore rules are published.');
    } finally {
      setBusy(false);
    }
  };

  const dismissReportGroup = async (group) => {
    setResolvingId(group.cardId);
    try {
      await adminResolvePriceReports({
        reports: group.items,
        status: 'dismissed',
        adminNote: 'Dismissed from Prices tab',
        adminUid
      });
    } finally {
      setResolvingId('');
    }
  };

  const removeOverride = async (cardId, cardName) => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await adminRemovePriceOverride({ cardId, cardName, adminUid });
      if (selectedCard?.id === cardId) {
        const autoId = rawPrices?.[cardId]?.id ?? '';
        setUrlInput(autoId ? String(autoId) : '');
        setNoteInput('');
        setTempMarket('');
        setTempLow('');
      }
      setMsg(`Removed override for ${cardId}.`);
    } catch (e2) {
      setErr(e2?.message || 'Could not remove override.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* ---- Player-Reported Price / Link Issues ---- */}
      {openReportGroups.length > 0 && (
        <section className="space-y-3 rounded-3xl bg-amber-400/10 p-4 sm:p-5 ring-1 ring-amber-400/35">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-black text-amber-100">
              <Flag className="h-4 w-4 text-amber-300" />
              Reported Price / Link Issues{' '}
              <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-black text-ink-950">
                {openReportGroups.length}
              </span>
            </h2>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {openReportGroups.map((g) => {
              const info = getCardPrice(prices, g.cardId);
              const busyDismiss = resolvingId === g.cardId;
              return (
                <li
                  key={g.cardId}
                  className="flex items-center gap-3 rounded-2xl bg-ink-900/90 p-2.5 ring-1 ring-white/10"
                >
                  {g.card ? (
                    <div className="relative aspect-[63/88] w-11 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/15">
                      <CardImage card={g.card} className="absolute inset-0" />
                    </div>
                  ) : (
                    <div className="grid aspect-[63/88] w-11 shrink-0 place-items-center rounded-lg bg-ink-800 text-[10px] font-bold text-zinc-500">
                      ?
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-black text-blood-400">{g.cardId}</span>
                      {g.items.length > 1 && (
                        <span className="rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-black text-amber-300">
                          {g.items.length} flags
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs font-bold text-white">{g.card?.name || g.cardId}</p>
                    <p className="truncate text-[11px] text-zinc-400">
                      {info?.productId ? `#${info.productId} · ${formatPrice(info.market)}` : 'No current price'}
                      {g.reporters.length > 0 && ` · by ${g.reporters.slice(0, 2).join(', ')}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    {g.card && (
                      <button
                        type="button"
                        onClick={() => openEditor(g.card)}
                        className="rounded-xl bg-gradient-to-b from-blood-500 to-blood-600 px-3 py-1.5 text-[11px] font-black text-white ring-1 ring-white/15 active:scale-95"
                      >
                        Fix
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyDismiss}
                      onClick={() => dismissReportGroup(g)}
                      className="rounded-xl bg-ink-800 px-2.5 py-1 text-[11px] font-bold text-zinc-400 ring-1 ring-white/10 hover:text-white disabled:opacity-40"
                    >
                      {busyDismiss ? '…' : 'Dismiss'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* ---- Header & Sync Info ---- */}
      <section className="space-y-4 rounded-3xl bg-ink-850 p-4 sm:p-5 ring-1 ring-white/10">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/35">
              <Tag className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-black">TCGplayer Price Overrides</h2>
              <p className="text-xs text-zinc-400">
                Pin any card to its exact TCGplayer product page so automatic daily price updates always pull the right listing.
                {updatedAt && <span className="ml-1 text-zinc-500">· Last sync {formatPriceDate(updatedAt)}</span>}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={refreshing}
              onClick={handleRefreshPrices}
              className="inline-flex items-center gap-1.5 rounded-xl bg-ink-800 px-3 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700 active:scale-95 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-sky-300 ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? 'Refreshing…' : 'Refresh prices'}
            </button>
            <a
              href={SYNC_WORKFLOW_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-ink-800 px-3 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700"
            >
              <RefreshCw className="h-3.5 w-3.5 text-emerald-300" />
              Run price sync now
              <ExternalLink className="h-3 w-3 text-zinc-400" />
            </a>
          </div>
        </div>

        {/* ---- Card Search ---- */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search card name or ID (e.g. OP09-093, Shanks, Luffy)"
              className="w-full rounded-2xl bg-ink-900/90 py-2.5 pl-10 pr-9 text-sm text-white ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full bg-ink-700 p-1 text-zinc-300 hover:bg-ink-600"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
          <div className="flex shrink-0 rounded-2xl bg-ink-900/90 p-1 ring-1 ring-white/10">
            {[
              ['alts', 'Alt arts'],
              ['don', 'DON!!'],
              ['all', 'All']
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setScope(id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-black transition ${
                  scope === id ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/40' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* ---- Selected Card Editor ---- */}
        {selectedCard && (
          <form
            onSubmit={saveOverride}
            className="space-y-4 rounded-2xl bg-ink-900/95 p-4 ring-1 ring-emerald-500/35 animate-fade-in"
          >
            <div className="flex flex-wrap items-start gap-4">
              <div className="relative aspect-[63/88] w-20 shrink-0 overflow-hidden rounded-xl ring-1 ring-white/15 shadow-lg">
                <CardImage card={selectedCard} className="absolute inset-0" />
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-black text-blood-400">{selectedCard.id}</span>
                      {selectedCard.isAlt && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                          <Sparkles className="h-2.5 w-2.5" /> Alt
                        </span>
                      )}
                      {selectedOverride && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          Pinned
                        </span>
                      )}
                    </div>
                    <h3 className="truncate text-base font-black text-white">{selectedCard.name}</h3>
                    <p className="text-xs text-zinc-500">
                      {selectedCard.rarity} · {selectedCard.packTitle || selectedCard.packId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCard(null)}
                    aria-label="Close editor"
                    className="rounded-xl p-1.5 text-zinc-400 hover:bg-white/5 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                  {selectedCurrent?.productId ? (
                    <a
                      href={`https://www.tcgplayer.com/product/${selectedCurrent.productId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl bg-ink-800 px-2.5 py-1 font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700"
                    >
                      Current: #{selectedCurrent.productId} ({formatPrice(selectedCurrent.market)} / Low{' '}
                      {formatPrice(selectedCurrent.low)})
                      <ExternalLink className="h-3 w-3 text-zinc-400" />
                    </a>
                  ) : (
                    <span className="rounded-xl bg-ink-800 px-2.5 py-1 font-bold text-zinc-400 ring-1 ring-white/10">
                      No current match
                    </span>
                  )}

                  <a
                    href={tcgSearchUrl(selectedCard)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-xl bg-sky-500/15 px-2.5 py-1 font-bold text-sky-300 ring-1 ring-sky-500/35 hover:bg-sky-500/25"
                  >
                    Find on TCGplayer
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="tcg-url-input" className="mb-1 block text-xs font-bold text-zinc-300">
                  Correct TCGplayer URL or Product ID
                </label>
                <div className="relative">
                  <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="tcg-url-input"
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://www.tcgplayer.com/product/564821/... or 564821"
                    className="w-full rounded-xl bg-ink-800 py-2.5 pl-10 pr-3 font-mono text-xs text-white ring-1 ring-white/10 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-emerald-400/70"
                  />
                </div>
                {urlInput.trim() && (
                  <p className="mt-1.5 text-[11px]">
                    {parsedPid ? (
                      <a
                        href={`https://www.tcgplayer.com/product/${parsedPid}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-emerald-300 hover:underline"
                      >
                        Parsed product #{parsedPid} · Test link on TCGplayer
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="font-semibold text-blood-300">
                        Couldn’t read a product ID — paste a URL containing /product/123456 or just the number.
                      </span>
                    )}
                  </p>
                )}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3">
                <label className="block text-[11px] font-bold text-zinc-400 sm:col-span-1">
                  Note (optional)
                  <input
                    type="text"
                    maxLength={120}
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="e.g. Manga Rare, SP"
                    className="mt-1 w-full rounded-xl bg-ink-800 px-3 py-2 text-xs text-white ring-1 ring-white/10 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-emerald-400/70"
                  />
                </label>
                <label className="block text-[11px] font-bold text-zinc-400">
                  Temp Market $ (optional)
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={tempMarket}
                    onChange={(e) => setTempMarket(e.target.value)}
                    placeholder="Auto on next sync"
                    className="mt-1 w-full rounded-xl bg-ink-800 px-3 py-2 text-xs tabular-nums text-white ring-1 ring-white/10 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-emerald-400/70"
                  />
                </label>
                <label className="block text-[11px] font-bold text-zinc-400">
                  Temp Low $ (optional)
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={tempLow}
                    onChange={(e) => setTempLow(e.target.value)}
                    placeholder="Auto on next sync"
                    className="mt-1 w-full rounded-xl bg-ink-800 px-3 py-2 text-xs tabular-nums text-white ring-1 ring-white/10 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-emerald-400/70"
                  />
                </label>
              </div>
            </div>

            {err && <p className="text-xs font-bold text-blood-300">{err}</p>}
            {msg && <p className="text-xs font-bold text-emerald-300">{msg}</p>}

            <div className="flex flex-wrap items-center justify-between gap-2">
              {selectedOverride ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => removeOverride(selectedCard.id, selectedCard.name)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-ink-800 px-3 py-2 text-xs font-bold text-blood-300 ring-1 ring-blood-500/30 hover:bg-blood-500/15 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove override
                </button>
              ) : (
                <span />
              )}

              <button
                type="submit"
                disabled={busy || !parsedPid}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 px-4 py-2 text-xs font-black text-white shadow-lg shadow-blood-600/35 ring-1 ring-white/15 active:scale-95 disabled:opacity-40"
              >
                <Check className="h-4 w-4" />
                {busy ? 'Saving…' : 'Save TCGplayer override'}
              </button>
            </div>
          </form>
        )}

        {/* ---- Search Results ---- */}
        {(scope === 'don' || deferredQuery.length >= 2) && (
          searchResults.length === 0 ? (
            <p className="py-4 text-center text-xs text-zinc-500">
              No {scope === 'alts' ? 'alt-art ' : scope === 'don' ? 'DON!! ' : ''}cards match “{query}”.
              {scope !== 'all' && (
                <button type="button" onClick={() => setScope('all')} className="ml-1.5 font-bold text-sky-300 hover:underline">
                  Search all cards
                </button>
              )}
            </p>
          ) : (
            <ul className="grid max-h-80 gap-1.5 overflow-y-auto overscroll-contain sm:grid-cols-2">
              {searchResults.map((c) => {
                const info = getCardPrice(prices, c.id);
                const pinned = Boolean(overrides[c.id]);
                const active = selectedCard?.id === c.id;
                return (
                  <li key={c.uid}>
                    <button
                      type="button"
                      onClick={() => openEditor(c)}
                      className={`flex w-full items-center gap-2.5 rounded-2xl p-2 text-left ring-1 transition ${
                        active
                          ? 'bg-emerald-500/15 ring-emerald-400/50'
                          : 'bg-ink-900/90 ring-white/5 hover:bg-ink-800 hover:ring-white/15'
                      }`}
                    >
                      <div className="relative aspect-[63/88] w-10 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/15">
                        <CardImage card={c} className="absolute inset-0" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-black text-white">{c.name}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-mono font-bold text-blood-400">{c.id}</span>
                          {c.isAlt && <span className="text-amber-300">Alt</span>}
                          {pinned && (
                            <span className="rounded bg-emerald-500/15 px-1 py-0.5 text-[9px] font-black text-emerald-300">
                              Pinned
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xs font-black tabular-nums text-emerald-300">{formatPrice(info?.market)}</p>
                        <p className="font-mono text-[10px] text-zinc-500">{info?.productId ? `#${info.productId}` : '—'}</p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )
        )}
      </section>

      {/* ---- Active Pinned Overrides ---- */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-black">
            Pinned Overrides <span className="text-sm font-bold text-zinc-500">({overrideList.length})</span>
          </h2>
        </div>

        {overrideList.length === 0 ? (
          <p className="rounded-3xl bg-ink-850 p-8 text-center text-sm text-zinc-500 ring-1 ring-white/10">
            No manual TCGplayer overrides yet. Search a card above to pin it to its exact TCGplayer listing.
          </p>
        ) : (
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {overrideList.map((ov) => (
              <li
                key={ov.cardId}
                className="flex items-center gap-3 rounded-2xl bg-ink-850 p-3 ring-1 ring-white/10"
              >
                {ov.card ? (
                  <div className="relative aspect-[63/88] w-12 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/15">
                    <CardImage card={ov.card} className="absolute inset-0" />
                  </div>
                ) : (
                  <div className="grid aspect-[63/88] w-12 shrink-0 place-items-center rounded-lg bg-ink-900 text-[10px] font-bold text-zinc-500">
                    ?
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs font-black text-blood-400">{ov.cardId}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ring-1 ${
                        ov.synced
                          ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'
                          : 'bg-amber-400/15 text-amber-200 ring-amber-400/35'
                      }`}
                    >
                      {ov.synced ? 'Synced' : 'Pending sync'}
                    </span>
                  </div>
                  <p className="truncate text-xs font-bold text-white">{ov.card?.name || ov.cardId}</p>
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <a
                      href={`https://www.tcgplayer.com/product/${ov.productId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono font-bold text-sky-300 hover:underline"
                    >
                      #{ov.productId}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <span className="font-bold tabular-nums text-emerald-300">
                      {formatPrice(ov.live?.market)} / Low {formatPrice(ov.live?.low)}
                    </span>
                  </div>
                  {ov.note && <p className="truncate text-[11px] text-zinc-500">{ov.note}</p>}
                </div>

                <div className="flex shrink-0 flex-col gap-1">
                  {ov.card && (
                    <button
                      type="button"
                      onClick={() => openEditor(ov.card)}
                      className="rounded-xl bg-ink-800 px-2.5 py-1 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700"
                    >
                      Edit
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove override for ${ov.cardId}`}
                    onClick={() =>
                      confirm(`Remove TCGplayer override for ${ov.cardId}?`) &&
                      removeOverride(ov.cardId, ov.card?.name || '').catch(() => {})
                    }
                    className="grid place-items-center rounded-xl p-1.5 text-zinc-500 hover:bg-white/5 hover:text-blood-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
