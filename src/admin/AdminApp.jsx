import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { Check, LogOut, Trash2, X } from 'lucide-react';
import { auth, db } from '../lib/firebase';
import { useCardDb } from '../hooks/useCardDb';
import { buildCardIndex } from '../lib/inventory';
import { berries, bountiesRef, decideClaim, deleteBounty, isAdminUid, postBounty, setBountyActive } from '../lib/bounty';
import CardImage from '../components/CardImage';
import { ErrorNote, PrimaryButton } from '../components/auth/fields';

const input = 'w-full rounded-2xl bg-ink-800/90 px-4 py-3 text-base ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70';

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="mx-auto mt-16 max-w-sm space-y-3 px-4 text-zinc-100"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          await signInWithEmailAndPassword(auth, email, password);
        } catch {
          setError('Wrong email or password.');
          setBusy(false);
        }
      }}
    >
      <h1 className="text-center text-2xl font-black">War TCG Admin</h1>
      <input className={input} type="email" placeholder="Admin email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input className={input} type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <ErrorNote>{error}</ErrorNote>
      <PrimaryButton type="submit" loading={busy}>
        Log in
      </PrimaryButton>
    </form>
  );
}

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
          <div className="grid grid-cols-4 gap-2">
            {matches.map((c) => (
              <button key={c.id} type="button" onClick={() => setLeader(c)} aria-label={`${c.name} ${c.id}`} className="relative aspect-[63/88] overflow-hidden rounded-lg ring-1 ring-white/10">
                <CardImage card={c} className="absolute inset-0" />
              </button>
            ))}
          </div>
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

function Claims({ bounty }) {
  const [claims, setClaims] = useState([]);
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'bounties', bounty.id, 'claims'), where('status', '==', 'pending')),
        (snap) => setClaims(snap.docs.map((d) => ({ uid: d.id, ...d.data() }))),
        () => setClaims([])
      ),
    [bounty.id]
  );
  if (!claims.length) return <p className="text-xs text-zinc-500">No pending claims.</p>;
  return (
    <ul className="space-y-2">
      {claims.map((c) => (
        <li key={c.uid} className="rounded-2xl bg-ink-800 p-3">
          <p className="font-black">{c.name}</p>
          <p className="text-sm text-zinc-300">{c.note}</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => decideClaim(bounty.id, c.uid, false, 0).catch((e) => alert(e.message))} className="flex items-center justify-center gap-1 rounded-xl bg-ink-700 py-2 text-sm font-bold">
              <X className="h-4 w-4" /> Deny
            </button>
            <button
              type="button"
              onClick={() => decideClaim(bounty.id, c.uid, true, bounty.reward).catch((e) => alert(e.message))}
              className="flex items-center justify-center gap-1 rounded-xl bg-emerald-600 py-2 text-sm font-black"
            >
              <Check className="h-4 w-4" /> Pay {berries(bounty.reward)}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Bounties({ index }) {
  const [list, setList] = useState([]);
  useEffect(
    () =>
      onSnapshot(
        query(bountiesRef(), orderBy('createdAt', 'desc')),
        (snap) => setList(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
        () => setList([])
      ),
    []
  );
  return (
    <section className="space-y-3">
      <h2 className="px-1 text-lg font-black">Bounties</h2>
      {list.map((b) => {
        const leader = index.byId.get(b.leader);
        return (
          <div key={b.id} className={`space-y-3 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10 ${b.active ? '' : 'opacity-60'}`}>
            <div className="flex items-center gap-3">
              <div className="relative aspect-[63/88] w-12 overflow-hidden rounded-lg">{leader && <CardImage card={leader} className="absolute inset-0" />}</div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-black">{leader?.name ?? b.leader}</p>
                <p className="text-sm font-bold text-amber-300">{berries(b.reward)}</p>
                {b.note && <p className="text-xs text-zinc-500">{b.note}</p>}
              </div>
              <button type="button" onClick={() => setBountyActive(b.id, !b.active)} className="rounded-xl bg-ink-800 px-3 py-2 text-xs font-bold">
                {b.active ? 'Close' : 'Reopen'}
              </button>
              <button type="button" aria-label="Delete bounty" onClick={() => confirm('Delete this bounty?') && deleteBounty(b.id)} className="p-2 text-zinc-500">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <Claims bounty={b} />
          </div>
        );
      })}
      {!list.length && <p className="px-1 text-sm text-zinc-500">No bounties yet.</p>}
    </section>
  );
}

// Separate admin page (open the app with ?admin). Uses its own login; the account must be listed in admins/{uid}.
export default function AdminApp() {
  const [user, setUser] = useState(undefined);
  const [admin, setAdmin] = useState(null);
  const { cards } = useCardDb();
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

  if (user === undefined) return null;
  if (!user) return <Login />;
  return (
    <div className="mx-auto min-h-dvh max-w-xl space-y-5 px-4 pb-16 pt-[max(1rem,env(safe-area-inset-top))] text-zinc-100">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-black">War TCG Admin</h1>
        <button type="button" onClick={() => signOut(auth)} className="flex items-center gap-1 text-sm font-bold text-zinc-400">
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </header>
      {admin === null ? (
        <p className="text-zinc-400">Checking access…</p>
      ) : !admin ? (
        <p className="rounded-2xl bg-blood-500/10 p-4 text-sm text-blood-300 ring-1 ring-blood-500/30">
          This account isn’t an admin. In the Firebase Console, add a document to the <b>admins</b> collection whose ID is: <code className="break-all select-all">{user.uid}</code>
        </p>
      ) : (
        <>
          <PostBounty leaders={leaders} />
          <Bounties index={index} />
        </>
      )}
    </div>
  );
}
