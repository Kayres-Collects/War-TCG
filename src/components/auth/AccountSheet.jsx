import { useState } from 'react';
import {
  AlertTriangle,
  Bug,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  ImagePlus,
  Lightbulb,
  Loader2,
  LogOut,
  MoreVertical,
  PlusSquare,
  ScrollText,
  Send,
  Settings,
  Share,
  Smartphone,
  Trash2,
  Users,
  X
} from 'lucide-react';
import Sheet from '../Sheet';
import Avatar from './Avatar';
import FriendsView from '../friends/FriendsView';
import { ErrorNote, Field, PasswordInput, PrimaryButton, TextInput } from './fields';
import { useAuth } from '../../auth/context';
import { useFriends } from '../../hooks/useFriends';
import { usePriceWatch } from '../../hooks/usePriceWatch';
import { triggerPwaInstall, usePwaInstall } from '../../hooks/usePwaInstall';
import { friendlyAuthError } from '../../lib/authErrors';
import { compressProofImage } from '../../lib/avatar';
import { BUG_CATEGORIES, MAX_BUG_SCREENSHOTS, submitBugReport } from '../../lib/bugReports';
import { FEATURE_AREAS, submitFeatureRequest } from '../../lib/featureRequests';
import { APP_VERSION, CHANGELOG } from '../../lib/changelog';

const TAG_STYLE = {
  New: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
  Improved: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
  Fixed: 'bg-amber-400/15 text-amber-300 ring-amber-400/30'
};

