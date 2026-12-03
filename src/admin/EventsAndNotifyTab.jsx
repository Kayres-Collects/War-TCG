import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Megaphone,
  Search,
  Send,
  Sparkles,
  StopCircle,
  Users,
  Waves,
  X,
  Zap
} from 'lucide-react';
import {
  STARTING_BOUNTY,
  berries,
  formatBanRemaining,
  isBountyFrozen,
  isLiveEventActive,
  isUserBanned,
  tsToMs
} from '../lib/bounty';
import { adminEndEvent, adminSendNotification, adminStartEvent, adminTriggerNewEra } from '../lib/admin';
import CardImage from '../components/CardImage';
import Avatar from '../components/auth/Avatar';
import { ErrorNote, PrimaryButton } from '../components/auth/fields';

const fieldCls =
  'w-full rounded-2xl bg-ink-900/90 px-3.5 py-2.5 text-sm ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70';

const DURATION_OPTIONS = [
  [6, '6h'],
  [12, '12h'],
  [24, '24h'],
  [48, '48h'],
  [168, '7d'],
  [0, 'Until ended']
];

const KIND_OPTIONS = [
  ['message', 'Message', Megaphone, 'bg-sky-500/20 text-sky-300 ring-sky-400/40'],
  ['event', 'Event update', Sparkles, 'bg-amber-400/20 text-amber-300 ring-amber-400/40'],
  ['feature', 'Feature update', Zap, 'bg-emerald-500/20 text-emerald-300 ring-emerald-400/40']
];

