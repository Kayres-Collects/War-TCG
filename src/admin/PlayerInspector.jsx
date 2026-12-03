import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Check,
  Clock,
  Coins,
  Copy,
  Layers,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Snowflake,
  Swords,
  TrendingUp
} from 'lucide-react';
import Avatar from '../components/auth/Avatar';
import CardImage from '../components/CardImage';
import {
  STARTING_BOUNTY,
  banUntilMs,
  berries,
  formatBanRemaining,
  freezeUntilMs,
  isBountyFrozen,
  isUserBanned,
  tsToMs
} from '../lib/bounty';
import {
  adminAdjustBounty,
  adminBanUser,
  adminFreezeBounty,
  adminLoadPlayerDetails,
  adminResolveFlag,
  adminSaveNote,
  adminUnbanUser,
  adminUnfreezeBounty,
  computeBountyAnalytics
} from '../lib/admin';
import { baseLeaderId, winRate } from '../lib/matchStats';
import { modeLabel } from '../lib/play';

const inputCls =
  'w-full rounded-xl bg-ink-800/90 px-3 py-2.5 text-sm ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70';

const TEMP_PRESETS = [
  { label: '1h', hours: 1 },
  { label: '6h', hours: 6 },
  { label: '24h', hours: 24 },
  { label: '3d', hours: 72 },
  { label: '7d', hours: 168 },
  { label: '30d', hours: 720 }
];

const FREEZE_PRESETS = [
  { label: 'Indefinite', hours: null },
  { label: '24h', hours: 24 },
  { label: '3d', hours: 72 },
  { label: '7d', hours: 168 },
  { label: '30d', hours: 720 }
];