function ReportBugView({ uid, username, onBack }) {
  const [category, setCategory] = useState('other');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [screenshots, setScreenshots] = useState([]);
  const [imgBusy, setImgBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const onPickScreenshots = async (e) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    const remaining = MAX_BUG_SCREENSHOTS - screenshots.length;
    if (remaining <= 0) return;

    setImgBusy(true);
    setError('');
    try {
      const added = [];
      for (const file of files.slice(0, remaining)) {
        const dataUrl = await compressProofImage(file);
        added.push(dataUrl);
      }
      if (added.length) {
        setScreenshots((prev) => [...prev, ...added].slice(0, MAX_BUG_SCREENSHOTS));
      }
    } catch (err) {
      setError(err?.message || 'Couldn’t process one of those images. Try JPG, PNG, or WebP.');
    } finally {
      setImgBusy(false);
    }
  };

  const removeScreenshot = (idx) => {
    setScreenshots((prev) => prev.filter((_, i) => i !== idx));
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSent(false);
    setBusy(true);
    try {
      await submitBugReport({ uid, username, category, title, description, screenshots });
      setTitle('');
      setDescription('');
      setCategory('other');
      setScreenshots([]);
      setSent(true);
    } catch (err) {
      setError(err?.message || 'Couldn’t submit bug report. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 pt-1">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1 rounded-full py-1 pr-2 text-xs font-bold text-zinc-400 hover:text-zinc-200 transition"
      >
        <ChevronLeft className="h-4 w-4" /> Back to account
      </button>

      <div>
        <h2 className="flex items-center gap-2 text-2xl font-black tracking-tight text-white">
          <Bug className="h-6 w-6 text-blood-400" /> Report a bug
        </h2>
        <p className="mt-0.5 text-xs text-zinc-400">
          Spot something broken or weird? Send it straight to the devs — app version (v{APP_VERSION}) and device info are included automatically.
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-3.5">
        <div className="space-y-1.5">
          <span className="block px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">Where did it happen?</span>
          <div className="flex flex-wrap gap-1.5">
            {BUG_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`rounded-full px-3 py-1 text-xs font-bold ring-1 transition ${
                  category === c.id ? 'bg-white text-ink-900 ring-white' : 'bg-ink-850 text-zinc-400 ring-white/10 hover:text-zinc-200'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <Field label="Short summary">
          <TextInput
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, 100))}
            placeholder="e.g. Deck builder won’t save alt art leader"
            maxLength={100}
          />
        </Field>

        <Field label="What happened & how to reproduce">
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value.slice(0, 1000))}
            rows={4}
            maxLength={1000}
            placeholder="Tell us what you tapped, what you expected, and what actually happened…"
            className="w-full rounded-2xl bg-ink-800/90 px-4 py-3 text-base ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
          />
        </Field>

        {/* Optional Screenshots / Images Upload */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
              Screenshots / images (optional)
            </span>
            <span className="text-[11px] font-bold text-zinc-500 tabular-nums">
              {screenshots.length}/{MAX_BUG_SCREENSHOTS}
            </span>
          </div>

          {screenshots.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {screenshots.map((src, idx) => (
                <div
                  key={idx}
                  className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-ink-900 ring-1 ring-white/15"
                >
                  <img src={src} alt={`Screenshot ${idx + 1}`} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    aria-label={`Remove screenshot ${idx + 1}`}
                    onClick={() => removeScreenshot(idx)}
                    className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-black/75 text-white ring-1 ring-white/20 backdrop-blur-sm hover:bg-blood-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {screenshots.length < MAX_BUG_SCREENSHOTS && (
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-white/15 bg-ink-850/80 px-4 py-3 text-xs font-bold text-zinc-300 transition hover:border-blood-400/50 hover:text-white active:scale-[0.99]">
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={imgBusy || busy}
                onChange={onPickScreenshots}
                className="hidden"
              />
              {imgBusy ? (
                <Loader2 className="h-4 w-4 animate-spin text-blood-400" />
              ) : (
                <ImagePlus className="h-4 w-4 text-blood-400" />
              )}
              <span>
                {imgBusy
                  ? 'Compressing image…'
                  : screenshots.length
                    ? 'Add another screenshot'
                    : 'Attach screenshots or images'}
              </span>
            </label>
          )}
        </div>

        <ErrorNote>{error}</ErrorNote>

        {sent && (
          <p className="flex items-center gap-2 rounded-2xl bg-emerald-500/15 px-3.5 py-2.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/30">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> Report sent! Thanks for helping improve War TCG.
          </p>
        )}

        <PrimaryButton type="submit" loading={busy} disabled={imgBusy || !title.trim() || !description.trim()}>
          <Send className="h-4 w-4" /> Submit bug report
        </PrimaryButton>
      </form>
    </div>
  );
}

function RequestFeatureView({ uid, username, onBack }) {
  const [area, setArea] = useState('other');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSent(false);
    setBusy(true);
    try {
      await submitFeatureRequest({ uid, username, area, title, description });
      setTitle('');
      setDescription('');
      setArea('other');
      setSent(true);
    } catch (err) {
      setError(err?.message || 'Couldn’t send your feature idea. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 pt-1">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1 rounded-full py-1 pr-2 text-xs font-bold text-zinc-400 hover:text-zinc-200 transition"
      >
        <ChevronLeft className="h-4 w-4" /> Back to account
      </button>

      <div>
        <h2 className="flex items-center gap-2 text-2xl font-black tracking-tight text-white">
          <Lightbulb className="h-6 w-6 text-amber-300" /> Request a feature
        </h2>
        <p className="mt-0.5 text-xs text-zinc-400">
          Have a cool idea for War TCG? Send it straight to the admins — every suggestion goes into our planning board.
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-3.5">
        <div className="space-y-1.5">
          <span className="block px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">Part of the app</span>
          <div className="flex flex-wrap gap-1.5">
            {FEATURE_AREAS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setArea(a.id)}
                className={`rounded-full px-3 py-1 text-xs font-bold ring-1 transition ${
                  area === a.id ? 'bg-white text-ink-900 ring-white' : 'bg-ink-850 text-zinc-400 ring-white/10 hover:text-zinc-200'
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>

        <Field label="Your idea">
          <TextInput
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, 100))}
            placeholder="e.g. Trade binder wish list or tournament bracket mode"
            maxLength={100}
          />
        </Field>

        <Field label="Details">
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value.slice(0, 1000))}
            rows={4}
            maxLength={1000}
            placeholder="Describe how it would work and why it would be awesome…"
            className="w-full rounded-2xl bg-ink-800/90 px-4 py-3 text-base ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
          />
        </Field>

        <ErrorNote>{error}</ErrorNote>

        {sent && (
          <p className="flex items-center gap-2 rounded-2xl bg-emerald-500/15 px-3.5 py-2.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/30">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> Idea sent! Thanks for sharing your suggestion with the team.
          </p>
        )}

        <PrimaryButton type="submit" loading={busy} disabled={!title.trim() || !description.trim()}>
          <Send className="h-4 w-4" /> Send feature request
        </PrimaryButton>
      </form>
    </div>
  );
}

