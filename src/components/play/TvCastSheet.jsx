import { useState } from 'react';
import {
  Cast,
  Check,
  Copy,
  ExternalLink,
  Monitor,
  RotateCcw,
  Settings2,
  SkipForward,
  Square
} from 'lucide-react';
import Sheet from '../Sheet';
import {
  castReceiverUrl,
  getSavedCastAppId,
  saveCastAppId,
  tvPreviewUrl
} from '../../lib/tvCast';

export default function TvCastSheet({
  code,
  castState,
  previewOpen,
  onStartCast,
  onStopCast,
  onSendCommand,
  onClose
}) {
  const [appId, setAppId] = useState(() => getSavedCastAppId());
  const [draftAppId, setDraftAppId] = useState(() => getSavedCastAppId());
  const [showSetup, setShowSetup] = useState(() => !getSavedCastAppId());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const receiverUrl = castReceiverUrl();
  const previewUrl = tvPreviewUrl(code);
  const active = castState?.connected || previewOpen;

  const handleSaveAppId = (e) => {
    e.preventDefault();
    const saved = saveCastAppId(draftAppId);
    setAppId(saved);
    setDraftAppId(saved);
    setError('');
    if (saved) setShowSetup(false);
  };

  const handleCastClick = async () => {
    const id = appId || saveCastAppId(draftAppId);
    if (!id) {
      setShowSetup(true);
      setError('Enter your Google Cast Application ID below first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onStartCast(id);
    } catch (err) {
      setError(err?.message || 'Could not start Google Cast session.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="Cast to TV" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-xs leading-relaxed text-zinc-400">
          Broadcast the live tournament bracket, leader spins, crowning, and tables onto a nearby{' '}
          <strong className="text-zinc-200">Google TV / Chromecast</strong> or a second screen — your phone stays completely normal.
        </p>

        {/* Live Status & Remote Controls */}
        {active && (
          <div className="space-y-3 rounded-2xl bg-emerald-500/15 p-3.5 ring-1 ring-emerald-500/35">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-black text-emerald-200">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                {castState?.connected
                  ? `Casting to ${castState.deviceName || 'Google TV'}`
                  : 'TV Preview Window Connected'}
              </div>
              {castState?.connected && (
                <button
                  type="button"
                  onClick={onStopCast}
                  className="inline-flex items-center gap-1 rounded-lg bg-black/40 px-2.5 py-1 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 hover:text-white"
                >
                  <Square className="h-3 w-3" /> Stop
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onSendCommand('next')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-ink-900/90 py-2.5 text-xs font-black text-white ring-1 ring-white/15 transition hover:bg-ink-800 active:scale-[0.98]"
              >
                <SkipForward className="h-3.5 w-3.5 text-amber-300" />
                Next / Skip on TV
              </button>
              <button
                type="button"
                onClick={() => onSendCommand('replay')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-ink-900/90 py-2.5 text-xs font-black text-white ring-1 ring-white/15 transition hover:bg-ink-800 active:scale-[0.98]"
              >
                <RotateCcw className="h-3.5 w-3.5 text-sky-300" />
                Replay Intro
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-2xl bg-blood-500/15 px-3.5 py-2.5 text-xs font-bold text-blood-200 ring-1 ring-blood-500/35">
            {error}
          </div>
        )}

        {/* Primary Cast Buttons */}
        <div className="space-y-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={handleCastClick}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-sky-500 py-3.5 text-sm font-black text-ink-950 shadow-lg shadow-sky-500/20 transition hover:bg-sky-400 active:scale-[0.98] disabled:opacity-50"
          >
            <Cast className="h-4 w-4" />
            {busy ? 'Connecting to Google Cast…' : castState?.connected ? 'Switch Google TV' : 'Cast to Google TV'}
          </button>

          <button
            type="button"
            onClick={() => window.open(previewUrl, `wartcg-tv-${code}`, 'noopener')}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-ink-800 py-3 text-sm font-bold text-zinc-100 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.98]"
          >
            <Monitor className="h-4 w-4 text-emerald-400" />
            Open TV Screen (2nd Monitor / Preview)
            <ExternalLink className="h-3.5 w-3.5 text-zinc-400" />
          </button>

          {import.meta.env.MODE !== 'production' && (
            <button
              type="button"
              onClick={() => window.open(tvPreviewUrl('DEMO'), 'wartcg-tv-demo', 'noopener')}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-fuchsia-500/15 py-2.5 text-xs font-black text-fuchsia-200 ring-1 ring-fuchsia-400/35 transition hover:bg-fuchsia-500/25 active:scale-[0.98]"
            >
              Try 8-Player TV Simulator (Demo)
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Google Cast App ID Setup */}
        <div className="rounded-2xl bg-ink-900/80 p-3.5 ring-1 ring-white/10">
          <button
            type="button"
            onClick={() => setShowSetup((v) => !v)}
            className="flex w-full items-center justify-between text-left text-xs font-black text-zinc-300 hover:text-white"
          >
            <span className="inline-flex items-center gap-1.5">
              <Settings2 className="h-3.5 w-3.5 text-sky-400" />
              Google Cast Receiver Setup {appId ? `(${appId})` : ''}
            </span>
            <span className="text-[10px] uppercase tracking-wider text-zinc-500">
              {showSetup ? 'Hide' : 'Edit'}
            </span>
          </button>

          {showSetup && (
            <form onSubmit={handleSaveAppId} className="mt-3 space-y-3 border-t border-white/10 pt-3">
              <div className="space-y-1">
                <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                  1. Custom Web Receiver URL (paste in Google Cast Console)
                </p>
                <div className="flex items-center gap-1.5">
                  <code className="min-w-0 flex-1 truncate rounded-xl bg-black/50 px-2.5 py-2 font-mono text-[11px] text-sky-300 ring-1 ring-white/10">
                    {receiverUrl}
                  </code>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(receiverUrl).catch(() => {});
                      setCopiedUrl(true);
                      setTimeout(() => setCopiedUrl(false), 1500);
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-ink-800 px-2.5 py-2 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 hover:text-white"
                  >
                    {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedUrl ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <label className="block space-y-1">
                <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
                  2. Your Google Cast Application ID
                </span>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={draftAppId}
                    onChange={(e) => setDraftAppId(e.target.value)}
                    placeholder="e.g. A1B2C3D4"
                    className="min-w-0 flex-1 rounded-xl bg-black/50 px-3 py-2 font-mono text-xs font-bold uppercase text-white ring-1 ring-white/10 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-sky-400"
                  />
                  <button
                    type="submit"
                    className="shrink-0 rounded-xl bg-sky-500/20 px-3.5 py-2 text-xs font-black text-sky-300 ring-1 ring-sky-400/35 hover:bg-sky-500/30"
                  >
                    Save ID
                  </button>
                </div>
              </label>
            </form>
          )}
        </div>
      </div>
    </Sheet>
  );
}
