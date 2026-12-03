import { useRef, useState } from 'react';
import { AlertTriangle, Camera, ChevronLeft, ChevronRight, Loader2, LogOut, ScrollText, Trash2, Users } from 'lucide-react';
import Sheet from '../Sheet';
import Avatar from './Avatar';
import { ErrorNote, Field, PasswordInput, TextInput } from './fields';
import { useAuth } from '../../auth/context';
import { compressAvatarFile } from '../../lib/avatar';
import { friendlyAuthError } from '../../lib/authErrors';
import { APP_VERSION, CHANGELOG } from '../../lib/changelog';

const TAG_STYLE = {
  New: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
  Improved: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
  Fixed: 'bg-amber-400/15 text-amber-300 ring-amber-400/30'
};

export default function AccountSheet({ onClose }) {
  const { user, profile, signOut, updateAvatar, deleteAccount } = useAuth();
  const fileRef = useRef(null);

  const [view, setView] = useState('main'); // 'main' | 'changelog' | 'delete'
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');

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

  const onFilePick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    setPhotoError('');
    try {
      const dataUrl = await compressAvatarFile(file);
      await updateAvatar(dataUrl);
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
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFilePick} />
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
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Berries</p>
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

        <div className="rounded-2xl bg-ink-850/90 p-4 text-left ring-1 ring-white/10">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm font-black tracking-tight text-white">
              <Users className="h-4 w-4 text-amber-300" />
              Friends
            </span>
            <span className="rounded-full bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300 ring-1 ring-amber-400/30">
              WIP
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
            Add friends by username, track their bounties, and invite them into games or trades. Coming soon.
          </p>
        </div>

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
