import { useEffect, useMemo, useRef, useState } from 'react';
import { onSnapshot, query, where } from 'firebase/firestore';
import { Camera, CheckCircle2, Clock, Crown, Hourglass, Lock, Search, Skull, Snowflake, Swords, X, XCircle } from 'lucide-react';
import { useAuth } from '../auth/context';
import { useCardDb } from '../hooks/useCardDb';
import { useFriends } from '../hooks/useFriends';
import { useNow } from '../hooks/useNow';
import { compressProofImage } from '../lib/avatar';
import { buildCardIndex } from '../lib/inventory';
import {
  berries,
  bountiesRef,
  claimRef,
  deniedCooldownUntilMs,
  formatBanRemaining,
  freezeUntilMs,
  isBountyFrozen,
  submitClaim,
  topBountiesQuery,
  withdrawClaim
} from '../lib/bounty';
import Avatar from '../components/auth/Avatar';
import CardImage from '../components/CardImage';
import LiveEventBanner from '../components/LiveEventBanner';
import Sheet from '../components/Sheet';
import { ErrorNote, PrimaryButton } from '../components/auth/fields';

const POSTER = 'rounded-xl border-4 border-[#5b3a1a] bg-[#e9d3a5] text-[#3b2410] shadow-xl shadow-black/50';

