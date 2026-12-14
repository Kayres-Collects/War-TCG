import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Search
} from 'lucide-react';
import { useCardDb } from '../../hooks/useCardDb';
import { useInventory } from '../../inventory/context';
import { today } from '../../lib/inventory';
import CardImage from '../CardImage';
import CardScanner from '../CardScanner';
import Sheet from '../Sheet';

const FILTERS = [
  { id: 'diffs', label: 'Differences' },
  { id: 'missing', label: 'Missing' },
  { id: 'extra', label: 'Extra' },
  { id: 'matched', label: 'Matched' },
  { id: 'all', label: 'All' }
];

// Build a replacement items array for a section that preserves existing variant/condition/price/cost
// metadata for cards whose counts changed, removes cards with 0 scanned, and creates clean entries for new cards.
function buildReconciledItems(sectionItems, scannedByCard, index) {
  const byCard = new Map();
  for (const it of sectionItems) {
    if (!it.card) continue;
    const list = byCard.get(it.card) ?? [];
    list.push(it);
    byCard.set(it.card, list);
  }

  const nextItems = [];
  // Keep any unmapped/custom items that don't have a card ID untouched
  for (const it of sectionItems) {
    if (!it.card) nextItems.push(it);
  }

  for (const [cardId, targetQty] of scannedByCard) {
    if (targetQty <= 0) continue;
    const existing = byCard.get(cardId);
    if (existing?.length) {
      let remaining = targetQty;
      for (let i = 0; i < existing.length && remaining > 0; i++) {
        const it = existing[i];
        const isLast = i === existing.length - 1;
        const qty = isLast ? remaining : Math.min(it.qty, remaining);
        if (qty > 0) nextItems.push({ ...it, qty });
        remaining -= qty;
      }
    } else {
      const card = index.byId.get(cardId);
      nextItems.push({
        card: cardId,
        num: card?.baseId || cardId,
        name: card?.name || cardId,
        variant: 'Normal',
        cond: 'Near Mint',
        grade: '',
        qty: targetQty,
        price: 0,
        cost: 0,
        added: today()
      });
    }
  }

  return nextItems;
}

