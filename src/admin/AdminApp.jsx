import { useEffect, useMemo, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut
} from 'firebase/auth';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  Activity,
  AlertTriangle,
  Award,
  Ban,
  Bug,
  Check,
  ChevronRight,
  Clock,
  Coins,
  Flag,
  Image,
  Layers,
  LayoutDashboard,
  Lightbulb,
  Lock,
  LogOut,
  Search,
  Shield,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Store,
  Swords,
  Tag,
  Trash2,
  TrendingUp,
  Unlock,
  Users,
  X
} from 'lucide-react';
import { auth, db } from '../lib/firebase';
import { useCardDb } from '../hooks/useCardDb';
import { useNow } from '../hooks/useNow';
import { buildCardIndex } from '../lib/inventory';
import {
  LOSS_PERCENT,
  adminSaveBountySettings,
  banUntilMs,
  berries,
  bountiesRef,
  clearDeniedClaim,
  decideClaim,
  deleteBounty,
  deniedCooldownUntilMs,
  formatBanRemaining,
  freezeUntilMs,
  isAdminUid,
  isBountyFrozen,
  isLiveEventActive,
  isUserBanned,
  lossFor,
  postBounty,
  setBountyActive,
  subscribeBountySettings,
  tsToMs,
  unlockBounty
} from '../lib/bounty';
import {
  adminDeleteGame,
  adminForceEndGame,
  adminFreezeBounty,
  adminResetPairCooldown,
  adminResolveFlag,
  adminUnbanUser,
  adminUnfreezeBounty
} from '../lib/admin';
import { DEFAULT_SHOP_SETTINGS, availableSheetsFrom, subscribeAllProxyOrders, subscribeShopSettings } from '../lib/shop';
import { isPriceReport } from '../lib/priceOverrides';
import { subscribeAdminScanSamples, subscribeScanMistakes } from '../lib/scannerLearning';
import { describeSettings, modeLabel } from '../lib/play';
import Avatar from '../components/auth/Avatar';
import CardImage from '../components/CardImage';
import { ErrorNote, GoogleButton, PrimaryButton } from '../components/auth/fields';
import AdminShell from './AdminShell';
import PlayerInspector from './PlayerInspector';
import EventsAndNotifyTab from './EventsAndNotifyTab';
import BugReportsTab from './BugReportsTab';
import FeatureRequestsTab from './FeatureRequestsTab';
import ProxyShopTab from './ProxyShopTab';
import PriceOverridesTab from './PriceOverridesTab';
import CustomCardsTab from './CustomCardsTab';

const input =
  'w-full rounded-2xl bg-ink-800/90 px-4 py-3 text-base ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70';

const SOURCE_BADGE = {
  match: ['Match', 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'],
  bounty_board: ['Bounty Board', 'bg-amber-400/15 text-amber-300 ring-amber-400/30'],
  admin: ['Admin', 'bg-sky-500/15 text-sky-300 ring-sky-500/30']
};

const ACTION_BADGE = {
  bounty_adjust: ['Bounty', 'bg-amber-400/15 text-amber-300 ring-amber-400/30'],
  bounty_reset: ['Reset', 'bg-amber-400/15 text-amber-300 ring-amber-400/30'],
  bounty_settings: ['Bounty Rules', 'bg-amber-400/15 text-amber-300 ring-amber-400/35'],
  bounty_freeze: ['Frozen', 'bg-sky-500/20 text-sky-300 ring-sky-400/35'],
  bounty_unfreeze: ['Unfrozen', 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'],
  flag_resolve: ['Flag', 'bg-amber-400/15 text-amber-300 ring-amber-400/30'],
  pair_reset: ['Pair Reset', 'bg-sky-500/15 text-sky-300 ring-sky-500/30'],
  broadcast: ['Push', 'bg-sky-500/20 text-sky-300 ring-sky-400/35'],
  event_start: ['Event Live', 'bg-amber-400/20 text-amber-300 ring-amber-400/40'],
  event_end: ['Event End', 'bg-zinc-500/20 text-zinc-300 ring-white/15'],
  new_era: ['New Era', 'bg-blood-500/20 text-blood-300 ring-blood-500/40'],
  bug_update: ['Bug', 'bg-amber-400/15 text-amber-300 ring-amber-400/35'],
  feature_idea: ['Admin Idea', 'bg-violet-500/20 text-violet-300 ring-violet-400/35'],
  feature_update: ['Feature Board', 'bg-amber-400/15 text-amber-300 ring-amber-400/35'],
  shop_inventory: ['Shop Stock', 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'],
  proxy_order: ['Proxy Order', 'bg-sky-500/15 text-sky-300 ring-sky-500/30'],
  price_override: ['Price Fix', 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'],
  custom_card: ['Card Catalog', 'bg-amber-400/15 text-amber-300 ring-amber-400/30'],
  leaked_card: ['Leaked Cards', 'bg-fuchsia-500/20 text-fuchsia-200 ring-fuchsia-400/35'],
  scan_sample: ['Scanner Index', 'bg-sky-500/20 text-sky-200 ring-sky-400/35'],
  temp_ban: ['Temp Ban', 'bg-orange-500/15 text-orange-300 ring-orange-500/30'],
  perma_ban: ['Perma Ban', 'bg-blood-500/20 text-blood-300 ring-blood-500/40'],
  unban: ['Unban', 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'],
  claim_approve: ['Claim Paid', 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'],
  claim_deny: ['Claim Denied', 'bg-zinc-500/20 text-zinc-300 ring-white/15'],
  claim_clear_denied: ['Cooldown Cleared', 'bg-amber-400/15 text-amber-300 ring-amber-400/30'],
  end_game: ['Force End', 'bg-sky-500/15 text-sky-300 ring-sky-500/30'],
  delete_game: ['Delete Game', 'bg-blood-500/20 text-blood-300 ring-blood-500/30']
};

function fmtTime(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  return (
    <div className="mx-auto mt-14 max-w-sm space-y-4 px-4 text-zinc-100">
      <div className="text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-blood-500/15 text-blood-400 ring-1 ring-blood-500/30">
          <Shield className="h-7 w-7" />
        </span>
        <h1 className="mt-3 text-2xl font-black tracking-tight">War TCG Admin</h1>
        <p className="mt-1 text-xs text-zinc-400">Sign in with an account listed in the admins collection.</p>
      </div>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await signInWithEmailAndPassword(auth, email.trim(), password);
          } catch {
            setError('Wrong email or password.');
            setBusy(false);
          }
        }}
      >
        <input className={input} type="email" placeholder="Admin email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className={input} type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <ErrorNote>{error}</ErrorNote>
        <PrimaryButton type="submit" loading={busy}>
          Log in
        </PrimaryButton>
      </form>
      <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
        <span className="h-px flex-1 bg-white/10" /> or <span className="h-px flex-1 bg-white/10" />
      </div>
      <GoogleButton
        loading={googleBusy}
        onClick={async () => {
          setGoogleBusy(true);
          setError('');
          try {
            const provider = new GoogleAuthProvider();
            provider.setCustomParameters({ prompt: 'select_account' });
            await signInWithPopup(auth, provider);
          } catch {
            setError('Google sign-in canceled or failed.');
            setGoogleBusy(false);
          }
        }}
      />
    </div>
  );
}

// ---- Bounty Board tab components ----
function PostBounty({ leaders }) {
  const [search, setSearch] = useState('');
  const [leader, setLeader] = useState(null);
  const [reward, setReward] = useState(50);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return leaders.filter((c) => c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q)).slice(0, 12);
  }, [leaders, search]);
  return (
    <section className="space-y-3 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10">
      <h2 className="text-lg font-black">Post a bounty</h2>
      {leader ? (
        <div className="flex items-center gap-3">
          <div className="relative aspect-[63/88] w-14 overflow-hidden rounded-lg">
            <CardImage card={leader} className="absolute inset-0" />
          </div>
          <div className="flex-1">
            <p className="font-black">{leader.name}</p>
            <p className="text-xs text-zinc-500">{leader.id}</p>
          </div>
          <button type="button" onClick={() => setLeader(null)} className="text-sm font-bold text-zinc-400">
            Change
          </button>
        </div>
      ) : (
        <>
          <input className={input} placeholder={leaders.length ? 'Search leader (name or ID)' : 'Loading cards…'} value={search} onChange={(e) => setSearch(e.target.value)} />
          {matches.length > 0 && (
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
              {matches.map((c) => (
                <button key={c.id} type="button" onClick={() => setLeader(c)} aria-label={`${c.name} ${c.id}`} className="relative aspect-[63/88] overflow-hidden rounded-lg ring-1 ring-white/10">
                  <CardImage card={c} className="absolute inset-0" />
                </button>
              ))}
            </div>
          )}
        </>
      )}
      <label className="block text-xs font-bold text-zinc-400">
        Reward (berries)
        <input className={`${input} mt-1`} type="number" min={1} value={reward} onChange={(e) => setReward(Math.max(1, Math.floor(Number(e.target.value) || 1)))} />
      </label>
      <input className={input} placeholder="Note (optional), e.g. Store events only" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
      {msg && <p className="text-sm text-emerald-400">{msg}</p>}
      <PrimaryButton
        type="button"
        loading={busy}
        disabled={!leader}
        onClick={async () => {
          setBusy(true);
          setMsg('');
          try {
            await postBounty({ leader: leader.id, reward, note });
            setMsg(`Posted ${berries(reward)} on ${leader.name}.`);
            setLeader(null);
            setSearch('');
            setNote('');
          } catch {
            setMsg('Couldn’t post. Check that the rules are published.');
          } finally {
            setBusy(false);
          }
        }}
      >
        Post bounty
      </PrimaryButton>
    </section>
  );
}