function WantedPoster({ profile, rank }) {
  return (
    <div className={`${POSTER} relative mx-auto max-w-xs -rotate-1 px-5 py-4 text-center`}>
      <p className="font-serif text-5xl font-black tracking-[0.25em] lg:text-[2.5rem] lg:tracking-[0.18em] lg:pl-[0.18em]">WANTED</p>
      <div className="mx-auto mt-2 grid aspect-square w-28 place-items-center overflow-hidden rounded border-2 border-[#5b3a1a] bg-[#d9bf8c]">
        {profile?.photoURL ? (
          <img src={profile.photoURL} alt="" className="h-full w-full object-cover sepia-[.4]" referrerPolicy="no-referrer" />
        ) : (
          <span className="font-serif text-6xl font-black">{profile?.username?.[0]?.toUpperCase()}</span>
        )}
      </div>
      <p className="mt-1 text-[10px] font-black uppercase tracking-[0.4em] lg:pl-[0.4em]">Dead or alive</p>
      <p className="mt-1 truncate font-serif text-2xl font-black uppercase">{profile?.username}</p>
      <p className="mt-1 font-serif text-4xl font-black tabular-nums">{berries(profile?.berries)}</p>
      {rank && <p className="absolute right-2 top-2 rotate-6 rounded bg-blood-600 px-2 py-0.5 text-[10px] font-black text-white">#{rank}</p>}
    </div>
  );
}

function TopTen({ me, profile, now }) {
  const { friends } = useFriends();
  const [scope, setScope] = useState('global'); // 'global' | 'friends'
  const [list, setList] = useState(null);
  useEffect(
    () =>
      onSnapshot(
        topBountiesQuery(),
        (snap) =>
          setList(
            snap.docs.map((d) => {
              const data = d.data();
              return {
                uid: d.id,
                name: data.username,
                username: data.username,
                photoURL: data.photoURL ?? null,
                berries: data.berries ?? 0,
                bountyFreeze: data.bountyFreeze ?? null
              };
            })
          ),
        () => setList([])
      ),
    []
  );

  const friendBoard = useMemo(() => {
    const entries = friends.map((f) => ({
      uid: f.uid,
      name: f.username,
      username: f.username,
      photoURL: f.photoURL ?? null,
      berries: f.berries ?? 0,
      bountyFreeze: f.bountyFreeze ?? null
    }));
    if (profile) {
      entries.push({
        uid: me,
        name: profile.username,
        username: profile.username,
        photoURL: profile.photoURL ?? null,
        berries: profile.berries ?? 0,
        bountyFreeze: profile.bountyFreeze ?? null
      });
    }
    return entries.sort((a, b) => b.berries - a.berries || (a.name || '').localeCompare(b.name || ''));
  }, [friends, me, profile]);

  const shown = scope === 'friends' ? friendBoard : list;

  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
          <Crown className="h-3.5 w-3.5 text-amber-300" /> {scope === 'friends' ? 'Friends wanted' : 'Most wanted'}
        </h3>
        <div className="flex rounded-full bg-ink-850 p-0.5 ring-1 ring-white/10">
          {[
            ['global', 'Global'],
            ['friends', `Friends${friends.length ? ` (${friends.length})` : ''}`]
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setScope(id)}
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-black transition ${
                scope === id ? 'bg-white text-ink-900' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <ol className="overflow-hidden rounded-2xl bg-ink-850 ring-1 ring-white/10">
        {shown === null &&
          [0, 1, 2].map((i) => <li key={i} className="skeleton m-2 h-10 rounded-xl" />)}
        {scope === 'friends' && friends.length === 0 ? (
          <li className="px-4 py-6 text-center text-xs text-zinc-500">
            No friends yet — add friends from your Account menu to compare bounties here!
          </li>
        ) : (
          shown?.map((p, i) => (
            <li key={p.uid} className={`flex items-center gap-2.5 px-4 py-2.5 ${i ? 'border-t border-white/5' : ''} ${p.uid === me ? 'bg-blood-500/10' : ''}`}>
              <span className={`w-6 text-center text-lg font-black italic tabular-nums ${i === 0 ? 'text-amber-300' : i < 3 ? 'text-zinc-300' : 'text-zinc-500'}`}>{i + 1}</span>
              <Avatar profile={p} size="sm" />
              <span className="flex min-w-0 flex-1 items-center gap-1.5 font-black">
                <span className="truncate">{p.name}</span>
                {p.uid === me && <span className="text-[10px] font-bold uppercase text-blood-400">You</span>}
                {isBountyFrozen(p, now) && (
                  <span title="Bounty gain frozen" className="inline-flex items-center rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                    <Snowflake className="h-3 w-3" />
                  </span>
                )}
              </span>
              <span className="font-black tabular-nums text-amber-300">{berries(p.berries)}</span>
            </li>
          ))
        )}
      </ol>
    </section>
  );
}

function ClaimSheet({ bounty, leader, leaders, onClose }) {
  const { user, profile } = useAuth();
  const [note, setNote] = useState('');
  const [myLeader, setMyLeader] = useState(null);
  const [leaderSearch, setLeaderSearch] = useState('');
  const [opponentName, setOpponentName] = useState('');
  const [proofImage, setProofImage] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);

  const leaderMatches = useMemo(() => {
    const q = leaderSearch.trim().toLowerCase();
    if (!q) return [];
    return leaders
      .filter((c) => c.name.toLowerCase().includes(q) || c.baseId.toLowerCase().includes(q) || c.id.toLowerCase().includes(q))
      .slice(0, 12);
  }, [leaders, leaderSearch]);

  const onPickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    setError('');
    try {
      const dataUrl = await compressProofImage(file);
      setProofImage(dataUrl);
    } catch (err) {
      setError(err?.message || 'Could not process that photo.');
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <Sheet label="Claim bounty" onClose={onClose}>
      <div className="space-y-4 pt-2">
        <div className="text-center">
          <h2 className="text-2xl font-black tracking-tight">Claim {berries(bounty.reward)}</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Beat {leader?.name ?? bounty.leader} at your store? Pick the leader you played and tell us where and when.
          </p>
        </div>

        {/* Leader Picker */}
        <div className="space-y-2">
          <label className="block text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">
            Your Leader
          </label>
          {myLeader ? (
            <div className="flex items-center gap-3 rounded-2xl bg-ink-800/90 p-2.5 ring-1 ring-blood-500/40">
              <div className="relative aspect-[63/88] w-10 shrink-0 overflow-hidden rounded-lg">
                <CardImage card={myLeader} className="absolute inset-0" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-black text-white">{myLeader.name}</p>
                <p className="text-[11px] font-bold text-blood-400">{myLeader.baseId}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMyLeader(null);
                  setLeaderSearch('');
                }}
                aria-label="Change selected leader"
                className="rounded-xl bg-ink-900 p-2 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={leaderSearch}
                  onChange={(e) => setLeaderSearch(e.target.value)}
                  placeholder="Search your leader (e.g. Luffy, OP05-060)…"
                  className="w-full rounded-2xl bg-ink-800/90 py-2.5 pl-10 pr-3.5 text-sm ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
                />
              </div>
              {leaderMatches.length > 0 && (
                <ul className="max-h-44 space-y-1 overflow-y-auto rounded-2xl bg-ink-900/90 p-1.5 ring-1 ring-white/10">
                  {leaderMatches.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setMyLeader(c);
                          setLeaderSearch('');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left transition hover:bg-white/5"
                      >
                        <div className="relative aspect-[63/88] w-8 shrink-0 overflow-hidden rounded">
                          <CardImage card={c} className="absolute inset-0" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-black text-white">{c.name}</p>
                          <p className="text-[10px] font-bold text-zinc-400">{c.baseId}</p>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Opponent Name (optional) */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">
            Opponent <span className="font-semibold normal-case text-zinc-500">(optional)</span>
          </label>
          <input
            type="text"
            value={opponentName}
            onChange={(e) => setOpponentName(e.target.value.slice(0, 40))}
            placeholder="Who ran the bountied leader?"
            className="w-full rounded-2xl bg-ink-800/90 px-3.5 py-2.5 text-sm ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
          />
        </div>

        {/* Where & When Note */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">
            Details
          </label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 300))}
            rows={2}
            placeholder="e.g. Saturday locals at Grand Line Games, round 3"
            className="w-full rounded-2xl bg-ink-800/90 p-3 text-sm ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
          />
        </div>

        {/* Optional Photo Proof */}
        <div className="space-y-2">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickPhoto} />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">
              Photo Proof <span className="font-semibold normal-case text-zinc-500">(optional)</span>
            </span>
            {proofImage && (
              <button
                type="button"
                onClick={() => setProofImage(null)}
                className="text-xs font-bold text-blood-300 hover:text-blood-200"
              >
                Remove photo
              </button>
            )}
          </div>
          {proofImage ? (
            <div className="relative overflow-hidden rounded-2xl bg-ink-900 ring-1 ring-white/10">
              <img src={proofImage} alt="Claim proof" className="max-h-48 w-full object-contain" />
            </div>
          ) : (
            <button
              type="button"
              disabled={photoBusy}
              onClick={() => fileRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-ink-800/80 py-3 text-xs font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-800 active:scale-[0.98] disabled:opacity-50"
            >
              <Camera className="h-4 w-4 text-blood-400" />
              {photoBusy ? 'Compressing photo…' : 'Attach a picture (table / bracket photo)'}
            </button>
          )}
        </div>

        <ErrorNote>{error}</ErrorNote>
        <PrimaryButton
          type="button"
          loading={busy}
          disabled={!note.trim() || !myLeader || photoBusy}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              await submitClaim(bounty.id, user.uid, profile.username, note, {
                claimerLeader: myLeader.baseId,
                opponentName,
                proofImage
              });
              onClose();
            } catch {
              setError('Couldn’t send your claim. The bounty may have been locked or closed.');
              setBusy(false);
            }
          }}
        >
          Send claim
        </PrimaryButton>
        <p className="text-center text-xs text-zinc-500">
          Tip: Win against this leader in an LGS Match to auto-submit &amp; lock the bounty instantly!
        </p>
      </div>
    </Sheet>
  );
}