function fmtTime(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function describeEventBonus(ev) {
  const parts = [];
  if (ev.bonusPct > 0) parts.push(ev.bonusPct === 100 ? '2× bounty' : `+${ev.bonusPct}%`);
  if (ev.flatBonus > 0) parts.push(`+${berries(ev.flatBonus)}`);
  return parts.join(' & ') || 'Event active';
}

// ---- Section 1: Live Events Manager ----
function LiveEventsPanel({ activeEvent, players, leaders, index, now, adminUid }) {
  const isLive = isLiveEventActive(activeEvent, now);
  const [mode, setMode] = useState('double_first'); // 'double_first' | 'leader_bonus'
  const [title, setTitle] = useState('Double Bounty Weekend');
  const [description, setDescription] = useState('');
  const [bonusPct, setBonusPct] = useState(100);
  const [flatBonus, setFlatBonus] = useState(0);
  const [durationHours, setDurationHours] = useState(24);
  const [trigger, setTrigger] = useState('either'); // 'use' | 'beat' | 'either'
  const [selectedLeaders, setSelectedLeaders] = useState([]);
  const [leaderSearch, setLeaderSearch] = useState('');
  const [notifyAll, setNotifyAll] = useState(true);
  const [busy, setBusy] = useState(false);
  const [endBusy, setEndBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const switchMode = (next) => {
    setMode(next);
    setError('');
    setMsg('');
    if (next === 'double_first') {
      if (!title || title === 'Leader Spotlight') setTitle('Double Bounty Weekend');
      if (bonusPct === 0 && flatBonus === 0) setBonusPct(100);
    } else {
      if (!title || title === 'Double Bounty Weekend') setTitle('Leader Spotlight');
      if (bonusPct === 100 && flatBonus === 0) {
        setBonusPct(50);
        setFlatBonus(25);
      }
    }
  };

  const leaderMatches = useMemo(() => {
    const q = leaderSearch.trim().toLowerCase();
    if (!q) return [];
    const chosen = new Set(selectedLeaders);
    return leaders
      .filter((c) => !chosen.has(c.id) && (c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q)))
      .slice(0, 12);
  }, [leaders, leaderSearch, selectedLeaders]);

  const activeLeaderCards = useMemo(
    () => (isLive && activeEvent?.type === 'leader_bonus' ? (activeEvent.leaders ?? []).map((id) => index.byId.get(id)).filter(Boolean) : []),
    [isLive, activeEvent, index]
  );

  const launch = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    if (mode === 'leader_bonus' && !selectedLeaders.length) {
      setError('Pick at least one featured leader.');
      return;
    }
    if (bonusPct <= 0 && flatBonus <= 0) {
      setError('Set a percentage bonus or a flat berry bonus.');
      return;
    }
    setBusy(true);
    try {
      await adminStartEvent({
        type: mode,
        title,
        description,
        durationHours: durationHours || null,
        bonusPct,
        flatBonus,
        leaders: selectedLeaders,
        trigger,
        notifyAll,
        players,
        adminUid
      });
      setMsg(`Started "${title.trim()}"${notifyAll ? ` and notified ${players.length} players` : ''}.`);
    } catch (err) {
      setError(err?.message || 'Could not start event. Make sure firestore.rules are published.');
    } finally {
      setBusy(false);
    }
  };

  const endNow = async () => {
    if (!confirm(`End "${activeEvent?.title || 'Active event'}" right now?`)) return;
    setEndBusy(true);
    setError('');
    try {
      await adminEndEvent({ title: activeEvent?.title || 'Active event', adminUid });
      setMsg('Ended live event.');
    } catch (err) {
      setError(err?.message || 'Could not end event.');
    } finally {
      setEndBusy(false);
    }
  };

  const endsMs = tsToMs(activeEvent?.endsAt);

  return (
    <section className="space-y-4 rounded-3xl bg-ink-850 p-4 sm:p-5 ring-1 ring-white/10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-black">
            <Sparkles className="h-4 w-4 text-amber-300" /> Live Events
          </h2>
          <p className="text-xs text-zinc-400">Boost bounty payouts across the app with real-time server-verified bonuses.</p>
        </div>
        {isLive && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-black text-emerald-300 ring-1 ring-emerald-500/30">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" /> Event Live
          </span>
        )}
      </div>

      {/* Currently Active Event Card */}
      {isLive && (
        <div className="space-y-3 rounded-2xl bg-gradient-to-br from-amber-400/15 via-blood-600/10 to-ink-900 p-4 ring-1 ring-amber-400/40">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
                  {activeEvent.type === 'double_first'
                    ? 'Double First Matches'
                    : activeEvent.type === 'leader_bonus'
                      ? 'Leader Spotlight'
                      : 'New Era'}
                </span>
                {endsMs > 0 ? (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-zinc-300">
                    <Clock className="h-3.5 w-3.5 text-amber-300" /> {formatBanRemaining(endsMs, now)} left
                  </span>
                ) : (
                  <span className="text-xs font-bold text-zinc-400">Runs until ended</span>
                )}
              </div>
              <p className="mt-1 text-base font-black text-white">{activeEvent.title}</p>
              <p className="text-xs text-zinc-300">
                {activeEvent.type !== 'new_era' && <b className="text-amber-300">{describeEventBonus(activeEvent)} · </b>}
                {activeEvent.description ||
                  (activeEvent.type === 'double_first'
                    ? 'Applies to 1st bounty match vs each opponent in 24h.'
                    : activeEvent.type === 'leader_bonus'
                      ? `Applies when ${activeEvent.trigger === 'use' ? 'winning with' : activeEvent.trigger === 'beat' ? 'beating' : 'using or beating'} featured leaders.`
                      : 'New Era banner active.')}
              </p>
              {activeLeaderCards.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {activeLeaderCards.map((c) => (
                    <span key={c.id} className="inline-flex items-center gap-1.5 rounded-xl bg-black/40 py-1 pl-1 pr-2 text-[11px] font-bold text-amber-200 ring-1 ring-white/10">
                      <span className="relative aspect-[63/88] w-5 overflow-hidden rounded">
                        <CardImage card={c} className="absolute inset-0" />
                      </span>
                      {c.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={endBusy}
              onClick={endNow}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blood-500/20 px-3 py-2 text-xs font-black text-blood-300 ring-1 ring-blood-500/40 hover:bg-blood-500/30 disabled:opacity-45"
            >
              <StopCircle className="h-4 w-4" /> End event
            </button>
          </div>
        </div>
      )}

      {/* Event Launcher */}
      <form onSubmit={launch} className="space-y-3.5">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => switchMode('double_first')}
            className={`flex items-center justify-center gap-2 rounded-2xl p-3 text-left text-xs font-black ring-1 transition ${
              mode === 'double_first'
                ? 'bg-amber-400/20 text-amber-200 ring-amber-400/50'
                : 'bg-ink-900/70 text-zinc-400 ring-white/10 hover:text-zinc-200'
            }`}
          >
            <Zap className="h-4 w-4 shrink-0 text-amber-300" />
            <span>Double First Match</span>
          </button>
          <button
            type="button"
            onClick={() => switchMode('leader_bonus')}
            className={`flex items-center justify-center gap-2 rounded-2xl p-3 text-left text-xs font-black ring-1 transition ${
              mode === 'leader_bonus'
                ? 'bg-amber-400/20 text-amber-200 ring-amber-400/50'
                : 'bg-ink-900/70 text-zinc-400 ring-white/10 hover:text-zinc-200'
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0 text-amber-300" />
            <span>Leader Spotlight</span>
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-xs font-bold text-zinc-400">
            <span>Event title</span>
            <input
              className={fieldCls}
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={mode === 'double_first' ? 'Double Bounty Weekend' : 'Shanks & Luffy Spotlight'}
            />
          </label>
          <label className="block space-y-1 text-xs font-bold text-zinc-400">
            <span>Custom banner blurb (optional)</span>
            <input
              className={fieldCls}
              maxLength={240}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Auto-generated if left blank"
            />
          </label>
        </div>

        {mode === 'double_first' ? (
          <div className="space-y-2 rounded-2xl bg-ink-900/70 p-3.5 ring-1 ring-white/5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">First-match multiplier (per opponent in 24h)</p>
            <div className="flex flex-wrap gap-1.5">
              {[
                [50, '1.5× (+50%)'],
                [100, '2× Double (+100%)'],
                [200, '3× Triple (+200%)']
              ].map(([pct, label]) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setBonusPct(pct)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-black ring-1 transition ${
                    bonusPct === pct ? 'bg-amber-400 text-ink-950 ring-amber-300' : 'bg-ink-850 text-zinc-300 ring-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <label className="block space-y-1 text-[11px] font-bold text-zinc-400">
                <span>Extra % bonus</span>
                <input
                  className={fieldCls}
                  type="number"
                  min={0}
                  max={500}
                  value={bonusPct}
                  onChange={(e) => setBonusPct(Math.max(0, Math.min(500, Math.floor(Number(e.target.value) || 0))))}
                />
              </label>
              <label className="block space-y-1 text-[11px] font-bold text-zinc-400">
                <span>Optional flat +฿ bonus</span>
                <input
                  className={fieldCls}
                  type="number"
                  min={0}
                  max={10000}
                  value={flatBonus}
                  onChange={(e) => setFlatBonus(Math.max(0, Math.min(10000, Math.floor(Number(e.target.value) || 0))))}
                />
              </label>
            </div>
          </div>
        ) : (
          <div className="space-y-3 rounded-2xl bg-ink-900/70 p-3.5 ring-1 ring-white/5">
            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">Bonus triggers when winner is…</p>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  ['use', 'Using leader'],
                  ['beat', 'Beating leader'],
                  ['either', 'Using or beating']
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTrigger(id)}
                    className={`rounded-xl px-2.5 py-2 text-xs font-black ring-1 transition ${
                      trigger === id ? 'bg-amber-400 text-ink-950 ring-amber-300' : 'bg-ink-850 text-zinc-300 ring-white/10'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block space-y-1 text-[11px] font-bold text-zinc-400">
                <span>Extra % bounty</span>
                <input
                  className={fieldCls}
                  type="number"
                  min={0}
                  max={500}
                  value={bonusPct}
                  onChange={(e) => setBonusPct(Math.max(0, Math.min(500, Math.floor(Number(e.target.value) || 0))))}
                />
              </label>
              <label className="block space-y-1 text-[11px] font-bold text-zinc-400">
                <span>Flat +฿ bonus</span>
                <input
                  className={fieldCls}
                  type="number"
                  min={0}
                  max={10000}
                  value={flatBonus}
                  onChange={(e) => setFlatBonus(Math.max(0, Math.min(10000, Math.floor(Number(e.target.value) || 0))))}
                />
              </label>
            </div>

            {/* Selected Leaders */}
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Featured leaders ({selectedLeaders.length}/5)
              </p>
              {selectedLeaders.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {selectedLeaders.map((id) => {
                    const card = index.byId.get(id);
                    return (
                      <span
                        key={id}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-ink-850 py-1 pl-1 pr-2 text-xs font-bold text-amber-200 ring-1 ring-amber-400/40"
                      >
                        {card && (
                          <span className="relative aspect-[63/88] w-6 overflow-hidden rounded">
                            <CardImage card={card} className="absolute inset-0" />
                          </span>
                        )}
                        <span className="max-w-[9rem] truncate">{card?.name ?? id}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${card?.name ?? id}`}
                          onClick={() => setSelectedLeaders((list) => list.filter((x) => x !== id))}
                          className="rounded-full p-0.5 text-zinc-400 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              {selectedLeaders.length < 5 && (
                <>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      className={`${fieldCls} pl-9`}
                      placeholder={leaders.length ? 'Search leader by name or ID (e.g. OP09-001)…' : 'Loading leaders…'}
                      value={leaderSearch}
                      onChange={(e) => setLeaderSearch(e.target.value)}
                    />
                  </div>
                  {leaderMatches.length > 0 && (
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                      {leaderMatches.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedLeaders((list) => (list.length < 5 && !list.includes(c.id) ? [...list, c.id] : list));
                            setLeaderSearch('');
                          }}
                          title={`${c.name} (${c.id})`}
                          className="group relative aspect-[63/88] overflow-hidden rounded-lg ring-1 ring-white/10 hover:ring-amber-400"
                        >
                          <CardImage card={c} className="absolute inset-0" />
                          <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-black/80 px-1 py-0.5 text-[9px] font-bold text-white">
                            {c.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* Duration */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Duration</p>
          <div className="flex flex-wrap gap-1.5">
            {DURATION_OPTIONS.map(([hrs, label]) => (
              <button
                key={hrs}
                type="button"
                onClick={() => setDurationHours(hrs)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold ring-1 transition ${
                  durationHours === hrs ? 'bg-white text-ink-900 ring-white' : 'bg-ink-900 text-zinc-400 ring-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl bg-ink-900/70 px-3.5 py-2.5 text-xs font-bold text-zinc-200 ring-1 ring-white/5">
          <input
            type="checkbox"
            checked={notifyAll}
            onChange={(e) => setNotifyAll(e.target.checked)}
            className="h-4 w-4 accent-amber-400"
          />
          <span>Also push an Event notification to all {players.length} registered players</span>
        </label>

        <ErrorNote>{error}</ErrorNote>
        {msg && <p className="text-xs font-bold text-emerald-400">{msg}</p>}

        <PrimaryButton type="submit" loading={busy} disabled={!title.trim()}>
          <Sparkles className="h-4 w-4" />
          {isLive ? 'Replace & start event' : 'Start live event'}
        </PrimaryButton>
      </form>
    </section>
  );
}

// ---- Section 2: Mass Notification Push ----
function MassNotifyPanel({ players, broadcasts, now, adminUid }) {
  const [audience, setAudience] = useState('all'); // 'all' | 'active' | 'top10' | 'high' | 'frozen' | 'custom'
  const [customUids, setCustomUids] = useState(() => new Set());
  const [playerSearch, setPlayerSearch] = useState('');
  const [kind, setKind] = useState('message'); // 'message' | 'event' | 'feature'
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const sortedByBounty = useMemo(() => [...players].sort((a, b) => (b.berries ?? 0) - (a.berries ?? 0)), [players]);

  const audienceGroups = useMemo(() => {
    const active = players.filter((p) => !isUserBanned(p, now));
    const top10 = sortedByBounty.slice(0, 10);
    const high = players.filter((p) => (p.berries ?? 0) >= 100);
    const frozen = players.filter((p) => isBountyFrozen(p, now));
    return {
      all: { label: 'All registered', list: players },
      active: { label: 'Active (non-banned)', list: active },
      top10: { label: 'Top 10 Bounty', list: top10 },
      high: { label: 'High Bounty (≥฿100)', list: high },
      frozen: { label: 'Bounty Frozen', list: frozen },
      custom: { label: 'Custom pick', list: players.filter((p) => customUids.has(p.id)) }
    };
  }, [players, sortedByBounty, now, customUids]);

  const recipients = audienceGroups[audience]?.list ?? [];

  const filteredCustomPlayers = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    return sortedByBounty.filter((p) => !q || (p.username || '').toLowerCase().includes(q) || p.id.toLowerCase().includes(q));
  }, [sortedByBounty, playerSearch]);

  const toggleCustom = (uid) => {
    setCustomUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const send = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    if (!recipients.length) {
      setError('No accounts match the selected audience.');
      return;
    }
    if (recipients.length > 1 && !confirm(`Send this notification to ${recipients.length} players (${audienceGroups[audience].label})?`)) {
      return;
    }
    setBusy(true);
    try {
      const res = await adminSendNotification({
        recipientUids: recipients.map((p) => p.id),
        audienceLabel: audienceGroups[audience].label,
        kind,
        title,
        body,
        adminUid
      });
      setMsg(`Sent to ${res.sent} ${res.sent === 1 ? 'account' : 'accounts'}!`);
      setTitle('');
      setBody('');
    } catch (err) {
      setError(err?.message || 'Could not send notification. Check that firestore.rules are published.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4 rounded-3xl bg-ink-850 p-4 sm:p-5 ring-1 ring-white/10">
      <div>
        <h2 className="flex items-center gap-2 text-base font-black">
          <Megaphone className="h-4 w-4 text-sky-400" /> Mass Notification Push
        </h2>
        <p className="text-xs text-zinc-400">Deliver announcements, upcoming event alerts, or feature updates straight to players’ inboxes.</p>
      </div>

      <form onSubmit={send} className="space-y-3.5">
        {/* Audience group selector */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Audience</span>
            <span className="inline-flex items-center gap-1 text-xs font-black text-sky-300 tabular-nums">
              <Users className="h-3.5 w-3.5" /> {recipients.length} {recipients.length === 1 ? 'account' : 'accounts'}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(audienceGroups).map(([id, g]) => (
              <button
                key={id}
                type="button"
                onClick={() => setAudience(id)}
                className={`rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition ${
                  audience === id ? 'bg-white text-ink-900 ring-white' : 'bg-ink-900 text-zinc-400 ring-white/10 hover:text-zinc-200'
                }`}
              >
                {g.label} ({g.list.length})
              </button>
            ))}
          </div>
        </div>

        {/* Custom player picker */}
        {audience === 'custom' && (
          <div className="space-y-2 rounded-2xl bg-ink-900/80 p-3 ring-1 ring-white/10">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  className={`${fieldCls} py-2 pl-9 text-xs`}
                  placeholder="Filter players…"
                  value={playerSearch}
                  onChange={(e) => setPlayerSearch(e.target.value)}
                />
              </div>
              <button
                type="button"
                onClick={() => setCustomUids(new Set(filteredCustomPlayers.map((p) => p.id)))}
                className="rounded-xl bg-ink-800 px-2.5 py-2 text-[11px] font-bold text-zinc-300 ring-1 ring-white/10 hover:bg-ink-700"
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setCustomUids(new Set())}
                className="rounded-xl bg-ink-800 px-2.5 py-2 text-[11px] font-bold text-zinc-400 ring-1 ring-white/10 hover:bg-ink-700"
              >
                Clear
              </button>
            </div>
            <ul className="max-h-48 space-y-1 overflow-y-auto overscroll-contain pr-1">
              {filteredCustomPlayers.map((p) => {
                const picked = customUids.has(p.id);
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => toggleCustom(p.id)}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-xs transition ${
                        picked ? 'bg-sky-500/15 text-white ring-1 ring-sky-400/40' : 'bg-ink-850/70 text-zinc-300 hover:bg-ink-800'
                      }`}
                    >
                      <span
                        className={`grid h-4 w-4 shrink-0 place-items-center rounded border ${
                          picked ? 'border-sky-400 bg-sky-500 text-ink-950' : 'border-zinc-600'
                        }`}
                      >
                        {picked && <Check className="h-3 w-3" strokeWidth={3} />}
                      </span>
                      <Avatar profile={p} size="sm" />
                      <span className="min-w-0 flex-1 truncate font-bold">{p.username}</span>
                      <span className="shrink-0 font-bold text-amber-300 tabular-nums">{berries(p.berries)}</span>
                    </button>
                  </li>
                );
              })}
              {!filteredCustomPlayers.length && <li className="py-4 text-center text-xs text-zinc-500">No matching players.</li>}
            </ul>
          </div>
        )}

        {/* Notification type */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Type</span>
          <div className="grid grid-cols-3 gap-1.5">
            {KIND_OPTIONS.map(([id, label, Icon, activeCls]) => (
              <button
                key={id}
                type="button"
                onClick={() => setKind(id)}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-black ring-1 transition ${
                  kind === id ? activeCls : 'bg-ink-900 text-zinc-400 ring-white/10 hover:text-zinc-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>

        <label className="block space-y-1 text-xs font-bold text-zinc-400">
          <span>Title</span>
          <input
            className={fieldCls}
            maxLength={80}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              kind === 'event'
                ? 'Saturday Store Showdown — Double Bounties!'
                : kind === 'feature'
                  ? 'New Feature: Deck Sharing & LGS Mode'
                  : 'Quick heads-up for everyone'
            }
          />
        </label>

        <label className="block space-y-1 text-xs font-bold text-zinc-400">
          <span>Message</span>
          <textarea
            className={fieldCls}
            rows={3}
            maxLength={500}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write your message, upcoming event details, or release notes…"
          />
        </label>

        <ErrorNote>{error}</ErrorNote>
        {msg && <p className="text-xs font-bold text-emerald-400">{msg}</p>}

        <PrimaryButton type="submit" loading={busy} disabled={!title.trim() || !body.trim() || !recipients.length}>
          <Send className="h-4 w-4" />
          Push to {recipients.length} {recipients.length === 1 ? 'account' : 'accounts'}
        </PrimaryButton>
      </form>

      {/* Recent Broadcasts History */}
      {broadcasts.length > 0 && (
        <div className="space-y-2 border-t border-white/10 pt-4">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Recent pushes ({broadcasts.length})</h3>
          <ul className="max-h-60 space-y-1.5 overflow-y-auto overscroll-contain pr-1">
            {broadcasts.map((b) => {
              const kindMeta = KIND_OPTIONS.find(([k]) => k === b.kind) ?? KIND_OPTIONS[0];
              return (
                <li key={b.id} className="rounded-2xl bg-ink-900/80 p-3 text-xs ring-1 ring-white/5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase ring-1 ${kindMeta[3]}`}>
                        {kindMeta[1]}
                      </span>
                      <span className="font-bold text-zinc-300">
                        {b.audienceLabel} · {b.recipientCount}
                      </span>
                    </div>
                    <span className="text-[10px] text-zinc-500">{fmtTime(b.atMs)}</span>
                  </div>
                  <p className="mt-1 font-black text-white">{b.title}</p>
                  <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-zinc-400">{b.body}</p>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

// ---- Section 3: New Era (Global Bounty Wipe) ----
function NewEraPanel({ players, adminUid }) {
  const [eraName, setEraName] = useState('New Era');
  const [startingBounty, setStartingBounty] = useState(STARTING_BOUNTY);
  const [showBannerHours, setShowBannerHours] = useState(48);
  const [clearCooldowns, setClearCooldowns] = useState(true);
  const [notifyAll, setNotifyAll] = useState(true);
  const [message, setMessage] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const preview = useMemo(() => {
    let affected = 0;
    let wiped = 0;
    for (const p of players) {
      const b = Number(p.berries ?? 0);
      if (b !== startingBounty) {
        affected++;
        if (b > startingBounty) wiped += b - startingBounty;
      }
    }
    return { affected, wiped };
  }, [players, startingBounty]);

  const confirmed = confirmText.trim().toUpperCase() === 'NEW ERA';

  const trigger = async (e) => {
    e.preventDefault();
    if (!confirmed) return;
    setError('');
    setMsg('');
    setBusy(true);
    try {
      const res = await adminTriggerNewEra({
        eraName,
        startingBounty,
        clearCooldowns,
        showBannerHours,
        notifyAll,
        message,
        players,
        adminUid
      });
      setConfirmText('');
      setMsg(
        `New Era triggered! Reset ${res.changedCount}/${res.totalPlayers} accounts to ${berries(startingBounty)} (${berries(res.totalWiped)} wiped).`
      );
    } catch (err) {
      setError(err?.message || 'Could not trigger New Era.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4 rounded-3xl bg-gradient-to-br from-blood-600/15 via-ink-850 to-sky-600/10 p-4 sm:p-5 ring-1 ring-blood-500/40">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/35">
          <Waves className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-base font-black text-white">New Era — Global Bounty Wipe</h2>
          <p className="text-xs text-zinc-300">
            Resets every registered player’s bounty back to a fresh starting value to launch a new season.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-ink-900/80 px-3.5 py-2.5 text-xs ring-1 ring-white/10">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
        <span className="text-zinc-300">
          Will reset <b className="text-white">{preview.affected}</b> of {players.length} accounts to{' '}
          <b className="text-amber-300">{berries(startingBounty)}</b> (wiping{' '}
          <b className="text-blood-300">{berries(preview.wiped)}</b> from the leaderboard).
        </span>
      </div>

      <form onSubmit={trigger} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block space-y-1 text-xs font-bold text-zinc-400">
            <span>Era name</span>
            <input className={fieldCls} maxLength={80} value={eraName} onChange={(e) => setEraName(e.target.value)} placeholder="Season 2: New Era" />
          </label>
          <label className="block space-y-1 text-xs font-bold text-zinc-400">
            <span>Starting bounty (฿)</span>
            <input
              className={fieldCls}
              type="number"
              min={1}
              max={10000}
              value={startingBounty}
              onChange={(e) => setStartingBounty(Math.max(1, Math.floor(Number(e.target.value) || STARTING_BOUNTY)))}
            />
          </label>
          <label className="block space-y-1 text-xs font-bold text-zinc-400">
            <span>Show New Era banner</span>
            <select
              className={fieldCls}
              value={showBannerHours}
              onChange={(e) => setShowBannerHours(Number(e.target.value))}
            >
              <option value={24}>For 24 hours</option>
              <option value={48}>For 48 hours</option>
              <option value={168}>For 7 days</option>
              <option value={0}>No banner</option>
            </select>
          </label>
        </div>

        <label className="block space-y-1 text-xs font-bold text-zinc-400">
          <span>Custom announcement message (optional)</span>
          <input
            className={fieldCls}
            maxLength={240}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={`A New Era has begun! All bounties have been reset to ${berries(startingBounty)}.`}
          />
        </label>

        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl bg-ink-900/70 px-3.5 py-2.5 text-xs font-bold text-zinc-200 ring-1 ring-white/5">
            <input
              type="checkbox"
              checked={clearCooldowns}
              onChange={(e) => setClearCooldowns(e.target.checked)}
              className="h-4 w-4 accent-sky-400"
            />
            <span>Clear all 24h repeat-match cooldowns</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl bg-ink-900/70 px-3.5 py-2.5 text-xs font-bold text-zinc-200 ring-1 ring-white/5">
            <input
              type="checkbox"
              checked={notifyAll}
              onChange={(e) => setNotifyAll(e.target.checked)}
              className="h-4 w-4 accent-sky-400"
            />
            <span>Notify all {players.length} players</span>
          </label>
        </div>

        <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-end">
          <label className="block flex-1 space-y-1 text-xs font-bold text-blood-300">
            <span>Type NEW ERA to confirm global bounty wipe</span>
            <input
              className={`${fieldCls} font-mono uppercase tracking-widest`}
              placeholder="NEW ERA"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
            />
          </label>
          <button
            type="submit"
            disabled={!confirmed || busy}
            className="inline-flex h-[42px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 px-5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-blood-600/35 ring-1 ring-white/15 transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Waves className="h-4 w-4" /> {busy ? 'Wiping bounties…' : 'Start New Era'}
          </button>
        </div>

        <ErrorNote>{error}</ErrorNote>
        {msg && <p className="text-xs font-bold text-emerald-400">{msg}</p>}
      </form>
    </section>
  );
}

export default function EventsAndNotifyTab({ activeEvent, broadcasts, players, leaders, index, now, adminUid }) {
  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <LiveEventsPanel
          activeEvent={activeEvent}
          players={players}
          leaders={leaders}
          index={index}
          now={now}
          adminUid={adminUid}
        />
        <MassNotifyPanel players={players} broadcasts={broadcasts} now={now} adminUid={adminUid} />
      </div>
      <NewEraPanel players={players} adminUid={adminUid} />
    </div>
  );
}
