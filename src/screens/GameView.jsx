import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Timestamp, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { AlertTriangle, Cast, Check, ChevronLeft, ClipboardList, Copy, Crown, Hourglass, Layers, Lock, LogOut, Settings2, Share2, Skull, Snowflake, Swords, Trash2, Trophy, UserMinus, Users, X } from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../auth/context';
import { useCardDb } from '../hooks/useCardDb';
import { useDecks } from '../hooks/useDecks';
import { useGame } from '../hooks/useGame';
import { useMovieWheel } from '../hooks/useMovieWheel';
import { buildCardIndex, leaderDisplay } from '../lib/inventory';
import { dealLives, deriveGame, describeSettings, hostAction, modeInfo, myStage, planEvents } from '../lib/play';
import { deleteGame, dropPlayer, endGame, gameLink, hostEvents, joinGame, kickPlayer, leaveGame, reopenGame, sendAction, startGame } from '../lib/games';
import { syncLgsMatchLog } from '../lib/lgsLog';
import { baseLeaderId } from '../lib/matchStats';
import { installGameSfx } from '../lib/sfx';
import { createTvBroadcaster, isCastableMode, serializeTvPayload } from '../lib/tvCast';
import { hasSeen, markSeen } from '../play/seen';
import CardImage from '../components/CardImage';
import QrCode from '../components/QrCode';
import Sheet from '../components/Sheet';
import DeckChoiceSheet from '../components/play/DeckChoiceSheet';
import MatchSheet from '../components/play/MatchSheet';
import MatchStage from '../components/play/MatchStage';
import TvCastSheet from '../components/play/TvCastSheet';
import VsReveal from '../components/play/VsReveal';
import { BracketBoard, CasualBoard, KothBoard, LifeBoard, MatchList, MovieBoard } from '../components/play/Boards';
import { BountyOverlay, ChampionScreen, DethronedOverlay, LifeDraft, ResultSplash, TearOverlay } from '../components/play/Overlays';
import { PAIR_WINDOW_MS, autoClaimLgsBounty, berries, bountiesRef, claimPayout, formatBanRemaining, isBountyFrozen, pairKey, pairMultiplier, tsToMs } from '../lib/bounty';
import { sendFriendInvites } from '../lib/friends';
import FriendPicker from '../components/friends/FriendPicker';
import { MoviePick, MovieSpin, MovieWheelSheet } from '../components/play/Movie';
import { HostButton, MuteButton } from '../components/play/fx';
import { ErrorNote, PrimaryButton } from '../components/auth/fields';

const RECENT_MS = 3 * 60 * 1000;

function Shell({ title, subtitle, onClose, right, children }) {
  return (
    <div className="fixed inset-0 z-[45] overflow-y-auto overscroll-contain bg-ink-900 animate-fade-in" role="dialog" aria-label={title}>
      <header className="glass sticky top-0 z-20 border-b border-white/5 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-4xl lg:max-w-6xl items-center gap-2 px-3 lg:px-6 py-2.5">
          <button type="button" onClick={onClose} aria-label="Back" className="rounded-full p-1.5 text-zinc-300 hover:bg-white/5 active:scale-90 transition">
            <ChevronLeft className="h-6 w-6" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-black uppercase italic tracking-wide">{title}</h1>
            {subtitle && <p className="truncate text-[11px] font-semibold text-zinc-500">{subtitle}</p>}
          </div>
          {right}
        </div>
      </header>
      <div className="mx-auto max-w-4xl lg:max-w-6xl space-y-4 px-3 lg:px-6 pb-[max(8rem,calc(env(safe-area-inset-bottom)+7rem))] pt-4 lg:pt-6">{children}</div>
    </div>
  );
}

function Invite({ code, game, players, me, myName }) {
  const [copied, setCopied] = useState(false);
  const link = gameLink(code);
  return (
    <div className="space-y-4 rounded-3xl bg-ink-850 p-5 text-center ring-1 ring-white/10">
      <QrCode value={link} label={`QR code to join game ${code}`} className="w-40" />
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-500">Join code</p>
        <p className="mt-1 font-mono text-4xl font-black tracking-[0.25em]">{code}</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard?.writeText(link).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="flex items-center justify-center gap-1.5 rounded-2xl bg-ink-800 py-3 text-sm font-bold ring-1 ring-white/10 active:scale-[0.98]"
        >
          {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Copied' : 'Copy link'}
        </button>
        <button
          type="button"
          onClick={() => navigator.share?.({ title: 'Join my War TCG game', text: `Join my game (code ${code})`, url: link }).catch(() => {})}
          disabled={!navigator.share}
          className="flex items-center justify-center gap-1.5 rounded-2xl bg-ink-800 py-3 text-sm font-bold ring-1 ring-white/10 active:scale-[0.98] disabled:opacity-40"
        >
          <Share2 className="h-4 w-4" /> Send
        </button>
      </div>
      <FriendPicker
        heading="Invite friends"
        actionLabel="Invite"
        sentLabel="Invited"
        excludeUids={players.map((p) => p.uid)}
        onSend={(toUids) =>
          sendFriendInvites({
            toUids,
            fromUid: me,
            fromName: myName,
            kind: 'game',
            code,
            title: `${myName} invited you to play`,
            subtitle: describeSettings(game.settings)
          })
        }
      />
    </div>
  );
}

function DeckChips({ decks, index }) {
  if (!decks.length) return <span className="text-[11px] font-bold text-amber-300">No deck chosen</span>;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {decks.map((d) => {
        const leader = leaderDisplay(index, d.leader, d.art);
        return (
          <span key={d.id} className="flex items-center gap-1 rounded-full bg-black/25 py-0.5 pl-0.5 pr-2 text-[10px] font-bold text-zinc-300">
            <span className="relative aspect-square w-4 overflow-hidden rounded-full">{leader && <CardImage card={leader} className="absolute inset-0" />}</span>
            <span className="max-w-[8rem] truncate">{d.name}</span>
            {!d.valid && <AlertTriangle className="h-3 w-3 text-amber-300" />}
          </span>
        );
      })}
    </span>
  );
}

function lobbyProblems(game, players) {
  const s = game.settings;
  const pool = s.decks === 'pool' || s.mode === 'life';
  const poolSize = players.reduce((n, p) => n + p.decks.length, 0);
  const problems = [];
  const warnings = [];
  if (players.length < 2) problems.push('Need at least 2 players.');
  const missing = players.filter((p) => !p.decks.length);
  if (missing.length) problems.push(`${missing.map((p) => p.name).join(', ')} still ${missing.length === 1 ? 'needs' : 'need'} to pick a deck.`);
  if (players.length > s.maxPlayers) problems.push(`Too many players (${players.length}/${s.maxPlayers}). Remove someone first.`);
  if (s.mode === 'movie') {
    if (players.length !== 2) problems.push('Movie Night needs exactly 2 players.');
    const empty = players.filter((p) => !p.movies?.length);
    if (empty.length) problems.push(`${empty.map((p) => p.name).join(', ')} ${empty.length === 1 ? 'has' : 'have'} an empty movie wheel.`);
  }
  if (pool && poolSize < 2) problems.push('The deck pool needs at least 2 decks.');
  if (s.mode === 'life' && poolSize < players.length) problems.push(`Life Mode needs at least one leader per player (${poolSize}/${players.length}).`);
  if (s.mode === 'life' && players.length >= 2 && poolSize >= players.length && poolSize % players.length !== 0) {
    const each = Math.floor(poolSize / players.length);
    const leftOut = poolSize % players.length;
    warnings.push(`${poolSize} decks for ${players.length} players — everyone gets ${each} ${each === 1 ? 'life' : 'lives'} and ${leftOut} random ${leftOut === 1 ? 'deck' : 'decks'} will be left out.`);
  }
  if (pool && s.mode !== 'life' && poolSize >= 2 && poolSize < Math.min(players.length, s.tables * 2))
    warnings.push(`Only ${poolSize} decks in the pool. Some tables will share a leader.`);
  return { problems, warnings };
}

