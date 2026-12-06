import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  Check,
  ChevronLeft,
  Copy,
  Crown,
  Loader2,
  QrCode as QrIcon,
  Search,
  Share2,
  Snowflake,
  UserMinus,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import { useAuth } from '../../auth/context';
import { useFriends } from '../../hooks/useFriends';
import { useNow } from '../../hooks/useNow';
import { berries, isBountyFrozen } from '../../lib/bounty';
import {
  acceptFriendRequest,
  ensureFriendCode,
  friendLink,
  lookupFriendCode,
  removeFriendship,
  sendFriendInvite,
  sendFriendRequest
} from '../../lib/friends';
import { CODE_LENGTH, codeFromScan, isValidCode, normalizeCode } from '../../lib/share';
import Avatar from '../auth/Avatar';
import QrCode from '../QrCode';
import QrScanner from '../QrScanner';
import { ErrorNote, PrimaryButton } from '../auth/fields';

const POSTER = 'rounded-xl border-4 border-[#5b3a1a] bg-[#e9d3a5] text-[#3b2410] shadow-2xl shadow-black/70';

function FriendPosterModal({ friend, onClose }) {
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 px-6 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-label={`${friend.username}'s bounty`}
    >
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-xs space-y-4">
        <div className={`${POSTER} relative -rotate-1 px-5 py-4 text-center animate-pop-in`}>
          <p className="font-serif text-4xl font-black tracking-[0.22em]">WANTED</p>
          <div className="mx-auto mt-2 grid aspect-square w-28 place-items-center overflow-hidden rounded border-2 border-[#5b3a1a] bg-[#d9bf8c]">
            {friend.photoURL ? (
              <img src={friend.photoURL} alt="" className="h-full w-full object-cover sepia-[.4]" referrerPolicy="no-referrer" />
            ) : (
              <span className="font-serif text-6xl font-black">{friend.username?.[0]?.toUpperCase()}</span>
            )}
          </div>
          <p className="mt-1 text-[10px] font-black uppercase tracking-[0.38em]">Dead or alive</p>
          <p className="mt-1 truncate font-serif text-2xl font-black uppercase">{friend.username}</p>
          <p className="mt-1 font-serif text-4xl font-black tabular-nums">{berries(friend.berries)}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-2xl bg-ink-800 py-3 text-sm font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700"
        >
          Close
        </button>
      </div>
    </div>
  );
}