function BountyCard({ bounty, leader, uid, now, onClaim }) {
  const [claim, setClaim] = useState(undefined);
  useEffect(
    () =>
      onSnapshot(
        claimRef(bounty.id, uid),
        (snap) => setClaim(snap.exists() ? snap.data() : null),
        () => setClaim(null)
      ),
    [bounty.id, uid]
  );
  const status = claim?.status;
  const deniedUntil = status === 'denied' ? deniedCooldownUntilMs(claim) : 0;
  const deniedActive = status === 'denied' && deniedUntil > now;
  const lockedByOther = Boolean(bounty.lockedBy && bounty.lockedBy !== uid);
  const lockedByMe = Boolean(bounty.lockedBy && bounty.lockedBy === uid);
  const canClaimNow = !claim || (status === 'denied' && !deniedActive);
  return (
    <li className={`${POSTER} flex gap-3 p-3`}>
      <div className="relative aspect-[63/88] w-20 shrink-0 self-start overflow-hidden rounded border-2 border-[#5b3a1a] bg-[#5b3a1a]">
        {leader && <CardImage card={leader} className="absolute inset-0 h-full w-full" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-serif text-lg font-black leading-tight tracking-widest">WANTED</p>
        <p className="truncate text-sm font-black uppercase">{leader?.name ?? bounty.leader}</p>
        <p className="font-serif text-2xl font-black tabular-nums">{berries(bounty.reward)}</p>
        {bounty.note && <p className="text-xs font-semibold opacity-80">{bounty.note}</p>}
        <div className="mt-2">
          {lockedByOther ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#3b2410]/15 px-2.5 py-1 text-[11px] font-black text-[#3b2410]">
              <Lock className="h-3 w-3 shrink-0" />
              Locked by {bounty.lockedByName || 'a player'} · Pending admin
            </span>
          ) : claim === undefined ? null : canClaimNow ? (
            <button type="button" onClick={onClaim} className="flex items-center gap-1.5 rounded-full bg-[#3b2410] px-3.5 py-1.5 text-xs font-black text-[#e9d3a5] active:scale-95">
              <Swords className="h-3.5 w-3.5" /> I beat it
            </button>
          ) : status === 'pending' ? (
            <span className="flex flex-wrap items-center gap-2 text-xs font-black">
              {lockedByMe ? (
                <>
                  <Lock className="h-3.5 w-3.5" /> Locked in! Pending admin payout
                </>
              ) : (
                <>
                  <Hourglass className="h-3.5 w-3.5" /> Claim pending
                  <button type="button" onClick={() => withdrawClaim(bounty.id, uid).catch(() => {})} className="font-bold underline opacity-70">
                    Withdraw
                  </button>
                </>
              )}
            </span>
          ) : status === 'approved' ? (
            <span className="flex items-center gap-1.5 text-xs font-black text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" /> Claimed! Paid out
            </span>
          ) : (
            <span className="flex flex-wrap items-center gap-1.5 text-xs font-black text-red-800">
              <XCircle className="h-3.5 w-3.5 shrink-0" /> Claim denied
              <span className="font-bold opacity-80">· Retry in {formatBanRemaining(deniedUntil, now)}</span>
            </span>
          )}
        </div>
      </div>
    </li>
  );
}

