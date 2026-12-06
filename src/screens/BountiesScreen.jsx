import { useEffect, useMemo, useState } from 'react';
import { onSnapshot, query, where } from 'firebase/firestore';
import { CheckCircle2, Clock, Crown, Hourglass, Skull, Snowflake, Swords, XCircle } from 'lucide-react';
import { useAuth } from '../auth/context';
import { useCardDb } from '../hooks/useCardDb';
import { useFriends } from '../hooks/useFriends';
import { useNow } from '../hooks/useNow';
import { buildCardIndex } from '../lib/inventory';
import {
  berries,
  bountiesRef,
  claimRef,
  formatBanRemaining,
  freezeUntilMs,
  isBountyFrozen,
  LOSS_PERCENT,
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

function ClaimSheet({ bounty, leader, onClose }) {
  const { user, profile } = useAuth();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Sheet label="Claim bounty" onClose={onClose}>
      <div className="space-y-4 pt-2">
        <div className="text-center">
          <h2 className="text-2xl font-black tracking-tight">Claim {berries(bounty.reward)}</h2>
          <p className="mt-1 text-sm text-zinc-400">You beat {leader?.name ?? bounty.leader} at a store event? Tell us where and when. It’s paid once it’s approved.</p>
        </div>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value.slice(0, 300))}
          rows={3}
          placeholder="e.g. Saturday locals at Grand Line Games, round 3"
          className="w-full rounded-2xl bg-ink-800/90 p-3 text-base ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
        />
        <ErrorNote>{error}</ErrorNote>
        <PrimaryButton
          type="button"
          loading={busy}
          disabled={!note.trim()}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              await submitClaim(bounty.id, user.uid, profile.username, note);
              onClose();
            } catch {
              setError('Couldn’t send your claim. The bounty may have closed.');
              setBusy(false);
            }
          }}
        >
          Send claim
        </PrimaryButton>
        <p className="text-center text-xs text-zinc-500">Honor system. One claim per bounty.</p>
      </div>
    </Sheet>
  );
}

function BountyCard({ bounty, leader, uid, onClaim }) {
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
  return (
    <li className={`${POSTER} flex gap-3 p-3`}>
      <div className="relative aspect-[63/88] w-20 shrink-0 self-start overflow-hidden rounded border-2 border-[#5b3a1a]">
        {leader && <CardImage card={leader} className="absolute inset-0" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-serif text-lg font-black leading-tight tracking-widest">WANTED</p>
        <p className="truncate text-sm font-black uppercase">{leader?.name ?? bounty.leader}</p>
        <p className="font-serif text-2xl font-black tabular-nums">{berries(bounty.reward)}</p>
        {bounty.note && <p className="text-xs font-semibold opacity-80">{bounty.note}</p>}
        <div className="mt-2">
          {claim === undefined ? null : !claim ? (
            <button type="button" onClick={onClaim} className="flex items-center gap-1.5 rounded-full bg-[#3b2410] px-3.5 py-1.5 text-xs font-black text-[#e9d3a5] active:scale-95">
              <Swords className="h-3.5 w-3.5" /> I beat it
            </button>
          ) : status === 'pending' ? (
            <span className="flex flex-wrap items-center gap-2 text-xs font-black">
              <Hourglass className="h-3.5 w-3.5" /> Claim pending
              <button type="button" onClick={() => withdrawClaim(bounty.id, uid).catch(() => {})} className="font-bold underline opacity-70">
                Withdraw
              </button>
            </span>
          ) : status === 'approved' ? (
            <span className="flex items-center gap-1.5 text-xs font-black text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" /> Claimed! Paid out
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-xs font-black text-red-800">
              <XCircle className="h-3.5 w-3.5" /> Claim denied
            </span>
          )}
        </div>
      </div>
    </li>
  );
}

function BountyBoard({ uid, index }) {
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
      <p className="mb-3 px-1 text-xs text-zinc-500">Beat one of these leaders at your local game store and claim the reward.</p>
      {list === null ? (
        <div className="skeleton h-28 rounded-xl" />
      ) : list.length === 0 ? (
        <p className="flex items-center justify-center gap-2 rounded-2xl bg-ink-850 py-8 text-sm text-zinc-500 ring-1 ring-white/10">
          <Clock className="h-4 w-4" /> No bounties posted right now.
        </p>
      ) : (
        <ul className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
          {list.map((b) => (
            <BountyCard key={b.id} bounty={b} leader={index.byId.get(b.leader)} uid={uid} onClaim={() => setClaiming(b)} />
          ))}
        </ul>
      )}
      {claiming && <ClaimSheet bounty={claiming} leader={index.byId.get(claiming.leader)} onClose={() => setClaiming(null)} />}
    </section>
  );
}

export default function BountiesScreen() {
  const { user, profile } = useAuth();
  const { cards } = useCardDb();
  const now = useNow(30_000);
  const index = useMemo(() => buildCardIndex(cards), [cards]);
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
            Win a 💰 Bounty game to claim your opponent’s bounty; lose and drop {LOSS_PERCENT}% (min ฿1). Repeat matches vs. the same player within 24h pay 50% → 25% → 0%.
          </p>
          <TopTen me={user.uid} profile={profile} now={now} />
        </div>
        <div className="lg:col-span-7 xl:col-span-8">
          <BountyBoard uid={user.uid} index={index} />
        </div>
      </div>
    </div>
  );
}