function Lobby({ code, game, players, me, myName, isHost, index, accountMovies, wheelLoaded, activeBounties = [], onPickDecks, onOpenWheel }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [frozenMap, setFrozenMap] = useState({});
  const [pairNotice, setPairNotice] = useState(null);
  const autoSyncedWheel = useRef(false);
  const mine = players.find((p) => p.uid === me);
  const s = game.settings;
  const pool = s.decks === 'pool' || s.mode === 'life';
  const info = modeInfo(s.mode);
  const { problems, warnings } = lobbyProblems(game, players);

  const playerUidKey = players.map((p) => p.uid).join(',');

  // For bounty lobbies, check if any player has an active bounty freeze and whether you & your opponent
  // already have repeat-match diminishing returns in the current 24h window.
  useEffect(() => {
    if (s.stakes !== 'bounty') return;
    let active = true;
    const uids = playerUidKey ? playerUidKey.split(',') : [];
    Promise.all(
      uids.map(async (u) => {
        const snap = await getDoc(doc(db, 'users', u)).catch(() => null);
        return [u, snap?.exists() ? isBountyFrozen(snap.data()) : false];
      })
    ).then((entries) => {
      if (active) setFrozenMap(Object.fromEntries(entries));
    });

    const other = players.length === 2 ? players.find((p) => p.uid !== me) : null;
    if (other) {
      getDoc(doc(db, 'bountyPairs', pairKey(me, other.uid)))
        .then((snap) => {
          if (!active) return;
          if (!snap.exists()) return setPairNotice(null);
          const d = snap.data();
          const endMs = tsToMs(d.windowStart) + PAIR_WINDOW_MS;
          const nowMs = Date.now();
          if (endMs <= nowMs) return setPairNotice(null);
          const prior = Number(d.count || 0);
          if (prior < 1) return setPairNotice(null);
          setPairNotice({
            oppName: other.name,
            prior,
            mult: pairMultiplier(prior),
            resetsIn: formatBanRemaining(endMs, nowMs)
          });
        })
        .catch(() => active && setPairNotice(null));
    } else {
      Promise.resolve().then(() => active && setPairNotice(null));
    }
    return () => {
      active = false;
    };
  }, [s.stakes, playerUidKey, me, players]);

  // If the player joined right before their account wheel finished loading from Firestore, bring it in once.
  useEffect(() => {
    if (s.mode !== 'movie' || !mine || !wheelLoaded || autoSyncedWheel.current) return;
    if ((mine.movies?.length ?? 0) === 0 && accountMovies.length > 0) {
      autoSyncedWheel.current = true;
      joinGame({
        code,
        uid: me,
        username: mine.name,
        decks: mine.decks,
        movies: accountMovies,
        joinedAt: Timestamp.fromMillis(mine.joinedAt)
      }).catch(() => {
        autoSyncedWheel.current = false;
      });
    }
  }, [s.mode, mine, wheelLoaded, accountMovies, code, me]);

  const myWheelCount = mine ? (mine.movies?.length ?? 0) : accountMovies.length;
  const anyFrozen = s.stakes === 'bounty' && Object.values(frozenMap).some(Boolean);

  // Check if the other player in an LGS lobby is running a leader currently wanted on the Bounty Board.
  const lobbyBountyTargets = useMemo(() => {
    if (s.mode !== 'lgs' || !activeBounties.length) return [];
    const opp = players.find((p) => p.uid !== me);
    const oppBase = baseLeaderId(opp?.decks?.[0]?.leader, index);
    if (!opp || !oppBase) return [];
    return activeBounties
      .filter((b) => !b.lockedBy && baseLeaderId(b.leader, index) === oppBase)
      .map((b) => ({ bounty: b, oppName: opp.name, leaderCard: index.byId.get(b.leader) ?? index.byId.get(oppBase) }));
  }, [s.mode, activeBounties, players, me, index]);

  return (
    <>
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-blood-600/30 to-ink-850 p-5 ring-1 ring-blood-500/30">
        <p className="text-4xl">{info.emoji}</p>
        <h2 className="mt-1 -skew-x-6 text-3xl font-black uppercase italic tracking-wide">{info.label}</h2>
        <p className="mt-1 text-xs text-zinc-300">{info.blurb}</p>
        <p className="mt-2 text-[11px] font-bold uppercase tracking-widest text-amber-300">{describeSettings(s)}</p>
      </div>

      <Invite code={code} game={game} players={players} me={me} myName={myName} />

      {lobbyBountyTargets.map(({ bounty, oppName, leaderCard }) => (
        <div key={bounty.id} className="flex items-start gap-2.5 rounded-2xl bg-amber-400/15 p-3.5 text-xs text-amber-100 ring-1 ring-amber-400/45">
          <Skull className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span>
            <b className="text-amber-300">Bounty Board Target!</b> {oppName} is running{' '}
            <b>{leaderCard?.name ?? bounty.leader}</b> — win this LGS Match to auto-send &amp; lock the{' '}
            <b className="text-amber-300">{berries(bounty.reward)}</b> bounty for admin payout!
          </span>
        </div>
      ))}

      {anyFrozen && (
        <div className="flex items-start gap-2.5 rounded-2xl bg-sky-500/15 p-3.5 text-xs text-sky-200 ring-1 ring-sky-400/35">
          <Snowflake className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
          <span>
            <b className="text-sky-300">Bounty freeze active:</b> A player in this lobby has frozen bounty gain. If you lose to them, you won’t lose any berries.
          </span>
        </div>
      )}

      {s.stakes === 'bounty' && pairNotice && (
        <div className="flex items-start gap-2.5 rounded-2xl bg-amber-400/10 p-3.5 text-xs text-amber-200 ring-1 ring-amber-400/35">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span>
            {pairNotice.mult === 0 ? (
              <>
                <b className="text-amber-300">Daily bounty cap reached</b> with {pairNotice.oppName} ({pairNotice.prior} matches in 24h). No bounty can be gained or lost between you for {pairNotice.resetsIn}.
              </>
            ) : (
              <>
                <b className="text-amber-300">Repeat-match penalty:</b> Next bounty match vs {pairNotice.oppName} pays <b>{pairNotice.mult}%</b> (#{pairNotice.prior + 1} in 24h · resets in {pairNotice.resetsIn}).
              </>
            )}
          </span>
        </div>
      )}

      <section>
        <h3 className="mb-2 px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
          Challengers · {players.length}/{s.maxPlayers}
        </h3>
        <ul className="space-y-2">
          {players.map((p) => (
            <li key={p.uid} className="flex items-center gap-3 rounded-2xl bg-ink-850 p-3 ring-1 ring-white/5 animate-pop-in">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blood-500 to-blood-700 text-sm font-black text-white">{p.name[0]?.toUpperCase()}</span>
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex flex-wrap items-center gap-1.5 text-sm font-black uppercase italic">
                  <span className="truncate">{p.name}</span>
                  {p.uid === game.host && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" />}
                  {p.uid === me && <span className="text-[10px] font-bold uppercase not-italic text-blood-400">You</span>}
                  {frozenMap[p.uid] && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold uppercase not-italic text-sky-300 ring-1 ring-sky-400/30">
                      <Snowflake className="h-3 w-3" /> Frozen
                    </span>
                  )}
                </span>
                <DeckChips decks={p.decks} index={index} />
                {s.mode === 'movie' && <span className="block text-[11px] font-bold text-pink-300">🎡 {p.movies?.length ?? 0} movies</span>}
              </span>
              {isHost && p.uid !== me && (
                <button type="button" onClick={() => kickPlayer(code, p.uid).catch(() => {})} aria-label={`Remove ${p.name}`} className="rounded-full p-2 text-zinc-500 active:bg-ink-800">
                  <X className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
          {!players.length && <li className="py-6 text-center text-sm text-zinc-500">No one has joined yet.</li>}
        </ul>
      </section>

      {mine && (
        <button type="button" onClick={onPickDecks} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-ink-800 py-3.5 text-[15px] font-bold ring-1 ring-white/10 active:scale-[0.98]">
          <Layers className="h-4 w-4" />
          {pool ? (mine.decks.length ? 'Change pool decks' : 'Add decks to the pool') : mine.decks.length ? 'Change deck' : 'Choose your deck'}
        </button>
      )}
      {s.mode === 'movie' && (
        <button
          type="button"
          onClick={onOpenWheel}
          className="flex w-full items-center gap-3 rounded-2xl border-2 border-pink-500/40 bg-pink-500/10 p-3.5 text-left transition hover:bg-pink-500/15 active:scale-[0.98]"
        >
          <span className="text-2xl leading-none">🎡</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-black uppercase italic tracking-wide text-pink-300">Movie wheel</span>
            <span className="block text-xs text-zinc-300">
              {myWheelCount
                ? `${myWheelCount} ${myWheelCount === 1 ? 'movie' : 'movies'} · saved to your account`
                : 'Your wheel is empty — tap to add movies'}
            </span>
          </span>
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-black ${myWheelCount ? 'bg-pink-500/20 text-pink-200' : 'bg-blood-500/20 text-blood-300'}`}>
            {myWheelCount ? 'Edit' : 'Set up'}
          </span>
        </button>
      )}

      {isHost && (problems.length > 0 || warnings.length > 0) && (
        <ul className="space-y-1 rounded-2xl bg-ink-850 p-4 text-sm ring-1 ring-white/10">
          {[...problems, ...warnings].map((t) => (
            <li key={t} className={`flex items-start gap-2 ${problems.includes(t) ? 'text-zinc-300' : 'text-amber-200'}`}>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              {t}
            </li>
          ))}
        </ul>
      )}
      <ErrorNote>{error}</ErrorNote>

      {isHost ? (
        <button
          type="button"
          disabled={problems.length > 0 || busy}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              await startGame(code, game, players);
            } catch {
              setError('Couldn’t start the game. Check your connection and try again.');
            } finally {
              setBusy(false);
            }
          }}
          className="w-full -skew-x-6 rounded-3xl border-4 border-blood-400/30 bg-gradient-to-br from-blood-500 to-blood-700 py-5 text-3xl font-black uppercase italic tracking-wide shadow-[0_0_30px_color-mix(in_srgb,var(--color-blood-600)_50%,transparent)] transition active:scale-[0.98] disabled:opacity-40 disabled:grayscale"
        >
          <span className="inline-block skew-x-6">{busy ? 'Starting…' : s.mode === 'movie' ? 'Start movie night 🎬' : s.mode === 'lgs' ? 'Start match' : 'Start tournament'}</span>
        </button>
      ) : (
        mine && (
          <p className="flex items-center justify-center gap-2 py-2 text-sm text-zinc-400">
            <Hourglass className="h-4 w-4 animate-pulse" /> Waiting for {game.hostName} to start…
          </p>
        )
      )}
      {mine && !isHost && (
        <button type="button" onClick={() => leaveGame(code, me).catch(() => {})} className="flex w-full items-center justify-center gap-2 py-2 text-sm font-bold text-zinc-400">
          <LogOut className="h-4 w-4" /> Leave game
        </button>
      )}
    </>
  );
}

function Standings({ st, game, names, me, isHost, code }) {
  const s = game.settings;
  const extra = (x) =>
    s.mode === 'life' ? `❤️ ${x.lives}` : s.mode === 'swiss' && x.opps.length ? `OMW ${Math.round(x.omw * 100)}%` : s.mode === 'koth' ? `${x.wins} pts` : null;
  return (
    <ol className="overflow-hidden rounded-2xl bg-ink-850 ring-1 ring-white/10">
      {st.standings.map((x, i) => (
        <li key={x.uid} className={`flex items-center gap-3 px-4 py-3 ${i ? 'border-t border-white/5' : ''} ${x.uid === me ? 'bg-blood-500/10' : ''}`}>
          <span className={`w-6 text-center text-lg font-black italic tabular-nums ${i === 0 ? 'text-amber-300' : 'text-zinc-500'}`}>{i + 1}</span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-sm font-black uppercase italic">
              <span className="truncate">{names.get(x.uid)}</span>
              {x.uid === st.champion && <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-300" />}
              {s.mode === 'koth' && x.uid === st.koth.king && <span>👑</span>}
            </span>
            <span className="text-[11px] text-zinc-500">
              {[x.dropped ? 'Dropped' : x.out ? `Out in round ${x.out}` : null, extra(x)].filter(Boolean).join(' · ')}
            </span>
          </span>
          <span className="text-base font-black tabular-nums">
            {x.wins}-{x.losses}
          </span>
          {isHost && game.status === 'running' && !x.dropped && (
            <button
              type="button"
              onClick={() => confirm(`Drop ${names.get(x.uid)}? Their current match goes to their opponent.`) && dropPlayer(code, x.uid).catch(() => {})}
              aria-label={`Drop ${names.get(x.uid)}`}
              className="rounded-full p-1.5 text-zinc-500 active:bg-ink-700"
            >
              <UserMinus className="h-4 w-4" />
            </button>
          )}
        </li>
      ))}
    </ol>
  );
}

function StatusCard({ stage, names, me }) {
  const msgs = {
    bye: ['You have a bye', 'Sit tight. You’re through to the next round.'],
    queued: ['You’re up next', stage.match ? `vs ${names.get(stage.match.a === me ? stage.match.b : stage.match.a)} when a table frees up.` : ''],
    waiting: ['Waiting for the host', 'Your next match appears here the moment it’s dealt.'],
    eliminated: ['You’ve been eliminated', 'Thanks for playing! Watch the rest below.'],
    dropped: ['You’ve dropped', 'You won’t be paired again.'],
    spectator: ['Spectating', 'You’re watching this game.']
  };
  const m = msgs[stage.kind];
  if (!m) return null;
  return (
    <div className="rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10">
      <p className="text-lg font-black uppercase italic">{m[0]}</p>
      <p className="text-sm text-zinc-400">{m[1]}</p>
    </div>
  );
}

function Running({ code, game, results, actions, payouts, me, isHost, index, activeBounties = [], onOpenMatch }) {
  const [tab, setTab] = useState('game');
  const [busy, setBusy] = useState(false);
  const [, force] = useState(0);
  const [openedAt] = useState(() => Date.now());
  const rerender = useCallback(() => force((n) => n + 1), []);
  const st = useMemo(() => deriveGame(game, results, actions), [game, results, actions]);
  const names = useMemo(() => new Map(game.roster.map((p) => [p.uid, p.name])), [game.roster]);
  const stage = myStage(st, me);
  const action = isHost ? hostAction(game, st) : null;
  const s = game.settings;
  const allDecks = useMemo(() => [...st.deckMap.values()], [st.deckMap]);

  // Bracket/Life/KotH end on their own; the host's phone marks the game finished for everyone.
  useEffect(() => {
    if (isHost && game.status === 'running' && st.finished) endGame(code).catch(() => {});
  }, [isHost, game.status, st.finished, code]);

  // Bounty games: settle each of my confirmed matches once (either player's phone can do it).
  const tried = useRef(new Set());
  useEffect(() => {
    if (s.stakes !== 'bounty') return;
    for (const m of st.matches) {
      if (!m.result || m.result.auto || payouts[m.id] || tried.current.has(m.id) || (m.a !== me && m.b !== me)) continue;
      tried.current.add(m.id);
      claimPayout(code, m.id).catch(() => tried.current.delete(m.id));
    }
  }, [s.stakes, st.matches, payouts, me, code]);

  // LGS mode: automatically save the confirmed match into the signed-in player's Local Results once.
  const [localSaved, setLocalSaved] = useState(false);
  useEffect(() => {
    if (s.mode !== 'lgs') return;
    const m = st.matches.find((x) => x.result && !x.result.auto && (x.a === me || x.b === me));
    if (!m) return;
    let active = true;
    syncLgsMatchLog({ code, game, match: m, uid: me, names, index })
      .then((saved) => {
        if (active && saved) setLocalSaved(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [s.mode, st.matches, me, code, game, names, index]);

  // LGS mode: detect active Bounty Board targets on the opponent's leader, and auto-submit & lock on confirmed win.
  const myLiveLgsMatch = useMemo(
    () => (s.mode === 'lgs' ? st.matches.find((x) => x.a === me || x.b === me) ?? null : null),
    [s.mode, st.matches, me]
  );

  const lgsBountyTargets = useMemo(() => {
    if (s.mode !== 'lgs' || !myLiveLgsMatch || !activeBounties.length) return [];
    const oppUid = myLiveLgsMatch.a === me ? myLiveLgsMatch.b : myLiveLgsMatch.a;
    const oppLeader = baseLeaderId(myLiveLgsMatch.decks?.[oppUid]?.leader, index);
    if (!oppLeader) return [];
    const oppName = names.get(oppUid) ?? 'Opponent';
    return activeBounties
      .filter((b) => (!b.lockedBy || b.lockedBy === me) && baseLeaderId(b.leader, index) === oppLeader)
      .map((b) => ({
        bounty: b,
        oppUid,
        oppName,
        leaderCard: index.byId.get(b.leader) ?? index.byId.get(oppLeader)
      }));
  }, [s.mode, myLiveLgsMatch, activeBounties, me, index, names]);

  const bountyTried = useRef(new Set());
  const [autoClaimedBounties, setAutoClaimedBounties] = useState([]);
  useEffect(() => {
    if (s.mode !== 'lgs' || !myLiveLgsMatch?.result || myLiveLgsMatch.result.auto) return;
    if (myLiveLgsMatch.winner !== me) return;
    if (!lgsBountyTargets.length) return;
    const myLeader = baseLeaderId(myLiveLgsMatch.decks?.[me]?.leader, index);
    const myName = names.get(me) ?? 'Player';
    let active = true;
    for (const { bounty, oppUid, oppName, leaderCard } of lgsBountyTargets) {
      if (bounty.lockedBy && bounty.lockedBy !== me) continue;
      if (bountyTried.current.has(bounty.id)) continue;
      bountyTried.current.add(bounty.id);
      autoClaimLgsBounty({
        bountyId: bounty.id,
        code,
        matchId: myLiveLgsMatch.id,
        winnerUid: me,
        winnerName: myName,
        winnerLeader: myLeader,
        loserUid: oppUid,
        loserName: oppName,
        score: myLiveLgsMatch.result.score ?? '',
        stakes: s.stakes
      })
        .then((res) => {
          if (!active || !res) return;
          setAutoClaimedBounties((prev) =>
            prev.some((x) => x.bountyId === bounty.id)
              ? prev
              : [
                  ...prev,
                  {
                    bountyId: bounty.id,
                    reward: bounty.reward,
                    leaderName: leaderCard?.name ?? bounty.leader,
                    oppName
                  }
                ]
          );
        })
        .catch(() => {
          bountyTried.current.delete(bounty.id);
        });
    }
    return () => {
      active = false;
    };
  }, [s.mode, s.stakes, myLiveLgsMatch, lgsBountyTargets, me, code, index, names]);

  const host = async () => {
    if (!action || action.kind === 'wait') return;
    setBusy(true);
    try {
      const events = planEvents(game, st, action.kind);
      if (events.length) await hostEvents(code, events);
    } finally {
      setBusy(false);
    }
  };

  // ---- one-time overlays (only for things that just happened) ----
  const recent = (t) => t && t > openedAt - RECENT_MS;
  const seen = (k) => hasSeen(code, k);
  let overlay = null;
  if (s.mode === 'life' && s.longDraft && !seen('draft')) {
    const { draft } = dealLives(game.roster, game.pool ?? [], game.seed);
    if (draft.length && st.rounds.length === 0)
      overlay = { key: 'draft', el: (done) => <LifeDraft draft={draft} names={names} deckMap={st.deckMap} index={index} onDone={done} /> };
  }
  if (!overlay && stage.kind === 'match' && !seen(`vs:${stage.match.id}`)) {
    const m = stage.match;
    overlay = {
      key: `vs:${m.id}`,
      el: (done) => (
        <VsReveal
          match={m}
          names={names}
          me={me}
          index={index}
          allDecks={allDecks}
          label={st.tables > 1 ? `Table ${m.table}` : m.bracket}
          kingUid={st.koth?.king}
          spin={(s.decks === 'pool' || s.mode === 'life') && !(s.mode === 'movie' && s.movieChoose)}
          onDone={() => {
            if (isCastableMode(s.mode)) {
              sendAction(code, me, 'lock', m.round, { tvReady: true, matchId: m.id }).catch(() => {});
            }
            done();
          }}
        />
      )
    };
  }
  if (!overlay) {
    const mineDone = st.matches.find((m) => m.result && !m.result.auto && (m.a === me || m.b === me) && recent(m.result.at) && !seen(`splash:${m.id}`));
    if (mineDone) overlay = { key: `splash:${mineDone.id}`, el: (done) => <ResultSplash won={mineDone.winner === me} onDone={done} /> };
  }
  if (!overlay && s.stakes === 'bounty') {
    const id = Object.keys(payouts).find((k) => {
      const p = payouts[k];
      return (p.winner === me || p.loser === me) && recent(p.at) && !seen(`bounty:${k}`);
    });
    if (id) {
      const p = payouts[id];
      const won = p.winner === me;
      overlay = {
        key: `bounty:${id}`,
        el: (done) => (
          <BountyOverlay
            won={won}
            amount={won ? p.gain : p.loss}
            opponent={names.get(won ? p.loser : p.winner)}
            reason={p.reason}
            multiplier={p.multiplier}
            pairCount={p.pairCount}
            eventBonus={p.eventBonus}
            eventTitle={p.eventTitle}
            onDone={done}
          />
        )
      };
    }
  }
  if (!overlay) {
    const fresh = [
      ...st.eliminated.map((e) => ({ ...e, title: 'Leader eliminated' })),
      ...st.lostLives.map((e) => ({ ...e, title: `${names.get(e.owner)} loses a life` }))
    ].filter((e) => recent(st.byId.get(e.matchId)?.result?.at) && !seen(`tear:${e.matchId}:${e.key}`));
    if (fresh.length) {
      overlay = {
        key: fresh.map((e) => `tear:${e.matchId}:${e.key}`),
        el: (done) => <TearOverlay items={fresh} index={index} onDone={done} />
      };
    }
  }
  if (!overlay && st.koth?.dethroned && st.koth.lastMatchId && !seen(`dethrone:${st.koth.lastMatchId}`) && recent(st.byId.get(st.koth.lastMatchId)?.result?.at)) {
    overlay = { key: `dethrone:${st.koth.lastMatchId}`, el: (done) => <DethronedOverlay onDone={done} /> };
  }
  const overlayKeys = overlay ? [overlay.key].flat() : [];
  const closeOverlay = useCallback(
    (keys) => {
      keys.forEach((k) => markSeen(code, k));
      rerender();
    },
    [code, rerender]
  );

  const boardProps = { code, st, game, names, me, index, settings: s, onOpen: onOpenMatch };
  const board =
    s.mode === 'life' ? <LifeBoard {...boardProps} /> : s.mode === 'koth' ? <KothBoard {...boardProps} /> : s.mode === 'movie' ? <MovieBoard {...boardProps} /> : s.mode === 'casual' ? <CasualBoard {...boardProps} /> : <BracketBoard {...boardProps} />;

  // Movie Night: keep the winner's wheel visible on EVERY device through spinning AND lock-in reveal.
  const movieRow = s.mode === 'movie' ? st.movie?.current : null;
  const movieLockKey = movieRow ? `movieLock:${movieRow.round}` : null;
  const showMovieSpin =
    !st.finished &&
    Boolean(movieRow && movieRow.match.result) &&
    (!movieRow.locked || (Boolean(movieLockKey) && !seen(movieLockKey) && recent(movieRow.lockedAt)));

  const lastSpinRound = useRef(null);
  useEffect(() => {
    if (showMovieSpin && movieRow && lastSpinRound.current !== movieRow.round) {
      lastSpinRound.current = movieRow.round;
      setTab('game');
    }
  }, [showMovieSpin, movieRow]);

  const onMovieLockDone = useCallback(() => {
    if (!movieLockKey) return;
    markSeen(code, movieLockKey);
    rerender();
  }, [code, movieLockKey, rerender]);

  let gameTab;
  if (st.finished) {
    const isMovie = s.mode === 'movie';
    const isLgs = s.mode === 'lgs';
    gameTab = (
      <ChampionScreen
        name={st.champion ? names.get(st.champion) : isMovie ? 'It’s a tie' : 'No contest'}
        title={isMovie ? 'That’s a wrap' : isLgs ? 'Winner' : s.mode === 'koth' ? 'King of the Hill' : 'Champion'}
        sub={
          isMovie
            ? `Movie Night · ${st.movie.rows.length} rounds · Night MVP`
            : isLgs
              ? s.stakes === 'bounty'
                ? '💰 Bounty · LGS Match'
                : 'LGS Match'
              : s.mode === 'koth'
                ? `First to ${s.kothTarget}`
                : modeInfo(s.mode).label
        }
      >
        {isMovie ? (
          <ul className="space-y-2">
            {st.movie.rows.map((r) => (
              <li key={r.round} className="flex items-center gap-3 rounded-2xl bg-ink-850 px-4 py-3 ring-1 ring-white/10">
                <span className="w-10 text-sm font-black text-zinc-500">R{r.round}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-black uppercase italic text-amber-300">{r.match.winner ? names.get(r.match.winner) : 'Unfinished'}</span>
                  <span className="block truncate text-xs text-zinc-500">
                    {r.match.decks?.[r.match.a]?.name} vs {r.match.decks?.[r.match.b]?.name}
                  </span>
                </span>
                <span className="max-w-[45%] truncate text-right text-sm font-bold">{r.movie ? `🎬 ${r.movie}` : '—'}</span>
              </li>
            ))}
          </ul>
        ) : isLgs ? (
          <div className="space-y-4">
            {autoClaimedBounties.map((b) => (
              <div
                key={b.bountyId}
                className="flex items-start gap-2.5 rounded-2xl bg-amber-400/15 px-4 py-3 text-left text-xs text-amber-100 ring-1 ring-amber-400/45"
              >
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <span>
                  <b className="text-amber-300">Bounty Claimed &amp; Locked!</b> Your win over {b.oppName}’s{' '}
                  <b>{b.leaderName}</b> was auto-sent to admins for <b className="text-amber-300">{berries(b.reward)}</b> payout.
                </span>
              </div>
            ))}
            {localSaved && (
              <div className="flex items-center justify-center gap-2 rounded-2xl bg-sky-500/15 px-4 py-3 text-sm font-bold text-sky-300 ring-1 ring-sky-400/40">
                <ClipboardList className="h-4 w-4 shrink-0" />
                Saved to your Local Results
              </div>
            )}
            <MatchList matches={st.matches} {...boardProps} />
          </div>
        ) : (
          <Standings st={st} game={game} names={names} me={me} isHost={false} code={code} />
        )}
      </ChampionScreen>
    );
  } else if (showMovieSpin) {
    gameTab = <MovieSpin key={movieRow.round} code={code} game={game} row={movieRow} me={me} names={names} onLockDone={onMovieLockDone} />;
  } else if (stage.kind === 'match') {
    gameTab = (
      <div className="space-y-3">
        {lgsBountyTargets
          .filter(({ bounty }) => !bounty.lockedBy)
          .map(({ bounty, oppName, leaderCard }) => (
            <div
              key={bounty.id}
              className="flex items-start gap-2.5 rounded-2xl bg-amber-400/15 px-3.5 py-3 text-xs text-amber-100 ring-1 ring-amber-400/45"
            >
              <Skull className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <span>
                <b className="text-amber-300">Bounty Board Target!</b> Beat {oppName}’s{' '}
                <b>{leaderCard?.name ?? bounty.leader}</b> to auto-claim &amp; lock{' '}
                <b className="text-amber-300">{berries(bounty.reward)}</b>!
              </span>
            </div>
          ))}
        <MatchStage code={code} game={game} match={stage.match} names={names} me={me} index={index} kingUid={st.koth?.king} />
      </div>
    );
  } else if (stage.kind === 'pick') {
    gameTab = <MoviePick code={code} game={game} row={stage.row} me={me} names={names} index={index} />;
  } else {
    gameTab = (
      <>
        <StatusCard stage={stage} names={names} me={me} />
        {board}
      </>
    );
  }

  // When casting Life Mode to a TV, show phone confirmation for either Long Draft (per life) or Quick Draft (all decks)
  const tvCastActive = actions.some((a) => a.type === 'lock' && a.data?.tvCastActive);
  let tvLifePending = null;
  let tvLifeQuick = null;
  if (s.mode === 'life' && game.status === 'running' && st.rounds.length === 0 && tvCastActive) {
    const rosterList = game.roster ?? [];
    if (s.longDraft) {
      const { draft } = dealLives(rosterList, game.pool ?? [], game.seed ?? 1);
      const confirmedSteps = new Set();
      for (const a of actions) {
        if (a.type === 'lock' && a.data?.tvLifeReady && typeof a.data?.stepIdx === 'number') {
          confirmedSteps.add(a.data.stepIdx);
        }
      }
      const nextIdx = draft.findIndex((_, i) => !confirmedSteps.has(i));
      if (nextIdx !== -1) {
        const step = draft[nextIdx];
        const deck = st.deckMap.get(step.key) ?? null;
        const lifeNum = Math.floor(nextIdx / Math.max(1, rosterList.length)) + 1;
        tvLifePending = { stepIdx: nextIdx, uid: step.uid, deck, lifeNum };
      }
    } else {
      const confirmedUids = new Set();
      for (const a of actions) {
        if (a.type === 'lock' && a.data?.tvLifeAllReady) {
          if (a.data.all) rosterList.forEach((p) => confirmedUids.add(p.uid));
          else if (a.uid) confirmedUids.add(a.uid);
        }
      }
      if (rosterList.length > 0 && confirmedUids.size < rosterList.length) {
        const myKeys = st.lives?.[me] ?? [];
        const myDeckNames = myKeys.map((k) => st.deckMap.get(k)?.name).filter(Boolean);
        tvLifeQuick = {
          iNeedConfirm: rosterList.some((p) => p.uid === me) && !confirmedUids.has(me),
          readyCount: confirmedUids.size,
          totalCount: rosterList.length,
          myDeckNames
        };
      }
    }
  }

  const confirmTvLife = (stepIdx) => {
    sendAction(code, me, 'lock', 0, { tvLifeReady: true, stepIdx }).catch(() => {});
  };
  const confirmTvLifeQuick = (all = false) => {
    sendAction(code, me, 'lock', 0, all ? { tvLifeAllReady: true, all: true } : { tvLifeAllReady: true }).catch(() => {});
  };

  // When host is casting Swiss Mode, let the host trigger the start of leader lock-ins once players have found their tables
  const currentSwissRound = st.current?.n ?? 0;
  const tvSwissStartPending =
    isHost &&
    s.mode === 'swiss' &&
    game.status === 'running' &&
    tvCastActive &&
    currentSwissRound > 0 &&
    st.live.length > 0 &&
    !actions.some(
      (a) => a.type === 'lock' && a.data?.tvSwissStart && Number(a.data?.round ?? a.round) === currentSwissRound
    );
  const startTvSwissRound = () => {
    sendAction(code, me, 'lock', currentSwissRound, { tvSwissStart: true, round: currentSwissRound }).catch(() => {});
  };

  const liveCount = st.live.length;
  return (
    <>
      {game.status === 'running' && (
        <p className="flex items-center gap-1.5 px-1 text-xs font-bold text-emerald-400">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" /> Live · {liveCount} {liveCount === 1 ? 'table' : 'tables'} playing
        </p>
      )}
      {tvSwissStartPending && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-sky-500/20 via-ink-850 to-emerald-500/20 p-3.5 ring-2 ring-sky-400/70 shadow-lg animate-pop-in">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-sky-300">
              <Cast className="h-3.5 w-3.5" /> TV Broadcast · Swiss Round {currentSwissRound}
            </p>
            <p className="mt-0.5 text-sm font-black text-white">Tables are locked on TV</p>
            <p className="text-[11px] text-zinc-400">Tap Start when players are seated to begin leader lock-ins.</p>
          </div>
          <button
            type="button"
            onClick={startTvSwissRound}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2.5 text-xs font-black uppercase tracking-wide text-ink-950 shadow-md active:scale-95 transition"
          >
            <Check className="h-4 w-4 stroke-[3]" /> Start Round {currentSwissRound}
          </button>
        </div>
      )}
      {tvLifePending && tvLifePending.uid === me && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-rose-500/20 via-ink-850 to-emerald-500/20 p-3.5 ring-2 ring-amber-400/70 shadow-lg animate-pop-in">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-300">
              <Cast className="h-3.5 w-3.5" /> TV Life Draft · Life #{tvLifePending.lifeNum}
            </p>
            <p className="mt-0.5 truncate text-sm font-black text-white">
              {tvLifePending.deck?.name ?? 'Your rolled deck'}
            </p>
            <p className="text-[11px] text-zinc-400">Grab your deck, then tap Confirm to roll the next player.</p>
          </div>
          <button
            type="button"
            onClick={() => confirmTvLife(tvLifePending.stepIdx)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2.5 text-xs font-black uppercase tracking-wide text-ink-950 shadow-md active:scale-95 transition"
          >
            <Check className="h-4 w-4 stroke-[3]" /> Got Deck
          </button>
        </div>
      )}
      {tvLifePending && tvLifePending.uid !== me && isHost && (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-ink-850/90 px-3.5 py-2.5 text-xs ring-1 ring-white/10">
          <span className="min-w-0 truncate text-zinc-300">
            <b className="text-amber-300">TV Draft:</b> Waiting for <b>{names.get(tvLifePending.uid)}</b> to grab{' '}
            <b>{tvLifePending.deck?.name ?? `Life #${tvLifePending.lifeNum}`}</b>…
          </span>
          <button
            type="button"
            onClick={() => confirmTvLife(tvLifePending.stepIdx)}
            className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:bg-white/20"
          >
            Confirm
          </button>
        </div>
      )}
      {tvLifeQuick && tvLifeQuick.iNeedConfirm && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-rose-500/20 via-ink-850 to-emerald-500/20 p-3.5 ring-2 ring-amber-400/70 shadow-lg animate-pop-in">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-300">
              <Cast className="h-3.5 w-3.5" /> TV Life Draft · Grab Your Decks
            </p>
            {tvLifeQuick.myDeckNames.length > 0 && (
              <p className="mt-0.5 truncate text-sm font-black text-white">
                {tvLifeQuick.myDeckNames.join(' · ')}
              </p>
            )}
            <p className="text-[11px] text-zinc-400">
              Grab your dealt decks, then confirm ({tvLifeQuick.readyCount}/{tvLifeQuick.totalCount} ready).
            </p>
          </div>
          <button
            type="button"
            onClick={() => confirmTvLifeQuick(false)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2.5 text-xs font-black uppercase tracking-wide text-ink-950 shadow-md active:scale-95 transition"
          >
            <Check className="h-4 w-4 stroke-[3]" /> Got Decks
          </button>
        </div>
      )}
      {tvLifeQuick && !tvLifeQuick.iNeedConfirm && isHost && (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-ink-850/90 px-3.5 py-2.5 text-xs ring-1 ring-white/10">
          <span className="min-w-0 truncate text-zinc-300">
            <b className="text-amber-300">TV Draft:</b> {tvLifeQuick.readyCount}/{tvLifeQuick.totalCount} players confirmed their decks…
          </span>
          <button
            type="button"
            onClick={() => confirmTvLifeQuick(true)}
            className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:bg-white/20"
          >
            Confirm All
          </button>
        </div>
      )}
      <div className="sticky top-[calc(env(safe-area-inset-top)+3.6rem)] z-10 grid grid-cols-3 gap-1 rounded-2xl bg-ink-800/95 p-1 ring-1 ring-white/10 backdrop-blur">
        {[
          ['game', st.finished ? 'Results' : showMovieSpin ? 'Wheel 🎡' : stage.kind === 'match' ? 'My match' : 'Game'],
          ['tables', 'All tables'],
          ['standings', 'Standings']
        ].map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={`rounded-xl py-2 text-xs font-black uppercase tracking-wide transition ${tab === id ? 'bg-white text-ink-900' : 'text-zinc-400'}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'game' && gameTab}
      {tab === 'tables' && (
        <div className="space-y-5">
          {!st.live.length && !st.current && <p className="py-10 text-center text-sm text-zinc-500">No matches yet.</p>}
          <MatchList title="Live now" tone="text-amber-300" matches={st.live} {...boardProps} />
          <MatchList title="Up next" matches={st.current ? st.current.matches.filter((m) => m.dealt === null && !m.result) : []} {...boardProps} />
          <MatchList title="Finished" matches={st.matches.filter((m) => m.result).slice().reverse()} {...boardProps} />
        </div>
      )}
      {tab === 'standings' && <Standings st={st} game={game} names={names} me={me} isHost={isHost} code={code} />}

      {isHost && tab === 'game' && !st.finished && !showMovieSpin && <HostButton action={action} busy={busy} onClick={host} />}
      {overlay && <OverlayHost key={overlayKeys.join('|')} keys={overlayKeys} render={overlay.el} onDone={closeOverlay} />}
    </>
  );
}

// Gives each overlay a stable onDone so its animation timers don't restart on live updates.
function OverlayHost({ keys, render, onDone }) {
  const [done] = useState(() => () => onDone(keys));
  return render(done);
}

function HostMenu({ code, game, me, onClose, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const act = async (fn) => {
    setBusy(true);
    try {
      await fn();
      onClose();
    } finally {
      setBusy(false);
    }
  };
  const item = 'flex w-full items-center gap-3 rounded-2xl bg-ink-800 px-4 py-3.5 text-left text-[15px] font-bold ring-1 ring-white/10 active:scale-[0.98] transition disabled:opacity-50';
  return (
    <Sheet label="Host controls" onClose={onClose} glow={false}>
      <div className="space-y-2 pt-2">
        <h2 className="pb-2 text-center text-xl font-black uppercase italic">Host controls</h2>
        {game.status === 'running' && (
          <button type="button" disabled={busy} className={item} onClick={() => confirm('End the game now? Standings become final.') && act(() => endGame(code))}>
            <Trophy className="h-5 w-5 text-amber-300" /> {game.settings.mode === 'movie' ? 'End movie night' : 'End game now'}
          </button>
        )}
        {game.status === 'done' && (
          <button type="button" disabled={busy} className={item} onClick={() => act(() => reopenGame(code))}>
            <Swords className="h-5 w-5" /> Reopen game
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          className={`${item} text-blood-300`}
          onClick={() =>
            confirm('Delete this game for everyone?') &&
            act(async () => {
              await deleteGame(code, me);
              onDeleted();
            })
          }
        >
          <Trash2 className="h-5 w-5" /> Delete game
        </button>
        <p className="px-1 pt-2 text-xs text-zinc-500">Tip: tap any match in “All tables” to enter or fix a result. Drop players from Standings.</p>
      </div>
    </Sheet>
  );
}

export default function GameView({ code, onClose }) {
  const { user, profile } = useAuth();
  const me = user.uid;
  const { loading, game, error, players, results, actions, payouts } = useGame(code);
  const { decks } = useDecks();
  const { cards } = useCardDb();
  const { movies: accountMovies, loaded: wheelLoaded, saveMovies: saveAccountMovies } = useMovieWheel();
  const index = useMemo(() => buildCardIndex(cards), [cards]);
  const [sheet, setSheet] = useState(null);
  const [activeBounties, setActiveBounties] = useState([]);
  const [castState, setCastState] = useState({ connected: false, deviceName: '' });
  const [previewOpen, setPreviewOpen] = useState(false);
  const broadcasterRef = useRef(null);
  const isLgsGame = game?.settings?.mode === 'lgs';
  const canCast = Boolean(game && game.host === me && isCastableMode(game.settings?.mode));

  useEffect(() => installGameSfx(), []);

  useEffect(() => {
    if (!canCast) return;
    const b = createTvBroadcaster(code, {
      onCastStateChange: setCastState,
      onPreviewCountChange: setPreviewOpen
    });
    broadcasterRef.current = b;
    return () => {
      b.destroy();
      broadcasterRef.current = null;
      setCastState({ connected: false, deviceName: '' });
      setPreviewOpen(false);
    };
  }, [canCast, code]);

  const tvCastAnnouncedRef = useRef(false);

  useEffect(() => {
    if (!canCast || !game || !broadcasterRef.current) return;
    broadcasterRef.current.publish(serializeTvPayload({ code, game, players, results, actions }));
  }, [canCast, code, game, players, results, actions]);

  useEffect(() => {
    if (!canCast || !game || tvCastAnnouncedRef.current) return;
    if (!castState.connected && !previewOpen) return;
    if (actions.some((a) => a.type === 'lock' && a.data?.tvCastActive)) {
      tvCastAnnouncedRef.current = true;
      return;
    }
    tvCastAnnouncedRef.current = true;
    sendAction(code, me, 'lock', 0, { tvCastActive: true }).catch(() => {});
  }, [canCast, code, me, game, castState.connected, previewOpen, actions]);

  useEffect(() => {
    if (!isLgsGame) return;
    return onSnapshot(
      query(bountiesRef(), where('active', '==', true)),
      (snap) => setActiveBounties(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => setActiveBounties([])
    );
  }, [isLgsGame]);

  if (loading) {
    return (
      <Shell title="Loading game…" onClose={onClose}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-24 rounded-2xl" />
        ))}
      </Shell>
    );
  }
  if (!game) {
    return (
      <Shell title="Game not found" onClose={onClose}>
        <div className="mt-12 text-center">
          <AlertTriangle className="mx-auto h-12 w-12 text-blood-400" />
          <p className="mt-3 text-lg font-black">{error ? 'Couldn’t open that game' : 'That game doesn’t exist'}</p>
          <p className="mt-1 text-sm text-zinc-400">Check the code, or the host may have deleted it.</p>
        </div>
      </Shell>
    );
  }

  const isHost = game.host === me;
  const s = game.settings;
  const pool = s.decks === 'pool' || s.mode === 'life';
  const mine = players.find((p) => p.uid === me);
  const lobby = game.status === 'lobby';
  const full = players.length >= s.maxPlayers;

  const saveDecks = async (snapshots) => {
    const moviesForGame = s.mode === 'movie' ? (mine?.movies?.length ? mine.movies : accountMovies) : [];
    await joinGame({
      code,
      uid: me,
      username: profile.username,
      decks: snapshots,
      movies: moviesForGame,
      joinedAt: mine ? Timestamp.fromMillis(mine.joinedAt) : undefined
    });
    setSheet(null);
  };

  const saveLobbyWheel = async (movies) => {
    const clean = await saveAccountMovies(movies).catch(() => movies);
    if (mine && lobby) {
      await joinGame({
        code,
        uid: me,
        username: mine.name,
        decks: mine.decks,
        movies: clean,
        joinedAt: Timestamp.fromMillis(mine.joinedAt)
      }).catch(() => {});
    }
  };

  const castActive = castState.connected || previewOpen;
  const right = (
    <div className="flex items-center gap-1.5">
      <MuteButton />
      {canCast && (
        <button
          type="button"
          onClick={() => setSheet({ type: 'cast' })}
          aria-label="Cast to TV"
          title={castActive ? 'TV Broadcast Connected' : 'Cast to TV'}
          className={`relative rounded-full p-2 ring-1 active:scale-90 transition ${
            castActive
              ? 'bg-emerald-500/20 text-emerald-300 ring-emerald-400/45'
              : 'bg-ink-800 text-sky-300 ring-white/10 hover:text-white'
          }`}
        >
          <Cast className="h-5 w-5" />
          {castActive && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-emerald-400" />}
        </button>
      )}
      {isHost && (
        <button type="button" onClick={() => setSheet({ type: 'host' })} aria-label="Host controls" className="rounded-full bg-ink-800 p-2 text-zinc-300 ring-1 ring-white/10 active:scale-90">
          <Settings2 className="h-5 w-5" />
        </button>
      )}
    </div>
  );

  const title = `${lobby ? 'Lobby' : game.status === 'done' ? 'Final' : 'Live'} · ${code}`;

  return (
    <Shell title={title} subtitle={`${describeSettings(s)} · Host ${game.hostName}`} onClose={onClose} right={right}>
      {lobby ? (
        <>
          <Lobby
            code={code}
            game={game}
            players={players}
            me={me}
            myName={profile.username}
            isHost={isHost}
            index={index}
            accountMovies={accountMovies}
            wheelLoaded={wheelLoaded}
            activeBounties={activeBounties}
            onPickDecks={() => setSheet({ type: 'decks' })}
            onOpenWheel={() => setSheet({ type: 'wheel' })}
          />
          {!mine && (
            <div className="fixed inset-x-0 bottom-0 z-20 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <div className="glass mx-auto max-w-md rounded-3xl p-3 ring-1 ring-white/10 shadow-2xl shadow-black/60">
                {full ? (
                  <p className="py-2 text-center text-sm font-bold text-zinc-400">This game is full.</p>
                ) : (
                  <PrimaryButton type="button" onClick={() => setSheet({ type: 'decks' })}>
                    {isHost ? <Layers className="h-4 w-4" /> : <Users className="h-4 w-4" />}
                    {isHost ? (pool ? 'Add your decks to the pool' : 'Choose your deck') : 'Join game'}
                  </PrimaryButton>
                )}
              </div>
            </div>
          )}
        </>
      ) : (
        <Running
          code={code}
          game={game}
          results={results}
          actions={actions}
          payouts={payouts}
          me={me}
          isHost={isHost}
          index={index}
          activeBounties={activeBounties}
          onOpenMatch={(m) => setSheet({ type: 'match', id: m.id })}
        />
      )}

      {sheet?.type === 'decks' && (
        <DeckChoiceSheet
          decks={decks}
          multi={pool}
          initial={mine?.decks.map((d) => d.id) ?? []}
          title={pool ? 'Decks for the pool' : 'Choose your deck'}
          onSave={saveDecks}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.type === 'wheel' && (
        <MovieWheelSheet
          movies={mine ? (mine.movies ?? []) : accountMovies}
          onChange={saveLobbyWheel}
          name={profile?.username}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.type === 'match' && <LiveMatchSheet code={code} game={game} results={results} actions={actions} matchId={sheet.id} me={me} isHost={isHost} index={index} onClose={() => setSheet(null)} />}
      {sheet?.type === 'host' && <HostMenu code={code} game={game} me={me} onClose={() => setSheet(null)} onDeleted={onClose} />}
      {sheet?.type === 'cast' && canCast && (
        <TvCastSheet
          code={code}
          castState={castState}
          previewOpen={previewOpen}
          onStartCast={(appId) => broadcasterRef.current?.startCast(appId)}
          onStopCast={() => broadcasterRef.current?.stopCast()}
          onSendCommand={(cmd) => broadcasterRef.current?.sendCommand(cmd)}
          onClose={() => setSheet(null)}
        />
      )}
    </Shell>
  );
}

// Re-reads the match from live data so the sheet reflects confirmations as they happen.
function LiveMatchSheet({ code, game, results, actions, matchId, me, isHost, index, onClose }) {
  const st = useMemo(() => deriveGame(game, results, actions), [game, results, actions]);
  const names = useMemo(() => new Map(game.roster.map((p) => [p.uid, p.name])), [game.roster]);
  const match = st.byId.get(matchId);
  if (!match) return null;
  return (
    <MatchSheet
      code={code}
      match={{ ...match, table: match.table }}
      names={names}
      me={me}
      isHost={isHost && game.status === 'running' && match.dealt !== null}
      bestOf={game.settings.bestOf}
      index={index}
      onClose={onClose}
    />
  );
}
