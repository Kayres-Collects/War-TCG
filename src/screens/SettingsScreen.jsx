import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  AtSign,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  DollarSign,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  ScanLine,
  ScrollText,
  Search,
  Settings,
  Sparkles,
  Trash2,
  User,
  X
} from 'lucide-react';
import { useAuth } from '../auth/context';
import { useUsernameCheck } from '../auth/useUsernameCheck';
import Avatar from '../components/auth/Avatar';
import AvatarCropEditor from '../components/auth/AvatarCropEditor';
import CardImage from '../components/CardImage';
import { ErrorNote, Field, PasswordInput, PrimaryButton, TextInput, UsernameHint } from '../components/auth/fields';
import { useBackClose } from '../hooks/useBackClose';
import { useCardDb } from '../hooks/useCardDb';
import { useNow } from '../hooks/useNow';
import { friendlyAuthError } from '../lib/authErrors';
import { compressAvatarFile, loadAvatarPreview } from '../lib/avatar';
import { APP_VERSION, CHANGELOG } from '../lib/changelog';
import { buildCardIndex } from '../lib/inventory';
import {
  clearAllLocalScanSamples,
  removeLocalSamplesForCard,
  subscribeLocalScanSamples
} from '../lib/scannerLearning';
import { PRICE_MODES, useSettings } from '../lib/settings';
import { getThemeLogoSrc, useTheme } from '../lib/themes';

const CHANGELOG_TAG_STYLE = {
  New: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
  Improved: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
  Fixed: 'bg-amber-400/15 text-amber-300 ring-amber-400/30'
};

const USERNAME_COOLDOWN_MS = 24 * 60 * 60 * 1000;

const SETTING_GROUPS = [
  {
    label: 'Account',
    items: [
      {
        id: 'account',
        label: 'Account',
        hint: 'Photo, screen name & password',
        description: 'Manage your profile picture, screen name (changeable once every 24 hours), and password.',
        icon: User
      }
    ]
  },
  {
    label: 'General',
    items: [
      {
        id: 'prices',
        label: 'Prices',
        hint: 'Market vs. Current Low',
        description: 'Choose whether cards in the database and your inventory display TCGplayer Market or Current Low out of the gate.',
        icon: DollarSign
      },
      {
        id: 'database',
        label: 'Database',
        hint: 'Leaked cards & spoilers',
        description: 'Control whether temporary leaked/upcoming cards appear in your card browser, deck builder, and filters.',
        icon: EyeOff
      },
      {
        id: 'scanner',
        label: 'Card Scanner',
        hint: 'Local learned overrides',
        description: 'Manage card overrides your device has learned privately to improve scanning tricky foils and sleeves.',
        icon: ScanLine
      },
      {
        id: 'appearance',
        label: 'Appearance',
        hint: 'Themes & custom logos',
        description: 'Switch the app color scheme, glows, and matching compass logo on this device.',
        icon: Palette
      },
      {
        id: 'changelog',
        label: 'Changelog',
        hint: `What’s new · v${APP_VERSION}`,
        description: 'Recent features, improvements, and fixes in War TCG.',
        icon: ScrollText
      }
    ]
  }
];

const ALL_ITEMS = SETTING_GROUPS.flatMap((g) => g.items);

function formatCooldown(ms) {
  const totalMins = Math.max(1, Math.ceil(ms / 60_000));
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs <= 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

function PriceModeSwitch({ value, onChange, ariaLabel }) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="grid grid-cols-2 gap-1.5 rounded-2xl bg-ink-950/80 p-1.5 ring-1 ring-white/10"
    >
      {PRICE_MODES.map((m) => {
        const active = value === m.id;
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(m.id)}
            className={`rounded-xl px-4 py-2.5 text-sm font-black transition active:scale-[0.98] ${
              active
                ? 'bg-gradient-to-b from-blood-500 to-blood-600 text-white shadow-lg shadow-blood-600/30 ring-1 ring-white/15'
                : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
            }`}
          >
            {m.label}
          </button>
        );
      })}
    </div>
  );
}

