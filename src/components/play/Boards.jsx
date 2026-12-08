import { useEffect, useState } from 'react';
import { Crown } from 'lucide-react';
import { hasSeen, markSeen } from '../../play/seen';
import { MatchClock, LeaderArt, BigTitle, FitText } from './fx';

// Winner grows and glows, loser blurs away (animated the first time this phone sees the result).
function MatchRow({ code, m, names, me, index, settings, onOpen }) {
  const [fresh] = useState(() => Boolean(m.result) && !hasSeen(code, `res:${m.id}`));
  useEffect(() => {
    if (m.result) markSeen(code, `res:${m.id}`);
  }, [code, m.id, m.result]);
  const mine = m.a === me || m.b === me;
  const side = (u, align) => {
    const won = m.winner === u;
    const lost = m.winner && !won;
    const deck = m.decks?.[u];
    return (
      <span
        className={`flex min-w-0 flex-1 items-center gap-2 transition-all duration-700 ${align === 'right' ? 'flex-row-reverse text-right' : ''} ${
          lost ? 'opacity-30 blur-[1px] grayscale' : ''
        }`}
      >
        {deck && <LeaderArt deck={deck} index={index} className="w-8 shrink-0 rounded-md" />}
        <span
          className={`min-w-0 truncate font-black uppercase italic ${
            won ? `text-lg text-amber-300 drop-shadow-[0_0_12px_rgba(250,204,21,0.6)] ${fresh ? 'animate-winner' : ''}` : 'text-base text-white'
          } ${u === me && !won ? 'text-blood-300' : ''}`}
        >
          {names.get(u)}
        </span>
        {won && <Crown className="h-4 w-4 shrink-0 text-amber-300" />}
      </span>
    );
  };
  const live = m.dealt !== null && !m.result;
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(m)}
        className={`w-full rounded-2xl border-2 px-3 py-3 text-left transition active:scale-[0.99] ${
          live ? 'scale-[1.01] border-amber-400 bg-ink-850 shadow-[0_0_24px_rgba(234,179,8,0.25)]' : m.result ? 'border-ink-800 bg-ink-950/60' : 'border-white/10 bg-ink-850'
        } ${mine && !m.result ? 'ring-2 ring-blood-500/60' : ''}`}
      >
        <span className="flex items-center gap-2">
          {side(m.a, 'left')}
          <span className={`shrink-0 text-sm font-black italic ${m.result ? 'text-zinc-700' : 'text-zinc-500'}`}>VS</span>
          {side(m.b, 'right')}
        </span>
        <span className="mt-2 flex items-center justify-between text-[10px] font-black uppercase tracking-widest">
          <span className={live ? 'text-amber-300' : m.result ? 'text-zinc-600' : 'text-zinc-500'}>
            {m.result ? (m.result.auto ? 'Opponent dropped' : m.result.score ? `Won ${m.result.score}` : 'Final') : live ? `Live · Table ${m.table}` : 'Waiting for a table'}
            {m.report && !m.result && <span className="ml-1 text-amber-200">· confirming</span>}
          </span>
          {live && <MatchClock size="sm" dealtAt={m.dealtAt} minutes={settings.matchMinutes} overtime={settings.overtimeMinutes} />}
        </span>
      </button>
    </li>
  );
}

export function MatchList({ title, tone = 'text-zinc-400', matches, ...rest }) {
  if (!matches.length) return null;
  return (
    <section className="space-y-2">
      {title && <h3 className={`px-1 text-sm font-black uppercase italic tracking-[0.2em] ${tone}`}>{title}</h3>}
      <ul className="space-y-2">
        {matches.map((m) => (
          <MatchRow key={m.id} m={m} {...rest} />
        ))}
      </ul>
    </section>
  );
}