export default function FriendsView({ onBack }) {
  const { user, profile } = useAuth();
  const { friends, incoming, outgoing, byUid, loaded } = useFriends();
  const now = useNow(30_000);

  const requestedCode = useRef(false);
  const [fallbackCode, setFallbackCode] = useState(null);
  const [copied, setCopied] = useState(null); // 'code' | 'link' | null
  const [showQr, setShowQr] = useState(true);

  const [scanning, setScanning] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [found, setFound] = useState(null);
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState('');
  const [addMsg, setAddMsg] = useState('');

  const [requestedInv, setRequestedInv] = useState({});
  const [busyUid, setBusyUid] = useState(null);
  const [inspectFriend, setInspectFriend] = useState(null);

  const myCode = profile?.friendCode || fallbackCode || '';
  const myLink = myCode ? friendLink(myCode) : '';

  useEffect(() => {
    if (!user?.uid || myCode || requestedCode.current) return;
    requestedCode.current = true;
    ensureFriendCode(user.uid, null)
      .then((c) => c && setFallbackCode(c))
      .catch(() => {
        requestedCode.current = false;
      });
  }, [user?.uid, myCode]);

  const copyText = async (text, tag) => {
    await navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(tag);
    setTimeout(() => setCopied(null), 1500);
  };

  const doLookup = useCallback(
    async (raw) => {
      const normalized = normalizeCode(raw);
      setCodeInput(normalized);
      setAddError('');
      setAddMsg('');
      setFound(null);
      if (!isValidCode(normalized)) {
        setAddError(`Enter a valid ${CODE_LENGTH}-character friend code.`);
        return;
      }
      setLookingUp(true);
      try {
        const res = await lookupFriendCode(normalized);
        if (res.uid === user.uid) {
          setAddError('That’s your own friend code!');
        } else {
          setFound(res);
        }
      } catch (err) {
        setAddError(err?.message || 'Could not find that friend code.');
      } finally {
        setLookingUp(false);
      }
    },
    [user.uid]
  );

  const onScan = useCallback(
    (text) => {
      const scanned = codeFromScan(text, 'f');
      setScanning(false);
      if (isValidCode(scanned)) {
        doLookup(scanned);
      } else {
        setAddError('That QR code isn’t a War TCG friend code. Try again or type the 6-character code.');
      }
    },
    [doLookup]
  );

  const sendReq = async () => {
    if (!found) return;
    setAddBusy(true);
    setAddError('');
    setAddMsg('');
    try {
      const outcome = await sendFriendRequest({ myUid: user.uid, targetUid: found.uid });
      if (outcome === 'already_friends') setAddMsg(`You and ${found.username} are already friends!`);
      else if (outcome === 'already_sent') setAddMsg(`You already sent a friend request to ${found.username}.`);
      else if (outcome === 'accepted') setAddMsg(`You and ${found.username} are now friends!`);
      else setAddMsg(`Friend request sent to ${found.username}!`);
      setFound(null);
      setCodeInput('');
    } catch (err) {
      setAddError(err?.message || 'Couldn’t send friend request.');
    } finally {
      setAddBusy(false);
    }
  };

  const askInventory = async (friend) => {
    if (requestedInv[friend.uid] || busyUid) return;
    setBusyUid(friend.uid);
    try {
      await sendFriendInvite({
        toUid: friend.uid,
        fromUid: user.uid,
        fromName: profile.username,
        kind: 'inventory_request',
        code: '',
        title: `${profile.username} wants to browse your inventory`,
        subtitle: 'Tap to share your binder directly back with them.'
      });
      setRequestedInv((m) => ({ ...m, [friend.uid]: true }));
    } catch {
      // ignore
    } finally {
      setBusyUid(null);
    }
  };

  const foundRelation = found ? byUid.get(found.uid) : null;

  return (
    <div className="space-y-5 pt-1 text-left">
      {scanning && <QrScanner onResult={onScan} onClose={() => setScanning(false)} />}
      {inspectFriend && <FriendPosterModal friend={inspectFriend} onClose={() => setInspectFriend(null)} />}

      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1 rounded-full py-1 pr-2 text-xs font-bold text-zinc-400 hover:text-zinc-200 transition"
      >
        <ChevronLeft className="h-4 w-4" /> Back to account
      </button>

      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-black tracking-tight text-white">
            <Users className="h-6 w-6 text-amber-300" /> Friends
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Scan a friend’s QR code or enter their code to invite them to games, share binders/decks, and track bounties.
          </p>
        </div>
      </div>

      {/* Personal Friend QR & Code Card */}
      <section className="space-y-3 rounded-3xl bg-ink-850/90 p-4 ring-1 ring-white/10">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">Your friend QR & code</span>
          <button
            type="button"
            onClick={() => setShowQr((s) => !s)}
            className="text-xs font-bold text-sky-400 hover:underline"
          >
            {showQr ? 'Hide QR' : 'Show QR'}
          </button>
        </div>

        {!myCode ? (
          <div className="flex items-center justify-center gap-2 py-6 text-xs text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-blood-400" /> Generating your friend code…
          </div>
        ) : (
          <div className="space-y-3 text-center">
            {showQr && <QrCode value={myLink} label={`Friend QR code for ${profile?.username}`} className="w-40" />}
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-500">Friend code</p>
              <p className="mt-0.5 font-mono text-3xl font-black tracking-[0.28em] text-white">{myCode}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => copyText(myCode, 'code')}
                className="flex items-center justify-center gap-1.5 rounded-2xl bg-ink-800 py-2.5 text-xs font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700 active:scale-[0.98]"
              >
                {copied === 'code' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copied === 'code' ? 'Code copied' : 'Copy code'}
              </button>
              {navigator.share ? (
                <button
                  type="button"
                  onClick={() =>
                    navigator
                      .share({
                        title: `Add ${profile?.username} on War TCG`,
                        text: `Add me as a friend on War TCG! Code: ${myCode}`,
                        url: myLink
                      })
                      .catch(() => {})
                  }
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-2.5 text-xs font-black text-white ring-1 ring-white/15 shadow-lg shadow-blood-600/30 active:scale-[0.98]"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share link
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => copyText(myLink, 'link')}
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-ink-800 py-2.5 text-xs font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700 active:scale-[0.98]"
                >
                  {copied === 'link' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
                  {copied === 'link' ? 'Link copied' : 'Copy link'}
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Add a Friend via QR Scan or Code */}
      <section className="space-y-3 rounded-3xl bg-ink-850/90 p-4 ring-1 ring-white/10">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">Add a friend</p>

        <button
          type="button"
          onClick={() => {
            setAddError('');
            setAddMsg('');
            setScanning(true);
          }}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-3.5 text-sm font-black text-white shadow-lg shadow-blood-600/35 ring-1 ring-white/15 transition hover:brightness-110 active:scale-[0.98]"
        >
          <QrIcon className="h-4 w-4" /> Scan friend QR code
        </button>

        <div className="flex items-center gap-3 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">
          <span className="h-px flex-1 bg-white/10" /> or enter friend code <span className="h-px flex-1 bg-white/10" />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            doLookup(codeInput);
          }}
          className="flex gap-2"
        >
          <input
            value={codeInput}
            onChange={(e) => {
              setCodeInput(normalizeCode(e.target.value));
              setFound(null);
              setAddError('');
            }}
            placeholder="ABC234"
            aria-label="Friend code"
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="min-w-0 flex-1 rounded-2xl bg-ink-900 px-3.5 py-2.5 text-center font-mono text-lg font-black uppercase tracking-[0.25em] ring-1 ring-white/10 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
          />
          <button
            type="submit"
            disabled={!isValidCode(codeInput) || lookingUp}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-white px-4 py-2.5 text-xs font-black text-ink-950 transition hover:brightness-95 active:scale-[0.98] disabled:opacity-40"
          >
            {lookingUp ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Find
          </button>
        </form>

        {found && (
          <div className="space-y-3 rounded-2xl bg-ink-900/90 p-3.5 ring-1 ring-amber-400/35 animate-fade-in">
            <div className="flex items-center gap-3">
              <Avatar profile={found} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-black text-white">{found.username}</p>
                <p className="text-xs font-bold text-amber-300 tabular-nums">Bounty: {berries(found.berries)}</p>
              </div>
              <button type="button" onClick={() => setFound(null)} className="rounded-full p-1 text-zinc-500 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            {foundRelation?.status === 'accepted' ? (
              <p className="text-center text-xs font-bold text-emerald-400">You’re already friends!</p>
            ) : foundRelation?.status === 'pending' && foundRelation.requester === user.uid ? (
              <p className="text-center text-xs font-bold text-zinc-400">Friend request already pending.</p>
            ) : (
              <PrimaryButton type="button" loading={addBusy} onClick={sendReq}>
                <UserPlus className="h-4 w-4" />
                {foundRelation?.status === 'pending' ? `Accept ${found.username}’s request` : `Send friend request`}
              </PrimaryButton>
            )}
          </div>
        )}

        <ErrorNote>{addError}</ErrorNote>
        {addMsg && <p className="text-xs font-bold text-emerald-400">{addMsg}</p>}
      </section>

      {/* Incoming Friend Requests */}
      {incoming.length > 0 && (
        <section className="space-y-2">
          <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-amber-300">
            Friend requests ({incoming.length})
          </h3>
          <ul className="space-y-2">
            {incoming.map((r) => (
              <li key={r.pairId} className="flex items-center gap-3 rounded-2xl bg-amber-400/10 p-3 ring-1 ring-amber-400/35">
                <Avatar profile={r} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-black text-white">{r.username}</p>
                  <p className="text-xs font-bold text-amber-300 tabular-nums">{berries(r.berries)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => acceptFriendRequest(user.uid, r.uid).catch(() => {})}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-black text-white active:scale-95"
                  >
                    <Check className="h-3.5 w-3.5" /> Accept
                  </button>
                  <button
                    type="button"
                    aria-label="Decline request"
                    onClick={() => removeFriendship(user.uid, r.uid).catch(() => {})}
                    className="rounded-xl bg-ink-800 p-1.5 text-zinc-400 ring-1 ring-white/10 hover:text-blood-300"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Friends List with Live Bounties */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">
            <Crown className="h-3.5 w-3.5 text-amber-300" /> Your friends ({friends.length})
          </h3>
          {friends.length > 0 && <span className="text-[10px] font-semibold text-zinc-500">Tap a friend for Wanted poster</span>}
        </div>

        {!loaded ? (
          <div className="space-y-2">
            <div className="skeleton h-16 rounded-2xl" />
            <div className="skeleton h-16 rounded-2xl" />
          </div>
        ) : !friends.length ? (
          <div className="rounded-2xl bg-ink-850/80 py-8 px-4 text-center text-zinc-500 ring-1 ring-white/10">
            <Users className="mx-auto h-7 w-7 opacity-60" />
            <p className="mt-2 text-xs">No friends yet. Scan someone’s QR code or share your code above!</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {friends.map((f, idx) => {
              const frozen = isBountyFrozen(f, now);
              const asked = Boolean(requestedInv[f.uid]);
              return (
                <li key={f.pairId} className="rounded-2xl bg-ink-850/90 p-3 ring-1 ring-white/10">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setInspectFriend(f)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <span className={`w-5 text-center text-xs font-black italic tabular-nums ${idx === 0 ? 'text-amber-300' : 'text-zinc-500'}`}>
                        #{idx + 1}
                      </span>
                      <Avatar profile={f} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-black text-white">{f.username}</span>
                          {frozen && (
                            <span title="Bounty frozen" className="inline-flex rounded-full bg-sky-500/15 p-0.5 text-sky-300">
                              <Snowflake className="h-3 w-3" />
                            </span>
                          )}
                        </span>
                        <span className="block text-xs font-black text-amber-300 tabular-nums">{berries(f.berries)}</span>
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={asked || busyUid === f.uid}
                        onClick={() => askInventory(f)}
                        title="Ask to see their inventory"
                        className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold ring-1 transition active:scale-95 ${
                          asked
                            ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/35'
                            : 'bg-ink-800 text-zinc-200 ring-white/10 hover:bg-ink-700'
                        }`}
                      >
                        {asked ? <Check className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5 text-sky-400" />}
                        {asked ? 'Asked' : 'Ask binder'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${f.username}`}
                        onClick={() => confirm(`Remove ${f.username} from your friends list?`) && removeFriendship(user.uid, f.uid).catch(() => {})}
                        className="rounded-xl bg-ink-800 p-1.5 text-zinc-500 ring-1 ring-white/10 hover:text-blood-300"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Outgoing Sent Requests */}
      {outgoing.length > 0 && (
        <section className="space-y-2">
          <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
            Sent requests ({outgoing.length})
          </h3>
          <ul className="space-y-1.5">
            {outgoing.map((r) => (
              <li key={r.pairId} className="flex items-center gap-2.5 rounded-2xl bg-ink-850/70 px-3 py-2.5 ring-1 ring-white/5">
                <Avatar profile={r} size="sm" />
                <span className="min-w-0 flex-1 truncate text-xs font-bold text-zinc-300">{r.username}</span>
                <button
                  type="button"
                  onClick={() => removeFriendship(user.uid, r.uid).catch(() => {})}
                  className="rounded-full bg-ink-800 px-2.5 py-1 text-[11px] font-bold text-zinc-400 ring-1 ring-white/10 hover:text-blood-300"
                >
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