export default function LocationAuditSheet({ defaultSectionId = '', index, onClose }) {
  const inv = useInventory();
  const { cards } = useCardDb();
  const [sectionId, setSectionId] = useState(
    () => defaultSectionId || inv.sections[0]?.id || ''
  );
  const [scannedByCard, setScannedByCard] = useState(() => new Map()); // Map<cardId, qty>
  const [scannerOpen, setScannerOpen] = useState(false);
  const [filter, setFilter] = useState('diffs');
  const [manualQuery, setManualQuery] = useState('');
  const [confirmSync, setConfirmSync] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [syncDone, setSyncDone] = useState(false);

  const section = useMemo(
    () => inv.sections.find((s) => s.id === sectionId) ?? inv.sections[0] ?? null,
    [inv.sections, sectionId]
  );

  // Expected counts in the chosen location, aggregated per card ID (exact printing).
  const expectedByCard = useMemo(() => {
    const map = new Map();
    if (!section) return map;
    for (const it of section.items) {
      if (!it.card) continue;
      map.set(it.card, (map.get(it.card) ?? 0) + it.qty);
    }
    return map;
  }, [section]);

  const expectedTotal = useMemo(() => {
    let n = 0;
    for (const q of expectedByCard.values()) n += q;
    return n;
  }, [expectedByCard]);

  const scannedTotal = useMemo(() => {
    let n = 0;
    for (const q of scannedByCard.values()) n += q;
    return n;
  }, [scannedByCard]);

  // Where else each card lives in the user's inventory (helpful for spotting misplaced cards).
  const otherLocationsByCard = useMemo(() => {
    const map = new Map();
    for (const s of inv.sections) {
      if (s.id === section?.id) continue;
      const counts = new Map();
      for (const it of s.items) {
        if (!it.card) continue;
        counts.set(it.card, (counts.get(it.card) ?? 0) + it.qty);
      }
      for (const [cid, qty] of counts) {
        const list = map.get(cid) ?? [];
        list.push({ name: s.name, qty });
        map.set(cid, list);
      }
    }
    return map;
  }, [inv.sections, section?.id]);

  // Full comparison rows
  const { rows, summary } = useMemo(() => {
    const allIds = new Set([...expectedByCard.keys(), ...scannedByCard.keys()]);
    const list = [];
    let matchedCards = 0;
    let matchedQty = 0;
    let missingCards = 0;
    let missingQty = 0;
    let extraCards = 0;
    let extraQty = 0;

    for (const cardId of allIds) {
      const expected = expectedByCard.get(cardId) ?? 0;
      const scanned = scannedByCard.get(cardId) ?? 0;
      const diff = scanned - expected;
      const status = diff === 0 ? 'matched' : diff < 0 ? 'missing' : 'extra';

      if (status === 'matched') {
        matchedCards++;
        matchedQty += scanned;
      } else if (status === 'missing') {
        missingCards++;
        missingQty += -diff;
      } else {
        extraCards++;
        extraQty += diff;
      }

      const card = index.byId.get(cardId) ?? null;
      const fallbackItem = section?.items.find((it) => it.card === cardId);
      list.push({
        cardId,
        card,
        name: card?.name || fallbackItem?.name || cardId,
        baseId: card?.baseId || fallbackItem?.num || cardId,
        expected,
        scanned,
        diff,
        status,
        otherLocations: expected === 0 ? otherLocationsByCard.get(cardId) ?? [] : []
      });
    }

    // Sort: Extra first, then Missing (largest discrepancy first), then Matched (by baseId)
    const order = { extra: 0, missing: 1, matched: 2 };
    list.sort((a, b) => {
      if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
      if (a.status !== 'matched' && Math.abs(b.diff) !== Math.abs(a.diff)) {
        return Math.abs(b.diff) - Math.abs(a.diff);
      }
      return a.baseId.localeCompare(b.baseId) || a.cardId.localeCompare(b.cardId);
    });

    return {
      rows: list,
      summary: {
        matchedCards,
        matchedQty,
        missingCards,
        missingQty,
        extraCards,
        extraQty,
        diffCount: missingCards + extraCards
      }
    };
  }, [expectedByCard, scannedByCard, index, section, otherLocationsByCard]);

  const visibleRows = useMemo(() => {
    if (filter === 'all') return rows;
    if (filter === 'diffs') return rows.filter((r) => r.status !== 'matched');
    return rows.filter((r) => r.status === filter);
  }, [rows, filter]);

  const manualMatches = useMemo(() => {
    const q = manualQuery.trim().toLowerCase();
    if (!q) return [];
    const exact = [];
    const rest = [];
    for (const c of cards) {
      const idMatch = c.baseId.toLowerCase().includes(q) || c.id.toLowerCase().includes(q);
      const nameMatch = c.name.toLowerCase().includes(q);
      if (!idMatch && !nameMatch) continue;
      if (c.baseId.toLowerCase() === q || c.id.toLowerCase() === q) exact.push(c);
      else rest.push(c);
      if (exact.length + rest.length >= 24) break;
    }
    return [...exact, ...rest].slice(0, 12);
  }, [cards, manualQuery]);

  const adjustScanned = (cardId, delta) => {
    setSyncDone(false);
    setConfirmSync(false);
    setScannedByCard((prev) => {
      const next = new Map(prev);
      const val = (next.get(cardId) ?? 0) + delta;
      if (val <= 0) next.delete(cardId);
      else next.set(cardId, val);
      return next;
    });
  };

  const handleScanFinish = (queue) => {
    setSyncDone(false);
    setConfirmSync(false);
    setScannedByCard((prev) => {
      const next = new Map(prev);
      for (const it of queue) {
        const id = it.card.id;
        next.set(id, (next.get(id) ?? 0) + it.qty);
      }
      return next;
    });
  };

  const handleChangeLocation = (nextId) => {
    if (nextId === sectionId) return;
    if (scannedTotal > 0 && !confirm('Switch location and clear your current scanned counts?')) return;
    setSectionId(nextId);
    setScannedByCard(new Map());
    setConfirmSync(false);
    setSyncDone(false);
    setSyncError('');
  };

  const handleReset = () => {
    if (scannedTotal > 0 && !confirm('Clear all scanned counts for this audit?')) return;
    setScannedByCard(new Map());
    setConfirmSync(false);
    setSyncDone(false);
    setSyncError('');
  };

  const handleSyncLocation = async () => {
    if (!section || syncing) return;
    setSyncing(true);
    setSyncError('');
    try {
      const nextItems = buildReconciledItems(section.items, scannedByCard, index);
      await inv.importItems({
        mode: 'replace',
        targets: [{ sectionId: section.id, newName: '', items: nextItems }]
      });
      setConfirmSync(false);
      setSyncDone(true);
    } catch (err) {
      setSyncError(err?.message || 'Could not update this location. Please try again.');
    } finally {
      setSyncing(false);
    }
  };

  const auditContext = useMemo(
    () =>
      section
        ? {
            sectionName: section.name,
            expectedTotal,
            expectedByCard,
            existingScannedByCard: scannedByCard,
            existingTotal: scannedTotal,
            onFinish: handleScanFinish
          }
        : null,
    [section, expectedTotal, expectedByCard, scannedByCard, scannedTotal]
  );

  if (scannerOpen && auditContext) {
    return (
      <CardScanner
        mode="bulk"
        defaultSectionId={section?.id}
        auditContext={auditContext}
        onClose={() => setScannerOpen(false)}
      />
    );
  }

  return (
    <Sheet label="Location Audit" size="xl" accent="blue" onClose={onClose}>
      <div className="space-y-4 pt-1">
        {/* Header */}
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/35">
            <ClipboardCheck className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-black tracking-tight text-white">Location Audit</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">
              Pick a location, scan the physical cards inside it, and compare against what your database says should be there.
            </p>
          </div>
        </div>

        {/* Location Picker + Scan CTA */}
        <div className="flex flex-col gap-2.5 rounded-2xl bg-ink-850 p-3.5 ring-1 ring-white/10 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <MapPin className="h-4 w-4 shrink-0 text-sky-400" />
            <div className="min-w-0 flex-1">
              <label htmlFor="audit-location-select" className="block text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">
                Location to check
              </label>
              <select
                id="audit-location-select"
                value={section?.id || ''}
                onChange={(e) => handleChangeLocation(e.target.value)}
                className="mt-0.5 w-full truncate bg-transparent text-sm font-black text-white focus:outline-none"
              >
                {inv.sections.map((s) => {
                  const qty = s.items.reduce((n, it) => n + it.qty, 0);
                  return (
                    <option key={s.id} value={s.id} className="bg-ink-900 text-white">
                      {s.name} ({qty.toLocaleString()} {qty === 1 ? 'card' : 'cards'})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!section}
              onClick={() => setScannerOpen(true)}
              className="flex flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-sky-500 to-sky-600 px-4 py-2.5 text-xs font-black text-white shadow-md shadow-sky-600/30 ring-1 ring-white/15 transition hover:brightness-110 active:scale-95 disabled:opacity-40"
            >
              <Camera className="h-4 w-4" />
              {scannedTotal > 0 ? 'Scan more' : 'Scan cards'}
            </button>
            {scannedTotal > 0 && (
              <button
                type="button"
                onClick={handleReset}
                title="Reset scanned counts"
                aria-label="Reset scanned counts"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink-800 text-zinc-300 ring-1 ring-white/10 transition hover:bg-ink-700 hover:text-white active:scale-95"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-2xl bg-ink-850 px-3 py-2.5 ring-1 ring-white/10">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-500">Scanned / Expected</p>
            <p className="mt-0.5 text-base font-black text-white tabular-nums">
              {scannedTotal.toLocaleString()} <span className="text-xs font-bold text-zinc-500">/ {expectedTotal.toLocaleString()}</span>
            </p>
          </div>
          <div className="rounded-2xl bg-emerald-500/10 px-3 py-2.5 ring-1 ring-emerald-500/25">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-300/80">Matched</p>
            <p className="mt-0.5 text-base font-black text-emerald-300 tabular-nums">
              {summary.matchedCards} <span className="text-xs font-bold text-emerald-300/70">({summary.matchedQty} cards)</span>
            </p>
          </div>
          <div className="rounded-2xl bg-rose-500/10 px-3 py-2.5 ring-1 ring-rose-500/25">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-rose-300/80">Missing / Short</p>
            <p className="mt-0.5 text-base font-black text-rose-300 tabular-nums">
              {summary.missingCards} <span className="text-xs font-bold text-rose-300/70">(-{summary.missingQty})</span>
            </p>
          </div>
          <div className="rounded-2xl bg-amber-500/10 px-3 py-2.5 ring-1 ring-amber-400/25">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-amber-300/80">Extra / Unexpected</p>
            <p className="mt-0.5 text-base font-black text-amber-300 tabular-nums">
              {summary.extraCards} <span className="text-xs font-bold text-amber-300/70">(+{summary.extraQty})</span>
            </p>
          </div>
        </div>

        {/* Manual count search (handy for foils/desktop or quick count tweaks) */}
        <div className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={manualQuery}
              onChange={(e) => setManualQuery(e.target.value)}
              placeholder="Or type a card name / ID (e.g. OP09-093) to count manually…"
              className="w-full rounded-2xl bg-ink-850 py-2.5 pl-10 pr-4 text-xs font-medium text-white placeholder:text-zinc-500 ring-1 ring-white/10 focus:outline-none focus:ring-sky-400/50"
            />
          </div>
          {manualMatches.length > 0 && (
            <div className="max-h-44 space-y-1 overflow-y-auto rounded-2xl bg-ink-950 p-2 ring-1 ring-white/10">
              {manualMatches.map((c) => {
                const cur = scannedByCard.get(c.id) ?? 0;
                const exp = expectedByCard.get(c.id) ?? 0;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => adjustScanned(c.id, 1)}
                    className="flex w-full items-center gap-2.5 rounded-xl bg-ink-850/90 p-1.5 text-left ring-1 ring-white/5 transition hover:bg-ink-800 active:scale-[0.99]"
                  >
                    <div className="relative aspect-[63/88] w-8 shrink-0 overflow-hidden rounded-md">
                      <CardImage card={c} className="absolute inset-0" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-white">{c.name}</p>
                      <p className="text-[10px] text-zinc-400">
                        <span className="font-bold text-blood-400">{c.baseId}</span>
                        {c.isAlt ? ' · Alt' : ''} · Expected {exp} · Scanned {cur}
                      </p>
                    </div>
                    <span className="rounded-lg bg-sky-500/20 px-2 py-1 text-[11px] font-black text-sky-300 ring-1 ring-sky-400/30">
                      +1
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Perfect Match Banner */}
        {scannedTotal > 0 && summary.diffCount === 0 && (
          <div className="flex items-center gap-2.5 rounded-2xl bg-emerald-500/15 px-4 py-3 text-xs font-bold text-emerald-200 ring-1 ring-emerald-400/35">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
            <span>
              Perfect match! Everything scanned matches <strong className="text-white">{section?.name}</strong> in the database ({expectedTotal} cards).
            </span>
          </div>
        )}

        {syncDone && (
          <div className="flex items-center gap-2.5 rounded-2xl bg-emerald-500/15 px-4 py-3 text-xs font-bold text-emerald-200 ring-1 ring-emerald-400/35">
            <Check className="h-4 w-4 shrink-0 text-emerald-300" />
            <span>
              Synced! <strong className="text-white">{section?.name}</strong> now matches your scanned counts.
            </span>
          </div>
        )}

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTERS.map((f) => {
            const count =
              f.id === 'all'
                ? rows.length
                : f.id === 'diffs'
                  ? summary.diffCount
                  : f.id === 'missing'
                    ? summary.missingCards
                    : f.id === 'extra'
                      ? summary.extraCards
                      : summary.matchedCards;
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-black ring-1 transition ${
                  active
                    ? 'bg-sky-500/20 text-sky-200 ring-sky-400/50'
                    : 'bg-ink-850 text-zinc-400 ring-white/10 hover:text-zinc-200'
                }`}
              >
                <span>{f.label}</span>
                <span className="rounded-full bg-black/30 px-1.5 py-0.2 text-[10px] tabular-nums">{count}</span>
              </button>
            );
          })}
        </div>

        {/* Comparison List */}
        {visibleRows.length === 0 ? (
          <div className="rounded-2xl bg-ink-850/70 px-4 py-8 text-center ring-1 ring-white/5">
            <p className="text-xs font-bold text-zinc-400">
              {rows.length === 0
                ? 'This location is currently empty. Scan cards to check or populate it.'
                : filter === 'diffs'
                  ? 'No differences — every card matches!'
                  : `No ${filter} cards in this audit.`}
            </p>
          </div>
        ) : (
          <ul className="max-h-[42vh] space-y-1.5 overflow-y-auto pr-0.5">
            {visibleRows.map((row) => (
              <li
                key={row.cardId}
                className={`flex items-center gap-2.5 rounded-2xl bg-ink-850 p-2.5 ring-1 ${
                  row.status === 'missing'
                    ? 'ring-rose-500/25'
                    : row.status === 'extra'
                      ? 'ring-amber-400/25'
                      : 'ring-emerald-500/20'
                }`}
              >
                <div className="relative aspect-[63/88] w-10 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/10">
                  {row.card ? (
                    <CardImage card={row.card} className="absolute inset-0" />
                  ) : (
                    <div className="grid h-full w-full place-items-center bg-ink-900 text-[9px] font-bold text-zinc-500">
                      ?
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-xs font-black text-white">{row.name}</p>
                    <span
                      className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                        row.status === 'matched'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : row.status === 'missing'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-amber-400/20 text-amber-300'
                      }`}
                    >
                      {row.status === 'matched' ? 'Match' : row.diff > 0 ? `+${row.diff}` : row.diff}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                    <span className="font-bold text-blood-400">{row.baseId}</span>
                    {row.card?.isAlt ? ' · Alt' : ''} · Expected <strong className="text-zinc-200">{row.expected}</strong> · Scanned{' '}
                    <strong className="text-white">{row.scanned}</strong>
                  </p>
                  {row.otherLocations.length > 0 && (
                    <p className="mt-0.5 truncate text-[10px] font-semibold text-amber-300/90">
                      Listed in: {row.otherLocations.map((o) => `${o.name} (×${o.qty})`).join(', ')}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={row.scanned <= 0}
                    onClick={() => adjustScanned(row.cardId, -1)}
                    aria-label={`Decrease scanned count for ${row.name}`}
                    className="grid h-8 w-8 place-items-center rounded-xl bg-ink-800 text-zinc-300 ring-1 ring-white/10 transition active:scale-95 disabled:opacity-30"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-6 text-center text-xs font-black text-white tabular-nums">{row.scanned}</span>
                  <button
                    type="button"
                    onClick={() => adjustScanned(row.cardId, 1)}
                    aria-label={`Increase scanned count for ${row.name}`}
                    className="grid h-8 w-8 place-items-center rounded-xl bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/35 transition active:scale-95"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {/* Optional Reconciliation Action */}
        {section && summary.diffCount > 0 && scannedTotal > 0 && (
          <div className="rounded-2xl bg-ink-850 p-3.5 ring-1 ring-white/10 space-y-2.5">
            {!confirmSync ? (
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <p className="text-xs text-zinc-400">
                  Want to update <strong className="text-zinc-200">{section.name}</strong> to match your scanned counts?
                </p>
                <button
                  type="button"
                  onClick={() => setConfirmSync(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blood-500/20 px-3.5 py-2 text-xs font-black text-blood-200 ring-1 ring-blood-400/40 transition hover:bg-blood-500/30 hover:text-white active:scale-95"
                >
                  Sync location to scanned counts
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                  <p>
                    This will replace the card counts in <strong className="text-white">{section.name}</strong> with your{' '}
                    <strong className="text-white">{scannedTotal}</strong> scanned cards (
                    {summary.missingCards > 0 ? `${summary.missingCards} reduced/removed` : '0 removed'}
                    {summary.extraCards > 0 ? `, ${summary.extraCards} added/increased` : ''}). Other locations won’t be changed.
                  </p>
                </div>
                {syncError && <p className="text-xs font-bold text-blood-300">{syncError}</p>}
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => setConfirmSync(false)}
                    className="rounded-xl bg-ink-800 px-3.5 py-2 text-xs font-bold text-zinc-300 ring-1 ring-white/10"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={handleSyncLocation}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-blood-500 to-blood-600 px-4 py-2 text-xs font-black text-white ring-1 ring-white/15 active:scale-95 disabled:opacity-50"
                  >
                    {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    {syncing ? 'Updating…' : `Confirm & update ${section.name}`}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}
