import { useState } from 'react';
import { LogOut } from 'lucide-react';
import Sheet from '../Sheet';
import Avatar from './Avatar';
import { useAuth } from '../../auth/context';

export default function AccountSheet({ onClose }) {
  const { user, profile, signOut } = useAuth();
  const [busy, setBusy] = useState(false);

  return (
    <Sheet label="Account" onClose={onClose}>
      <div className="space-y-5 pt-2 text-center">
        <Avatar profile={profile} size="lg" />
        <div>
          <h2 className="text-2xl font-black tracking-tight">{profile?.username}</h2>
          <p className="mt-0.5 text-sm text-zinc-400">{user?.email}</p>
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

        <button
          onClick={async () => {
            setBusy(true);
            await signOut();
          }}
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-ink-800 py-3.5 text-[15px] font-bold text-blood-300 ring-1 ring-white/10 transition active:scale-[0.98] disabled:opacity-60"
        >
          <LogOut className="h-4 w-4" />
          Log out
        </button>
      </div>
    </Sheet>
  );
}
