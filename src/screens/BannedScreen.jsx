import { Ban, Clock, LogOut } from 'lucide-react';
import { useAuth } from '../auth/context';
import { useNow } from '../hooks/useNow';
import { banUntilMs, formatBanRemaining } from '../lib/bounty';

// Shown when a signed-in account has an active temporary or permanent ban.
export default function BannedScreen() {
  const { profile, signOut } = useAuth();
  const now = useNow(15_000);
  const ban = profile?.ban;
  const isTemp = ban?.type === 'temp';
  const untilMs = banUntilMs(ban);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-ink-900 px-5 py-10 text-zinc-100">
      <div className="w-full max-w-md space-y-5 rounded-3xl bg-ink-850 p-6 text-center ring-1 ring-blood-500/30 shadow-2xl shadow-black/70 animate-fade-in">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-blood-500/15 text-blood-400 ring-1 ring-blood-500/30">
          {isTemp ? <Clock className="h-8 w-8" /> : <Ban className="h-8 w-8" />}
        </div>

        <div>
          <span className="inline-block rounded-full bg-blood-500/15 px-3 py-0.5 text-[11px] font-black uppercase tracking-widest text-blood-300 ring-1 ring-blood-500/30">
            {isTemp ? 'Temporary Suspension' : 'Permanent Ban'}
          </span>
          <h1 className="mt-3 text-2xl font-black tracking-tight">
            {isTemp ? 'Your account is suspended' : 'Your account has been banned'}
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Signed in as <span className="font-bold text-zinc-200">{profile?.username}</span>
          </p>
        </div>

        {ban?.reason && (
          <div className="rounded-2xl bg-ink-900/90 p-4 text-left ring-1 ring-white/5">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">Reason</p>
            <p className="mt-1 text-sm text-zinc-200">{ban.reason}</p>
          </div>
        )}

        {isTemp && untilMs > 0 && (
          <div className="rounded-2xl bg-amber-400/10 p-4 ring-1 ring-amber-400/25">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-300">Time remaining</p>
            <p className="mt-1 text-2xl font-black text-amber-200 tabular-nums">{formatBanRemaining(untilMs, now)}</p>
            <p className="mt-1 text-xs text-zinc-400">
              Lifts {new Date(untilMs).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={() => signOut()}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-ink-800 py-3.5 text-sm font-bold text-zinc-100 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.98]"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </div>
  );
}