const SOURCE_BADGE = {
  match: ['Match', 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'],
  bounty_board: ['Bounty Board', 'bg-amber-400/15 text-amber-300 ring-amber-400/30'],
  admin: ['Admin', 'bg-sky-500/15 text-sky-300 ring-sky-500/30']
};

function fmtTime(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export default function PlayerInspector({ player, rank, flags = [], adminUid, index, now, onClose, onSelectUid }) {
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copiedUid, setCopiedUid] = useState(false);

  // Bounty adjust state
  const [adjMode, setAdjMode] = useState('add'); // 'add' | 'set'
  const [adjAmount, setAdjAmount] = useState(50);
  const [adjReason, setAdjReason] = useState('');
  const [adjBusy, setAdjBusy] = useState(false);
  const [adjMsg, setAdjMsg] = useState('');

  // Ban state
  const [banType, setBanType] = useState('temp'); // 'temp' | 'perma'
  const [banHours, setBanHours] = useState(24);
  const [banReason, setBanReason] = useState('');
  const [banBusy, setBanBusy] = useState(false);
  const [banMsg, setBanMsg] = useState('');

  // Bounty freeze state
  const [freezeHours, setFreezeHours] = useState(null); // null = indefinite
  const [freezeReason, setFreezeReason] = useState('');
  const [freezeBusy, setFreezeBusy] = useState(false);
  const [freezeMsg, setFreezeMsg] = useState('');

  // Private admin note state
  const [note, setNote] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminLoadPlayerDetails(player.id);
      setDetails(data);
      setNote(data.note);
    } finally {
      setLoading(false);
    }
  }, [player.id]);

  useEffect(() => {
    let active = true;
    adminLoadPlayerDetails(player.id)
      .then((data) => {
        if (!active) return;
        setDetails(data);
        setNote(data.note);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [player.id]);

  const banned = isUserBanned(player, now);
  const untilMs = banUntilMs(player.ban);
  const frozen = isBountyFrozen(player, now);
  const freezeEndMs = freezeUntilMs(player.bountyFreeze);
  const openFlags = flags.filter((f) => f.status === 'open' && f.uids?.includes(player.id));
  const isSelf = player.id === adminUid;
  const currentBerries = Number(player.berries ?? 0);

  const previewAfter =
    adjMode === 'set'
      ? Math.max(1, Math.floor(Number(adjAmount) || 1))
      : Math.max(1, currentBerries + Math.trunc(Number(adjAmount) || 0));
  const previewDelta = previewAfter - currentBerries;

  const analytics = useMemo(
    () => computeBountyAnalytics(details?.events ?? [], now),
    [details?.events, now]
  );

  const matchSummary = useMemo(() => {
    const logs = details?.matchLogs ?? [];
    let wins = 0;
    const leaderCounts = new Map();
    for (const l of logs) {
      if (l.result === 'win') wins++;
      const base = baseLeaderId(l.leader, index);
      if (base) leaderCounts.set(base, (leaderCounts.get(base) ?? 0) + 1);
    }
    const topLeaders = [...leaderCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([id, count]) => ({ id, count, card: index.byId.get(id) ?? null }));
    return { games: logs.length, wins, losses: logs.length - wins, rate: winRate(wins, logs.length), topLeaders };
  }, [details?.matchLogs, index]);

  const matchGainTotal = analytics.bySource.match?.amount ?? 0;

  const runAdjust = async (modeOverride = null, amtOverride = null) => {
    setAdjBusy(true);
    setAdjMsg('');
    try {
      const m = modeOverride ?? adjMode;
      const a = amtOverride ?? adjAmount;
      const res = await adminAdjustBounty({
        targetUid: player.id,
        targetName: player.username,
        mode: m,
        amount: a,
        reason: adjReason,
        adminUid
      });
      setAdjReason('');
      setAdjMsg(
        res.delta === 0
          ? 'No change.'
          : `Updated ${berries(res.before)} → ${berries(res.after)} (${res.delta > 0 ? '+' : '−'}${berries(Math.abs(res.delta))})`
      );
      await load();
    } catch (err) {
      setAdjMsg(err.message || 'Failed to adjust bounty.');
    } finally {
      setAdjBusy(false);
    }
  };

  const runBan = async () => {
    if (isSelf) return;
    if (banType === 'perma' && !confirm(`Permanently ban ${player.username}? They will be locked out until unbanned.`)) return;
    setBanBusy(true);
    setBanMsg('');
    try {
      await adminBanUser({
        targetUid: player.id,
        targetName: player.username,
        type: banType,
        durationHours: banHours,
        reason: banReason,
        adminUid
      });
      setBanReason('');
      setBanMsg(banType === 'perma' ? `${player.username} permanently banned.` : `${player.username} suspended for ${banHours}h.`);
    } catch (err) {
      setBanMsg(err.message || 'Failed to apply ban.');
    } finally {
      setBanBusy(false);
    }
  };

  const runUnban = async () => {
    setBanBusy(true);
    setBanMsg('');
    try {
      await adminUnbanUser({ targetUid: player.id, targetName: player.username, adminUid });
      setBanMsg(`Ban lifted for ${player.username}.`);
    } catch (err) {
      setBanMsg(err.message || 'Failed to unban.');
    } finally {
      setBanBusy(false);
    }
  };

  const runFreeze = async () => {
    setFreezeBusy(true);
    setFreezeMsg('');
    try {
      await adminFreezeBounty({
        targetUid: player.id,
        targetName: player.username,
        durationHours: freezeHours,
        reason: freezeReason,
        adminUid
      });
      setFreezeReason('');
      setFreezeMsg(freezeHours ? `Bounty gain frozen for ${freezeHours}h.` : 'Bounty gain frozen indefinitely.');
    } catch (err) {
      setFreezeMsg(err.message || 'Failed to freeze bounty gain.');
    } finally {
      setFreezeBusy(false);
    }
  };

  const runUnfreeze = async () => {
    setFreezeBusy(true);
    setFreezeMsg('');
    try {
      await adminUnfreezeBounty({ targetUid: player.id, targetName: player.username, adminUid });
      setFreezeMsg('Bounty freeze lifted.');
    } catch (err) {
      setFreezeMsg(err.message || 'Failed to lift freeze.');
    } finally {
      setFreezeBusy(false);
    }
  };

  const saveNote = async () => {
    setNoteBusy(true);
    setNoteSaved(false);
    try {
      await adminSaveNote({ targetUid: player.id, note, adminUid });
      setNoteSaved(true);
      setTimeout(() => setNoteSaved(false), 2000);
    } finally {
      setNoteBusy(false);
    }
  };

  const joinedMs = tsToMs(player.createdAt);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-xl bg-ink-800 px-3 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700"
        >
          <ArrowLeft className="h-4 w-4" /> Back to players
        </button>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl bg-ink-800 px-3 py-2 text-xs font-bold text-zinc-300 ring-1 ring-white/10 hover:bg-ink-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Active Farming Flags involving this player */}
      {openFlags.length > 0 && (
        <div className="space-y-2 rounded-3xl bg-amber-400/10 p-4 ring-1 ring-amber-400/40">
          <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-300">
            <AlertTriangle className="h-4 w-4" /> Active anti-farming {openFlags.length === 1 ? 'flag' : 'flags'} ({openFlags.length})
          </p>
          {openFlags.map((f) => (
            <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-ink-900/80 px-3 py-2 text-xs">
              <span>
                <b className="text-white">{f.names?.join(' vs ')}</b> · <span className="text-amber-300 font-bold">{f.count} bounty matches in 24h</span>
                {f.lastGameCode && <span className="text-zinc-500"> · Last {f.lastGameCode}</span>}
              </span>
              <button
                type="button"
                onClick={() => adminResolveFlag({ flagId: f.id, names: f.names, status: 'dismissed', adminUid })}
                className="rounded-lg bg-ink-800 px-2.5 py-1 text-[11px] font-bold text-zinc-300 ring-1 ring-white/10 hover:bg-ink-700"
              >
                Dismiss
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Profile Header */}
      <section className="rounded-3xl bg-ink-850 p-4 lg:p-5 ring-1 ring-white/10">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar profile={player} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-2xl font-black tracking-tight">{player.username}</h2>
              {rank && (
                <span className="rounded-full bg-amber-400/15 px-2.5 py-0.5 text-xs font-black text-amber-300 ring-1 ring-amber-400/30">
                  Rank #{rank}
                </span>
              )}
              {banned ? (
                <span className="rounded-full bg-blood-500/20 px-2.5 py-0.5 text-xs font-black text-blood-300 ring-1 ring-blood-500/40">
                  {player.ban?.type === 'perma' ? 'Perma Banned' : `Temp Ban · ${formatBanRemaining(untilMs, now)}`}
                </span>
              ) : (
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/30">
                  Active
                </span>
              )}
              {frozen && (
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-xs font-black text-sky-300 ring-1 ring-sky-400/35">
                  <Snowflake className="h-3 w-3" />
                  {freezeEndMs > 0 ? `Frozen · ${formatBanRemaining(freezeEndMs, now)}` : 'Bounty Frozen'}
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
              <span>Joined {joinedMs ? new Date(joinedMs).toLocaleDateString() : '—'}</span>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard?.writeText(player.id).catch(() => {});
                  setCopiedUid(true);
                  setTimeout(() => setCopiedUid(false), 1500);
                }}
                className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500 hover:text-zinc-200"
              >
                {copiedUid ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                {player.id.slice(0, 12)}…
              </button>
            </div>
          </div>
          <div className="rounded-2xl bg-ink-900/90 px-4 py-3 text-right ring-1 ring-white/5">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">Current bounty</p>
            <p className="mt-0.5 text-2xl font-black text-amber-300 tabular-nums">{berries(currentBerries)}</p>
          </div>
        </div>

        {/* Core Player Stats */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-2xl bg-ink-900/80 p-3 ring-1 ring-white/5">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-500">Local Matches</p>
            <p className="mt-1 text-lg font-black tabular-nums">
              {loading ? '…' : `${matchSummary.wins}-${matchSummary.losses}`}
            </p>
            <p className="text-[11px] text-zinc-400">{loading ? '' : `${matchSummary.rate}% WR (${matchSummary.games})`}</p>
          </div>
          <div className="rounded-2xl bg-ink-900/80 p-3 ring-1 ring-white/5">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-500">Live Games</p>
            <p className="mt-1 text-lg font-black tabular-nums">{loading ? '…' : details?.games.length ?? 0}</p>
            <p className="text-[11px] text-zinc-400">
              {loading ? '' : `${details?.games.filter((g) => g.role === 'host').length ?? 0} hosted`}
            </p>
          </div>
          <div className="rounded-2xl bg-ink-900/80 p-3 ring-1 ring-white/5">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-500">Decks</p>
            <p className="mt-1 text-lg font-black tabular-nums">{loading ? '…' : details?.decks.length ?? 0}</p>
            <p className="text-[11px] text-zinc-400">Built lists</p>
          </div>
          <div className="rounded-2xl bg-ink-900/80 p-3 ring-1 ring-white/5">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-500">Inventory</p>
            <p className="mt-1 text-lg font-black tabular-nums">{loading ? '…' : (details?.inventory.copies ?? 0).toLocaleString()}</p>
            <p className="text-[11px] text-zinc-400">
              {loading ? '' : `${details?.inventory.unique ?? 0} unique · ${details?.inventory.sections ?? 0} loc`}
            </p>
          </div>
        </div>
      </section>

      {/* Admin Actions Grid: Bounty Adjuster + Moderation */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Adjust Bounty */}
        <section className="space-y-3 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-black">
              <Coins className="h-4 w-4 text-amber-300" /> Adjust bounty
            </h3>
            <button
              type="button"
              disabled={adjBusy || currentBerries === STARTING_BOUNTY}
              onClick={() => confirm(`Reset ${player.username}'s bounty to ${berries(STARTING_BOUNTY)}?`) && runAdjust('reset', STARTING_BOUNTY)}
              className="inline-flex items-center gap-1 rounded-xl bg-ink-800 px-2.5 py-1.5 text-[11px] font-bold text-zinc-300 ring-1 ring-white/10 hover:bg-ink-700 disabled:opacity-40"
            >
              <RotateCcw className="h-3 w-3" /> Reset to {berries(STARTING_BOUNTY)}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-ink-900 p-1 ring-1 ring-white/10">
            {[
              ['add', 'Add / Subtract'],
              ['set', 'Set exact']
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setAdjMode(id);
                  setAdjAmount(id === 'set' ? currentBerries : 50);
                }}
                className={`rounded-lg py-1.5 text-xs font-black transition ${adjMode === id ? 'bg-white text-ink-900' : 'text-zinc-400'}`}
              >
                {label}
              </button>
            ))}
          </div>

          {adjMode === 'add' && (
            <div className="flex flex-wrap gap-1.5">
              {[-100, -50, -10, 10, 50, 100, 500].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setAdjAmount(v)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-black ring-1 transition ${
                    adjAmount === v
                      ? 'bg-amber-400 text-ink-950 ring-amber-300'
                      : v < 0
                        ? 'bg-blood-500/10 text-blood-300 ring-blood-500/25'
                        : 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/25'
                  }`}
                >
                  {v > 0 ? `+${v}` : v}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <label className="block text-[11px] font-bold text-zinc-400">
              {adjMode === 'set' ? 'New bounty' : 'Delta (± berries)'}
              <input
                type="number"
                value={adjAmount}
                min={adjMode === 'set' ? 1 : undefined}
                onChange={(e) => setAdjAmount(Number(e.target.value))}
                className={`${inputCls} mt-1 tabular-nums`}
              />
            </label>
            <div className="flex flex-col justify-end rounded-xl bg-ink-900/90 px-3 py-2 ring-1 ring-white/5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Preview</span>
              <span className="text-sm font-black tabular-nums">
                {berries(previewAfter)}{' '}
                <span className={previewDelta > 0 ? 'text-emerald-400' : previewDelta < 0 ? 'text-blood-300' : 'text-zinc-500'}>
                  ({previewDelta >= 0 ? '+' : '−'}
                  {berries(Math.abs(previewDelta))})
                </span>
              </span>
            </div>
          </div>

          <input
            value={adjReason}
            onChange={(e) => setAdjReason(e.target.value)}
            placeholder="Reason (optional), e.g. Store tournament prize"
            maxLength={160}
            className={inputCls}
          />

          {adjMsg && <p className="text-xs font-semibold text-emerald-300">{adjMsg}</p>}

          <button
            type="button"
            disabled={adjBusy || previewDelta === 0}
            onClick={() => runAdjust()}
            className="w-full rounded-xl bg-amber-400 py-2.5 text-sm font-black text-ink-950 transition hover:brightness-105 active:scale-[0.99] disabled:opacity-40"
          >
            {adjBusy ? 'Updating…' : 'Apply bounty adjustment'}
          </button>
        </section>

        {/* Bans & Moderation */}
        <section className="space-y-3 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10">
          <h3 className="flex items-center gap-2 text-base font-black">
            <Ban className="h-4 w-4 text-blood-400" /> Bans & moderation
          </h3>

          {banned && (
            <div className="space-y-2.5 rounded-2xl bg-blood-500/15 p-3.5 ring-1 ring-blood-500/40">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-blood-300">
                  {player.ban?.type === 'perma' ? 'Permanent ban active' : `Temp ban · ${formatBanRemaining(untilMs, now)} left`}
                </span>
                {untilMs > 0 && <span className="text-[11px] text-zinc-400">Ends {fmtTime(untilMs)}</span>}
              </div>
              {player.ban?.reason && <p className="text-xs text-zinc-200">{player.ban.reason}</p>}
              <button
                type="button"
                disabled={banBusy}
                onClick={runUnban}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-black text-white transition hover:bg-emerald-500 disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" />
                {banBusy ? 'Lifting…' : 'Lift ban (Unban)'}
              </button>
            </div>
          )}

          {isSelf ? (
            <p className="rounded-xl bg-ink-900/80 p-3 text-xs text-zinc-400 ring-1 ring-white/5">
              You can’t ban your own admin account.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-ink-900 p-1 ring-1 ring-white/10">
                {[
                  ['temp', 'Temp ban'],
                  ['perma', 'Perma ban']
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setBanType(id)}
                    className={`rounded-lg py-1.5 text-xs font-black transition ${
                      banType === id ? (id === 'perma' ? 'bg-blood-600 text-white' : 'bg-amber-400 text-ink-950') : 'text-zinc-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {banType === 'temp' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {TEMP_PRESETS.map((p) => (
                      <button
                        key={p.hours}
                        type="button"
                        onClick={() => setBanHours(p.hours)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-black ring-1 transition ${
                          banHours === p.hours
                            ? 'bg-amber-400 text-ink-950 ring-amber-300'
                            : 'bg-ink-800 text-zinc-300 ring-white/10'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <label className="block text-[11px] font-bold text-zinc-400">
                    Duration (hours)
                    <input
                      type="number"
                      min={1}
                      max={8760}
                      value={banHours}
                      onChange={(e) => setBanHours(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                      className={`${inputCls} mt-1 tabular-nums`}
                    />
                  </label>
                </div>
              )}

              <input
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder={banType === 'perma' ? 'Reason for permanent ban…' : 'Reason for suspension…'}
                maxLength={300}
                className={inputCls}
              />

              {banMsg && <p className="text-xs font-semibold text-amber-300">{banMsg}</p>}

              <button
                type="button"
                disabled={banBusy}
                onClick={runBan}
                className={`flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-black transition active:scale-[0.99] disabled:opacity-40 ${
                  banType === 'perma' ? 'bg-blood-600 text-white hover:bg-blood-500' : 'bg-amber-400 text-ink-950 hover:brightness-105'
                }`}
              >
                {banType === 'perma' ? <Ban className="h-4 w-4" /> : <Clock className="h-4 w-4" />}
                {banBusy ? 'Applying…' : banType === 'perma' ? 'Apply permanent ban' : `Suspend for ${banHours}h`}
              </button>
            </>
          )}
        </section>
      </div>

      {/* Bounty Gain Freeze Panel */}
      <section className="space-y-3 rounded-3xl bg-ink-850 p-4 ring-1 ring-sky-400/25">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-black text-sky-200">
            <Snowflake className="h-4 w-4 text-sky-400" /> Bounty gain freeze
          </h3>
          <span className="text-[11px] text-zinc-400">Opponents who lose to a frozen player lose ฿0.</span>
        </div>

        {frozen && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-sky-500/15 p-3.5 ring-1 ring-sky-400/35">
            <div className="min-w-0 flex-1 text-xs">
              <p className="font-black uppercase tracking-wider text-sky-300">
                {freezeEndMs > 0 ? `Frozen · ${formatBanRemaining(freezeEndMs, now)} left (ends ${fmtTime(freezeEndMs)})` : 'Frozen indefinitely'}
              </p>
              {player.bountyFreeze?.reason && <p className="mt-0.5 text-zinc-200">{player.bountyFreeze.reason}</p>}
            </div>
            <button
              type="button"
              disabled={freezeBusy}
              onClick={runUnfreeze}
              className="shrink-0 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black text-white transition hover:bg-emerald-500 disabled:opacity-50"
            >
              {freezeBusy ? 'Lifting…' : 'Unfreeze bounty'}
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {FREEZE_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setFreezeHours(p.hours)}
              className={`rounded-lg px-2.5 py-1 text-xs font-black ring-1 transition ${
                freezeHours === p.hours
                  ? 'bg-sky-400 text-ink-950 ring-sky-300'
                  : 'bg-ink-800 text-zinc-300 ring-white/10'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <input
            value={freezeReason}
            onChange={(e) => setFreezeReason(e.target.value)}
            placeholder="Reason for freezing bounty gain (e.g. suspected bounty farming)…"
            maxLength={300}
            className={inputCls}
          />
          <button
            type="button"
            disabled={freezeBusy}
            onClick={runFreeze}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-black text-ink-950 transition hover:bg-sky-400 active:scale-[0.99] disabled:opacity-40"
          >
            <Snowflake className="h-4 w-4" />
            {freezeBusy ? 'Freezing…' : freezeHours ? `Freeze (${freezeHours}h)` : 'Freeze indefinitely'}
          </button>
        </div>
        {freezeMsg && <p className="text-xs font-semibold text-sky-300">{freezeMsg}</p>}
      </section>

      {/* Bounty Analytics: How often & where they've gained bounties */}
      <section className="space-y-4 rounded-3xl bg-ink-850 p-4 lg:p-5 ring-1 ring-white/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-black">
            <TrendingUp className="h-4 w-4 text-emerald-400" /> Bounty analytics & history
          </h3>
          <span className="text-xs text-zinc-400">
            Last gain: <span className="font-bold text-zinc-200">{analytics.lastGainMs ? fmtTime(analytics.lastGainMs) : 'None tracked yet'}</span>
          </span>
        </div>

        {/* Frequency cards */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-2xl bg-ink-900/80 p-3 ring-1 ring-white/5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Last 24h</p>
            <p className="mt-0.5 text-base font-black text-emerald-400 tabular-nums">+{berries(analytics.gainAmt24h)}</p>
            <p className="text-[11px] text-zinc-400">{analytics.gains24h} {analytics.gains24h === 1 ? 'gain' : 'gains'}</p>
          </div>
          <div className="rounded-2xl bg-ink-900/80 p-3 ring-1 ring-white/5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Last 7 days</p>
            <p className="mt-0.5 text-base font-black text-emerald-400 tabular-nums">+{berries(analytics.gainAmt7d)}</p>
            <p className="text-[11px] text-zinc-400">{analytics.gains7d} {analytics.gains7d === 1 ? 'gain' : 'gains'}</p>
          </div>
          <div className="rounded-2xl bg-ink-900/80 p-3 ring-1 ring-white/5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Last 30 days</p>
            <p className="mt-0.5 text-base font-black text-emerald-400 tabular-nums">+{berries(analytics.gainAmt30d)}</p>
            <p className="text-[11px] text-zinc-400">{analytics.gains30d} {analytics.gains30d === 1 ? 'gain' : 'gains'}</p>
          </div>
          <div className="rounded-2xl bg-ink-900/80 p-3 ring-1 ring-white/5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Frequency</p>
            <p className="mt-0.5 text-base font-black text-white tabular-nums">{analytics.avgPerWeek}/wk</p>
            <p className="text-[11px] text-zinc-400">
              {analytics.gainCount}W / {analytics.lossCount}L tracked
            </p>
          </div>
        </div>

        {/* Source breakdown */}
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="space-y-2 rounded-2xl bg-ink-900/80 p-3.5 ring-1 ring-white/5">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">Where bounties were gained</p>
            <div className="space-y-1.5 text-xs">
              {[
                ['match', 'Match wins'],
                ['bounty_board', 'Bounty Board'],
                ['admin', 'Admin awards']
              ].map(([key, label]) => {
                const b = analytics.bySource[key] ?? { count: 0, amount: 0 };
                const pct = analytics.totalGained > 0 ? Math.round((b.amount / analytics.totalGained) * 100) : 0;
                return (
                  <div key={key} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-zinc-200">{label}</span>
                      <span className="tabular-nums text-zinc-400">
                        <span className="font-bold text-emerald-400">+{berries(b.amount)}</span> · {b.count}× ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-ink-800">
                      <div className="h-full rounded-full bg-emerald-400/80" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
            {analytics.topModes.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-2">
                {analytics.topModes.map((m) => (
                  <span key={m.mode} className="rounded-full bg-ink-800 px-2.5 py-0.5 text-[11px] font-bold text-zinc-300 ring-1 ring-white/10">
                    {modeLabel(m.mode)}: +{berries(m.amount)} ({m.count})
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Opponent breakdown / boost check */}
          <div className="space-y-2 rounded-2xl bg-ink-900/80 p-3.5 ring-1 ring-white/5">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">Top bounty sources (opponents)</p>
            {analytics.topOpponents.length === 0 ? (
              <p className="py-4 text-center text-xs text-zinc-500">No match bounty wins recorded yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {analytics.topOpponents.slice(0, 6).map((opp) => {
                  const share = matchGainTotal > 0 ? Math.round((opp.amount / matchGainTotal) * 100) : 0;
                  const suspicious = opp.count >= 3 && share >= 60;
                  return (
                    <li key={opp.uid || opp.name} className="flex items-center justify-between gap-2 rounded-xl bg-ink-850 px-3 py-2 text-xs ring-1 ring-white/5">
                      <button
                        type="button"
                        disabled={!opp.uid}
                        onClick={() => opp.uid && onSelectUid?.(opp.uid)}
                        className="flex min-w-0 items-center gap-1.5 font-bold text-white hover:text-amber-300 disabled:pointer-events-none"
                      >
                        <span className="truncate">{opp.name}</span>
                        {suspicious && (
                          <span title="High concentration from one opponent" className="inline-flex items-center gap-0.5 rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-black text-amber-300">
                            <AlertTriangle className="h-3 w-3" /> {share}%
                          </span>
                        )}
                      </button>
                      <span className="shrink-0 tabular-nums text-zinc-400">
                        <span className="font-bold text-emerald-400">+{berries(opp.amount)}</span> · {opp.count}×
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Full Chronological Bounty Ledger */}
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
            Bounty ledger ({details?.events.length ?? 0} events)
          </p>
          {loading ? (
            <div className="skeleton h-20 rounded-2xl" />
          ) : !details?.events.length ? (
            <p className="rounded-2xl bg-ink-900/70 py-6 text-center text-xs text-zinc-500">
              No bounty ledger events tracked for this player yet. New match payouts, Bounty Board approvals, and admin edits appear here automatically.
            </p>
          ) : (
            <ul className="max-h-72 space-y-1.5 overflow-y-auto overscroll-contain pr-1">
              {details.events.map((e) => {
                const pos = e.delta >= 0;
                const [srcLabel, srcCls] = SOURCE_BADGE[e.source] ?? ['Other', 'bg-ink-800 text-zinc-300 ring-white/10'];
                return (
                  <li key={e.id} className="flex items-center gap-2.5 rounded-xl bg-ink-900/80 px-3 py-2 text-xs ring-1 ring-white/5">
                    <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase ring-1 ${srcCls}`}>
                      {srcLabel}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-zinc-200">{e.detail}</span>
                      <span className="block text-[10px] text-zinc-500">
                        {fmtTime(e.atMs)} · {berries(e.before)} → {berries(e.after)}
                      </span>
                    </span>
                    <span className={`shrink-0 font-black tabular-nums ${pos ? 'text-emerald-400' : 'text-blood-300'}`}>
                      {pos ? '+' : '−'}
                      {berries(Math.abs(e.delta))}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Decks + Top Played Leaders + Private Admin Note */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="space-y-3 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10">
          <h3 className="flex items-center gap-2 text-base font-black">
            <Layers className="h-4 w-4 text-sky-400" /> Decks & top leaders
          </h3>
          {matchSummary.topLeaders.length > 0 && (
            <div>
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500">Most logged leaders</p>
              <div className="flex flex-wrap gap-1.5">
                {matchSummary.topLeaders.map((l) => (
                  <span key={l.id} className="inline-flex items-center gap-1.5 rounded-full bg-ink-900 py-0.5 pl-1 pr-2.5 text-xs font-bold ring-1 ring-white/10">
                    <span className="relative aspect-square w-5 overflow-hidden rounded-full">
                      {l.card && <CardImage card={l.card} className="absolute inset-0" />}
                    </span>
                    <span className="max-w-[9rem] truncate">{l.card?.name ?? l.id}</span>
                    <span className="text-zinc-500">({l.count})</span>
                  </span>
                ))}
              </div>
            </div>
          )}
          <div>
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500">Saved decks ({details?.decks.length ?? 0})</p>
            {!details?.decks.length ? (
              <p className="text-xs text-zinc-500">No decks built.</p>
            ) : (
              <ul className="max-h-44 space-y-1.5 overflow-y-auto overscroll-contain">
                {details.decks.map((d) => {
                  const card = index.byId.get(d.leaderArt || d.leader) ?? index.byId.get(d.leader);
                  const count = Object.values(d.cards ?? {}).reduce((s, n) => s + (Number(n) || 0), 0);
                  return (
                    <li key={d.id} className="flex items-center gap-2.5 rounded-xl bg-ink-900/80 px-2.5 py-2 text-xs ring-1 ring-white/5">
                      <span className="relative aspect-[63/88] w-7 shrink-0 overflow-hidden rounded">
                        {card && <CardImage card={card} className="absolute inset-0" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold text-white">{d.name}</span>
                        <span className="block truncate text-[10px] text-zinc-500">{card?.name ?? d.leader}</span>
                      </span>
                      <span className="text-[11px] font-bold text-zinc-400 tabular-nums">{count}/50</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        <section className="space-y-3 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10">
          <h3 className="flex items-center gap-2 text-base font-black">
            <Swords className="h-4 w-4 text-zinc-400" /> Private admin note
          </h3>
          <p className="text-xs text-zinc-500">Visible only to admins. Great for tracking warnings, disputes, or event notes.</p>
          <textarea
            rows={5}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            placeholder="Write a private moderation note for this player…"
            className={`${inputCls} resize-none`}
          />
          <button
            type="button"
            disabled={noteBusy}
            onClick={saveNote}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-ink-800 py-2.5 text-sm font-bold text-zinc-100 ring-1 ring-white/10 hover:bg-ink-700 disabled:opacity-50"
          >
            {noteSaved ? <Check className="h-4 w-4 text-emerald-400" /> : <Save className="h-4 w-4" />}
            {noteBusy ? 'Saving…' : noteSaved ? 'Note saved' : 'Save note'}
          </button>
        </section>
      </div>
    </div>
  );
}
