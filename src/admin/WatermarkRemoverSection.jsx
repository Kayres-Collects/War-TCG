import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eraser,
  Layers,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
  ZoomIn
} from 'lucide-react';
import { removeCardWatermark } from '../lib/watermarkRemover';

function cleanDownloadName(filename) {
  const base = String(filename || 'card').replace(/\.[^.]+$/, '');
  return `${base}_clean.png`;
}

function triggerDownload(dataUrl, filename) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export default function WatermarkRemoverSection({ onSendToLeaked, onSendToCustom }) {
  const fileInputRef = useRef(null);
  const [items, setItems] = useState([]);
  const [dragging, setDragging] = useState(false);
  const [busyCount, setBusyCount] = useState(0);
  const [zoomItem, setZoomItem] = useState(null);
  const objectUrlsRef = useRef(new Set());

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      for (const u of urls) URL.revokeObjectURL(u);
      urls.clear();
    };
  }, []);

  const processFiles = async (fileList) => {
    const files = Array.from(fileList || []).filter((f) => f && f.type.startsWith('image/'));
    if (files.length === 0) return;

    const created = files.map((file) => {
      const originalUrl = URL.createObjectURL(file);
      objectUrlsRef.current.add(originalUrl);
      return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        name: file.name || 'pasted-card.png',
        originalUrl,
        status: 'processing',
        cleaned: false,
        matched: false,
        forced: false,
        reason: '',
        hiResDataUrl: null,
        compressedDataUrl: null,
        originalDimensions: null
      };
    });

    setItems((prev) => [...created, ...prev]);
    setBusyCount((n) => n + created.length);

    for (const entry of created) {
      try {
        const res = await removeCardWatermark(entry.file, { force: false });
        setItems((prev) =>
          prev.map((it) =>
            it.id === entry.id
              ? {
                  ...it,
                  status: res.cleaned ? 'cleaned' : 'skipped',
                  cleaned: res.cleaned,
                  matched: res.matched,
                  forced: res.forced,
                  reason: res.reason || '',
                  hiResDataUrl: res.hiResDataUrl || null,
                  compressedDataUrl: res.compressedDataUrl || null,
                  originalDimensions: res.originalDimensions || null
                }
              : it
          )
        );
      } catch (err) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === entry.id
              ? {
                  ...it,
                  status: 'error',
                  reason: err?.message || 'Could not process image.'
                }
              : it
          )
        );
      } finally {
        setBusyCount((n) => Math.max(0, n - 1));
      }
    }
  };

  // Support Ctrl+V pasting card screenshots/images directly on this tab
  useEffect(() => {
    const onPaste = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const files = [];
      for (const item of e.clipboardData?.items || []) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        processFiles(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const handleForceRemove = async (id) => {
    const target = items.find((it) => it.id === id);
    if (!target) return;

    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, status: 'processing', reason: '' } : it)));
    setBusyCount((n) => n + 1);
    try {
      const res = await removeCardWatermark(target.file, { force: true });
      setItems((prev) =>
        prev.map((it) =>
          it.id === id
            ? {
                ...it,
                status: res.cleaned ? 'cleaned' : 'skipped',
                cleaned: res.cleaned,
                matched: res.matched,
                forced: res.forced,
                reason: res.reason || '',
                hiResDataUrl: res.hiResDataUrl || null,
                compressedDataUrl: res.compressedDataUrl || null,
                originalDimensions: res.originalDimensions || null
              }
            : it
        )
      );
    } catch (err) {
      setItems((prev) =>
        prev.map((it) =>
          it.id === id ? { ...it, status: 'error', reason: err?.message || 'Could not process image.' } : it
        )
      );
    } finally {
      setBusyCount((n) => Math.max(0, n - 1));
    }
  };

  const removeItem = (id) => {
    setItems((prev) => {
      const hit = prev.find((it) => it.id === id);
      if (hit?.originalUrl) {
        URL.revokeObjectURL(hit.originalUrl);
        objectUrlsRef.current.delete(hit.originalUrl);
      }
      return prev.filter((it) => it.id !== id);
    });
    if (zoomItem?.id === id) setZoomItem(null);
  };

  const clearAll = () => {
    for (const it of items) {
      if (it.originalUrl) {
        URL.revokeObjectURL(it.originalUrl);
        objectUrlsRef.current.delete(it.originalUrl);
      }
    }
    setItems([]);
    setZoomItem(null);
  };

  const cleanedItems = items.filter((it) => it.cleaned && it.hiResDataUrl);
  const skippedCount = items.filter((it) => it.status === 'skipped').length;

  const handleDownloadAll = () => {
    cleanedItems.forEach((it, idx) => {
      setTimeout(() => {
        triggerDownload(it.hiResDataUrl, cleanDownloadName(it.name));
      }, idx * 140);
    });
  };

  return (
    <div className="space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          processFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Header & Dropzone */}
      <section className="space-y-4 rounded-3xl bg-ink-850 p-4 sm:p-5 ring-1 ring-white/10">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-black text-white">
              <Eraser className="h-4 w-4 text-emerald-400" />
              SAMPLE Watermark Remover
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Clean Bandai’s semi-transparent <span className="font-bold text-zinc-200">SAMPLE</span> watermark off leaked cards and missing promos right in your browser, then send the clean art straight into Leaked Cards or Promos &amp; Missing — or download the 600×838 PNG.
            </p>
          </div>
          {items.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {cleanedItems.length > 1 && (
                <button
                  type="button"
                  onClick={handleDownloadAll}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 py-1.5 text-xs font-black text-emerald-300 ring-1 ring-emerald-500/35 transition hover:bg-emerald-500/25"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download all ({cleanedItems.length})
                </button>
              )}
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex items-center gap-1.5 rounded-xl bg-ink-800 px-3 py-1.5 text-xs font-bold text-zinc-300 ring-1 ring-white/10 transition hover:bg-ink-700 hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear all
              </button>
            </div>
          )}
        </div>

        {/* Drag-and-drop upload zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            processFiles(e.dataTransfer?.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
            dragging
              ? 'border-emerald-400 bg-emerald-500/10'
              : 'border-white/15 bg-ink-900/60 hover:border-emerald-400/50 hover:bg-ink-900'
          }`}
        >
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30">
            {busyCount > 0 ? <Loader2 className="h-6 w-6 animate-spin" /> : <Upload className="h-6 w-6" />}
          </span>
          <div className="space-y-1">
            <p className="text-sm font-black text-white">
              {busyCount > 0 ? `Cleaning ${busyCount} ${busyCount === 1 ? 'card' : 'cards'}…` : 'Drop card images here, click to browse, or paste (Ctrl+V)'}
            </p>
            <p className="text-[11px] text-zinc-400">
              Supports single or batch uploads · Works best on official 600×838 or high-res (868×1213) Bandai PNG/JPG art · 100% local in your browser
            </p>
          </div>
        </div>

        {items.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-zinc-400">
            <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-emerald-300 ring-1 ring-emerald-500/30">
              {cleanedItems.length} cleaned
            </span>
            {skippedCount > 0 && (
              <span className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-amber-300 ring-1 ring-amber-500/30">
                {skippedCount} skipped
              </span>
            )}
            <span className="text-zinc-500">
              Click any card preview to zoom and inspect before/after.
            </span>
          </div>
        )}
      </section>

      {/* Processed Cards Grid */}
      {items.length > 0 && (
        <div className="grid gap-4 xl:grid-cols-2">
          {items.map((item) => (
            <article
              key={item.id}
              className="flex flex-col gap-3 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10"
            >
              {/* Card header */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-black text-white">{item.name}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-black uppercase tracking-wider">
                    {item.status === 'processing' && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-0.5 text-sky-300 ring-1 ring-sky-400/30">
                        <Loader2 className="h-3 w-3 animate-spin" /> Processing…
                      </span>
                    )}
                    {item.status === 'cleaned' && !item.forced && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-emerald-300 ring-1 ring-emerald-400/30">
                        <CheckCircle2 className="h-3 w-3" /> Watermark removed
                      </span>
                    )}
                    {item.status === 'cleaned' && item.forced && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-amber-300 ring-1 ring-amber-400/30">
                        <Wand2 className="h-3 w-3" /> Forced removal
                      </span>
                    )}
                    {item.status === 'skipped' && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-zinc-700/60 px-2 py-0.5 text-zinc-300 ring-1 ring-white/10">
                        <AlertTriangle className="h-3 w-3 text-amber-400" /> Skipped
                      </span>
                    )}
                    {item.status === 'error' && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-blood-500/15 px-2 py-0.5 text-blood-300 ring-1 ring-blood-400/30">
                        <AlertTriangle className="h-3 w-3" /> Error
                      </span>
                    )}
                    {item.originalDimensions && (
                      <span className="rounded-md bg-ink-900 px-2 py-0.5 font-mono text-zinc-400 ring-1 ring-white/5">
                        {item.originalDimensions.width}×{item.originalDimensions.height}
                        {item.cleaned &&
                        (item.originalDimensions.width !== 600 || item.originalDimensions.height !== 838)
                          ? ' → 600×838'
                          : ''}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeItem(item.id)}
                  aria-label="Remove from list"
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-white/5 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Before / After Preview */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setZoomItem(item)}
                  className="group relative overflow-hidden rounded-2xl bg-black ring-1 ring-white/10"
                >
                  <span className="absolute left-2 top-2 z-10 rounded-md bg-black/80 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-zinc-300 ring-1 ring-white/15">
                    Before
                  </span>
                  <img
                    src={item.originalUrl}
                    alt={`${item.name} original`}
                    className="aspect-[600/838] w-full object-contain"
                  />
                  <span className="pointer-events-none absolute bottom-2 right-2 grid h-7 w-7 place-items-center rounded-full bg-black/75 text-white opacity-0 ring-1 ring-white/20 transition group-hover:opacity-100">
                    <ZoomIn className="h-3.5 w-3.5" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => item.hiResDataUrl && setZoomItem(item)}
                  disabled={!item.hiResDataUrl}
                  className="group relative overflow-hidden rounded-2xl bg-black ring-1 ring-white/10 disabled:cursor-default"
                >
                  <span
                    className={`absolute left-2 top-2 z-10 rounded-md px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider ring-1 ${
                      item.cleaned
                        ? 'bg-emerald-500/90 text-ink-950 ring-emerald-300/40'
                        : 'bg-black/80 text-zinc-400 ring-white/15'
                    }`}
                  >
                    After
                  </span>
                  {item.hiResDataUrl ? (
                    <>
                      <img
                        src={item.hiResDataUrl}
                        alt={`${item.name} cleaned`}
                        className="aspect-[600/838] w-full object-contain"
                      />
                      <span className="pointer-events-none absolute bottom-2 right-2 grid h-7 w-7 place-items-center rounded-full bg-black/75 text-white opacity-0 ring-1 ring-white/20 transition group-hover:opacity-100">
                        <ZoomIn className="h-3.5 w-3.5" />
                      </span>
                    </>
                  ) : (
                    <div className="flex aspect-[600/838] w-full flex-col items-center justify-center gap-2 p-3 text-center text-[11px] text-zinc-400">
                      {item.status === 'processing' ? (
                        <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
                      ) : (
                        <>
                          <AlertTriangle className="h-5 w-5 text-amber-400" />
                          <p className="leading-snug">{item.reason || 'Unchanged'}</p>
                        </>
                      )}
                    </div>
                  )}
                </button>
              </div>

              {/* Actions */}
              {item.cleaned && item.hiResDataUrl ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {onSendToLeaked && (
                    <button
                      type="button"
                      onClick={() =>
                        onSendToLeaked({
                          hiResDataUrl: item.hiResDataUrl,
                          compressedDataUrl: item.compressedDataUrl,
                          filename: item.name
                        })
                      }
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-fuchsia-500/20 px-3 py-2 text-xs font-black text-fuchsia-200 ring-1 ring-fuchsia-400/35 transition hover:bg-fuchsia-500/30 active:scale-[0.98]"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Use in Leaked Cards
                    </button>
                  )}
                  {onSendToCustom && (
                    <button
                      type="button"
                      onClick={() =>
                        onSendToCustom({
                          hiResDataUrl: item.hiResDataUrl,
                          compressedDataUrl: item.compressedDataUrl,
                          filename: item.name
                        })
                      }
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blood-500/20 px-3 py-2 text-xs font-black text-blood-200 ring-1 ring-blood-400/35 transition hover:bg-blood-500/30 active:scale-[0.98]"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Use in Promos / Missing
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => triggerDownload(item.hiResDataUrl, cleanDownloadName(item.name))}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-ink-800 px-3 py-2 text-xs font-black text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-700 hover:text-white active:scale-[0.98]"
                  >
                    <Download className="h-3.5 w-3.5 text-emerald-400" />
                    PNG
                  </button>
                </div>
              ) : item.status === 'skipped' ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <p className="text-[11px] text-zinc-400">
                    Think it still has a Bandai SAMPLE watermark?
                  </p>
                  <button
                    type="button"
                    onClick={() => handleForceRemove(item.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 py-1.5 text-xs font-black text-amber-300 ring-1 ring-amber-400/35 transition hover:bg-amber-500/25"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    Force remove anyway
                  </button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}

      {/* Before / After Full-Screen Zoom Modal */}
      {zoomItem && (
        <div
          onClick={() => setZoomItem(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl space-y-3 rounded-3xl bg-ink-900 p-4 ring-1 ring-white/15"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-black text-white">{zoomItem.name}</p>
              <button
                type="button"
                onClick={() => setZoomItem(null)}
                aria-label="Close zoom"
                className="grid h-8 w-8 place-items-center rounded-xl bg-ink-800 text-zinc-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className={`grid gap-3 ${zoomItem.hiResDataUrl ? 'sm:grid-cols-2' : ''}`}>
              <div className="space-y-1.5">
                <p className="text-center text-[10px] font-black uppercase tracking-wider text-zinc-400">Before</p>
                <img
                  src={zoomItem.originalUrl}
                  alt="Before"
                  className="mx-auto max-h-[72vh] rounded-2xl object-contain ring-1 ring-white/10"
                />
              </div>
              {zoomItem.hiResDataUrl && (
                <div className="space-y-1.5">
                  <p className="text-center text-[10px] font-black uppercase tracking-wider text-emerald-300">After</p>
                  <img
                    src={zoomItem.hiResDataUrl}
                    alt="After"
                    className="mx-auto max-h-[72vh] rounded-2xl object-contain ring-1 ring-emerald-400/25"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
