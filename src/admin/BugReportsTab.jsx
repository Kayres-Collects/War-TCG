import { useMemo, useState } from 'react';
import { Bug, Check, Download, Image, Search, Trash2, X } from 'lucide-react';
import { BUG_CATEGORIES, BUG_STATUS, adminUpdateBugReport, deleteBugReport } from '../lib/bugReports';

const CAT_LABEL = Object.fromEntries(BUG_CATEGORIES.map((c) => [c.id, c.label]));

function fmtTime(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function ReportCard({ report, adminUid, onSelectUid }) {
  const [status, setStatus] = useState(report.status || 'open');
  const [note, setNote] = useState(report.adminNote || '');
  const [notify, setNotify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [zoomShot, setZoomShot] = useState(null);

  const screenshots = Array.isArray(report.screenshots) ? report.screenshots.filter(Boolean) : [];
  const dirty = status !== (report.status || 'open') || note.trim() !== (report.adminNote || '');
  const badge = BUG_STATUS[report.status] ?? BUG_STATUS.open;

  const save = async () => {
    setBusy(true);
    setMsg('');
    try {
      await adminUpdateBugReport({
        id: report.id,
        status,
        adminNote: note,
        notifyReporter: notify,
        reporterUid: report.uid,
        title: report.title,
        adminUid
      });
      setNotify(false);
      setMsg(notify ? 'Saved & notified reporter.' : 'Saved.');
    } catch (err) {
      setMsg(err?.message || 'Failed to update report.');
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
            <span className="rounded-full bg-ink-800 px-2 py-0.5 text-[10px] font-bold text-zinc-300 ring-1 ring-white/10">
              {CAT_LABEL[report.category] ?? report.category}
            </span>
            {screenshots.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-300 ring-1 ring-sky-400/30">
                <Image className="h-2.5 w-2.5" /> {screenshots.length}{' '}
                {screenshots.length === 1 ? 'image' : 'images'}
              </span>
            )}
            {report.version && (
              <span className="text-[10px] font-bold text-zinc-500">v{report.version}</span>
            )}
          </div>
          <h3 className="text-sm font-black text-white">{report.title}</h3>
          <p className="whitespace-pre-line text-xs leading-relaxed text-zinc-300">{report.description}</p>
          <p className="pt-0.5 text-[11px] text-zinc-500">
            By{' '}
            <button type="button" onClick={() => report.uid && onSelectUid(report.uid)} className="font-bold text-zinc-300 hover:text-amber-300">
              {report.username || 'Player'}
            </button>{' '}
            · {fmtTime(report.createdMs)}
            {report.device ? ` · ${report.device}` : ''}
          </p>

          {screenshots.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2">
              {screenshots.map((src, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setZoomShot({ src, idx })}
                  className="group relative overflow-hidden rounded-xl bg-ink-900 ring-1 ring-white/15 transition hover:ring-sky-400/60"
                >
                  <img
                    src={src}
                    alt={`Bug screenshot ${idx + 1}`}
                    className="h-24 w-20 object-cover transition group-hover:scale-105"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          aria-label="Delete bug report"
          onClick={() => confirm(`Delete bug report "${report.title}"?`) && deleteBugReport(report.id).catch(() => {})}
          className="shrink-0 rounded-xl p-2 text-zinc-500 hover:bg-white/5 hover:text-blood-300"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-2 border-t border-white/5 pt-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {Object.entries(BUG_STATUS).map(([id, meta]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatus(id)}
              className={`rounded-xl px-2.5 py-1 text-[11px] font-black ring-1 transition ${
                status === id ? meta.cls : 'bg-ink-900 text-zinc-500 ring-white/10 hover:text-zinc-300'
              }`}
            >
              {meta.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={400}
            placeholder="Optional note visible to the reporter (e.g. Fixed in v1.6!)…"
            className="flex-1 rounded-xl bg-ink-900/90 px-3 py-2 text-xs ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
          />
          <button
            type="button"
            disabled={busy || (!dirty && !notify)}
            onClick={save}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-black text-ink-950 transition hover:brightness-95 active:scale-[0.98] disabled:opacity-40"
          >
            <Check className="h-3.5 w-3.5" /> {busy ? 'Saving…' : 'Update'}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] font-bold text-zinc-400">
            <input
              type="checkbox"
              checked={notify}
              onChange={(e) => setNotify(e.target.checked)}
              className="h-3.5 w-3.5 accent-amber-400"
            />
            <span>Notify {report.username || 'reporter'} in their inbox</span>
          </label>
          {msg && <span className="text-[11px] font-bold text-emerald-400">{msg}</span>}
        </div>
      </div>

      {zoomShot && (
        <div
          onClick={() => setZoomShot(null)}
          className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div className="max-w-3xl space-y-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3 text-xs font-bold text-zinc-300">
              <span className="truncate">
                {report.title} · Image {zoomShot.idx + 1} of {screenshots.length}
              </span>
              <div className="flex items-center gap-1.5">
                <a
                  href={zoomShot.src}
                  download={`bug_${report.id.slice(0, 6)}_img${zoomShot.idx + 1}.webp`}
                  className="inline-flex items-center gap-1 rounded-lg bg-ink-800 px-2.5 py-1.5 text-white ring-1 ring-white/10 hover:bg-ink-700"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
                <button
                  type="button"
                  aria-label="Close preview"
                  onClick={() => setZoomShot(null)}
                  className="rounded-lg bg-ink-800 p-1.5 text-white ring-1 ring-white/10 hover:bg-ink-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <img
              src={zoomShot.src}
              alt="Bug screenshot full"
              className="max-h-[82vh] w-full rounded-2xl bg-black object-contain ring-1 ring-white/15"
            />
          </div>
        </div>
      )}
    </li>
  );
}

export default function BugReportsTab({ reports, adminUid, onSelectUid }) {
  const [statusFilter, setStatusFilter] = useState('open'); // 'all' | 'open' | 'in_progress' | 'resolved' | 'dismissed'
  const [search, setSearch] = useState('');

  const counts = useMemo(() => {
    const map = { all: reports.length, open: 0, in_progress: 0, resolved: 0, dismissed: 0 };
    for (const r of reports) {
      if (map[r.status] !== undefined) map[r.status]++;
    }
    return map;
  }, [reports]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (q) {
        const hay = `${r.title || ''} ${r.description || ''} ${r.username || ''} ${r.category || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reports, statusFilter, search]);

  return (
    <div className="space-y-4">
      <div className="space-y-2.5 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search bug reports by title, description, player, or area…"
            className="w-full rounded-2xl bg-ink-900 py-2.5 pl-10 pr-4 text-sm ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            ['open', `Open (${counts.open})`],
            ['in_progress', `In Progress (${counts.in_progress})`],
            ['resolved', `Resolved (${counts.resolved})`],
            ['dismissed', `Dismissed (${counts.dismissed})`],
            ['all', `All (${counts.all})`]
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatusFilter(id)}
              className={`rounded-full px-3 py-1 text-xs font-bold ring-1 transition ${
                statusFilter === id ? 'bg-white text-ink-900 ring-white' : 'bg-ink-900 text-zinc-400 ring-white/10 hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {!filtered.length ? (
        <div className="rounded-3xl bg-ink-850 py-12 text-center text-zinc-500 ring-1 ring-white/10">
          <Bug className="mx-auto h-8 w-8 opacity-60" />
          <p className="mt-2 text-sm font-semibold">
            {statusFilter === 'open' ? 'No open bug reports right now.' : 'No bug reports match that filter.'}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {filtered.map((r) => (
            <ReportCard key={`${r.id}-${r.status}-${r.adminNote || ''}`} report={r} adminUid={adminUid} onSelectUid={onSelectUid} />
          ))}
        </ul>
      )}
    </div>
  );
}
