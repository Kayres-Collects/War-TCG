import { useEffect, useRef, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  AlertTriangle,
  Bug,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  DollarSign,
  Loader2,
  LogOut,
  Palette,
  ScrollText,
  Send,
  Settings,
  Trash2,
  Users
} from 'lucide-react';
import Sheet from '../Sheet';
import Avatar from './Avatar';
import AvatarCropEditor from './AvatarCropEditor';
import FriendsView from '../friends/FriendsView';
import { ErrorNote, Field, PasswordInput, PrimaryButton, TextInput } from './fields';
import { useAuth } from '../../auth/context';
import { useFriends } from '../../hooks/useFriends';
import { db } from '../../lib/firebase';
import { compressAvatarFile, loadAvatarPreview } from '../../lib/avatar';
import { friendlyAuthError } from '../../lib/authErrors';
import { BUG_CATEGORIES, BUG_STATUS, deleteBugReport, submitBugReport } from '../../lib/bugReports';
import { tsToMs } from '../../lib/bounty';
import { timeAgo } from '../../lib/share';
import { APP_VERSION, CHANGELOG } from '../../lib/changelog';
import { PRICE_MODES, useSettings } from '../../lib/settings';
import { getThemeLogoSrc, useTheme } from '../../lib/themes';

const TAG_STYLE = {
  New: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
  Improved: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
  Fixed: 'bg-amber-400/15 text-amber-300 ring-amber-400/30'
};

const CAT_LABEL = Object.fromEntries(BUG_CATEGORIES.map((c) => [c.id, c.label]));

