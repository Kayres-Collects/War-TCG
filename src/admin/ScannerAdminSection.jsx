import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  ScanLine,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import CardImage from '../components/CardImage';
import { buildCardIndex } from '../lib/inventory';
import { exportScanIndexBinary, loadScanIndex } from '../lib/cardScanner';
import {
  adminBatchIndexCardsForScanner,
  adminClearAllScanMistakes,
  adminDeleteScanSample,
  adminDismissScanMistakesForCard,
  adminIndexCardForScanner,
  decodeAdminScanEntries
} from '../lib/scannerLearning';

const fieldCls =
  'w-full rounded-xl bg-ink-900/90 px-3.5 py-2 text-xs font-semibold text-white ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-sky-400/70';

function fmtAgo(ms) {
  if (!ms) return '';
  const diff = Math.max(0, Date.now() - ms);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function ScannerAdminSection({
  cards = [],
  customCards = [],
  leakedCards = [],
  scanSamples = [],
  scanMistakes = [],
  adminUid
}) {
  const cardIndex = useMemo(() => buildCardIndex(cards), [cards]);
  const [baseIndex, setBaseIndex] = useState(null);

  // Add real-world reference sample composer state
  const [cardQuery, setCardQuery] = useState('');
  const [selectedCard, setSelectedCard] = useState(null);
  const [samplePhotoUrl, setSamplePhotoUrl] = useState('');
  const [sampleNote, setSampleNote] = useState('');
  const [sampleBusy, setSampleBusy] = useState(false);

  // Batch & single indexing state
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchProgress, setBatchProgress] = useState('');
  const [indexingId, setIndexingId] = useState(null);
  const [sampleSearch, setSampleSearch] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const sampleFileRef = useRef(null);
  const composerRef = useRef(null);

  useEffect(() => {
    let active = true;
    loadScanIndex()
      .then((idx) => {
        if (active) setBaseIndex(idx);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (samplePhotoUrl && samplePhotoUrl.startsWith('blob:')) {
        URL.revokeObjectURL(samplePhotoUrl);
      }
    };
  }, [samplePhotoUrl]);

  const baseIdSet = useMemo(() => new Set(baseIndex?.ids ?? []), [baseIndex]);
  const sampleCountByCard = useMemo(() => {
    const map = new Map();
    for (const s of scanSamples) {
      map.set(s.cardId, (map.get(s.cardId) || 0) + 1);
    }
    return map;
  }, [scanSamples]);

  // Custom & Leaked cards not yet baked into scan-index.bin or live scanSamples.
  const unindexedCatalogCards = useMemo(() => {
    const combined = [...customCards, ...leakedCards];
    const seen = new Set();
    const out = [];
    for (const c of combined) {
      if (!c?.id || !c?.img || seen.has(c.id)) continue;
      seen.add(c.id);
      if (!baseIdSet.has(c.id) && !sampleCountByCard.has(c.id)) {
        out.push(c);
      }
    }
    return out;
  }, [customCards, leakedCards, baseIdSet, sampleCountByCard]);

  // Group player misscan pings by the true card (correctId), sorted by frequency.
  const groupedMistakes = useMemo(() => {
    const map = new Map();
    for (const m of scanMistakes) {
      if (!m?.correctId) continue;
      let entry = map.get(m.correctId);
      if (!entry) {
        entry = {
          correctId: m.correctId,
          correctName: m.correctName || m.correctId,
          count: 0,
          uniqueUsers: new Set(),
          guessedCounts: new Map(),
          latestMs: 0
        };
        map.set(m.correctId, entry);
      }
      entry.count += 1;
      if (m.uid) entry.uniqueUsers.add(m.uid);
      if (m.guessedId) {
        entry.guessedCounts.set(m.guessedId, (entry.guessedCounts.get(m.guessedId) || 0) + 1);
      }
      if ((m.createdMs || 0) > entry.latestMs) entry.latestMs = m.createdMs || 0;
    }
    return [...map.values()]
      .map((e) => ({
        ...e,
        userCount: e.uniqueUsers.size,
        topGuesses: [...e.guessedCounts.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
      }))
      .sort((a, b) => b.count - a.count || b.latestMs - a.latestMs);
  }, [scanMistakes]);

  // Search matches for picking a card to add a real-world photo sample for.
  const pickerMatches = useMemo(() => {
    const q = cardQuery.trim().toLowerCase();
    if (!q) return [];
    const exact = [];
    const partial = [];
    const seen = new Set();
    for (const c of cards) {
      if (seen.has(c.id)) continue;
      const idLow = c.id.toLowerCase();
      const baseLow = (c.baseId || '').toLowerCase();
      const nameLow = (c.name || '').toLowerCase();
      if (idLow === q || baseLow === q) {
        seen.add(c.id);
        exact.push(c);
      } else if (idLow.includes(q) || baseLow.includes(q) || nameLow.includes(q)) {
        seen.add(c.id);
        partial.push(c);
      }
      if (exact.length + partial.length >= 24) break;
    }
    return [...exact, ...partial].slice(0, 12);
  }, [cards, cardQuery]);

  const filteredSamples = useMemo(() => {
    const q = sampleSearch.trim().toLowerCase();
    if (!q) return scanSamples;
    return scanSamples.filter(
      (s) =>
        (s.cardId || '').toLowerCase().includes(q) ||
        (s.cardName || '').toLowerCase().includes(q) ||
        (s.note || '').toLowerCase().includes(q)
    );
  }, [scanSamples, sampleSearch]);

  const onPickSamplePhoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (samplePhotoUrl && samplePhotoUrl.startsWith('blob:')) {
      URL.revokeObjectURL(samplePhotoUrl);
    }
    setSamplePhotoUrl(URL.createObjectURL(file));
    setError('');
    setNotice('');
  };

  const handleSaveSample = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!selectedCard) {
      setError('Pick a card to add a scanner reference sample for.');
      return;
    }
    const src = samplePhotoUrl || selectedCard.img;
    if (!src) {
      setError('Upload a photo of the card or pick a card with artwork.');
      return;
    }
    setSampleBusy(true);
    try {
      await adminIndexCardForScanner({
        card: selectedCard,
        imgUrl: src,
        kind: samplePhotoUrl ? 'foil_sample' : 'catalog',
        note: sampleNote || (samplePhotoUrl ? 'Real-world photo sample' : 'Catalog artwork'),
        adminUid
      });
      setNotice(
        samplePhotoUrl
          ? `Added live real-world scanner sample for ${selectedCard.name} (${selectedCard.id}) — active immediately for all players!`
          : `Indexed ${selectedCard.name} (${selectedCard.id}) into live scanner samples!`
      );
      if (samplePhotoUrl && samplePhotoUrl.startsWith('blob:')) {
        URL.revokeObjectURL(samplePhotoUrl);
      }
      setSamplePhotoUrl('');
      setSampleNote('');
    } catch (err) {
      setError(err?.message || 'Could not index that card. Make sure firestore.rules are published.');
    } finally {
      setSampleBusy(false);
    }
  };

  const handleIndexOne = async (card) => {
    setIndexingId(card.id);
    setError('');
    setNotice('');
    try {
      await adminIndexCardForScanner({
        card,
        kind: 'catalog',
        note: card.isLeaked ? 'Leaked card' : 'Custom card',
        adminUid
      });
      setNotice(`Indexed ${card.name} (${card.id}) — now live in Card Scanner!`);
    } catch (err) {
      setError(err?.message || 'Failed to index card.');
    } finally {
      setIndexingId(null);
    }
  };

  const handleBatchIndexAll = async () => {
    if (!unindexedCatalogCards.length || batchBusy) return;
    setBatchBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await adminBatchIndexCardsForScanner(unindexedCatalogCards, {
        adminUid,
        onProgress: (cur, tot, c) => setBatchProgress(`Indexing ${cur}/${tot} (${c.id})…`)
      });
      setNotice(
        `Indexed ${res.indexed} ${res.indexed === 1 ? 'card' : 'cards'} into live scanner samples${res.failed ? ` (${res.failed} failed to load image)` : ''}!`
      );
    } catch (err) {
      setError(err?.message || 'Batch indexing failed. Make sure firestore.rules are published.');
    } finally {
      setBatchBusy(false);
      setBatchProgress('');
    }
  };

  const handleDownloadBinary = () => {
    setError('');
    setNotice('');
    try {
      if (!baseIndex) {
        setError('Base scan-index.bin is still loading — try again in a second.');
        return;
      }
      const extras = decodeAdminScanEntries(scanSamples);
      const bin = exportScanIndexBinary(baseIndex, extras);
      const blob = new Blob([bin], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'scan-index.bin';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setNotice(
        `Downloaded scan-index.bin (${(baseIndex.count + extras.length).toLocaleString()} total fingerprints, ${(bin.byteLength / 1024).toFixed(1)} KB).`
      );
    } catch (err) {
      setError(err?.message || 'Could not export scan-index.bin.');
    }
  };

  const startSampleForCard = (cardId) => {
    const card = cardIndex.byId.get(cardId);
    if (!card) return;
    setSelectedCard(card);
    setCardQuery('');
    setSampleNote('Real-world foil/sleeve sample');
    setError('');
    setNotice('');
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-5">
      <input
        ref={sampleFileRef}
        type="file"
        accept="image/*"
        onChange={onPickSamplePhoto}
        className="hidden"
      />

      {error && (
        <div className="rounded-2xl bg-blood-500/15 px-4 py-3 text-xs font-semibold text-blood-200 ring-1 ring-blood-500/35">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-2xl bg-emerald-500/15 px-4 py-3 text-xs font-semibold text-emerald-200 ring-1 ring-emerald-500/35">
          <Check className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* ---- 1. Unindexed Custom & Leaked Cards Banner ---- */}
      <section className="space-y-3 rounded-3xl bg-ink-850 p-4 sm:p-5 ring-1 ring-white/10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-black text-white">
              <ScanLine className="h-4 w-4 text-sky-400" /> Scanner Index Status
            </h2>
            <p className="text-xs text-zinc-400">
              Base <code className="font-mono text-zinc-300">scan-index.bin</code> ({baseIndex ? baseIndex.count.toLocaleString() : '…'} cards) +{' '}
              <strong className="text-sky-300">{scanSamples.length}</strong> live admin{' '}
              {scanSamples.length === 1 ? 'sample' : 'samples'} merged automatically for every player.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {unindexedCatalogCards.length > 0 && (
              <button
                type="button"
                disabled={batchBusy}
                onClick={handleBatchIndexAll}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-black text-ink-950 transition hover:bg-sky-400 active:scale-95 disabled:opacity-50"
              >
                {batchBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {batchBusy ? batchProgress || 'Indexing…' : `Index all ${unindexedCatalogCards.length} new cards`}
              </button>
            )}
            <button
              type="button"
              disabled={!baseIndex}
              onClick={handleDownloadBinary}
              className="inline-flex items-center gap-1.5 rounded-xl bg-ink-800 px-3 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-700 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5 text-emerald-400" />
              Download scan-index.bin
            </button>
          </div>
        </div>

        {unindexedCatalogCards.length > 0 ? (
          <div className="space-y-2 rounded-2xl bg-sky-500/[0.08] p-3 ring-1 ring-sky-400/25">
            <p className="text-[11px] font-black text-sky-200">
              {unindexedCatalogCards.length} custom or leaked {unindexedCatalogCards.length === 1 ? 'card is' : 'cards are'} not yet indexed in live scanner samples:
            </p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {unindexedCatalogCards.slice(0, 12).map((c) => (
                <div
                  key={c.id}
                  className="flex items-center gap-2.5 rounded-xl bg-ink-900/90 p-2 ring-1 ring-white/10"
                >
                  <div className="relative aspect-[63/88] w-9 shrink-0 overflow-hidden rounded-md">
                    <CardImage card={c} className="absolute inset-0" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-black text-white">{c.name}</p>
                    <p className="font-mono text-[10px] text-zinc-400">
                      {c.id} {c.isLeaked ? '· Leaked' : '· Custom'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={indexingId === c.id || batchBusy}
                    onClick={() => handleIndexOne(c)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-500/20 px-2.5 py-1 text-[10px] font-black text-sky-200 ring-1 ring-sky-400/35 hover:bg-sky-500/30 disabled:opacity-40"
                  >
                    {indexingId === c.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <ScanLine className="h-3 w-3" />}
                    Index
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            All custom and leaked cards are indexed for the Card Scanner.
          </p>
        )}
      </section>

      {/* ---- 2. Misscanned Cards Leaderboard (Player Pings) ---- */}
      <section className="space-y-3 rounded-3xl bg-ink-850 p-4 sm:p-5 ring-1 ring-white/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-black text-white">
              <AlertTriangle className="h-4 w-4 text-amber-300" />
              Misscanned Cards ({groupedMistakes.length} {groupedMistakes.length === 1 ? 'card' : 'cards'} · {scanMistakes.length}{' '}
              {scanMistakes.length === 1 ? 'ping' : 'pings'})
            </h2>
            <p className="text-xs text-zinc-400">
              When players tap <strong className="text-zinc-200">Wrong card?</strong> in the scanner, their correction stays private on their device and pings here so you can spot tricky foils and add official reference photos.
            </p>
          </div>
          {scanMistakes.length > 0 && (
            <button
              type="button"
              onClick={() =>
                confirm(`Clear all ${scanMistakes.length} misscan pings?`) &&
                adminClearAllScanMistakes(scanMistakes).catch((e) => setError(e.message))
              }
              className="rounded-xl bg-ink-800 px-3 py-1.5 text-xs font-bold text-zinc-400 ring-1 ring-white/10 hover:text-blood-300"
            >
              Clear all pings
            </button>
          )}
        </div>

        {groupedMistakes.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/10 bg-ink-900/40 px-4 py-6 text-center text-xs text-zinc-500">
            No misscan pings yet. Whenever a player overrides a wrong scan, the tricky card will surface here automatically.
          </p>
        ) : (
          <ul className="space-y-2">
            {groupedMistakes.map((row) => {
              const card = cardIndex.byId.get(row.correctId);
              const existingSamples = sampleCountByCard.get(row.correctId) || 0;
              return (
                <li
                  key={row.correctId}
                  className="flex flex-wrap items-center gap-3 rounded-2xl bg-ink-900/90 p-3 ring-1 ring-white/10"
                >
                  <div className="relative aspect-[63/88] w-11 shrink-0 overflow-hidden rounded-lg bg-black ring-1 ring-white/10">
                    {card && <CardImage card={card} className="absolute inset-0" />}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-black text-white">{card?.name || row.correctName}</span>
                      <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-black text-amber-300 ring-1 ring-amber-400/35 tabular-nums">
                        {row.count} {row.count === 1 ? 'override' : 'overrides'}
                      </span>
                      {existingSamples > 0 && (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black text-emerald-300 ring-1 ring-emerald-500/30 tabular-nums">
                          {existingSamples} admin {existingSamples === 1 ? 'sample' : 'samples'}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      <span className="font-mono font-bold text-blood-400">{row.correctId}</span>
                      {card?.isAlt ? ' · Alt Art' : ''} · {row.userCount} {row.userCount === 1 ? 'player' : 'players'} · {fmtAgo(row.latestMs)}
                    </p>
                    {row.topGuesses.length > 0 && (
                      <p className="text-[11px] text-zinc-500">
                        Often misread as:{' '}
                        <span className="font-mono text-zinc-300">
                          {row.topGuesses.map(([gid, cnt]) => `${gid} (${cnt}×)`).join(', ')}
                        </span>
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => startSampleForCard(row.correctId)}
                      className="inline-flex items-center gap-1 rounded-xl bg-sky-500/20 px-3 py-1.5 text-xs font-black text-sky-200 ring-1 ring-sky-400/35 hover:bg-sky-500/30"
                    >
                      <Camera className="h-3.5 w-3.5" /> Add photo sample
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        adminDismissScanMistakesForCard(row.correctId, scanMistakes).catch((e) => setError(e.message))
                      }
                      aria-label={`Dismiss pings for ${row.correctId}`}
                      className="inline-flex items-center gap-1 rounded-xl bg-ink-800 px-2.5 py-1.5 text-xs font-bold text-zinc-400 ring-1 ring-white/10 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" /> Dismiss
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ---- 3. Add Real-World Reference Sample Composer ---- */}
      <form
        ref={composerRef}
        onSubmit={handleSaveSample}
        className="space-y-4 rounded-3xl bg-ink-850 p-4 sm:p-5 ring-1 ring-white/10"
      >
        <div>
          <h2 className="flex items-center gap-2 text-base font-black text-white">
            <Plus className="h-4 w-4 text-emerald-400" /> Add Extra Scanner Sample (Shared Live)
          </h2>
          <p className="text-xs text-zinc-400">
            Upload a real-world photo of a tricky foil, SP, or sleeved card to teach the global scanner how it looks under real cameras (only the 200-byte math fingerprint is stored).
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-[180px_1fr]">
          <div className="space-y-2">
            <div className="relative mx-auto aspect-[63/88] w-40 overflow-hidden rounded-2xl bg-ink-900 ring-1 ring-white/15 lg:w-full">
              {samplePhotoUrl ? (
                <img src={samplePhotoUrl} alt="Real-world card sample" className="h-full w-full object-cover" />
              ) : selectedCard ? (
                <CardImage card={selectedCard} className="h-full w-full" />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-1.5 p-3 text-center text-zinc-500">
                  <Camera className="h-6 w-6" />
                  <span className="text-[11px] font-bold">Pick a card &amp; photo</span>
                </div>
              )}
              {samplePhotoUrl && (
                <span className="absolute left-2 top-2 rounded-md bg-emerald-500/95 px-1.5 py-0.5 text-[9px] font-black uppercase text-ink-950">
                  Photo ready
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => sampleFileRef.current?.click()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-ink-900 px-3 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-800"
            >
              <Upload className="h-3.5 w-3.5 text-sky-400" />
              {samplePhotoUrl ? 'Replace photo' : 'Upload card photo'}
            </button>
            {samplePhotoUrl && (
              <button
                type="button"
                onClick={() => setSamplePhotoUrl('')}
                className="w-full text-center text-[11px] font-bold text-zinc-400 hover:text-white"
              >
                Use catalog art instead
              </button>
            )}
          </div>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                  1. Target Card *
                </label>
                {selectedCard && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black text-emerald-300 ring-1 ring-emerald-500/30">
                    <Check className="h-3 w-3" /> {selectedCard.id} · {selectedCard.name}
                  </span>
                )}
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  type="search"
                  value={cardQuery}
                  onChange={(e) => setCardQuery(e.target.value)}
                  placeholder="Search e.g. OP13-118_p1, ST37-001, Luffy…"
                  className={`${fieldCls} pl-8`}
                />
              </div>
              {pickerMatches.length > 0 && (
                <div className="grid max-h-48 gap-1.5 overflow-y-auto pt-1 sm:grid-cols-2">
                  {pickerMatches.map((c) => (
                    <button
                      key={c.uid || c.id}
                      type="button"
                      onClick={() => {
                        setSelectedCard(c);
                        setCardQuery('');
                      }}
                      className="flex items-center gap-2 rounded-xl bg-ink-900/90 p-1.5 text-left ring-1 ring-white/10 hover:bg-ink-800 hover:ring-sky-400/40"
                    >
                      <div className="relative aspect-[63/88] w-8 shrink-0 overflow-hidden rounded">
                        <CardImage card={c} className="absolute inset-0" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-black text-white">{c.name}</p>
                        <p className="truncate font-mono text-[10px] text-zinc-400">
                          {c.id} {c.isAlt ? '· Alt' : ''}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <label className="block space-y-1">
              <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
                2. Sample Note (optional)
              </span>
              <input
                value={sampleNote}
                onChange={(e) => setSampleNote(e.target.value.slice(0, 140))}
                placeholder="e.g. Textured gold foil under shop lights"
                className={fieldCls}
              />
            </label>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={sampleBusy || !selectedCard}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-emerald-500 px-5 py-2 text-xs font-black text-ink-950 shadow-md transition hover:brightness-110 active:scale-95 disabled:opacity-40"
              >
                {sampleBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanLine className="h-4 w-4" />}
                {sampleBusy ? 'Indexing…' : samplePhotoUrl ? 'Publish Photo Sample Live' : 'Index Card Artwork Live'}
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* ---- 4. Active Live Admin Scanner Samples ---- */}
      <section className="space-y-3 rounded-3xl bg-ink-850 p-4 sm:p-5 ring-1 ring-white/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-black text-white">
            Active Live Scanner Samples ({filteredSamples.length})
          </h2>
          {scanSamples.length > 0 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                value={sampleSearch}
                onChange={(e) => setSampleSearch(e.target.value)}
                placeholder="Filter samples…"
                className="rounded-xl bg-ink-900 py-1.5 pl-8 pr-3 text-xs text-white ring-1 ring-white/10 placeholder:text-zinc-500"
              />
            </div>
          )}
        </div>

        {filteredSamples.length === 0 ? (
          <p className="rounded-2xl bg-ink-900/60 py-6 text-center text-xs text-zinc-500">
            {scanSamples.length ? 'No live scanner samples match that search.' : 'No extra admin scanner samples added yet.'}
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {filteredSamples.map((s) => {
              const card = cardIndex.byId.get(s.cardId);
              return (
                <li key={s.id} className="flex items-center gap-2.5 rounded-2xl bg-ink-900/90 p-2.5 ring-1 ring-white/10">
                  <div className="relative aspect-[63/88] w-10 shrink-0 overflow-hidden rounded-lg bg-black ring-1 ring-white/10">
                    {card && <CardImage card={card} className="absolute inset-0" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-black text-white">{card?.name || s.cardName}</p>
                    <p className="flex flex-wrap items-center gap-1 text-[10px]">
                      <span className="font-mono font-bold text-blood-400">{s.cardId}</span>
                      <span
                        className={`rounded px-1.5 py-[1px] text-[9px] font-black uppercase ${
                          s.kind === 'foil_sample'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-sky-500/20 text-sky-200'
                        }`}
                      >
                        {s.kind === 'foil_sample' ? 'Photo sample' : 'Catalog'}
                      </span>
                    </p>
                    {s.note && <p className="truncate text-[10px] text-zinc-400">{s.note}</p>}
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete sample for ${s.cardId}`}
                    onClick={() =>
                      confirm(`Remove this scanner sample for ${s.cardId}?`) &&
                      adminDeleteScanSample(s.id, {
                        cardId: s.cardId,
                        cardName: s.cardName,
                        adminUid
                      }).catch((e) => setError(e.message))
                    }
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-ink-800 text-zinc-400 ring-1 ring-white/10 hover:text-blood-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