function AccountSection() {
  const { user, profile, updateAvatar, changeUsername, changePassword, resetPassword } = useAuth();
  const now = useNow(30_000);

  // ---- Profile photo ----
  const fileRef = useRef(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [cropPreview, setCropPreview] = useState(null);

  useEffect(() => {
    return () => cropPreview?.revoke?.();
  }, [cropPreview]);

  const onFilePick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError('');
    try {
      const next = await loadAvatarPreview(file);
      setCropPreview(next);
    } catch (err) {
      setPhotoError(friendlyAuthError(err));
    }
  };

  const saveCroppedPhoto = async (crop) => {
    if (!cropPreview?.file) return;
    setPhotoBusy(true);
    setPhotoError('');
    try {
      const dataUrl = await compressAvatarFile(cropPreview.file, crop);
      await updateAvatar(dataUrl);
      setCropPreview(null);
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

  // ---- Screen name (once every 24 hours) ----
  const currentUsername = profile?.username ?? '';
  const [nameDraft, setNameDraft] = useState(null);
  const [nameBusy, setNameBusy] = useState(false);
  const [nameError, setNameError] = useState('');
  const [nameSaved, setNameSaved] = useState(false);

  const nameInput = nameDraft ?? currentUsername;
  const trimmedName = nameInput.trim();
  const isSameExact = trimmedName === currentUsername;
  const isCaseOnlyChange = !isSameExact && trimmedName.toLowerCase() === currentUsername.toLowerCase();
  const checkStatus = useUsernameCheck(isSameExact || isCaseOnlyChange ? '' : trimmedName);

  const lastChangedMs = profile?.usernameChangedAt?.toMillis?.() ?? 0;
  const remainingCooldownMs = lastChangedMs ? Math.max(0, lastChangedMs + USERNAME_COOLDOWN_MS - now) : 0;
  const onCooldown = remainingCooldownMs > 0;
  const canSaveName =
    !onCooldown &&
    !nameBusy &&
    !isSameExact &&
    trimmedName.length >= 3 &&
    (isCaseOnlyChange || checkStatus === 'available');

  const onSaveUsername = async (e) => {
    e.preventDefault();
    if (!canSaveName) return;
    setNameBusy(true);
    setNameError('');
    setNameSaved(false);
    try {
      await changeUsername(trimmedName);
      setNameDraft(null);
      setNameSaved(true);
    } catch (err) {
      setNameError(friendlyAuthError(err));
    } finally {
      setNameBusy(false);
    }
  };

  // ---- Password ----
  const providers = (user?.providerData ?? []).map((p) => p.providerId);
  const hasPassword = providers.includes('password');
  const hasGoogle = providers.includes('google.com');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSaved, setPwSaved] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const passwordsMatch = newPassword.length >= 6 && newPassword === confirmPassword;
  const canSavePassword = hasPassword && !pwBusy && currentPassword.length > 0 && passwordsMatch;

  const onSavePassword = async (e) => {
    e.preventDefault();
    if (!canSavePassword) return;
    setPwBusy(true);
    setPwError('');
    setPwSaved(false);
    try {
      await changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwSaved(true);
    } catch (err) {
      setPwError(friendlyAuthError(err));
    } finally {
      setPwBusy(false);
    }
  };

  const onSendReset = async () => {
    if (!user?.email) return;
    setPwError('');
    setResetSent(false);
    try {
      await resetPassword(user.email);
      setResetSent(true);
    } catch (err) {
      setPwError(friendlyAuthError(err));
    }
  };

  return (
    <div className="space-y-4">
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFilePick} />

      {/* Profile Photo Card */}
      <section className="rounded-3xl bg-ink-850/95 p-5 ring-1 ring-white/10 space-y-4">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-blood-500/15 text-blood-300 ring-1 ring-blood-500/30">
            <Camera className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-black tracking-tight text-white">Profile Photo</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Shown next to your name in tournaments, friends, and shared inventories.
            </p>
          </div>
        </div>

        {cropPreview ? (
          <div className="rounded-2xl bg-ink-900/90 p-4 ring-1 ring-white/10">
            <AvatarCropEditor
              key={cropPreview.url}
              preview={cropPreview}
              busy={photoBusy}
              error={photoError}
              onCancel={() => {
                setCropPreview(null);
                setPhotoError('');
              }}
              onPickAnother={() => fileRef.current?.click()}
              onSave={saveCroppedPhoto}
            />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-4 border-t border-white/5 pt-4">
            <button
              type="button"
              disabled={photoBusy}
              onClick={() => fileRef.current?.click()}
              aria-label="Change profile photo"
              className="group relative shrink-0 rounded-full transition active:scale-95 disabled:opacity-70"
            >
              <Avatar profile={profile} size="lg" />
              <span className="absolute -bottom-0.5 -right-0.5 grid h-7 w-7 place-items-center rounded-full bg-blood-500 text-white shadow-lg ring-2 ring-ink-900 transition group-hover:bg-blood-400">
                {photoBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
              </span>
            </button>

            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="truncate text-sm font-black text-white">{currentUsername || 'Player'}</p>
                <p className="truncate text-xs text-zinc-400">{user?.email}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={photoBusy}
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-ink-800 px-3.5 py-2 text-xs font-bold text-zinc-100 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-95 disabled:opacity-50"
                >
                  <Camera className="h-3.5 w-3.5" />
                  {profile?.photoURL ? 'Change photo' : 'Add photo'}
                </button>
                {profile?.photoURL && (
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={removePhoto}
                    className="rounded-xl bg-ink-900/90 px-3.5 py-2 text-xs font-bold text-zinc-400 ring-1 ring-white/10 transition hover:text-zinc-200 active:scale-95 disabled:opacity-50"
                  >
                    Remove
                  </button>
                )}
              </div>
              {photoError && <p className="text-xs text-blood-300">{photoError}</p>}
            </div>
          </div>
        )}
      </section>

      {/* Screen Name Card (once per 24h) */}
      <section className="rounded-3xl bg-ink-850/95 p-5 ring-1 ring-white/10 space-y-4">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30">
            <AtSign className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-black tracking-tight text-white">Screen Name</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Your public pirate name. You can change your screen name once every 24 hours.
            </p>
          </div>
        </div>

        {onCooldown && (
          <div className="flex items-center gap-2.5 rounded-2xl bg-amber-400/10 px-3.5 py-2.5 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/25">
            <Clock className="h-4 w-4 shrink-0 text-amber-300" />
            <span>
              You recently changed your screen name. You can change it again in{' '}
              <strong className="font-black text-white">{formatCooldown(remainingCooldownMs)}</strong>.
            </span>
          </div>
        )}

        <form onSubmit={onSaveUsername} className="space-y-3 border-t border-white/5 pt-4" noValidate>
          <Field
            label="Screen name"
            hint={
              isSameExact ? (
                <span className="text-xs text-zinc-500">Current screen name</span>
              ) : isCaseOnlyChange ? (
                <span className="text-xs text-emerald-400">Capitalization update ready</span>
              ) : (
                <UsernameHint status={checkStatus} />
              )
            }
          >
            <TextInput
              value={nameInput}
              disabled={onCooldown || nameBusy}
              onChange={(e) => {
                setNameDraft(e.target.value);
                setNameError('');
                setNameSaved(false);
              }}
              placeholder={currentUsername || 'StrawHatKing'}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={20}
            />
          </Field>

          <ErrorNote>{nameError}</ErrorNote>

          {nameSaved && (
            <div className="flex items-center gap-2 rounded-2xl bg-emerald-500/10 px-3.5 py-2.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/30">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Screen name updated! Next change available in 24 hours.
            </div>
          )}

          <PrimaryButton type="submit" disabled={!canSaveName} loading={nameBusy}>
            Save screen name
          </PrimaryButton>
        </form>
      </section>

      {/* Password Card */}
      <section className="rounded-3xl bg-ink-850/95 p-5 ring-1 ring-white/10 space-y-4">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30">
            <KeyRound className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-black tracking-tight text-white">Password</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              {hasPassword
                ? 'Update the password used to sign in with your email address.'
                : 'Manage how you sign in to War TCG.'}
            </p>
          </div>
        </div>

        {hasPassword ? (
          <form onSubmit={onSavePassword} className="space-y-3 border-t border-white/5 pt-4" noValidate>
            <Field label="Current password">
              <PasswordInput
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  setPwError('');
                  setPwSaved(false);
                }}
                placeholder="Enter current password"
                autoComplete="current-password"
              />
            </Field>

            <Field
              label="New password"
              hint={
                newPassword && newPassword.length < 6 ? (
                  <span className="text-xs text-amber-300">At least 6 characters</span>
                ) : null
              }
            >
              <PasswordInput
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setPwError('');
                  setPwSaved(false);
                }}
                placeholder="At least 6 characters"
                autoComplete="new-password"
              />
            </Field>

            <Field
              label="Confirm new password"
              hint={
                confirmPassword && confirmPassword !== newPassword ? (
                  <span className="text-xs text-blood-300">Passwords don’t match</span>
                ) : null
              }
            >
              <PasswordInput
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setPwError('');
                  setPwSaved(false);
                }}
                placeholder="Re-enter new password"
                autoComplete="new-password"
              />
            </Field>

            <ErrorNote>{pwError}</ErrorNote>

            {pwSaved && (
              <div className="flex items-center gap-2 rounded-2xl bg-emerald-500/10 px-3.5 py-2.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/30">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Password updated!
              </div>
            )}

            {resetSent && (
              <div className="flex items-center gap-2 rounded-2xl bg-sky-500/10 px-3.5 py-2.5 text-xs font-bold text-sky-300 ring-1 ring-sky-500/30">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Password reset email sent to {user?.email}.
              </div>
            )}

            <PrimaryButton type="submit" disabled={!canSavePassword} loading={pwBusy}>
              Update password
            </PrimaryButton>

            <button
              type="button"
              onClick={onSendReset}
              className="w-full py-1 text-center text-xs font-bold text-zinc-400 transition hover:text-zinc-200"
            >
              Forgot current password? Send a reset email
            </button>
          </form>
        ) : (
          <div className="border-t border-white/5 pt-4">
            <p className="rounded-2xl bg-ink-900/90 px-4 py-3 text-xs leading-relaxed text-zinc-400 ring-1 ring-white/5">
              {hasGoogle
                ? 'You sign in with Google, so your password and security settings are managed through your Google Account.'
                : 'Password changes are only available for email and password accounts.'}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

function PricesSection() {
  const { dbPriceMode, inventoryPriceMode, updateSettings } = useSettings();

  return (
    <div className="space-y-4">
      {/* Card Database Pricing */}
      <section className="rounded-3xl bg-ink-850/95 p-5 ring-1 ring-white/10 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-blood-500/15 text-blood-300 ring-1 ring-blood-500/30">
              <Search className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-black tracking-tight text-white">Card Database</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">
                Sets the small price badge in the top-right corner of every card in the database, plus deck cost totals.
              </p>
            </div>
          </div>

          <div className="hidden sm:flex shrink-0 flex-col items-end gap-1 rounded-2xl bg-ink-900/90 px-3 py-2 ring-1 ring-white/10">
            <span className="rounded-md bg-black/80 px-1.5 py-0.5 text-[11px] font-black text-emerald-300 tabular-nums ring-1 ring-white/10">
              {dbPriceMode === 'market' ? '$24.50' : '$19.00'}
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              {dbPriceMode === 'market' ? 'Market badge' : 'Low badge'}
            </span>
          </div>
        </div>

        <PriceModeSwitch
          value={dbPriceMode}
          onChange={(dbPriceMode) => updateSettings({ dbPriceMode })}
          ariaLabel="Card Database price display"
        />
      </section>

      {/* Inventory Pricing */}
      <section className="rounded-3xl bg-ink-850/95 p-5 ring-1 ring-white/10 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
              <Archive className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-black tracking-tight text-white">Inventory</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">
                Sets your overall collection value, location totals, sort-by-value order, and the small price shown on each inventory card.
              </p>
            </div>
          </div>

          <div className="hidden sm:flex shrink-0 flex-col items-end rounded-2xl bg-ink-900/90 px-3 py-2 ring-1 ring-white/10">
            <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-zinc-500">
              {inventoryPriceMode === 'market' ? 'Value · Market' : 'Value · Low'}
            </span>
            <span className="text-sm font-black text-white tabular-nums">
              {inventoryPriceMode === 'market' ? '$1,420.00' : '$1,185.00'}
            </span>
          </div>
        </div>

        <PriceModeSwitch
          value={inventoryPriceMode}
          onChange={(inventoryPriceMode) => updateSettings({ inventoryPriceMode })}
          ariaLabel="Inventory price display"
        />
      </section>

      <p className="px-1 text-xs text-zinc-500">
        Changes save automatically on this device and update immediately across the app. Graded slabs with a custom value still keep their custom price.
      </p>
    </div>
  );
}

function DatabaseSection() {
  const { hideLeakedCards, updateSettings } = useSettings();
  const [clearingCache, setClearingCache] = useState(false);

  const handleReloadCache = async () => {
    if (clearingCache) return;
    setClearingCache(true);
    try {
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => /^(war-tcg-thumbs|optcg-card-art|optcg-card-db|optcg-prices|optcg-scan-index)/.test(k))
            .map((k) => caches.delete(k)),
        );
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
      }
    } catch {
      // Ignore cache API errors on restricted browsers; reload will still refresh.
    }
    window.location.reload();
  };

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-ink-850/95 p-5 ring-1 ring-white/10 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl ring-1 transition ${
                hideLeakedCards
                  ? 'bg-emerald-500/15 text-emerald-400 ring-emerald-500/30'
                  : 'bg-fuchsia-500/15 text-fuchsia-300 ring-fuchsia-500/30'
              }`}
            >
              {hideLeakedCards ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-black tracking-tight text-white">Hide leaked cards</h2>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ring-1 ${
                    hideLeakedCards
                      ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'
                      : 'bg-fuchsia-500/15 text-fuchsia-200 ring-fuchsia-400/30'
                  }`}
                >
                  {hideLeakedCards ? 'Spoiler-free' : 'Shown first'}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                Hide temporary leaked and unreleased spoiler cards from the card database, deck builder, search, and filters.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={hideLeakedCards}
            aria-label="Hide leaked cards"
            onClick={() => updateSettings({ hideLeakedCards: !hideLeakedCards })}
            className={`relative mt-1 h-7 w-12 shrink-0 rounded-full transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blood-500 ${
              hideLeakedCards ? 'bg-blood-500' : 'bg-ink-700 ring-1 ring-white/10'
            }`}
          >
            <span
              className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-md transition-all duration-200 ease-smooth ${
                hideLeakedCards ? 'left-[26px]' : 'left-1'
              }`}
            />
          </button>
        </div>

        <div className="rounded-2xl bg-ink-900/90 px-4 py-3 ring-1 ring-white/[0.06] flex items-start gap-2.5">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-fuchsia-400" />
          <p className="text-xs leading-relaxed text-zinc-400">
            {hideLeakedCards
              ? 'Leaked cards are hidden on this device. You’ll only see officially released sets (newest first) until you turn this off.'
              : 'Leaked cards are shown at the very top of the database with a LEAKED tag.'}
          </p>
        </div>
      </section>

      <section className="rounded-3xl bg-ink-850/95 p-5 ring-1 ring-white/10 space-y-4">
        <div className="flex items-start gap-3 min-w-0">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30">
            <RefreshCw className={`h-5 w-5 ${clearingCache ? 'animate-spin' : ''}`} />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-black tracking-tight text-white">Reload card images &amp; cache</h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Clear saved card thumbnails, prices, and database cache on this device and fetch the latest versions. Useful if card art looks outdated after an update.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink-900/90 px-4 py-3 ring-1 ring-white/[0.06]">
          <p className="text-xs leading-relaxed text-zinc-400">
            Does not sign you out or delete your decks, collection, or settings.
          </p>
          <button
            type="button"
            onClick={handleReloadCache}
            disabled={clearingCache}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-sky-500/20 px-4 text-xs font-black text-sky-200 ring-1 ring-sky-400/35 transition hover:bg-sky-500/30 hover:text-white active:scale-95 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${clearingCache ? 'animate-spin' : ''}`} />
            <span>{clearingCache ? 'Refreshing…' : 'Clear cache & reload'}</span>
          </button>
        </div>
      </section>

      <p className="px-1 text-xs text-zinc-500">
        These preferences apply to this device only.
      </p>
    </div>
  );
}