function PriceModeToggle({ value, onChange, ariaLabel }) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="grid grid-cols-2 gap-1 rounded-xl bg-ink-900/90 p-1 ring-1 ring-white/10"
    >
      {PRICE_MODES.map((m) => {
        const active = value === m.id;
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(m.id)}
            className={`rounded-lg px-3 py-2 text-xs font-black transition active:scale-[0.98] ${
              active
                ? 'bg-gradient-to-b from-blood-500 to-blood-600 text-white shadow-md shadow-blood-600/30 ring-1 ring-white/15'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {m.label}
          </button>
        );
      })}
    </div>
  );
}

function GeneralSettingsView({ onBack }) {
  const { dbPriceMode, inventoryPriceMode, updateSettings } = useSettings();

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
          <Settings className="h-6 w-6 text-blood-400" /> General Settings
        </h2>
        <p className="mt-0.5 text-xs text-zinc-400">
          Customize how War TCG displays prices and app preferences on this device.
        </p>
      </div>

      {/* Prices section */}
      <section className="space-y-4 rounded-2xl bg-ink-850/90 p-4 ring-1 ring-white/10">
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
            <DollarSign className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-black tracking-tight text-white">Prices</h3>
            <p className="mt-0.5 text-xs text-zinc-400">
              Choose whether prices show TCGplayer Market or Current Low out of the gate.
            </p>
          </div>
        </div>

        <div className="space-y-3 border-t border-white/5 pt-3.5">
          <div className="space-y-2">
            <div>
              <p className="text-xs font-black text-white">Card Database</p>
              <p className="text-[11px] text-zinc-400">
                Controls the price badge in the top-right corner of cards in the database and deck values.
              </p>
            </div>
            <PriceModeToggle
              value={dbPriceMode}
              onChange={(dbPriceMode) => updateSettings({ dbPriceMode })}
              ariaLabel="Card Database price display"
            />
          </div>

          <div className="space-y-2 border-t border-white/5 pt-3">
            <div>
              <p className="text-xs font-black text-white">Inventory</p>
              <p className="text-[11px] text-zinc-400">
                Controls your overall collection value and the small price shown on each inventory card.
              </p>
            </div>
            <PriceModeToggle
              value={inventoryPriceMode}
              onChange={(inventoryPriceMode) => updateSettings({ inventoryPriceMode })}
              ariaLabel="Inventory price display"
            />
          </div>
        </div>
      </section>
    </div>
  );
}

function ThemesView({ onBack }) {
  const { themeId, theme, logoSrc, themes, setTheme } = useTheme();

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
          <Palette className="h-6 w-6 text-blood-400" /> Themes
        </h2>
        <p className="mt-0.5 text-xs text-zinc-400">
          Switch the logo and color scheme across buttons, tabs, glows, and backgrounds. Saved on this device.
        </p>
      </div>

      {/* Live preview strip */}
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-ink-850/90 p-3.5 ring-1 ring-blood-500/35">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={logoSrc}
            alt=""
            width={40}
            height={40}
            className="h-10 w-10 shrink-0 object-contain drop-shadow-[0_4px_12px_color-mix(in_srgb,var(--color-blood-500)_55%,transparent)]"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-black text-white">{theme.name}</p>
            <p className="truncate text-[11px] font-semibold text-blood-300">{theme.subtitle}</p>
          </div>
        </div>
        <span className="shrink-0 rounded-xl bg-gradient-to-b from-blood-500 to-blood-600 px-3 py-1.5 text-xs font-black text-white shadow-md shadow-blood-600/35 ring-1 ring-white/15">
          Active
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {themes.map((t) => {
          const active = t.id === themeId;
          const thumb = getThemeLogoSrc(t, { allowTestOverride: false });
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTheme(t.id)}
              aria-pressed={active}
              className={`group relative flex flex-col gap-2.5 rounded-2xl p-3.5 text-left ring-1 transition duration-200 active:scale-[0.98] ${
                active
                  ? 'bg-blood-500/12 ring-2 ring-blood-400 shadow-lg shadow-blood-600/20'
                  : 'bg-ink-850/90 ring-white/10 hover:bg-ink-800 hover:ring-white/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <img
                    src={thumb}
                    alt=""
                    width={36}
                    height={36}
                    className="h-9 w-9 shrink-0 object-contain"
                    style={{ filter: `drop-shadow(0 3px 10px ${t.swatches[1]}66)` }}
                  />
                  <div className="flex items-center -space-x-1.5">
                    {t.swatches.map((hex, i) => (
                      <span
                        key={i}
                        className="h-4 w-4 rounded-full ring-2 ring-ink-900 shadow-sm"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
                {active && (
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-blood-500 text-white shadow">
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <p className="truncate text-sm font-black text-white">{t.name}</p>
                <p className="truncate text-[11px] text-zinc-400">{t.subtitle}</p>
              </div>

              <div
                className="flex items-center justify-between rounded-xl px-2.5 py-1.5 ring-1 ring-white/10"
                style={{ backgroundColor: t.surface }}
              >
                <span className="h-2 w-10 rounded-full bg-white/15" />
                <span
                  className="h-2.5 w-6 rounded-full"
                  style={{ background: `linear-gradient(90deg, ${t.swatches[0]}, ${t.swatches[1]})` }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ReportBugView({ uid, username, onBack }) {
  const [category, setCategory] = useState('other');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [myReports, setMyReports] = useState([]);

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(collection(db, 'bugReports'), where('uid', '==', uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data({ serverTimestamps: 'estimate' });
            return { id: d.id, ...data, createdMs: tsToMs(data.createdAt) };
          })
          .sort((a, b) => b.createdMs - a.createdMs);
        setMyReports(list);
      },
      () => setMyReports([])
    );
  }, [uid]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSent(false);
    setBusy(true);
    try {
      await submitBugReport({ uid, username, category, title, description });
      setTitle('');
      setDescription('');
      setCategory('other');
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

        <ErrorNote>{error}</ErrorNote>

        {sent && (
          <p className="flex items-center gap-2 rounded-2xl bg-emerald-500/15 px-3.5 py-2.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/30">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> Report sent! Thanks for helping improve War TCG.
          </p>
        )}

        <PrimaryButton type="submit" loading={busy} disabled={!title.trim() || !description.trim()}>
          <Send className="h-4 w-4" /> Submit bug report
        </PrimaryButton>
      </form>

      {myReports.length > 0 && (
        <section className="space-y-2 border-t border-white/10 pt-4">
          <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
            Your reports ({myReports.length})
          </h3>
          <ul className="space-y-2">
            {myReports.map((r) => {
              const badge = BUG_STATUS[r.status] ?? BUG_STATUS.open;
              return (
                <li key={r.id} className="rounded-2xl bg-ink-850/90 p-3.5 text-left ring-1 ring-white/10">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ring-1 ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className="text-[10px] font-bold text-zinc-500">{CAT_LABEL[r.category] ?? r.category}</span>
                        <span className="text-[10px] text-zinc-500">· {timeAgo(r.createdMs)}</span>
                      </div>
                      <p className="mt-1 text-sm font-black text-white">{r.title}</p>
                      <p className="mt-0.5 line-clamp-3 whitespace-pre-line text-xs text-zinc-400">{r.description}</p>
                      {r.adminNote && (
                        <p className="mt-2 rounded-xl bg-ink-900/90 px-3 py-2 text-xs text-sky-200 ring-1 ring-sky-400/25">
                          <span className="font-black text-sky-300">Dev note:</span> {r.adminNote}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label="Delete report"
                      onClick={() => confirm('Delete this bug report?') && deleteBugReport(r.id).catch(() => {})}
                      className="shrink-0 rounded-lg p-1.5 text-zinc-500 hover:bg-white/5 hover:text-blood-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function AccountSheet({ onClose }) {
  const { user, profile, signOut, updateAvatar, deleteAccount } = useAuth();
  const { friends, incoming } = useFriends();
  const { theme } = useTheme();
  const { dbPriceMode, inventoryPriceMode } = useSettings();
  const fileRef = useRef(null);

  const [view, setView] = useState('main'); // 'main' | 'friends' | 'settings' | 'themes' | 'crop' | 'changelog' | 'bug' | 'delete'
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [cropPreview, setCropPreview] = useState(null);

  // Delete account confirmation state
  const [confirmName, setConfirmName] = useState('');
  const [password, setPassword] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Revoke preview object URL on unmount or when replaced.
  useEffect(() => {
    return () => cropPreview?.revoke?.();
  }, [cropPreview]);

  const providers = (user?.providerData ?? []).map((p) => p.providerId);
  const hasPassword = providers.includes('password');
  const hasGoogle = providers.includes('google.com');
  const username = profile?.username ?? '';
  const nameMatches = Boolean(username) && confirmName.trim().toLowerCase() === username.toLowerCase();
  const canDelete = nameMatches && (!hasPassword || password.length > 0) && !deleteBusy;

  const onFilePick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError('');
    try {
      const next = await loadAvatarPreview(file);
      setCropPreview(next);
      setView('crop');
    } catch (err) {
      setPhotoError(friendlyAuthError(err));
    }
  };

  const cancelCrop = () => {
    setCropPreview(null);
    setPhotoError('');
    setView('main');
  };

  const saveCroppedPhoto = async (crop) => {
    if (!cropPreview?.file) return;
    setPhotoBusy(true);
    setPhotoError('');
    try {
      const dataUrl = await compressAvatarFile(cropPreview.file, crop);
      await updateAvatar(dataUrl);
      setCropPreview(null);
      setView('main');
    } catch (err) {
      setPhotoError(friendlyAuthError(err));
    } finally {
      setPhotoBusy(false);
    }
  };

  const removePhoto = async () => {
    setPhotoBusy(true);
    setPhotoError('');
    try {
      await updateAvatar(null);
    } catch (err) {
      setPhotoError(friendlyAuthError(err));
    } finally {
      setPhotoBusy(false);
    }
  };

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

  const fileInput = <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFilePick} />;

  if (view === 'friends') {
    return (
      <Sheet label="Friends" onClose={onClose} size="lg">
        {fileInput}
        <FriendsView onBack={() => setView('main')} />
      </Sheet>
    );
  }

  if (view === 'settings') {
    return (
      <Sheet label="General Settings" onClose={onClose} size="lg">
        {fileInput}
        <GeneralSettingsView onBack={() => setView('main')} />
      </Sheet>
    );
  }

  if (view === 'themes') {
    return (
      <Sheet label="Themes" onClose={onClose} size="lg">
        {fileInput}
        <ThemesView onBack={() => setView('main')} />
      </Sheet>
    );
  }

  if (view === 'crop' && cropPreview) {
    return (
      <Sheet label="Adjust profile photo" onClose={cancelCrop}>
        {fileInput}
        <AvatarCropEditor
          key={cropPreview.url}
          preview={cropPreview}
          busy={photoBusy}
          error={photoError}
          onCancel={cancelCrop}
          onPickAnother={() => fileRef.current?.click()}
          onSave={saveCroppedPhoto}
        />
      </Sheet>
    );
  }

  if (view === 'bug') {
    return (
      <Sheet label="Report a bug" onClose={onClose} size="lg">
        {fileInput}
        <ReportBugView uid={user?.uid} username={username} onBack={() => setView('main')} />
      </Sheet>
    );
  }

  if (view === 'changelog') {
    return (
      <Sheet label="Changelog" onClose={onClose} size="lg">
        {fileInput}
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
        {fileInput}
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
          {fileInput}
          <button
            type="button"
            disabled={photoBusy}
            onClick={() => fileRef.current?.click()}
            aria-label="Change account image"
            className="group relative mx-auto inline-block rounded-full transition active:scale-95 disabled:opacity-70"
          >
            <Avatar profile={profile} size="lg" />
            <span className="absolute -bottom-0.5 -right-0.5 grid h-7 w-7 place-items-center rounded-full bg-blood-500 text-white shadow-lg ring-2 ring-ink-900 transition group-hover:bg-blood-400">
              {photoBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
            </span>
          </button>

          <h2 className="mt-3 text-2xl font-black tracking-tight">{username}</h2>
          <p className="mt-0.5 text-sm text-zinc-400">{user?.email}</p>

          <div className="mt-3 flex items-center justify-center gap-2">
            <button
              type="button"
              disabled={photoBusy}
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full bg-ink-800 px-3.5 py-1.5 text-xs font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-95 disabled:opacity-50"
            >
              <Camera className="h-3.5 w-3.5" />
              {profile?.photoURL ? 'Change photo' : 'Add photo'}
            </button>
            {profile?.photoURL && (
              <button
                type="button"
                disabled={photoBusy}
                onClick={removePhoto}
                className="rounded-full bg-ink-800/70 px-3 py-1.5 text-xs font-bold text-zinc-400 ring-1 ring-white/10 transition hover:text-zinc-200 active:scale-95 disabled:opacity-50"
              >
                Remove
              </button>
            )}
          </div>
          {photoError && <p className="mt-2 text-xs text-blood-300">{photoError}</p>}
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
          <button
            type="button"
            onClick={() => setView('settings')}
            className="flex w-full items-center gap-3 rounded-2xl bg-ink-850/90 px-4 py-3.5 text-left ring-1 ring-white/10 transition hover:bg-ink-800 active:scale-[0.98]"
          >
            <Settings className="h-4 w-4 shrink-0 text-emerald-400" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-white">General Settings</span>
              <span className="block text-xs text-zinc-400">Price display & app preferences</span>
            </span>
            <span className="rounded-full bg-ink-800 px-2.5 py-0.5 text-[11px] font-black text-zinc-300 ring-1 ring-white/10">
              {dbPriceMode === 'market' ? 'Mkt' : 'Low'} / {inventoryPriceMode === 'market' ? 'Mkt' : 'Low'}
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" />
          </button>

          <button
            type="button"
            onClick={() => setView('themes')}
            className="flex w-full items-center gap-3 rounded-2xl bg-ink-850/90 px-4 py-3.5 text-left ring-1 ring-white/10 transition hover:bg-ink-800 active:scale-[0.98]"
          >
            <Palette className="h-4 w-4 shrink-0 text-blood-400" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-white">Themes</span>
              <span className="block text-xs text-zinc-400">Switch app color scheme</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-ink-800 px-2.5 py-0.5 text-[11px] font-black text-zinc-200 ring-1 ring-white/10">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: `linear-gradient(135deg, ${theme.swatches[0]}, ${theme.swatches[1]})` }}
              />
              {theme.name}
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
            disabled={busy || photoBusy}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-ink-800 py-3.5 text-[15px] font-bold text-zinc-100 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.98] disabled:opacity-60"
          >
            <LogOut className="h-4 w-4" />
            Log out
          </button>

          <button
            type="button"
            disabled={busy || photoBusy}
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