function BountyBoard({ uid, index, leaders, now }) {
  const [list, setList] = useState(null);
  const [claiming, setClaiming] = useState(null);
  useEffect(
    () =>
      onSnapshot(
        query(bountiesRef(), where('active', '==', true)),
        (snap) => setList(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.reward - a.reward)),
        () => setList([])
      ),
    []
  );
  return (
    <section>
      <h3 className="mb-2 flex items-center gap-1.5 px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
        <Skull className="h-3.5 w-3.5 text-blood-400" /> Bounty Board
      </h3>
      <p className="mb-3 px-1 text-xs text-zinc-500">
        Beat one of these leaders in an LGS Match to auto-claim &amp; lock it, or submit a manual claim below.
      </p>
      {list === null ? (
        <div className="skeleton h-28 rounded-xl" />
      ) : list.length === 0 ? (
        <p className="flex items-center justify-center gap-2 rounded-2xl bg-ink-850 py-8 text-sm text-zinc-500 ring-1 ring-white/10">
          <Clock className="h-4 w-4" /> No bounties posted right now.
        </p>
      ) : (
        <ul className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
          {list.map((b) => (
            <BountyCard key={b.id} bounty={b} leader={index.byId.get(b.leader)} uid={uid} now={now} onClaim={() => setClaiming(b)} />
          ))}
        </ul>
      )}
      {claiming && (
        <ClaimSheet
          bounty={claiming}
          leader={index.byId.get(claiming.leader)}
          leaders={leaders}
          onClose={() => setClaiming(null)}
        />
      )}
    </section>
  );
}

export default function BountiesScreen() {
  const { user, profile } = useAuth();
  const { cards } = useCardDb();
  const now = useNow(30_000);
  const index = useMemo(() => buildCardIndex(cards), [cards]);
  const leaders = useMemo(
    () => cards.filter((c) => c.category === 'Leader' && !c.isAlt),
    [cards]
  );
  const frozen = isBountyFrozen(profile, now);
  const freezeEnd = freezeUntilMs(profile?.bountyFreeze);
  return (
    <div className="space-y-6 pt-2 animate-fade-in">
      <LiveEventBanner index={index} />
      <div className="space-y-6 lg:grid lg:grid-cols-12 lg:items-start lg:gap-8 lg:space-y-0">
        <div className="space-y-6 lg:col-span-5 xl:col-span-4 lg:sticky lg:top-24">
          <WantedPoster profile={profile} />
          {frozen && (
            <div className="mx-auto max-w-xs rounded-2xl bg-sky-500/15 p-3.5 text-center text-xs text-sky-200 ring-1 ring-sky-400/35">
              <p className="flex items-center justify-center gap-1.5 font-black uppercase tracking-wider text-sky-300">
                <Snowflake className="h-3.5 w-3.5" /> Bounty gain frozen
                {freezeEnd > 0 && <span>· {formatBanRemaining(freezeEnd, now)}</span>}
              </p>
              {profile?.bountyFreeze?.reason && <p className="mt-1 text-zinc-300">{profile.bountyFreeze.reason}</p>}
              <p className="mt-1 text-[11px] text-zinc-400">Opponents who lose to you won’t lose any berries.</p>
            </div>
          )}
          <p className="mx-auto max-w-xs text-center text-xs text-zinc-500">
            Win a 💰 Bounty game to claim your opponent’s bounty; lose and drop a percentage of yours.
          </p>
          <TopTen me={user.uid} profile={profile} now={now} />
        </div>
        <div className="lg:col-span-7 xl:col-span-8">
          <BountyBoard uid={user.uid} index={index} leaders={leaders} now={now} />
        </div>
      </div>
    </div>
  );
}