export function BracketBoard({ st, game, names, ...rest }) {
  const [showAll, setShowAll] = useState(false);
  const cur = st.current;
  if (!cur) return null;
  const props = { names, settings: game.settings, ...rest };
  const groups = game.settings.doubleElim
    ? [
        ['Winners bracket', 'text-zinc-300', cur.matches.filter((m) => m.bracket === 'Winners')],
        ['Losers bracket', 'text-blood-400 drop-shadow-[0_0_8px_color-mix(in_srgb,var(--color-blood-500)_50%,transparent)]', cur.matches.filter((m) => m.bracket === 'Losers')],
        [null, '', cur.matches.filter((m) => m.bracket !== 'Winners' && m.bracket !== 'Losers')]
      ]
    : [[null, '', cur.matches]];
  const earlier = st.rounds.slice(0, -1).reverse();
  return (
    <div className="space-y-5">
      <BigTitle sub={st.totalRounds ? `of ${st.totalRounds}` : null}>Round {cur.n}</BigTitle>
      {cur.label && (
        <p className="animate-pulse text-center text-3xl font-black uppercase italic tracking-widest text-amber-300 drop-shadow-[0_0_20px_rgba(234,179,8,0.8)]">{cur.label}</p>
      )}
      {groups.map(([title, tone, ms]) => (
        <MatchList key={title ?? 'all'} title={title} tone={tone} matches={ms} {...props} />
      ))}
      {cur.byes.length > 0 && <p className="text-center text-xs font-bold uppercase tracking-widest text-zinc-500">Bye: {cur.byes.map((u) => names.get(u)).join(', ')}</p>}
      {earlier.length > 0 && (
        <div className="space-y-4">
          <button type="button" onClick={() => setShowAll((v) => !v)} className="w-full py-1 text-xs font-bold uppercase tracking-widest text-zinc-500">
            {showAll ? 'Hide earlier rounds' : `Show earlier rounds (${earlier.length})`}
          </button>
          {showAll && earlier.map((r) => <MatchList key={r.n} title={`Round ${r.n}`} matches={r.matches} {...props} />)}
        </div>
      )}
    </div>
  );
}

