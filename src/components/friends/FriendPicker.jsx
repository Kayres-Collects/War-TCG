import { useMemo, useState } from 'react';
import { Check, Loader2, Search, Send, Users } from 'lucide-react';
import { useFriends } from '../../hooks/useFriends';
import { berries } from '../../lib/bounty';
import Avatar from '../auth/Avatar';

// Reusable friend-invite widget used across Game Lobbies, Inventory Sharing, and Deck Sharing.
export default function FriendPicker({
  heading = 'Send to friends',
  actionLabel = 'Send',
  sentLabel = 'Sent',
  excludeUids = [],
  onSend
}) {
  const { friends, loaded } = useFriends();
  const [search, setSearch] = useState('');
  const [sentMap, setSentMap] = useState({});
  const [busyUid, setBusyUid] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [error, setError] = useState('');

  const excluded = useMemo(() => new Set(excludeUids), [excludeUids]);
  const eligible = useMemo(() => friends.filter((f) => !excluded.has(f.uid)), [friends, excluded]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return eligible.filter((f) => !q || f.username.toLowerCase().includes(q));
  }, [eligible, search]);

  const unsent = useMemo(() => eligible.filter((f) => !sentMap[f.uid]), [eligible, sentMap]);

  const sendOne = async (friend) => {
    if (busyUid || bulkBusy || sentMap[friend.uid]) return;
    setBusyUid(friend.uid);
    setError('');
    try {
      await onSend([friend.uid]);
      setSentMap((m) => ({ ...m, [friend.uid]: true }));
    } catch (err) {
      setError(err?.message || 'Couldn’t send invite.');
    } finally {
      setBusyUid(null);
    }
  };

  const sendAll = async () => {
    if (!unsent.length || busyUid || bulkBusy) return;
    setBulkBusy(true);
    setError('');
    try {
      const uids = unsent.map((f) => f.uid);
      await onSend(uids);
      setSentMap((m) => {
        const next = { ...m };
        for (const u of uids) next[u] = true;
        return next;
      });
    } catch (err) {
      setError(err?.message || 'Couldn’t send invites.');
    } finally {
      setBulkBusy(false);
    }
  };

  if (!loaded) return null;

  if (!eligible.length) {
    return (
      <div className="rounded-2xl bg-ink-850/80 p-3.5 text-left text-xs text-zinc-400 ring-1 ring-white/10">
        <p className="flex items-center gap-1.5 font-bold text-zinc-300">
          <Users className="h-3.5 w-3.5 text-amber-300" /> {heading}
        </p>
        <p className="mt-1 text-[11px] text-zinc-500">
          {friends.length
            ? 'All your friends are already here.'
            : 'Add friends in your Account menu to send invites directly to their notifications without codes.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5 rounded-2xl bg-ink-850/90 p-3.5 text-left ring-1 ring-white/10">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-zinc-300">
          <Users className="h-3.5 w-3.5 text-amber-300" /> {heading}
        </p>
        {unsent.length >= 2 && (
          <button
            type="button"
            disabled={bulkBusy || Boolean(busyUid)}
            onClick={sendAll}
            className="inline-flex items-center gap-1 rounded-full bg-blood-500/20 px-2.5 py-1 text-[11px] font-black text-blood-300 ring-1 ring-blood-500/35 hover:bg-blood-500/30 active:scale-95 disabled:opacity-45"
          >
            {bulkBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
            {actionLabel} all ({unsent.length})
          </button>
        )}
      </div>

      {eligible.length > 5 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter friends…"
            className="w-full rounded-xl bg-ink-900 py-2 pl-8 pr-3 text-xs ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
          />
        </div>
      )}

      <ul className="max-h-48 space-y-1.5 overflow-y-auto overscroll-contain pr-0.5">
        {filtered.map((f) => {
          const isSent = Boolean(sentMap[f.uid]);
          const isBusy = busyUid === f.uid;
          return (
            <li key={f.uid} className="flex items-center gap-2.5 rounded-xl bg-ink-900/80 px-2.5 py-2 ring-1 ring-white/5">
              <Avatar profile={f} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-black text-white">{f.username}</p>
                <p className="text-[10px] font-bold text-amber-300 tabular-nums">{berries(f.berries)}</p>
              </div>
              <button
                type="button"
                disabled={isSent || isBusy || bulkBusy}
                onClick={() => sendOne(f)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-black ring-1 transition active:scale-95 ${
                  isSent
                    ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/35'
                    : 'bg-ink-800 text-white ring-white/15 hover:bg-blood-600 hover:ring-blood-500'
                }`}
              >
                {isBusy ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : isSent ? (
                  <Check className="h-3 w-3" />
                ) : (
                  <Send className="h-3 w-3" />
                )}
                {isSent ? sentLabel : actionLabel}
              </button>
            </li>
          );
        })}
        {!filtered.length && <li className="py-3 text-center text-xs text-zinc-500">No friends match that search.</li>}
      </ul>

      {error && <p className="text-[11px] font-semibold text-blood-300">{error}</p>}
    </div>
  );
}