function AppearanceSection() {
  const { themeId, theme, logoSrc, themes, setTheme } = useTheme();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 rounded-3xl bg-ink-850/95 p-4 ring-1 ring-blood-500/35">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={logoSrc}
            alt=""
            width={44}
            height={44}
            className="h-11 w-11 shrink-0 object-contain drop-shadow-[0_4px_12px_color-mix(in_srgb,var(--color-blood-500)_55%,transparent)]"
          />
          <div className="min-w-0">
            <p className="truncate text-base font-black text-white">{theme.name}</p>
            <p className="truncate text-xs font-semibold text-blood-300">{theme.subtitle}</p>
          </div>
        </div>
        <span className="shrink-0 rounded-xl bg-gradient-to-b from-blood-500 to-blood-600 px-3.5 py-1.5 text-xs font-black text-white shadow-md shadow-blood-600/35 ring-1 ring-white/15">
          Active
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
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
                  : 'bg-ink-850/95 ring-white/10 hover:bg-ink-800 hover:ring-white/20'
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

function ScannerSection() {
  const { cards } = useCardDb();
  const cardIndex = useMemo(() => buildCardIndex(cards), [cards]);
  const [samples, setSamples] = useState([]);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => subscribeLocalScanSamples(setSamples), []);

  const grouped = useMemo(() => {
    const map = new Map();
    for (const s of samples) {
      const prev = map.get(s.id);
      if (prev) {
        prev.count += 1;
        if ((s.savedAt || 0) > prev.savedAt) prev.savedAt = s.savedAt || 0;
      } else {
        map.set(s.id, {
          id: s.id,
          baseId: s.baseId || s.id.split('_')[0],
          name: s.name || s.id,
          count: 1,
          savedAt: s.savedAt || 0
        });
      }
    }
    return [...map.values()].sort((a, b) => b.savedAt - a.savedAt);
  }, [samples]);

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-ink-900/90 p-5 ring-1 ring-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30">
              <ScanLine className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-black text-white">Local Scanner Training</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">
                When you tap <strong className="text-zinc-200">Wrong card?</strong> in the scanner and pick the real card, its visual
                fingerprint is saved privately on this device so future scans lock on faster.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-xl bg-ink-850 px-3 py-1.5 text-xs font-black text-zinc-200 ring-1 ring-white/10 tabular-nums">
              {grouped.length} {grouped.length === 1 ? 'card' : 'cards'} · {samples.length}{' '}
              {samples.length === 1 ? 'sample' : 'samples'}
            </span>
          </div>
        </div>

        {grouped.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-white/10 bg-ink-950/50 px-4 py-8 text-center">
            <p className="text-sm font-bold text-zinc-300">No local overrides saved yet</p>
            <p className="mt-1 text-xs text-zinc-500">
              If a foil or sleeved card ever misscans, tap <strong className="text-zinc-300">Wrong card?</strong> in the scanner to teach this device.
            </p>
          </div>
        ) : (
          <>
            <ul className="mt-4 divide-y divide-white/[0.06] overflow-hidden rounded-2xl bg-ink-950/60 ring-1 ring-white/[0.06]">
              {grouped.map((g) => {
                const card = cardIndex.byId.get(g.id);
                return (
                  <li key={g.id} className="flex items-center gap-3 p-3">
                    <div className="relative aspect-[63/88] w-10 shrink-0 overflow-hidden rounded-lg bg-ink-850 ring-1 ring-white/10">
                      {card && <CardImage card={card} className="absolute inset-0" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-black text-white">{card?.name || g.name}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                        <span className="font-mono font-bold text-blood-400">{card?.baseId || g.baseId}</span>
                        {card?.isAlt && <span className="font-bold text-amber-300">· Alt</span>}
                        <span>
                          · {g.count} {g.count === 1 ? 'saved angle' : 'saved angles'}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeLocalSamplesForCard(g.id)}
                      aria-label={`Remove learned samples for ${g.name}`}
                      className="inline-flex items-center gap-1 rounded-xl bg-ink-850 px-2.5 py-1.5 text-xs font-bold text-zinc-400 ring-1 ring-white/10 hover:bg-blood-500/20 hover:text-blood-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              {confirmReset ? (
                <>
                  <span className="text-xs font-semibold text-zinc-400">Clear all local training on this device?</span>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-xl bg-ink-800 px-3 py-1.5 text-xs font-bold text-zinc-300 ring-1 ring-white/10"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearAllLocalScanSamples();
                      setConfirmReset(false);
                    }}
                    className="rounded-xl bg-blood-500 px-3.5 py-1.5 text-xs font-black text-white"
                  >
                    Yes, reset all
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blood-500/15 px-3.5 py-2 text-xs font-black text-blood-300 ring-1 ring-blood-500/30 hover:bg-blood-500/25"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Reset local scanner training
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ChangelogSection() {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 rounded-3xl bg-ink-850/95 px-5 py-3.5 ring-1 ring-white/10">
        <span className="text-xs font-bold text-zinc-400">Current app version</span>
        <span className="rounded-full bg-blood-500/15 px-3 py-1 text-xs font-black text-blood-300 ring-1 ring-blood-500/30">
          v{APP_VERSION}
        </span>
      </div>

      {CHANGELOG.map((entry, idx) => (
        <section key={entry.version} className="rounded-3xl bg-ink-850/95 p-5 ring-1 ring-white/10">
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
              <h2 className="text-sm font-black tracking-tight text-white">{entry.title}</h2>
            </div>
            <span className="text-[11px] font-semibold text-zinc-500">{entry.date}</span>
          </div>

          <ul className="mt-3 space-y-2">
            {entry.items.map((item, i) => (
              <li key={i} className="flex items-start gap-2 text-xs leading-relaxed text-zinc-300">
                <span
                  className={`mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider ring-1 ${
                    CHANGELOG_TAG_STYLE[item.tag] ?? 'bg-ink-800 text-zinc-300 ring-white/10'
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
  );
}

export default function SettingsScreen({ initialCategory = 'account', onClose }) {
  useBackClose(onClose);
  const [activeCategory, setActiveCategory] = useState(initialCategory);
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const { dbPriceMode, inventoryPriceMode, hideLeakedCards } = useSettings();
  const { theme } = useTheme();

  const activeMeta = ALL_ITEMS.find((item) => item.id === activeCategory) ?? ALL_ITEMS[0];

  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      } else if (!inInput && e.key === '[') {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      } else if (e.key === 'Escape') {
        if (sidebarOpen && window.innerWidth < 1024) {
          setSidebarOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen, onClose]);

  const selectCategory = (id) => {
    setActiveCategory(id);
    if (window.innerWidth < 1024) setSidebarOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Mobile Drawer Header */}
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3.5 pt-[max(0.875rem,env(safe-area-inset-top))] lg:hidden">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-blood-500/20 text-blood-400 ring-1 ring-blood-500/35">
            <Settings className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-black tracking-tight text-white">Settings</p>
            <p className="text-[10px] font-semibold text-zinc-500">Categories</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close categories panel"
          className="grid h-8 w-8 place-items-center rounded-xl text-zinc-400 hover:bg-white/5 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Category List */}
      <nav aria-label="Settings categories" className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 py-4">
        {SETTING_GROUPS.map((group) => (
          <div key={group.label} className="space-y-1">
            <p className="px-2.5 pb-1 text-[10px] font-black uppercase tracking-[0.16em] text-zinc-500">
              {group.label}
            </p>
            <ul className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeCategory === item.id;
                const badge =
                  item.id === 'prices'
                    ? `${dbPriceMode === 'market' ? 'Mkt' : 'Low'}/${inventoryPriceMode === 'market' ? 'Mkt' : 'Low'}`
                    : item.id === 'database'
                      ? hideLeakedCards
                        ? 'Hidden'
                        : 'Shown'
                      : item.id === 'appearance'
                        ? theme.name.split(' ')[0]
                        : null;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => selectCategory(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`group relative flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition duration-150 ${
                        active
                          ? 'bg-white/[0.08] text-white shadow-sm ring-1 ring-white/10'
                          : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
                      }`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-blood-500"
                        />
                      )}
                      <span
                        className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg transition ${
                          active
                            ? 'bg-blood-500/20 text-blood-300 ring-1 ring-blood-500/35'
                            : 'bg-ink-900/90 text-zinc-400 ring-1 ring-white/[0.06] group-hover:text-zinc-200'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-bold leading-tight">{item.label}</span>
                        <span className="mt-0.5 block truncate text-[11px] font-medium text-zinc-500">
                          {item.hint}
                        </span>
                      </span>
                      {badge && (
                        <span className="shrink-0 rounded-full bg-ink-900/90 px-2 py-0.5 text-[10px] font-bold text-zinc-400 ring-1 ring-white/10">
                          {badge}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer hint */}
      <div className="border-t border-white/[0.06] px-4 py-3 text-[11px] text-zinc-500">
        <div className="flex items-center justify-between gap-2">
          <span>Preferences saved locally</span>
          <kbd className="hidden rounded bg-ink-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 ring-1 ring-white/10 lg:inline">
            [
          </kbd>
        </div>
      </div>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-label="General Settings"
      className="fixed inset-0 z-50 flex flex-col bg-ink-950 text-zinc-100 animate-fade-in"
    >
      {/* ---- Sticky Top Header ---- */}
      <header className="glass shrink-0 border-b border-white/[0.07] pt-[env(safe-area-inset-top)]">
        <div className="flex h-16 items-center justify-between gap-3 px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label={sidebarOpen ? 'Hide categories panel' : 'Show categories panel'}
              aria-expanded={sidebarOpen}
              title={sidebarOpen ? 'Hide categories ([ or ⌘B)' : 'Show categories ([ or ⌘B)'}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink-900 text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-800 hover:text-white active:scale-95"
            >
              {sidebarOpen ? <PanelLeftClose className="h-5 w-5" /> : <PanelLeftOpen className="h-5 w-5" />}
            </button>

            <div className="flex min-w-0 items-center gap-2">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-blood-500 to-blood-700 text-white shadow-md shadow-blood-600/30">
                <Settings className="h-4 w-4" />
              </span>
              <span className="truncate text-sm font-black tracking-tight text-white">Settings</span>
              <span className="text-zinc-700">/</span>
              <span className="truncate text-sm font-bold text-blood-300">{activeMeta.label}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-ink-900 px-3.5 text-xs font-black text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-800 hover:text-white active:scale-95"
          >
            <span>Done</span>
            <X className="h-4 w-4 text-zinc-400" />
          </button>
        </div>
      </header>

      {/* ---- Mobile/Tablet Slide-Over Backdrop ---- */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px] lg:hidden animate-fade-in"
        />
      )}

      {/* ---- Body: Slide-In/Out Left Categories + Main Settings Editor ---- */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Mobile/Tablet Slide-Over Drawer */}
        <aside
          aria-label="Settings navigation"
          className={`fixed inset-y-0 left-0 z-50 w-72 border-r border-white/[0.07] bg-ink-950 shadow-2xl shadow-black/80 transition-transform duration-200 ease-out lg:hidden ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {sidebarContent}
        </aside>

        {/* Desktop Collapsible Slide-In/Out Side Panel */}
        <aside
          aria-label="Settings navigation"
          className={`hidden shrink-0 border-r border-white/[0.07] bg-ink-950/95 transition-[width,opacity] duration-200 ease-out lg:block ${
            sidebarOpen ? 'w-72 opacity-100' : 'w-0 overflow-hidden border-r-0 opacity-0'
          }`}
        >
          <div className="h-full w-72">{sidebarContent}</div>
        </aside>

        {/* Main Settings Workspace */}
        <main className="min-w-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:py-8">
            <div className="border-b border-white/[0.06] pb-4">
              <h1 className="text-2xl font-black tracking-tight text-white lg:text-[26px]">
                {activeMeta.label}
              </h1>
              {activeMeta.description && (
                <p className="mt-1 text-sm text-zinc-400">{activeMeta.description}</p>
              )}
            </div>

            {activeCategory === 'account' && <AccountSection />}
            {activeCategory === 'prices' && <PricesSection />}
            {activeCategory === 'database' && <DatabaseSection />}
            {activeCategory === 'scanner' && <ScannerSection />}
            {activeCategory === 'appearance' && <AppearanceSection />}
            {activeCategory === 'changelog' && <ChangelogSection />}
          </div>
        </main>
      </div>
    </div>
  );
}