export function LifeBoard({ st, game, names, me, index }) {
  const deckOf = (k) => st.deckMap.get(k);
  return (
    <div className="space-y-5">
      <BigTitle sub={st.rounds.length ? `After round ${st.rounds.length}` : 'Leaders are lives'}>
        <span className="text-amber-300">Remaining lives</span>
      </BigTitle>
      <div className="grid gap-3">
        {game.roster.map((p) => {
          const lives = st.lives[p.uid] ?? [];
          const out = !lives.length;
          return (
            <div key={p.uid} className={`relative overflow-hidden rounded-3xl border-2 p-4 ${out ? 'scale-[0.98] border-blood-900/60 bg-ink-950 opacity-70' : 'border-white/10 bg-ink-850'} ${p.uid === me ? 'ring-2 ring-blood-500/50' : ''}`}>
              {out && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-blood-950/40">
                  <span className="-rotate-12 rounded-xl border-4 border-blood-600 px-4 py-1 text-3xl font-black tracking-widest text-blood-500 opacity-90">ELIMINATED</span>
                </div>
              )}
              <div className="mb-3 flex items-center justify-between">
                <span className="h-7 max-w-[70%] flex-1 text-left -skew-x-6 text-white">
                  <FitText text={names.get(p.uid)} />
                </span>
                <span className="text-sm font-black text-amber-300">❤️ {lives.length}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {lives.map((k, i) => (
                  <LeaderArt key={`${k}-${i}`} deck={deckOf(k)} index={index} className="w-14 border border-white/20" />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function KothBoard({ st, names, me, index }) {
  const rows = [...st.standings].sort((x, y) => y.wins - x.wins || x.seed - y.seed);
  return (
    <div className="space-y-5">
      <BigTitle sub={`First to ${st.koth.target} wins`}>King of the Hill</BigTitle>
      <ul className="space-y-2">
        {rows.map((r, i) => {
          const king = r.uid === st.koth.king;
          return (
            <li
              key={r.uid}
              className={`flex items-center gap-3 rounded-2xl border-2 p-3 transition-all duration-500 ${
                king ? 'scale-[1.02] border-amber-400 bg-amber-400/10 shadow-[0_0_30px_rgba(234,179,8,0.3)]' : 'border-ink-800 bg-ink-850'
              } ${r.uid === me ? 'ring-2 ring-blood-500/50' : ''}`}
            >
              <span className="w-8 text-center text-xl font-black text-zinc-600">#{i + 1}</span>
              {king && st.koth.kingDeck && <LeaderArt deck={st.koth.kingDeck} index={index} className="w-9 shrink-0 rounded-md" />}
              <span className={`min-w-0 flex-1 truncate text-xl font-black uppercase italic ${king ? 'text-amber-300 drop-shadow-[0_0_10px_#ca8a04]' : 'text-white'}`}>
                {names.get(r.uid)}
              </span>
              {king && <span className="animate-bounce text-2xl">👑</span>}
              <span className={`text-3xl font-black tabular-nums ${king ? 'text-amber-300' : 'text-zinc-500'}`}>
                {r.wins}
                <span className="ml-1 text-xs tracking-widest">PTS</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function MovieBoard({ st, game, names }) {
  const row = st.movie.current;
  const tally = Object.fromEntries(game.roster.map((p) => [p.uid, st.rec[p.uid].wins]));
  return (
    <div className="space-y-5">
      {row?.match.result ? (
        <>
          <div className="text-center">
            <p className="text-xs font-black uppercase tracking-[0.35em] text-zinc-500">Round {row.round} complete</p>
            <h2 className="mt-1 text-4xl font-black uppercase italic">
              <span className="text-amber-300">{names.get(row.match.winner)}</span> wins
            </h2>
          </div>
          <div className="animate-pop-in rounded-[2rem] border-4 border-amber-400 bg-black/70 px-5 py-6 text-center animate-marquee">
            <p className="text-xs font-black uppercase tracking-[0.4em] text-amber-300">🎬 Now showing 🎬</p>
            {row.movie ? (
              <div className="mt-3 h-16 text-white">
                <FitText text={row.movie} />
              </div>
            ) : (
              <p className="mt-3 text-xl italic text-zinc-500">{row.locked ? 'No movie this round' : 'Waiting for the spin…'}</p>
            )}
            {row.movie && <p className="mt-2 text-xs text-zinc-400">From {names.get(row.spinner)}’s wheel</p>}
          </div>
        </>
      ) : (
        <BigTitle sub="Play a game, spin the wheel, watch, repeat">🎬 Movie Night</BigTitle>
      )}
      <div className="grid grid-cols-2 gap-3">
        {game.roster.map((p) => (
          <div key={p.uid} className={`rounded-2xl border-2 p-4 text-center ${row?.match.winner === p.uid ? 'border-amber-400 bg-amber-400/10' : 'border-ink-800 bg-ink-850'}`}>
            <p className="truncate text-lg font-black uppercase italic">{names.get(p.uid)}</p>
            <p className="text-4xl font-black text-amber-300">
              {tally[p.uid]}
              <span className="ml-1 text-xs tracking-widest">{tally[p.uid] === 1 ? 'WIN' : 'WINS'}</span>
            </p>
            <p className="mt-1 text-xs text-zinc-500">{st.movie.remainingFor(p.uid).length} movies left</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CasualBoard({ st, names, me, ...rest }) {
  const busy = new Set(st.live.flatMap((m) => [m.a, m.b]));
  const waiting = st.activeUids.filter((u) => !busy.has(u));
  const recent = st.matches.filter((m) => m.result).slice(-6).reverse();
  return (
    <div className="space-y-5">
      <BigTitle sub={`${st.matches.filter((m) => m.result).length} games played`}>Open play</BigTitle>
      <MatchList title="Live tables" tone="text-amber-300" matches={st.live} names={names} me={me} {...rest} />
      {waiting.length > 0 && (
        <section>
          <h3 className="mb-2 px-1 text-sm font-black uppercase italic tracking-[0.2em] text-zinc-400">Waiting for a table</h3>
          <div className="flex flex-wrap gap-1.5">
            {waiting.map((u) => (
              <span key={u} className={`rounded-full px-3 py-1.5 text-xs font-bold ring-1 ${u === me ? 'bg-blood-500/15 text-blood-300 ring-blood-500/40' : 'bg-ink-800 text-zinc-300 ring-white/10'}`}>
                {names.get(u)}
              </span>
            ))}
          </div>
        </section>
      )}
      <MatchList title="Recent results" matches={recent} names={names} me={me} {...rest} />
    </div>
  );
}
