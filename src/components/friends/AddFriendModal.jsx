import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, UserPlus } from 'lucide-react';
import Sheet from '../Sheet';
import Avatar from '../auth/Avatar';
import { ErrorNote, PrimaryButton } from '../auth/fields';
import { useAuth } from '../../auth/context';
import { useFriends } from '../../hooks/useFriends';
import { berries } from '../../lib/bounty';
import { lookupFriendCode, sendFriendRequest } from '../../lib/friends';

// Shown when a signed-in user opens a ?f=CODE link or scans a friend's QR code.
export default function AddFriendModal({ code, onClose }) {
  const { user } = useAuth();
  const { byUid } = useFriends();
  const [target, setTarget] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [doneMsg, setDoneMsg] = useState('');

  useEffect(() => {
    let active = true;
    lookupFriendCode(code)
      .then((res) => {
        if (!active) return;
        if (res.uid === user.uid) setError('That’s your own friend code!');
        else setTarget(res);
      })
      .catch((err) => active && setError(err?.message || 'Couldn’t find that friend code.'))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [code, user.uid]);

  const rel = target ? byUid.get(target.uid) : null;

  const submit = async () => {
    if (!target) return;
    setBusy(true);
    setError('');
    try {
      const outcome = await sendFriendRequest({ myUid: user.uid, targetUid: target.uid });
      if (outcome === 'already_friends') setDoneMsg(`You and ${target.username} are already friends!`);
      else if (outcome === 'already_sent') setDoneMsg(`Friend request already sent to ${target.username}.`);
      else if (outcome === 'accepted') setDoneMsg(`You and ${target.username} are now friends!`);
      else setDoneMsg(`Friend request sent to ${target.username}!`);
    } catch (err) {
      setError(err?.message || 'Couldn’t send friend request.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet label="Add friend" onClose={onClose}>
      <div className="space-y-5 pt-2 text-center">
        <div>
          <h2 className="text-2xl font-black tracking-tight">Add friend</h2>
          <p className="mt-1 font-mono text-xs font-bold tracking-[0.2em] text-zinc-500">{code}</p>
        </div>

        {loading && (
          <div className="py-8">
            <Loader2 className="mx-auto h-7 w-7 animate-spin text-blood-400" />
          </div>
        )}

        {target && !loading && (
          <div className="space-y-3 rounded-3xl bg-ink-850 p-5 ring-1 ring-white/10">
            <div className="flex justify-center">
              <Avatar profile={target} size="lg" />
            </div>
            <div>
              <p className="text-xl font-black text-white">{target.username}</p>
              <p className="mt-0.5 text-sm font-black text-amber-300 tabular-nums">Bounty: {berries(target.berries)}</p>
            </div>
          </div>
        )}

        <ErrorNote>{error}</ErrorNote>

        {doneMsg ? (
          <div className="space-y-3">
            <p className="flex items-center justify-center gap-2 text-sm font-bold text-emerald-400">
              <CheckCircle2 className="h-4 w-4 shrink-0" /> {doneMsg}
            </p>
            <PrimaryButton type="button" onClick={onClose}>
              Done
            </PrimaryButton>
          </div>
        ) : target && !loading ? (
          rel?.status === 'accepted' ? (
            <div className="space-y-3">
              <p className="text-sm font-bold text-emerald-400">You and {target.username} are already friends!</p>
              <PrimaryButton type="button" onClick={onClose}>
                Close
              </PrimaryButton>
            </div>
          ) : rel?.status === 'pending' && rel.requester === user.uid ? (
            <div className="space-y-3">
              <p className="text-sm font-bold text-zinc-400">Friend request pending.</p>
              <PrimaryButton type="button" onClick={onClose}>
                Close
              </PrimaryButton>
            </div>
          ) : (
            <PrimaryButton type="button" loading={busy} onClick={submit}>
              <UserPlus className="h-4 w-4" />
              {rel?.status === 'pending' ? `Accept ${target.username}’s request` : `Send friend request`}
            </PrimaryButton>
          )
        ) : !loading ? (
          <PrimaryButton type="button" onClick={onClose}>
            Close
          </PrimaryButton>
        ) : null}
      </div>
    </Sheet>
  );
}