function InstallAppView({ pwa, onBack }) {
  const steps = pwa.isInApp
    ? [
        {
          icon: MoreVertical,
          title: pwa.isIos ? 'Open in Safari' : 'Open in Chrome',
          body: pwa.isIos
            ? 'You’re viewing War TCG inside an in-app browser. Tap the menu or Share icon and choose “Open in Safari”.'
            : 'You’re viewing War TCG inside an in-app browser. Tap the menu icon (⋮) and choose “Open in Chrome”.'
        },
        {
          icon: PlusSquare,
          title: pwa.isIos ? 'Add to Home Screen' : 'Tap “Install app”',
          body: pwa.isIos
            ? 'Once in Safari, tap Share → “Add to Home Screen” → “Add”.'
            : 'Once in Chrome, open Account again and tap “Install App” for one-tap install.'
        }
      ]
    : pwa.isIos
      ? [
          {
            icon: Share,
            title: 'Tap the Share button',
            body: pwa.isIosChrome
              ? 'Tap the Share icon at the top-right of Chrome’s address bar.'
              : 'Tap the Share icon at the bottom of Safari.'
          },
          {
            icon: PlusSquare,
            title: 'Tap “Add to Home Screen”',
            body: 'Scroll down the Share sheet, tap “Add to Home Screen”, then tap “Add” in the top-right.'
          }
        ]
      : [
          {
            icon: MoreVertical,
            title: 'Open your browser menu',
            body: 'Tap the menu button (⋮) in the top-right corner of your browser.'
          },
          {
            icon: Download,
            title: 'Tap “Install app”',
            body: 'Choose “Install app” or “Add to Home screen”, then confirm to place War TCG on your home screen.'
          }
        ];

  return (
    <div className="space-y-4 pt-1">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1 rounded-full py-1 pr-2 text-xs font-bold text-zinc-400 hover:text-zinc-200 transition"
      >
        <ChevronLeft className="h-4 w-4" /> Back to account
      </button>

      <div className="text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30">
          <Smartphone className="h-7 w-7" />
        </span>
        <h2 className="mt-3 text-2xl font-black tracking-tight text-white">Install War TCG</h2>
        <p className="mt-1 text-xs text-zinc-400">
          Add War TCG to your home screen for full-screen mode, faster loading, and instant camera scanning.
        </p>
      </div>

      <ol className="space-y-2.5 text-left">
        {steps.map((step, i) => {
          const Icon = step.icon;
          return (
            <li key={step.title} className="flex items-start gap-3 rounded-2xl bg-ink-850/90 p-3.5 ring-1 ring-white/10">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30">
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-black uppercase tracking-[0.14em] text-zinc-500">Step {i + 1}</p>
                <p className="mt-0.5 text-sm font-black text-white">{step.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">{step.body}</p>
              </div>
            </li>
          );
        })}
      </ol>

      <button
        type="button"
        onClick={onBack}
        className="w-full rounded-2xl bg-ink-800 py-3 text-sm font-bold text-zinc-100 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.98]"
      >
        Got it
      </button>
    </div>
  );
}

export default function AccountSheet({ onClose, onOpenSettings, onOpenPriceWatch }) {
  const { user, profile, signOut, deleteAccount } = useAuth();
  const { friends, incoming } = useFriends();
  const { watchedCount, unread: priceWatchUnread } = usePriceWatch();
  const pwa = usePwaInstall();

  const [view, setView] = useState('main'); // 'main' | 'friends' | 'changelog' | 'bug' | 'install' | 'delete'
  const [busy, setBusy] = useState(false);
  const [installBusy, setInstallBusy] = useState(false);

  // Delete account confirmation state
  const [confirmName, setConfirmName] = useState('');
  const [password, setPassword] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const providers = (user?.providerData ?? []).map((p) => p.providerId);
  const hasPassword = providers.includes('password');
  const hasGoogle = providers.includes('google.com');
  const username = profile?.username ?? '';
  const nameMatches = Boolean(username) && confirmName.trim().toLowerCase() === username.toLowerCase();
  const canDelete = nameMatches && (!hasPassword || password.length > 0) && !deleteBusy;

  const onConfirmDelete = async (e) => {
    e.preventDefault();
    if (!canDelete) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await deleteAccount({ password });
      onClose();
    } catch (err) {
      setDeleteError(friendlyAuthError(err));
      setDeleteBusy(false);
    }
  };

  const handleInstallClick = async () => {
    if (pwa.canPrompt) {
      setInstallBusy(true);
      const res = await triggerPwaInstall();
      setInstallBusy(false);
      if (res.outcome === 'unavailable' || res.outcome === 'error') {
        setView('install');
      }
      return;
    }
    setView('install');
  };

  if (view === 'install') {
    return (
      <Sheet label="Install App" onClose={onClose}>
        <InstallAppView pwa={pwa} onBack={() => setView('main')} />
      </Sheet>
    );
  }

  if (view === 'friends') {
    return (
      <Sheet label="Friends" onClose={onClose} size="lg">
        <FriendsView onBack={() => setView('main')} />
      </Sheet>
    );
  }

  if (view === 'feature') {
    return (
      <Sheet label="Request a feature" onClose={onClose} size="lg">
        <RequestFeatureView uid={user?.uid} username={username} onBack={() => setView('main')} />
      </Sheet>
    );
  }

  if (view === 'bug') {
    return (
      <Sheet label="Report a bug" onClose={onClose} size="lg">
        <ReportBugView uid={user?.uid} username={username} onBack={() => setView('main')} />
      </Sheet>
    );
  }

  if (view === 'changelog') {
    return (
      <Sheet label="Changelog" onClose={onClose} size="lg">
        <div className="space-y-4 pt-1">
          <button
            type="button"
            onClick={() => setView('main')}
            className="inline-flex items-center gap-1 rounded-full py-1 pr-2 text-xs font-bold text-zinc-400 hover:text-zinc-200 transition"
          >
            <ChevronLeft className="h-4 w-4" /> Back to account
          </button>

          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-black tracking-tight text-white">Changelog</h2>
              <p className="mt-0.5 text-xs text-zinc-400">Significant additions and updates to War TCG.</p>
            </div>
            <span className="shrink-0 rounded-full bg-blood-500/15 px-3 py-1 text-xs font-black text-blood-300 ring-1 ring-blood-500/30">
              v{APP_VERSION}
            </span>
          </div>

          <div className="space-y-3">
            {CHANGELOG.map((entry, idx) => (
              <section key={entry.version} className="rounded-2xl bg-ink-850/90 p-4 ring-1 ring-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ring-1 ${
                        idx === 0
                          ? 'bg-blood-500/20 text-blood-300 ring-blood-500/40'
                          : 'bg-ink-800 text-zinc-300 ring-white/10'
                      }`}
                    >
                      v{entry.version}
                    </span>
                    <h3 className="text-sm font-black tracking-tight text-white">{entry.title}</h3>
                  </div>
                  <span className="text-[11px] font-semibold text-zinc-500">{entry.date}</span>
                </div>

                <ul className="mt-3 space-y-2">
                  {entry.items.map((item, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs leading-relaxed text-zinc-300">
                      <span
                        className={`mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider ring-1 ${
                          TAG_STYLE[item.tag] ?? 'bg-ink-800 text-zinc-300 ring-white/10'
                        }`}
                      >
                        {item.tag}
                      </span>
                      <span>{item.text}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </Sheet>
    );
  }

  if (view === 'delete') {
    return (
      <Sheet label="Delete account" onClose={onClose}>
        <form onSubmit={onConfirmDelete} className="space-y-4 pt-1">
          <button
            type="button"
            onClick={() => {
              setView('main');
              setDeleteError('');
              setConfirmName('');
              setPassword('');
            }}
            className="inline-flex items-center gap-1 rounded-full py-1 pr-2 text-xs font-bold text-zinc-400 hover:text-zinc-200 transition"
          >
            <ChevronLeft className="h-4 w-4" /> Back to account
          </button>

          <div className="text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-blood-500/15 text-blood-400 ring-1 ring-blood-500/30">
              <AlertTriangle className="h-7 w-7" />
            </span>
            <h2 className="mt-3 text-2xl font-black tracking-tight text-white">Delete account</h2>
            <p className="mt-1 text-sm text-zinc-400">
              This permanently deletes your profile, username, berries, inventory, decks, match history, and movie wheel. This cannot be undone.
            </p>
          </div>

          <div className="space-y-3">
            <Field label={`Type ${username} to confirm`}>
              <TextInput
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
                placeholder={username}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
              />
            </Field>

            {hasPassword && (
              <Field label="Current password">
                <PasswordInput
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                />
              </Field>
            )}

            {!hasPassword && hasGoogle && (
              <p className="rounded-2xl bg-ink-800/80 px-3.5 py-2.5 text-xs text-zinc-400 ring-1 ring-white/5">
                You’ll be asked to confirm with Google before your account is permanently deleted.
              </p>
            )}
          </div>

          <ErrorNote>{deleteError}</ErrorNote>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={deleteBusy}
              onClick={() => {
                setView('main');
                setDeleteError('');
                setConfirmName('');
                setPassword('');
              }}
              className="rounded-2xl bg-ink-800 py-3.5 text-sm font-bold text-zinc-200 ring-1 ring-white/10 transition active:scale-[0.98] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canDelete}
              className="flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-700 py-3.5 text-sm font-black text-white shadow-lg shadow-blood-600/30 ring-1 ring-white/15 transition active:scale-[0.98] disabled:opacity-40"
            >
              {deleteBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              {deleteBusy ? 'Deleting…' : 'Delete forever'}
            </button>
          </div>
        </form>
      </Sheet>
    );
  }

  return (
    <Sheet label="Account" onClose={onClose}>
      <div className="space-y-5 pt-2 text-center">
        <div>
          <div className="mx-auto inline-block">
            <Avatar profile={profile} size="lg" />
          </div>

          <h2 className="mt-3 text-2xl font-black tracking-tight">{username}</h2>
          <p className="mt-0.5 text-sm text-zinc-400">{user?.email}</p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-ink-800/80 px-3 py-3 ring-1 ring-white/5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Bounty</p>
            <p className="mt-0.5 text-lg font-black tabular-nums">
              <span className="text-blood-400">฿</span> {(profile?.berries ?? 0).toLocaleString()}
            </p>
          </div>
          <div className="rounded-2xl bg-ink-800/80 px-3 py-3 ring-1 ring-white/5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Joined</p>
            <p className="mt-0.5 text-lg font-black">
              {profile?.createdAt?.toDate?.().toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) ?? '—'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setView('friends')}
          className="flex w-full items-center gap-3 rounded-2xl bg-ink-850/90 px-4 py-3.5 text-left ring-1 ring-white/10 transition hover:bg-ink-800 active:scale-[0.98]"
        >
          <Users className="h-4 w-4 shrink-0 text-amber-300" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 text-sm font-bold text-white">
              Friends
              {incoming.length > 0 && (
                <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-black leading-none text-ink-950">
                  {incoming.length} new
                </span>
              )}
            </span>
            <span className="block text-xs text-zinc-400">
              {friends.length
                ? `${friends.length} ${friends.length === 1 ? 'friend' : 'friends'} · QR code, invites & bounties`
                : 'Your QR code, friend code, invites & bounties'}
            </span>
          </span>
          {profile?.friendCode && (
            <span className="rounded-full bg-ink-800 px-2.5 py-0.5 font-mono text-[11px] font-black tracking-wider text-zinc-300 ring-1 ring-white/10">
              {profile.friendCode}
            </span>
          )}
          <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" />
        </button>

        <div className="space-y-2">
          {pwa.showMobileInstall && (
            <button
              type="button"
              disabled={installBusy}
              onClick={handleInstallClick}
              className="flex w-full items-center gap-3 rounded-2xl bg-emerald-500/12 px-4 py-3.5 text-left ring-1 ring-emerald-500/35 transition hover:bg-emerald-500/18 active:scale-[0.98] disabled:opacity-60"
            >
              {installBusy ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-emerald-300" />
              ) : (
                <Download className="h-4 w-4 shrink-0 text-emerald-300" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-black text-white">Install App</span>
                <span className="block text-xs text-emerald-200/80">
                  {pwa.canPrompt ? 'Add War TCG straight to your home screen' : 'Add to home screen for the full app'}
                </span>
              </span>
              <span className="shrink-0 rounded-full bg-emerald-400 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-ink-950">
                {pwa.canPrompt ? 'Install' : 'How to'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenPriceWatch?.()}
            className="flex w-full items-center gap-3 rounded-2xl bg-ink-850/90 px-4 py-3.5 text-left ring-1 ring-white/10 transition hover:bg-ink-800 active:scale-[0.98]"
          >
            <Eye className="h-4 w-4 shrink-0 text-sky-400" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-white">Price Watch</span>
              <span className="block text-xs text-zinc-400">
                {watchedCount
                  ? `Watching ${watchedCount} ${watchedCount === 1 ? 'card' : 'cards'} for daily low changes`
                  : 'Track daily low price changes on cards'}
              </span>
            </span>
            {priceWatchUnread > 0 ? (
              <span className="rounded-full bg-sky-500 px-2 py-0.5 text-[10px] font-black text-ink-950 tabular-nums">
                {priceWatchUnread} new
              </span>
            ) : watchedCount > 0 ? (
              <span className="rounded-full bg-ink-800 px-2.5 py-0.5 text-[11px] font-black text-zinc-300 ring-1 ring-white/10 tabular-nums">
                {watchedCount}
              </span>
            ) : null}
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" />
          </button>

          <button
            type="button"
            onClick={() => onOpenSettings?.()}
            className="flex w-full items-center gap-3 rounded-2xl bg-ink-850/90 px-4 py-3.5 text-left ring-1 ring-white/10 transition hover:bg-ink-800 active:scale-[0.98]"
          >
            <Settings className="h-4 w-4 shrink-0 text-blood-400" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-white">General Settings</span>
              <span className="block text-xs text-zinc-400">App preferences</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" />
          </button>

          <button
            type="button"
            onClick={() => setView('changelog')}
            className="flex w-full items-center gap-3 rounded-2xl bg-ink-850/90 px-4 py-3.5 text-left ring-1 ring-white/10 transition hover:bg-ink-800 active:scale-[0.98]"
          >
            <ScrollText className="h-4 w-4 shrink-0 text-sky-400" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-white">Changelog</span>
              <span className="block text-xs text-zinc-400">See what’s new in War TCG</span>
            </span>
            <span className="rounded-full bg-ink-800 px-2.5 py-0.5 text-[11px] font-black text-zinc-300 ring-1 ring-white/10">
              v{APP_VERSION}
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" />
          </button>

          <button
            type="button"
            onClick={() => setView('feature')}
            className="flex w-full items-center gap-3 rounded-2xl bg-ink-850/90 px-4 py-3.5 text-left ring-1 ring-white/10 transition hover:bg-ink-800 active:scale-[0.98]"
          >
            <Lightbulb className="h-4 w-4 shrink-0 text-amber-300" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-white">Request a feature</span>
              <span className="block text-xs text-zinc-400">Have a cool idea? Send it to the team</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" />
          </button>

          <button
            type="button"
            onClick={() => setView('bug')}
            className="flex w-full items-center gap-3 rounded-2xl bg-ink-850/90 px-4 py-3.5 text-left ring-1 ring-white/10 transition hover:bg-ink-800 active:scale-[0.98]"
          >
            <Bug className="h-4 w-4 shrink-0 text-blood-400" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-white">Report a bug</span>
              <span className="block text-xs text-zinc-400">Found something broken? Let us know</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" />
          </button>
        </div>

        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={async () => {
              setBusy(true);
              await signOut();
            }}
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-ink-800 py-3.5 text-[15px] font-bold text-zinc-100 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.98] disabled:opacity-60"
          >
            <LogOut className="h-4 w-4" />
            Log out
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setDeleteError('');
              setConfirmName('');
              setPassword('');
              setView('delete');
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-blood-500/10 py-3 text-sm font-bold text-blood-300 ring-1 ring-blood-500/25 transition hover:bg-blood-500/15 active:scale-[0.98] disabled:opacity-60"
          >
            <Trash2 className="h-4 w-4" />
            Delete account
          </button>
        </div>
      </div>
    </Sheet>
  );
}