function Claims({ bounty, allClaims = [], leaderName, index, adminUid, now, onSelectUid }) {
  const [zoomProof, setZoomProof] = useState(null);
  const claims = allClaims.filter((c) => c.status === 'pending');
  const activeDenied = allClaims.filter((c) => c.status === 'denied' && deniedCooldownUntilMs(c) > now);
  if (!claims.length && !activeDenied.length) return <p className="text-xs text-zinc-500">No pending claims.</p>;
  return (
    <>
      {claims.length > 0 && (
        <ul className="space-y-2.5">
          {claims.map((c) => {
            const claimerLeaderCard = c.claimerLeader ? index.byId.get(c.claimerLeader) : null;
            const claimerLeaderName = claimerLeaderCard?.name ?? c.claimerLeader ?? null;
            const isLgs = c.source === 'lgs';
            const meta = {
              leaderName,
              playerName: c.name,
              claimerLeaderName,
              opponentUid: c.opponentUid ?? null,
              opponentName: c.opponentName ?? null,
              source: c.source ?? 'manual',
              gameCode: c.gameCode ?? null,
              matchId: c.matchId ?? null,
              adminUid
            };
            return (
              <li
                key={c.uid}
                className={`rounded-2xl p-3.5 ring-1 ${
                  isLgs ? 'bg-amber-400/8 ring-amber-400/35' : 'bg-ink-800 ring-white/10'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => onSelectUid(c.uid)} className="text-sm font-black text-white hover:text-amber-300">
                      {c.name}
                    </button>
                    {isLgs ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-500/35">
                        <ShieldCheck className="h-3 w-3" /> LGS Verified{c.gameCode ? ` · ${c.gameCode}` : ''}
                      </span>
                    ) : (
                      <span className="rounded-full bg-ink-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400 ring-1 ring-white/10">
                        Manual Claim
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-zinc-500">{fmtTime(tsToMs(c.createdAt))}</span>
                </div>

                {/* Matchup Breakdown: Winner's Leader & Who Ran the Bountied Leader */}
                {(claimerLeaderName || c.opponentName) && (
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    {claimerLeaderName && (
                      <div className="flex items-center gap-2 rounded-xl bg-ink-900/90 px-2.5 py-2 ring-1 ring-white/5">
                        {claimerLeaderCard && (
                          <div className="relative aspect-[63/88] w-7 shrink-0 overflow-hidden rounded">
                            <CardImage card={claimerLeaderCard} className="absolute inset-0" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Winner’s Leader</p>
                          <p className="truncate text-xs font-black text-white">
                            {claimerLeaderName}{' '}
                            {c.claimerLeader && <span className="font-bold text-blood-400">({c.claimerLeader})</span>}
                          </p>
                        </div>
                      </div>
                    )}
                    {c.opponentName && (
                      <div className="flex items-center gap-2 rounded-xl bg-ink-900/90 px-2.5 py-2 ring-1 ring-white/5">
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Ran Bountied Leader</p>
                          {c.opponentUid ? (
                            <button
                              type="button"
                              onClick={() => onSelectUid(c.opponentUid)}
                              className="truncate text-xs font-black text-amber-300 hover:underline"
                            >
                              {c.opponentName}
                            </button>
                          ) : (
                            <p className="truncate text-xs font-black text-zinc-200">{c.opponentName}</p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {c.note && <p className="mt-2 text-xs text-zinc-300">{c.note}</p>}

                {c.proofImage && (
                  <div className="mt-2.5">
                    <button
                      type="button"
                      onClick={() => setZoomProof({ src: c.proofImage, title: `${c.name} · ${leaderName}` })}
                      className="group inline-flex items-center gap-2.5 rounded-xl bg-ink-900/90 p-1.5 pr-3 ring-1 ring-white/10 transition hover:ring-white/25"
                    >
                      <img src={c.proofImage} alt="Proof" className="h-12 w-12 rounded-lg object-cover" />
                      <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-300 group-hover:text-white">
                        <Image className="h-3.5 w-3.5 text-sky-400" /> View attached photo
                      </span>
                    </button>
                  </div>
                )}

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => decideClaim(bounty.id, c.uid, false, 0, meta).catch((e) => alert(e.message))}
                    className="flex items-center justify-center gap-1 rounded-xl bg-ink-700 py-2 text-sm font-bold hover:bg-ink-600"
                  >
                    <X className="h-4 w-4" /> Deny{bounty.lockedBy === c.uid ? ' & Unlock' : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => decideClaim(bounty.id, c.uid, true, bounty.reward, meta).catch((e) => alert(e.message))}
                    className="flex items-center justify-center gap-1 rounded-xl bg-emerald-600 py-2 text-sm font-black hover:bg-emerald-500"
                  >
                    <Check className="h-4 w-4" /> Pay {berries(bounty.reward)}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {activeDenied.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <p className="px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">
            Denied cooldown (1h)
          </p>
          <ul className="space-y-1.5">
            {activeDenied.map((c) => (
              <li
                key={c.uid}
                className="flex items-center justify-between gap-2 rounded-xl bg-ink-900/80 px-3 py-2 text-xs ring-1 ring-white/5"
              >
                <div className="min-w-0">
                  <button type="button" onClick={() => onSelectUid(c.uid)} className="font-bold text-zinc-200 hover:text-amber-300">
                    {c.name}
                  </button>
                  <span className="ml-2 text-[11px] text-zinc-500">
                    {formatBanRemaining(deniedCooldownUntilMs(c), now)} left
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    clearDeniedClaim(bounty.id, c.uid, { leaderName, playerName: c.name, adminUid }).catch((e) => alert(e.message))
                  }
                  className="shrink-0 rounded-lg bg-ink-800 px-2.5 py-1 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700"
                >
                  Clear early
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {zoomProof && (
        <div
          onClick={() => setZoomProof(null)}
          className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div className="max-w-2xl space-y-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between text-xs font-bold text-zinc-300">
              <span>{zoomProof.title}</span>
              <button type="button" onClick={() => setZoomProof(null)} className="rounded-lg bg-ink-800 p-1.5 text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <img src={zoomProof.src} alt="Claim proof full" className="max-h-[80vh] w-full rounded-2xl object-contain ring-1 ring-white/15" />
          </div>
        </div>
      )}
    </>
  );
}

function BountyLossSettingsCard({ adminUid }) {
  const [settings, setSettings] = useState({ exists: false, lossPercent: LOSS_PERCENT });
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => subscribeBountySettings(setSettings), []);

  const rawValue = draft ?? String(settings.lossPercent);
  const parsed = rawValue === '' ? 0 : Math.max(0, Math.min(100, Math.floor(Number(rawValue) || 0)));
  const dirty = !settings.exists || parsed !== settings.lossPercent;
  const sampleLoss = lossFor(100, parsed);

  const save = async () => {
    setSaving(true);
    setMsg('');
    try {
      const saved = await adminSaveBountySettings({ lossPercent: parsed, adminUid });
      setDraft(null);
      setMsg(`Saved — losers now drop ${saved}%.`);
    } catch (err) {
      setMsg(err?.message || 'Could not save. Check that firestore.rules are published.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-3 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-black text-white">
            <Coins className="h-4 w-4 text-amber-300" /> Match Loss Percentage
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Percentage of berries a player drops when losing a bounty match.
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-amber-400/15 px-2.5 py-1 text-xs font-black text-amber-300 ring-1 ring-amber-400/35 tabular-nums">
          Live: {settings.lossPercent}%
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {[0, 5, 10, 15, 25, 50].map((pct) => (
          <button
            key={pct}
            type="button"
            onClick={() => {
              setDraft(String(pct));
              setMsg('');
            }}
            className={`rounded-xl px-2.5 py-1.5 text-xs font-black ring-1 transition tabular-nums ${
              parsed === pct
                ? 'bg-white text-ink-950 ring-white'
                : 'bg-ink-900 text-zinc-300 ring-white/10 hover:bg-ink-800'
            }`}
          >
            {pct}%
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <input
            type="number"
            min={0}
            max={100}
            step={1}
            value={rawValue}
            onChange={(e) => {
              setDraft(e.target.value);
              setMsg('');
            }}
            aria-label="Loser drop percentage"
            className="w-full rounded-2xl bg-ink-900 py-2.5 pl-4 pr-9 text-base font-black tabular-nums text-white ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-amber-400/70"
          />
          <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-black text-zinc-400">
            %
          </span>
        </div>
        <button
          type="button"
          disabled={saving || !dirty}
          onClick={save}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 px-4 py-2.5 text-xs font-black text-white shadow-md shadow-blood-600/30 ring-1 ring-white/15 transition active:scale-95 disabled:opacity-40"
        >
          <Check className="h-4 w-4" />
          {saving ? 'Saving…' : 'Save %'}
        </button>
      </div>

      <p className="rounded-xl bg-ink-900/80 px-3 py-2 text-[11px] text-zinc-400 ring-1 ring-white/5">
        {parsed === 0 ? (
          <>
            At <b className="text-white">0%</b>, losers keep their entire bounty (no berries dropped on defeat).
          </>
        ) : (
          <>
            Example: A player with <b className="text-white">฿100</b> loses <b className="text-amber-300">{berries(sampleLoss)}</b>{' '}
            on defeat (never drops below ฿1).
          </>
        )}
      </p>

      {msg && <p className="text-xs font-bold text-emerald-300">{msg}</p>}
    </section>
  );
}

function BountyBoardTab({ bounties, claimsByBounty = {}, leaders, index, adminUid, now, onSelectUid }) {
  const pendingFor = (id) => (claimsByBounty[id] ?? []).filter((c) => c.status === 'pending').length;
  const totalPending = bounties.reduce((sum, b) => sum + pendingFor(b.id), 0);
  const orderedBounties = useMemo(() => {
    return [...bounties].sort((a, b) => {
      const pa = (claimsByBounty[a.id] ?? []).some((c) => c.status === 'pending') ? 1 : 0;
      const pb = (claimsByBounty[b.id] ?? []).some((c) => c.status === 'pending') ? 1 : 0;
      return pb - pa;
    });
  }, [bounties, claimsByBounty]);

  return (
    <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
      <div className="space-y-4 lg:col-span-5">
        <PostBounty leaders={leaders} />
        <BountyLossSettingsCard adminUid={adminUid} />
      </div>
      <section className="space-y-3 lg:col-span-7">
        <div className="flex items-center justify-between gap-2 px-1">
          <h2 className="text-lg font-black">
            Bounties ({bounties.length})
            {totalPending > 0 && (
              <span className="ml-2 text-xs font-bold text-amber-300">
                · {totalPending} pending {totalPending === 1 ? 'claim' : 'claims'}
              </span>
            )}
          </h2>
        </div>
        {orderedBounties.map((b) => {
          const leader = index.byId.get(b.leader);
          const leaderName = leader?.name ?? b.leader;
          const allClaims = claimsByBounty[b.id] ?? [];
          const pendingCount = allClaims.filter((c) => c.status === 'pending').length;
          return (
            <div
              key={b.id}
              className={`space-y-3 rounded-3xl bg-ink-850 p-4 ring-1 ${
                pendingCount > 0 ? 'ring-amber-400/40' : 'ring-white/10'
              } ${b.active ? '' : 'opacity-60'}`}
            >
              <div className="flex items-center gap-3">
                <div className="relative aspect-[63/88] w-12 shrink-0 overflow-hidden rounded-lg">
                  {leader && <CardImage card={leader} className="absolute inset-0" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-black">{leaderName}</p>
                    {pendingCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-ink-950 tabular-nums">
                        {pendingCount} pending
                      </span>
                    )}
                    {b.lockedBy && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-black text-amber-300 ring-1 ring-amber-400/35">
                        <Lock className="h-3 w-3" /> Locked for {b.lockedByName || 'player'}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-bold text-amber-300">{berries(b.reward)}</p>
                  {b.note && <p className="text-xs text-zinc-500">{b.note}</p>}
                </div>
                {b.lockedBy && (
                  <button
                    type="button"
                    title="Unlock bounty"
                    onClick={() => confirm(`Unlock this bounty from ${b.lockedByName || 'player'}?`) && unlockBounty(b.id)}
                    className="inline-flex items-center gap-1 rounded-xl bg-amber-400/15 px-2.5 py-2 text-xs font-bold text-amber-200 ring-1 ring-amber-400/30 hover:bg-amber-400/25"
                  >
                    <Unlock className="h-3.5 w-3.5" /> Unlock
                  </button>
                )}
                <button type="button" onClick={() => setBountyActive(b.id, !b.active)} className="rounded-xl bg-ink-800 px-3 py-2 text-xs font-bold">
                  {b.active ? 'Close' : 'Reopen'}
                </button>
                <button type="button" aria-label="Delete bounty" onClick={() => confirm('Delete this bounty?') && deleteBounty(b.id)} className="p-2 text-zinc-500 hover:text-blood-300">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <Claims
                bounty={b}
                allClaims={allClaims}
                leaderName={leaderName}
                index={index}
                adminUid={adminUid}
                now={now}
                onSelectUid={onSelectUid}
              />
            </div>
          );
        })}
        {!bounties.length && <p className="px-1 text-sm text-zinc-500">No bounties yet.</p>}
      </section>
    </div>
  );
}

// ---- Overview tab ----
function OverviewTab({
  players,
  events,
  games,
  bounties,
  flags,
  shop,
  pendingClaimCount = 0,
  pendingLgsClaimCount = 0,
  pendingFeatureCount = 0,
  pendingProxyCount = 0,
  openPriceReportCount = 0,
  openBugCount = 0,
  now,
  adminUid,
  onSelectUid,
  onGoTab
}) {
  const DAY = 24 * 3600 * 1000;
  const bannedPlayers = useMemo(() => players.filter((p) => isUserBanned(p, now)), [players, now]);
  const frozenPlayers = useMemo(() => players.filter((p) => isBountyFrozen(p, now)), [players, now]);
  const openFlags = useMemo(() => flags.filter((f) => f.status === 'open'), [flags]);
  const playerMap = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const totalBerries = useMemo(() => players.reduce((s, p) => s + Number(p.berries ?? 0), 0), [players]);
  const activeGames = useMemo(() => games.filter((g) => g.status === 'running' || g.status === 'lobby'), [games]);
  const activeBounties = useMemo(() => bounties.filter((b) => b.active), [bounties]);
  const availSheets = availableSheetsFrom(shop);

  const gains24h = useMemo(() => {
    const recent = events.filter((e) => e.delta > 0 && e.atMs && now - e.atMs <= DAY);
    const total = recent.reduce((s, e) => s + e.delta, 0);
    const byPlayer = new Map();
    for (const e of recent) {
      const cur = byPlayer.get(e.uid) ?? { uid: e.uid, username: e.username || 'Player', count: 0, amount: 0 };
      cur.count++;
      cur.amount += e.delta;
      byPlayer.set(e.uid, cur);
    }
    const top = [...byPlayer.values()].sort((a, b) => b.amount - a.amount || b.count - a.count).slice(0, 8);
    return { count: recent.length, total, top };
  }, [events, now, DAY]);

  const queueItems = [
    pendingClaimCount > 0 && {
      id: 'board',
      icon: Award,
      label: 'Pending bounty claims',
      value: pendingClaimCount,
      hint:
        pendingLgsClaimCount > 0
          ? `${pendingLgsClaimCount} LGS verified · review & pay out`
          : 'Review player claims & approve payouts',
      tone: 'text-amber-300 bg-amber-400/15 ring-amber-400/35'
    },
    pendingFeatureCount > 0 && {
      id: 'features',
      icon: Lightbulb,
      label: 'Pending feature ideas',
      value: pendingFeatureCount,
      hint: 'Triage into Possible, Planned, or Working On',
      tone: 'text-violet-300 bg-violet-500/15 ring-violet-400/35'
    },
    pendingProxyCount > 0 && {
      id: 'shop',
      icon: Store,
      label: 'Pending proxy orders',
      value: pendingProxyCount,
      hint: 'Review lists, custom art & print queue',
      tone: 'text-amber-300 bg-amber-400/15 ring-amber-400/35'
    },
    openPriceReportCount > 0 && {
      id: 'prices',
      icon: Flag,
      label: 'Reported price issues',
      value: openPriceReportCount,
      hint: 'Pin the right TCGplayer product page',
      tone: 'text-amber-300 bg-amber-400/15 ring-amber-400/35'
    },
    openBugCount > 0 && {
      id: 'bugs',
      icon: Bug,
      label: 'Open bug reports',
      value: openBugCount,
      hint: 'Check player-submitted issues',
      tone: 'text-sky-300 bg-sky-500/15 ring-sky-500/30'
    },
    (shop?.ordersClosed || availSheets === 0) && {
      id: 'shop',
      icon: Store,
      label: shop?.ordersClosed ? 'Proxy shop paused' : 'Proxy shop out of stock',
      value: shop?.ordersClosed ? 'Paused' : '0 sheets',
      hint: shop?.ordersClosed ? 'Orders manually closed in Proxy Shop' : 'Restock paper or pouches to accept orders',
      tone: 'text-blood-300 bg-blood-500/15 ring-blood-500/35'
    }
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      {/* Unified Needs Attention Queue */}
      {queueItems.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-[11px] font-black uppercase tracking-[0.16em] text-zinc-500">Needs attention</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {queueItems.map((q) => {
              const Icon = q.icon;
              return (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => onGoTab(q.id)}
                  className="group flex items-start gap-3 rounded-2xl bg-ink-900 p-4 text-left ring-1 ring-white/[0.08] transition hover:bg-ink-850 hover:ring-white/15 active:scale-[0.99]"
                >
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1 ${q.tone}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-bold text-zinc-300">{q.label}</p>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-600 transition group-hover:translate-x-0.5 group-hover:text-zinc-300" />
                    </div>
                    <p className="mt-0.5 text-xl font-black tabular-nums text-white">{q.value}</p>
                    <p className="mt-0.5 truncate text-[11px] text-zinc-500">{q.hint}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Live Anti-Farming Flags visible to ALL admins */}
      {openFlags.length > 0 && (
        <section className="space-y-3 rounded-3xl bg-gradient-to-br from-blood-600/20 via-amber-500/10 to-ink-850 p-4 ring-2 ring-amber-400/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-black text-amber-300">
              <AlertTriangle className="h-5 w-5 animate-pulse text-amber-300" />
              Anti-farming flags ({openFlags.length})
            </h2>
            <span className="text-xs text-zinc-300">Triggered when two players repeat bounty matches 3+ times in 24h</span>
          </div>
          <ul className="space-y-2.5">
            {openFlags.map((f) => {
              const high = f.severity === 'high' || f.count >= 4;
              const u0 = f.uids?.[0];
              const u1 = f.uids?.[1];
              const n0 = f.names?.[0] ?? 'Player 1';
              const n1 = f.names?.[1] ?? 'Player 2';
              const f0 = isBountyFrozen(playerMap.get(u0), now);
              const f1 = isBountyFrozen(playerMap.get(u1), now);
              return (
                <li key={f.id} className="space-y-2.5 rounded-2xl bg-ink-900/90 p-3.5 ring-1 ring-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ring-1 ${
                          high
                            ? 'bg-blood-500/20 text-blood-300 ring-blood-500/40'
                            : 'bg-amber-400/15 text-amber-300 ring-amber-400/35'
                        }`}
                      >
                        {high ? 'High · Past cap' : 'Medium · Repeat'}
                      </span>
                      <button type="button" onClick={() => u0 && onSelectUid(u0)} className="font-black text-white hover:text-amber-300">
                        {n0}
                      </button>
                      <span className="text-xs text-zinc-500">vs</span>
                      <button type="button" onClick={() => u1 && onSelectUid(u1)} className="font-black text-white hover:text-amber-300">
                        {n1}
                      </button>
                    </div>
                    <span className="text-xs font-bold text-amber-300">
                      {f.count} matches in 24h · {fmtTime(f.updatedMs)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {u0 && (
                      <button
                        type="button"
                        disabled={f0}
                        onClick={() =>
                          confirm(`Freeze ${n0}'s bounty gain?`) &&
                          adminFreezeBounty({
                            targetUid: u0,
                            targetName: n0,
                            durationHours: null,
                            reason: `Flagged for repeat bounty farming vs ${n1} (${f.count} in 24h)`,
                            adminUid
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-xl bg-sky-500/15 px-2.5 py-1.5 text-xs font-bold text-sky-300 ring-1 ring-sky-400/30 hover:bg-sky-500/25 disabled:opacity-45"
                      >
                        <Snowflake className="h-3.5 w-3.5" /> {f0 ? `${n0} frozen` : `Freeze ${n0}`}
                      </button>
                    )}
                    {u1 && (
                      <button
                        type="button"
                        disabled={f1}
                        onClick={() =>
                          confirm(`Freeze ${n1}'s bounty gain?`) &&
                          adminFreezeBounty({
                            targetUid: u1,
                            targetName: n1,
                            durationHours: null,
                            reason: `Flagged for repeat bounty farming vs ${n0} (${f.count} in 24h)`,
                            adminUid
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-xl bg-sky-500/15 px-2.5 py-1.5 text-xs font-bold text-sky-300 ring-1 ring-sky-400/30 hover:bg-sky-500/25 disabled:opacity-45"
                      >
                        <Snowflake className="h-3.5 w-3.5" /> {f1 ? `${n1} frozen` : `Freeze ${n1}`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        confirm(`Reset the 24h cooldown between ${n0} and ${n1}?`) &&
                        adminResetPairCooldown({ pairId: f.pairId || f.id, names: f.names, adminUid })
                      }
                      className="rounded-xl bg-ink-800 px-2.5 py-1.5 text-xs font-bold text-zinc-300 ring-1 ring-white/10 hover:bg-ink-700"
                    >
                      Reset 24h cap
                    </button>
                    <button
                      type="button"
                      onClick={() => adminResolveFlag({ flagId: f.id, names: f.names, status: 'dismissed', adminUid })}
                      className="ml-auto rounded-xl bg-ink-800 px-2.5 py-1.5 text-xs font-bold text-zinc-400 ring-1 ring-white/10 hover:text-white"
                    >
                      Dismiss
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ['Players', players.length.toLocaleString(), 'text-white', () => onGoTab('players')],
          ['Bans / Frozen', `${bannedPlayers.length} / ${frozenPlayers.length}`, bannedPlayers.length || frozenPlayers.length ? 'text-blood-300' : 'text-zinc-300', () => onGoTab('players')],
          ['Economy', berries(totalBerries), 'text-amber-300', () => onGoTab('players')],
          ['24h Gained', `+${berries(gains24h.total)}`, 'text-emerald-400', () => onGoTab('feed')],
          ['Live Games', activeGames.length.toLocaleString(), 'text-sky-300', () => onGoTab('games')],
          ['Board Bounties', activeBounties.length.toLocaleString(), 'text-amber-200', () => onGoTab('board')]
        ].map(([label, val, tone, onClick]) => (
          <button
            key={label}
            type="button"
            onClick={onClick}
            className="rounded-2xl bg-ink-850 p-3.5 text-left ring-1 ring-white/10 transition hover:bg-ink-800 active:scale-[0.99]"
          >
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">{label}</p>
            <p className={`mt-1 truncate text-xl font-black tabular-nums ${tone}`}>{val}</p>
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Top 24h Bounty Gainers (anti-boost radar) */}
        <section className="space-y-3 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-black">
              <TrendingUp className="h-4 w-4 text-emerald-400" /> Top bounty gainers (24h)
            </h2>
            <span className="text-xs text-zinc-500">{gains24h.count} gains</span>
          </div>
          {!gains24h.top.length ? (
            <p className="py-6 text-center text-xs text-zinc-500">No bounty gains logged in the last 24 hours.</p>
          ) : (
            <ul className="space-y-1.5">
              {gains24h.top.map((p) => (
                <li key={p.uid}>
                  <button
                    type="button"
                    onClick={() => onSelectUid(p.uid)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl bg-ink-900/80 px-3 py-2.5 text-left text-xs ring-1 ring-white/5 hover:bg-ink-800"
                  >
                    <span className="truncate font-black text-white">{p.username}</span>
                    <span className="shrink-0 tabular-nums text-zinc-400">
                      <span className="font-black text-emerald-400">+{berries(p.amount)}</span> · {p.count} {p.count === 1 ? 'gain' : 'gains'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Currently Banned & Frozen Players */}
        <section className="space-y-3 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-black">
              <Ban className="h-4 w-4 text-blood-400" /> Active restrictions ({bannedPlayers.length + frozenPlayers.length})
            </h2>
          </div>
          {!bannedPlayers.length && !frozenPlayers.length ? (
            <p className="py-6 text-center text-xs text-zinc-500">No players are currently banned or bounty-frozen.</p>
          ) : (
            <ul className="space-y-2">
              {bannedPlayers.map((p) => {
                const untilMs = banUntilMs(p.ban);
                return (
                  <li key={`ban-${p.id}`} className="flex items-center gap-2.5 rounded-xl bg-ink-900/80 p-3 ring-1 ring-blood-500/25">
                    <Avatar profile={p} />
                    <button type="button" onClick={() => onSelectUid(p.id)} className="min-w-0 flex-1 text-left">
                      <span className="block truncate text-sm font-black text-white hover:text-amber-300">{p.username}</span>
                      <span className="block truncate text-[11px] text-zinc-400">
                        {p.ban?.type === 'perma' ? 'Permanent ban' : `Temp ban · ${formatBanRemaining(untilMs, now)} left`}
                        {p.ban?.reason ? ` · ${p.ban.reason}` : ''}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => confirm(`Lift ban for ${p.username}?`) && adminUnbanUser({ targetUid: p.id, targetName: p.username, adminUid })}
                      className="shrink-0 rounded-xl bg-emerald-600/20 px-2.5 py-1.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/30 hover:bg-emerald-600/30"
                    >
                      Unban
                    </button>
                  </li>
                );
              })}
              {frozenPlayers.map((p) => {
                const fEnd = freezeUntilMs(p.bountyFreeze);
                return (
                  <li key={`freeze-${p.id}`} className="flex items-center gap-2.5 rounded-xl bg-ink-900/80 p-3 ring-1 ring-sky-400/25">
                    <Avatar profile={p} />
                    <button type="button" onClick={() => onSelectUid(p.id)} className="min-w-0 flex-1 text-left">
                      <span className="block truncate text-sm font-black text-white hover:text-amber-300">{p.username}</span>
                      <span className="block truncate text-[11px] text-sky-300">
                        ❄️ {fEnd > 0 ? `Bounty frozen · ${formatBanRemaining(fEnd, now)} left` : 'Bounty frozen indefinitely'}
                        {p.bountyFreeze?.reason ? ` · ${p.bountyFreeze.reason}` : ''}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => confirm(`Unfreeze ${p.username}'s bounty gain?`) && adminUnfreezeBounty({ targetUid: p.id, targetName: p.username, adminUid })}
                      className="shrink-0 rounded-xl bg-sky-500/20 px-2.5 py-1.5 text-xs font-bold text-sky-200 ring-1 ring-sky-400/30 hover:bg-sky-500/30"
                    >
                      Unfreeze
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Recent Bounty Activity preview */}
      <section className="space-y-3 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-black">
            <Activity className="h-4 w-4 text-amber-300" /> Recent bounty activity
          </h2>
          <button type="button" onClick={() => onGoTab('feed')} className="text-xs font-bold text-sky-400 hover:underline">
            View full feed
          </button>
        </div>
        {!events.length ? (
          <p className="py-6 text-center text-xs text-zinc-500">No bounty activity recorded yet.</p>
        ) : (
          <ul className="space-y-1.5">
            {events.slice(0, 8).map((e) => {
              const pos = e.delta >= 0;
              const [srcLabel, srcCls] = SOURCE_BADGE[e.source] ?? ['Other', 'bg-ink-800 text-zinc-300 ring-white/10'];
              return (
                <li key={e.id} className="flex items-center gap-2.5 rounded-xl bg-ink-900/80 px-3 py-2 text-xs ring-1 ring-white/5">
                  <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase ring-1 ${srcCls}`}>{srcLabel}</span>
                  <span className="min-w-0 flex-1">
                    <button type="button" onClick={() => onSelectUid(e.uid)} className="font-black text-white hover:text-amber-300">
                      {e.username}
                    </button>{' '}
                    <span className="text-zinc-400">· {e.detail}</span>
                    <span className="block text-[10px] text-zinc-500">{fmtTime(e.atMs)}</span>
                  </span>
                  <span className={`shrink-0 font-black tabular-nums ${e.delta === 0 ? 'text-zinc-400' : pos ? 'text-emerald-400' : 'text-blood-300'}`}>
                    {e.delta === 0 ? '฿0' : `${pos ? '+' : '−'}${berries(Math.abs(e.delta))}`}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

// ---- Players Directory tab ----
function PlayersTab({ players, rankMap, now, onSelectUid }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'); // 'all' | 'banned' | 'frozen' | 'top'
  const [sort, setSort] = useState('bounty'); // 'bounty' | 'newest' | 'name'

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = players.filter((p) => {
      if (filter === 'banned' && !isUserBanned(p, now)) return false;
      if (filter === 'frozen' && !isBountyFrozen(p, now)) return false;
      if (q && !(p.username?.toLowerCase().includes(q) || p.id.toLowerCase().includes(q))) return false;
      return true;
    });
    if (sort === 'newest') list = [...list].sort((a, b) => tsToMs(b.createdAt) - tsToMs(a.createdAt));
    else if (sort === 'name') list = [...list].sort((a, b) => (a.username || '').localeCompare(b.username || ''));
    else list = [...list].sort((a, b) => (b.berries ?? 0) - (a.berries ?? 0));
    if (filter === 'top') list = list.slice(0, 25);
    return list;
  }, [players, search, filter, sort, now]);

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by username or UID…"
            className="w-full rounded-2xl bg-ink-850 py-2.5 pl-10 pr-4 text-sm ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
          />
        </div>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          aria-label="Sort players"
          className="rounded-2xl bg-ink-850 px-3.5 py-2.5 text-sm font-bold text-zinc-200 ring-1 ring-white/10 focus:outline-none"
        >
          <option value="bounty">Highest bounty</option>
          <option value="newest">Newest joined</option>
          <option value="name">Username A–Z</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {[
          ['all', `All (${players.length})`],
          ['banned', `Banned (${players.filter((p) => isUserBanned(p, now)).length})`],
          ['frozen', `Frozen (${players.filter((p) => isBountyFrozen(p, now)).length})`],
          ['top', 'Top 25']
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`rounded-full px-3 py-1 text-xs font-bold ring-1 transition ${
              filter === id ? 'bg-white text-ink-900 ring-white' : 'bg-ink-850 text-zinc-400 ring-white/10'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <ul className="space-y-2">
        {filtered.map((p) => {
          const banned = isUserBanned(p, now);
          const frozen = isBountyFrozen(p, now);
          const untilMs = banUntilMs(p.ban);
          const rank = rankMap.get(p.id);
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onSelectUid(p.id)}
                className={`flex w-full items-center gap-3 rounded-2xl bg-ink-850 p-3 text-left ring-1 transition hover:bg-ink-800 active:scale-[0.99] ${
                  banned ? 'ring-blood-500/35' : frozen ? 'ring-sky-400/35' : 'ring-white/10'
                }`}
              >
                <span className="w-7 text-center text-xs font-black text-zinc-500 tabular-nums">#{rank}</span>
                <Avatar profile={p} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-black text-white">{p.username}</span>
                    {banned && (
                      <span className="shrink-0 rounded-full bg-blood-500/20 px-2 py-0.5 text-[10px] font-black text-blood-300 ring-1 ring-blood-500/40">
                        {p.ban?.type === 'perma' ? 'PERMA' : `TEMP · ${formatBanRemaining(untilMs, now)}`}
                      </span>
                    )}
                    {frozen && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-black text-sky-300 ring-1 ring-sky-400/35">
                        <Snowflake className="h-2.5 w-2.5" /> FROZEN
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-[11px] text-zinc-500">
                    Joined {tsToMs(p.createdAt) ? new Date(tsToMs(p.createdAt)).toLocaleDateString() : '—'}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-black text-amber-300 tabular-nums">{berries(p.berries)}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" />
              </button>
            </li>
          );
        })}
        {!filtered.length && <li className="py-10 text-center text-sm text-zinc-500">No players match that filter.</li>}
      </ul>
    </div>
  );
}

// ---- Global Bounty Feed tab ----
function BountyFeedTab({ events, now, onSelectUid }) {
  const [source, setSource] = useState('all'); // 'all' | 'match' | 'bounty_board' | 'admin'
  const [dir, setDir] = useState('all'); // 'all' | 'gain' | 'loss'
  const [windowDays, setWindowDays] = useState(30); // 1 | 7 | 30 | 0 (all)
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const cutoff = windowDays ? now - windowDays * 24 * 3600 * 1000 : 0;
    return events.filter((e) => {
      if (source !== 'all' && e.source !== source) return false;
      if (dir === 'gain' && e.delta <= 0) return false;
      if (dir === 'loss' && e.delta >= 0) return false;
      if (cutoff && e.atMs && e.atMs < cutoff) return false;
      if (q) {
        const hay = `${e.username || ''} ${e.detail || ''} ${e.opponentName || ''} ${e.gameCode || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, source, dir, windowDays, search, now]);

  const summary = useMemo(() => {
    let gained = 0;
    let lost = 0;
    const bySource = { match: 0, bounty_board: 0, admin: 0 };
    const byPlayer = new Map();
    for (const e of filtered) {
      if (e.delta > 0) {
        gained += e.delta;
        if (bySource[e.source] !== undefined) bySource[e.source] += e.delta;
        const p = byPlayer.get(e.uid) ?? { uid: e.uid, username: e.username || 'Player', count: 0, amount: 0 };
        p.count++;
        p.amount += e.delta;
        byPlayer.set(e.uid, p);
      } else {
        lost += Math.abs(e.delta);
      }
    }
    const top = [...byPlayer.values()].sort((a, b) => b.amount - a.amount || b.count - a.count).slice(0, 5);
    return { gained, lost, bySource, top };
  }, [filtered]);

  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by player, opponent, game code, or note…"
            className="w-full rounded-2xl bg-ink-900 py-2.5 pl-10 pr-4 text-sm ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            ['all', 'All sources'],
            ['match', 'Matches'],
            ['bounty_board', 'Bounty Board'],
            ['admin', 'Admin']
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSource(id)}
              className={`rounded-full px-3 py-1 text-xs font-bold ring-1 ${source === id ? 'bg-white text-ink-900 ring-white' : 'bg-ink-900 text-zinc-400 ring-white/10'}`}
            >
              {label}
            </button>
          ))}
          <span className="mx-1 self-center text-zinc-700">|</span>
          {[
            [1, '24h'],
            [7, '7d'],
            [30, '30d'],
            [0, 'All time']
          ].map(([d, label]) => (
            <button
              key={d}
              type="button"
              onClick={() => setWindowDays(d)}
              className={`rounded-full px-2.5 py-1 text-xs font-bold ring-1 ${windowDays === d ? 'bg-amber-400 text-ink-950 ring-amber-300' : 'bg-ink-900 text-zinc-400 ring-white/10'}`}
            >
              {label}
            </button>
          ))}
          <span className="mx-1 self-center text-zinc-700">|</span>
          {[
            ['all', 'All'],
            ['gain', 'Gains'],
            ['loss', 'Losses']
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setDir(id)}
              className={`rounded-full px-2.5 py-1 text-xs font-bold ring-1 ${dir === id ? 'bg-emerald-500 text-ink-950 ring-emerald-400' : 'bg-ink-900 text-zinc-400 ring-white/10'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2 pt-2">
          <div className="rounded-xl bg-ink-900/90 p-2.5 ring-1 ring-white/5">
            <p className="text-[10px] font-bold uppercase text-zinc-500">Events</p>
            <p className="text-base font-black tabular-nums">{filtered.length}</p>
          </div>
          <div className="rounded-xl bg-ink-900/90 p-2.5 ring-1 ring-white/5">
            <p className="text-[10px] font-bold uppercase text-zinc-500">Total Gained</p>
            <p className="text-base font-black text-emerald-400 tabular-nums">+{berries(summary.gained)}</p>
          </div>
          <div className="rounded-xl bg-ink-900/90 p-2.5 ring-1 ring-white/5">
            <p className="text-[10px] font-bold uppercase text-zinc-500">Total Lost</p>
            <p className="text-base font-black text-blood-300 tabular-nums">−{berries(summary.lost)}</p>
          </div>
        </div>

        {summary.top.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
            <span className="font-bold uppercase tracking-wider text-zinc-500">Top earners:</span>
            {summary.top.map((p) => (
              <button
                key={p.uid}
                type="button"
                onClick={() => onSelectUid(p.uid)}
                className="rounded-full bg-ink-900 px-2.5 py-0.5 font-bold text-zinc-200 ring-1 ring-white/10 hover:ring-amber-400/50"
              >
                {p.username} <span className="text-emerald-400">+{berries(p.amount)}</span> ({p.count}×)
              </button>
            ))}
          </div>
        )}
      </div>

      <ul className="space-y-1.5">
        {filtered.map((e) => {
          const pos = e.delta >= 0;
          const [srcLabel, srcCls] = SOURCE_BADGE[e.source] ?? ['Other', 'bg-ink-800 text-zinc-300 ring-white/10'];
          return (
            <li key={e.id} className="flex items-center gap-2.5 rounded-2xl bg-ink-850 px-3.5 py-2.5 text-xs ring-1 ring-white/10">
              <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase ring-1 ${srcCls}`}>{srcLabel}</span>
              <span className="min-w-0 flex-1">
                <button type="button" onClick={() => onSelectUid(e.uid)} className="font-black text-white hover:text-amber-300">
                  {e.username}
                </button>{' '}
                <span className="text-zinc-300">· {e.detail}</span>
                <span className="block text-[10px] text-zinc-500">
                  {fmtTime(e.atMs)} · {berries(e.before)} → {berries(e.after)}
                  {e.mode ? ` · ${modeLabel(e.mode)}` : ''}
                </span>
              </span>
              <span className={`shrink-0 text-sm font-black tabular-nums ${pos ? 'text-emerald-400' : 'text-blood-300'}`}>
                {pos ? '+' : '−'}
                {berries(Math.abs(e.delta))}
              </span>
            </li>
          );
        })}
        {!filtered.length && <li className="py-10 text-center text-sm text-zinc-500">No bounty events match those filters.</li>}
      </ul>
    </div>
  );
}

// ---- Live Games & Admin Audit Log tab ----
function GamesAndLogsTab({ games, logs, adminUid, onSelectUid }) {
  const [busyCode, setBusyCode] = useState(null);
  return (
    <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
      <section className="space-y-3 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10">
        <h2 className="flex items-center gap-2 text-base font-black">
          <Swords className="h-4 w-4 text-blood-400" /> Hosted games ({games.length})
        </h2>
        {!games.length ? (
          <p className="py-6 text-center text-xs text-zinc-500">No hosted games found.</p>
        ) : (
          <ul className="max-h-[34rem] space-y-2 overflow-y-auto overscroll-contain pr-1">
            {games.map((g) => (
              <li key={g.code} className="rounded-2xl bg-ink-900/80 p-3 ring-1 ring-white/5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-black tracking-[0.15em]">{g.code}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                        g.status === 'running'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : g.status === 'lobby'
                            ? 'bg-sky-500/15 text-sky-300'
                            : 'bg-ink-800 text-zinc-400'
                      }`}
                    >
                      {g.status}
                    </span>
                  </div>
                  <span className="text-[10px] text-zinc-500">{fmtTime(tsToMs(g.createdAt))}</span>
                </div>
                <p className="mt-1 truncate text-xs text-zinc-400">
                  {g.settings ? describeSettings(g.settings) : 'Game'} · Host{' '}
                  <button type="button" onClick={() => g.host && onSelectUid(g.host)} className="font-bold text-zinc-200 hover:text-amber-300">
                    {g.hostName}
                  </button>
                </p>
                <div className="mt-2 flex gap-2">
                  {g.status === 'running' && (
                    <button
                      type="button"
                      disabled={busyCode === g.code}
                      onClick={async () => {
                        if (!confirm(`Force-end live game ${g.code}?`)) return;
                        setBusyCode(g.code);
                        try {
                          await adminForceEndGame({ code: g.code, adminUid });
                        } finally {
                          setBusyCode(null);
                        }
                      }}
                      className="rounded-xl bg-amber-400/15 px-3 py-1.5 text-xs font-bold text-amber-300 ring-1 ring-amber-400/30 hover:bg-amber-400/25 disabled:opacity-40"
                    >
                      Force end
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyCode === g.code}
                    onClick={async () => {
                      if (!confirm(`Delete game ${g.code} and all its results?`)) return;
                      setBusyCode(g.code);
                      try {
                        await adminDeleteGame({ code: g.code, adminUid });
                      } finally {
                        setBusyCode(null);
                      }
                    }}
                    className="rounded-xl bg-blood-500/15 px-3 py-1.5 text-xs font-bold text-blood-300 ring-1 ring-blood-500/30 hover:bg-blood-500/25 disabled:opacity-40"
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10">
        <h2 className="flex items-center gap-2 text-base font-black">
          <Clock className="h-4 w-4 text-sky-400" /> Admin audit log ({logs.length})
        </h2>
        {!logs.length ? (
          <p className="py-6 text-center text-xs text-zinc-500">No admin actions logged yet.</p>
        ) : (
          <ul className="max-h-[34rem] space-y-1.5 overflow-y-auto overscroll-contain pr-1">
            {logs.map((l) => {
              const [label, cls] = ACTION_BADGE[l.action] ?? [l.action, 'bg-ink-800 text-zinc-300 ring-white/10'];
              return (
                <li key={l.id} className="rounded-xl bg-ink-900/80 px-3 py-2 text-xs ring-1 ring-white/5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase ring-1 ${cls}`}>{label}</span>
                    <span className="text-[10px] text-zinc-500">{fmtTime(l.atMs)}</span>
                  </div>
                  <p className="mt-1 text-zinc-200">
                    {l.targetUid ? (
                      <button type="button" onClick={() => onSelectUid(l.targetUid)} className="font-black text-white hover:text-amber-300">
                        {l.targetName}
                      </button>
                    ) : (
                      <span className="font-black text-white">{l.targetName}</span>
                    )}{' '}
                    <span className="text-zinc-400">· {l.detail}</span>
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function initialSidebarOpen() {
  if (typeof window === 'undefined') return true;
  try {
    const saved = localStorage.getItem('war-tcg:admin-sidebar');
    if (saved === '0') return false;
    if (saved === '1') return window.innerWidth >= 1024;
  } catch {
    /* ignore storage errors */
  }
  return window.innerWidth >= 1024;
}

// Separate admin page (open the app with ?admin). Uses its own login; the account must be listed in admins/{uid}.
export default function AdminApp() {
  const [user, setUser] = useState(undefined);
  const [admin, setAdmin] = useState(null);
  const [tab, setTab] = useState('overview');
  const [selectedUid, setSelectedUid] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(initialSidebarOpen);

  const [players, setPlayers] = useState([]);
  const [events, setEvents] = useState([]);
  const [bounties, setBounties] = useState([]);
  const [claimsByBounty, setClaimsByBounty] = useState({});
  const [games, setGames] = useState([]);
  const [logs, setLogs] = useState([]);
  const [flags, setFlags] = useState([]);
  const [activeEvent, setActiveEvent] = useState(null);
  const [broadcasts, setBroadcasts] = useState([]);
  const [bugReports, setBugReports] = useState([]);
  const [featureRequests, setFeatureRequests] = useState([]);
  const [featureGroups, setFeatureGroups] = useState([]);
  const [shop, setShop] = useState({ exists: false, ...DEFAULT_SHOP_SETTINGS });
  const [proxyOrders, setProxyOrders] = useState([]);
  const [scanSamples, setScanSamples] = useState([]);
  const [scanMistakes, setScanMistakes] = useState([]);

  const now = useNow(30_000);
  const { cards, baseCards, customCards, leakedCards, leakedGroups } = useCardDb({ includeHiddenLeaks: true });
  const index = useMemo(() => buildCardIndex(cards), [cards]);
  const leaders = useMemo(() => cards.filter((c) => c.category === 'Leader' && !c.isAlt), [cards]);

  useEffect(
    () =>
      onAuthStateChanged(auth, async (u) => {
        setAdmin(null);
        setUser(u);
        if (u) setAdmin(await isAdminUid(u.uid));
      }),
    []
  );

  // Subscribe to all live admin data once verified as admin.
  useEffect(() => {
    if (!admin) return;
    const unsubs = [
      onSnapshot(
        collection(db, 'users'),
        (snap) => setPlayers(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
        () => setPlayers([])
      ),
      onSnapshot(
        query(collection(db, 'bountyEvents'), orderBy('at', 'desc'), limit(250)),
        (snap) =>
          setEvents(
            snap.docs.map((d) => {
              const data = d.data({ serverTimestamps: 'estimate' });
              return { id: d.id, ...data, atMs: tsToMs(data.at) };
            })
          ),
        () => setEvents([])
      ),
      onSnapshot(
        query(bountiesRef(), orderBy('createdAt', 'desc')),
        (snap) => setBounties(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
        () => setBounties([])
      ),
      onSnapshot(
        query(collection(db, 'games'), orderBy('createdAt', 'desc'), limit(60)),
        (snap) => setGames(snap.docs.map((d) => ({ code: d.id, ...d.data() }))),
        () => setGames([])
      ),
      onSnapshot(
        query(collection(db, 'adminLogs'), orderBy('at', 'desc'), limit(100)),
        (snap) =>
          setLogs(
            snap.docs.map((d) => {
              const data = d.data({ serverTimestamps: 'estimate' });
              return { id: d.id, ...data, atMs: tsToMs(data.at) };
            })
          ),
        () => setLogs([])
      ),
      onSnapshot(
        query(collection(db, 'adminFlags'), orderBy('updatedAt', 'desc'), limit(60)),
        (snap) =>
          setFlags(
            snap.docs.map((d) => {
              const data = d.data({ serverTimestamps: 'estimate' });
              return { id: d.id, ...data, updatedMs: tsToMs(data.updatedAt) };
            })
          ),
        () => setFlags([])
      ),
      onSnapshot(
        doc(db, 'events', 'active'),
        (snap) => setActiveEvent(snap.exists() ? snap.data() : null),
        () => setActiveEvent(null)
      ),
      onSnapshot(
        query(collection(db, 'broadcasts'), orderBy('at', 'desc'), limit(40)),
        (snap) =>
          setBroadcasts(
            snap.docs.map((d) => {
              const data = d.data({ serverTimestamps: 'estimate' });
              return { id: d.id, ...data, atMs: tsToMs(data.at) };
            })
          ),
        () => setBroadcasts([])
      ),
      onSnapshot(
        query(collection(db, 'bugReports'), orderBy('createdAt', 'desc'), limit(100)),
        (snap) =>
          setBugReports(
            snap.docs.map((d) => {
              const data = d.data({ serverTimestamps: 'estimate' });
              return { id: d.id, ...data, createdMs: tsToMs(data.createdAt) };
            })
          ),
        () => setBugReports([])
      ),
      onSnapshot(
        query(collection(db, 'featureRequests'), orderBy('createdAt', 'desc'), limit(200)),
        (snap) =>
          setFeatureRequests(
            snap.docs.map((d) => {
              const data = d.data({ serverTimestamps: 'estimate' });
              return {
                id: d.id,
                ...data,
                createdMs: tsToMs(data.createdAt),
                statusUpdatedMs: tsToMs(data.statusUpdatedAt)
              };
            })
          ),
        () => setFeatureRequests([])
      ),
      onSnapshot(
        query(collection(db, 'featureGroups'), orderBy('createdAt', 'asc')),
        (snap) => setFeatureGroups(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }))),
        () => setFeatureGroups([])
      ),
      subscribeShopSettings(setShop),
      subscribeAllProxyOrders(setProxyOrders),
      subscribeAdminScanSamples(setScanSamples),
      subscribeScanMistakes(setScanMistakes)
    ];
    return () => unsubs.forEach((u) => u());
  }, [admin]);

  // Live claims across every bounty so pending bounty requests feed admin badges, triage pills, and overview alerts.
  const bountyIdsKey = useMemo(() => bounties.map((b) => b.id).join(','), [bounties]);
  useEffect(() => {
    if (!admin || !bountyIdsKey) return;
    const ids = bountyIdsKey.split(',');
    const unsubs = ids.map((id) =>
      onSnapshot(
        collection(db, 'bounties', id, 'claims'),
        (snap) => {
          const list = snap.docs.map((d) => ({ uid: d.id, ...d.data({ serverTimestamps: 'estimate' }) }));
          setClaimsByBounty((prev) => ({ ...prev, [id]: list }));
        },
        () => {
          setClaimsByBounty((prev) => ({ ...prev, [id]: [] }));
        }
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [admin, bountyIdsKey]);

  const { pendingClaimCount, pendingLgsClaimCount } = useMemo(() => {
    let total = 0;
    let lgs = 0;
    for (const b of bounties) {
      const list = claimsByBounty[b.id];
      if (!list) continue;
      for (const c of list) {
        if (c.status === 'pending') {
          total++;
          if (c.source === 'lgs') lgs++;
        }
      }
    }
    return { pendingClaimCount: total, pendingLgsClaimCount: lgs };
  }, [bounties, claimsByBounty]);

  const rankMap = useMemo(() => {
    const sorted = [...players].sort((a, b) => (b.berries ?? 0) - (a.berries ?? 0));
    return new Map(sorted.map((p, i) => [p.id, i + 1]));
  }, [players]);

  const openFlagCount = useMemo(() => flags.filter((f) => f.status === 'open').length, [flags]);
  const priceReports = useMemo(() => bugReports.filter(isPriceReport), [bugReports]);
  const generalBugReports = useMemo(() => bugReports.filter((r) => !isPriceReport(r)), [bugReports]);
  const openPriceReportCount = useMemo(() => priceReports.filter((r) => r.status === 'open').length, [priceReports]);
  const openBugCount = useMemo(() => generalBugReports.filter((r) => r.status === 'open').length, [generalBugReports]);
  const pendingFeatureCount = useMemo(() => featureRequests.filter((r) => r.status === 'pending').length, [featureRequests]);
  const pendingProxyCount = useMemo(() => proxyOrders.filter((o) => o.status === 'pending').length, [proxyOrders]);
  const openScanMistakeCount = scanMistakes.length;
  const adminDisplayName = useMemo(
    () => players.find((p) => p.id === user?.uid)?.username || user?.displayName || user?.email?.split('@')[0] || 'Admin',
    [players, user]
  );
  const eventLive = isLiveEventActive(activeEvent, now);
  const selectedPlayer = useMemo(() => players.find((p) => p.id === selectedUid) ?? null, [players, selectedUid]);

  const inspectPlayer = (uid) => {
    setSelectedUid(uid);
    setTab('players');
  };

  const selectTab = (id) => {
    setTab(id);
    if (id !== 'players') setSelectedUid(null);
    window.scrollTo({ top: 0 });
  };

  const toggleSidebar = () => {
    setSidebarOpen((prev) => {
      const next = !prev;
      try {
        if (window.innerWidth >= 1024) localStorage.setItem('war-tcg:admin-sidebar', next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const closeSidebar = () => setSidebarOpen(false);

  if (user === undefined) return null;
  if (!user) return <Login />;

  if (admin === null || !admin) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-4 py-12 text-zinc-100">
        <div className="space-y-4 rounded-3xl bg-ink-850 p-6 ring-1 ring-white/10">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-blood-500/20 text-blood-400 ring-1 ring-blood-500/35">
                <Shield className="h-5 w-5" />
              </span>
              <div>
                <h1 className="text-base font-black tracking-tight">War TCG Admin</h1>
                <p className="text-[11px] text-zinc-500">{user.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="inline-flex items-center gap-1 rounded-xl bg-ink-800 px-3 py-1.5 text-xs font-bold text-zinc-300 ring-1 ring-white/10 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          </div>

          {admin === null ? (
            <p className="text-sm text-zinc-400">Checking admin access…</p>
          ) : (
            <p className="rounded-2xl bg-blood-500/10 p-4 text-sm text-blood-300 ring-1 ring-blood-500/30">
              This account isn’t an admin. In the Firebase Console, add a document to the <b>admins</b> collection whose ID
              is: <code className="break-all select-all">{user.uid}</code>
            </p>
          )}

          <a
            href={import.meta.env.BASE_URL}
            className="inline-flex rounded-xl bg-ink-800 px-3.5 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700"
          >
            ← Back to War TCG
          </a>
        </div>
      </div>
    );
  }

  const NAV_GROUPS = [
    {
      label: 'Command',
      items: [
        {
          id: 'overview',
          label: 'Overview',
          hint: 'Triage queue & live radar',
          description: 'Live health, pending admin tasks, and anti-farming radar across War TCG.',
          icon: LayoutDashboard,
          badge: openFlagCount
        }
      ]
    },
    {
      label: 'Shop & Catalog',
      items: [
        {
          id: 'shop',
          label: 'Proxy Shop',
          hint: 'Orders, stock & pricing',
          description: 'Manage paper, pouches, ink, sheet pricing, pause orders, and fulfill proxy requests.',
          icon: Store,
          badge: pendingProxyCount
        },
        {
          id: 'prices',
          label: 'Price Overrides',
          hint: 'TCGplayer pins & flags',
          description: 'Pin alt arts or mismatched cards to exact TCGplayer listings and resolve player flags.',
          icon: Tag,
          badge: openPriceReportCount
        },
        {
          id: 'catalog',
          label: 'Card Catalog',
          hint: 'Promos, leaks & scanner index',
          description: 'Add missing promos, DON!! cards, temporary leaked sets, and live Card Scanner fingerprints.',
          icon: Layers,
          badge: openScanMistakeCount,
          meta:
            customCards.length + leakedCards.length
              ? String(customCards.length + leakedCards.length)
              : undefined
        }
      ]
    },
    {
      label: 'Community & Bounties',
      items: [
        {
          id: 'players',
          label: 'Players',
          hint: 'Accounts, bans & berries',
          description: 'Search players, inspect inventories, adjust bounties, and manage freezes or bans.',
          icon: Users,
          meta: players.length.toLocaleString()
        },
        {
          id: 'events',
          label: 'Events & Push',
          hint: 'Live banners & alerts',
          description: 'Launch live store events, send push announcements, or start a new bounty era.',
          icon: Sparkles,
          dot: eventLive
        },
        {
          id: 'board',
          label: 'Bounty Board',
          hint: 'Wanted leaders & claims',
          description: 'Post wanted leader bounties and approve or deny player claim submissions.',
          icon: Award,
          badge: pendingClaimCount
        },
        {
          id: 'feed',
          label: 'Bounty Feed',
          hint: 'Match & admin ledger',
          description: 'Chronological ledger of match payouts, board rewards, and admin adjustments.',
          icon: Coins
        }
      ]
    },
    {
      label: 'System & Support',
      items: [
        {
          id: 'features',
          label: 'Feature Board',
          hint: 'Ideas, roadmap & groups',
          description: 'Shared admin planning zone to triage player feature requests, group ideas, add timestamped notes, and plan updates.',
          icon: Lightbulb,
          badge: pendingFeatureCount
        },
        {
          id: 'bugs',
          label: 'Bug Reports',
          hint: 'Player-submitted issues',
          description: 'Track, update, and reply to bug reports sent from inside the app.',
          icon: Bug,
          badge: openBugCount
        },
        {
          id: 'games',
          label: 'Games & Logs',
          hint: 'Active lobbies & audit',
          description: 'Monitor running lobbies, force-end stuck games, and review admin action logs.',
          icon: ShieldCheck
        }
      ]
    }
  ];

  const allNavItems = NAV_GROUPS.flatMap((g) => g.items);
  const activeMeta = allNavItems.find((i) => i.id === tab) ?? allNavItems[0];

  return (
    <AdminShell
      user={user}
      groups={NAV_GROUPS}
      activeTab={tab}
      activeMeta={activeMeta}
      breadcrumbExtra={tab === 'players' && selectedPlayer ? selectedPlayer.username : null}
      onSelectTab={selectTab}
      sidebarOpen={sidebarOpen}
      onToggleSidebar={toggleSidebar}
      onCloseSidebar={closeSidebar}
      onSignOut={() => signOut(auth)}
      shop={shop}
      attention={{
        pendingClaimCount,
        pendingFeatureCount,
        pendingProxyCount,
        openPriceReportCount,
        openScanMistakeCount,
        openBugCount,
        openFlagCount
      }}
    >
      {tab === 'overview' && (
        <OverviewTab
          players={players}
          events={events}
          games={games}
          bounties={bounties}
          flags={flags}
          shop={shop}
          pendingClaimCount={pendingClaimCount}
          pendingLgsClaimCount={pendingLgsClaimCount}
          pendingFeatureCount={pendingFeatureCount}
          pendingProxyCount={pendingProxyCount}
          openPriceReportCount={openPriceReportCount}
          openBugCount={openBugCount}
          now={now}
          adminUid={user.uid}
          onSelectUid={inspectPlayer}
          onGoTab={selectTab}
        />
      )}

      {tab === 'shop' && (
        <ProxyShopTab shop={shop} orders={proxyOrders} index={index} adminUid={user.uid} onSelectUid={inspectPlayer} />
      )}

      {tab === 'prices' && <PriceOverridesTab cards={cards} index={index} reports={priceReports} adminUid={user.uid} />}

      {tab === 'catalog' && (
        <CustomCardsTab
          cards={cards}
          baseCards={baseCards}
          customCards={customCards}
          leakedCards={leakedCards}
          leakedGroups={leakedGroups}
          scanSamples={scanSamples}
          scanMistakes={scanMistakes}
          adminUid={user.uid}
        />
      )}

      {tab === 'players' &&
        (selectedPlayer ? (
          <PlayerInspector
            key={selectedPlayer.id}
            player={selectedPlayer}
            rank={rankMap.get(selectedPlayer.id)}
            flags={flags}
            adminUid={user.uid}
            index={index}
            now={now}
            onClose={() => setSelectedUid(null)}
            onSelectUid={inspectPlayer}
          />
        ) : (
          <PlayersTab players={players} rankMap={rankMap} now={now} onSelectUid={inspectPlayer} />
        ))}

      {tab === 'events' && (
        <EventsAndNotifyTab
          activeEvent={activeEvent}
          broadcasts={broadcasts}
          players={players}
          leaders={leaders}
          index={index}
          now={now}
          adminUid={user.uid}
        />
      )}

      {tab === 'features' && (
        <FeatureRequestsTab
          requests={featureRequests}
          groups={featureGroups}
          adminUid={user.uid}
          adminName={adminDisplayName}
          onSelectUid={inspectPlayer}
        />
      )}

      {tab === 'bugs' && <BugReportsTab reports={generalBugReports} adminUid={user.uid} onSelectUid={inspectPlayer} />}

      {tab === 'feed' && <BountyFeedTab events={events} now={now} onSelectUid={inspectPlayer} />}

      {tab === 'board' && (
        <BountyBoardTab
          bounties={bounties}
          claimsByBounty={claimsByBounty}
          leaders={leaders}
          index={index}
          adminUid={user.uid}
          now={now}
          onSelectUid={inspectPlayer}
        />
      )}

      {tab === 'games' && <GamesAndLogsTab games={games} logs={logs} adminUid={user.uid} onSelectUid={inspectPlayer} />}
    </AdminShell>
  );
}
