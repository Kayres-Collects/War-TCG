import { useCallback, useEffect, useRef, useState } from 'react';
import { Film, Sparkles, Trophy } from 'lucide-react';
import { getMatchConfirmStatus } from '../lib/tvCast';
import { LeaderArt } from '../components/play/fx';
import { leaderGradient } from '../play/fxUtils';
import TvMatchSpotlight from './TvMatchSpotlight';
import TvMatchTimer from './TvMatchTimer';

export default function TvMovieView({ game, st, actions = [], names, index, allDecks = [], command }) {
  const movie = st.movie;
  const current = movie?.current ?? null;
  const match = current?.match ?? st.live[0] ?? null;
  const lockedMovies = (movie?.rows ?? []).filter((r) => r.movie);

  const isPool = game?.settings?.decks === 'pool' && !game?.settings?.movieChoose;
  const matchReady = Boolean(match && !match.result && match.decks?.[match.a] && match.decks?.[match.b]);

  const [showSpotlight, setShowSpotlight] = useState(matchReady);
  const seenMatchIdRef = useRef(matchReady ? match.id : null);
  const lastCmdTsRef = useRef(0);

  // Trigger Deck Pool spin / Leader lock-in spotlight before every newly dealt round (including after a movie finishes)
  useEffect(() => {
    if (!matchReady || !match) return;
    if (seenMatchIdRef.current === match.id) return;
    seenMatchIdRef.current = match.id;
    const t = setTimeout(() => setShowSpotlight(true), 0);
    return () => clearTimeout(t);
  }, [matchReady, match]);

  // Host remote commands
  useEffect(() => {
    if (!command || command.ts === lastCmdTsRef.current) return;
    lastCmdTsRef.current = command.ts;
    const t = setTimeout(() => {
      if (command.cmd === 'next') {
        setShowSpotlight(false);
      } else if (command.cmd === 'replay' && matchReady) {
        setShowSpotlight(true);
      }
    }, 0);
    return () => clearTimeout(t);
  }, [command, matchReady]);

  const handleSpotlightDone = useCallback(() => {
    setShowSpotlight(false);
  }, []);

  const deckA = match?.decks?.[match.a];
  const deckB = match?.decks?.[match.b];
  const cardA = deckA ? index.byId.get(deckA.leader) : null;
  const cardB = deckB ? index.byId.get(deckB.leader) : null;

  return (
    <div className="relative flex h-full w-full flex-col gap-5 overflow-hidden px-6 py-5">
      <div className="grid grid-cols-3 items-center gap-3">
        <div className="flex items-center gap-3">
          <Film className="h-6 w-6 shrink-0 text-pink-400" />
          <h2 className="truncate text-2xl font-black uppercase italic tracking-[0.15em] text-white">
            Movie Night · Game {current?.round ?? 1}
          </h2>
        </div>
        <div className="flex justify-center">
          {match && !match.result && !showSpotlight && (
            <TvMatchTimer
              key={match.id}
              liveMatches={[match]}
              actions={actions}
              minutes={game?.settings?.matchMinutes}
              overtime={game?.settings?.overtimeMinutes}
            />
          )}
        </div>
        <div className="flex justify-end">
          {lockedMovies.length > 0 && (
            <span className="rounded-full bg-pink-500/20 px-4 py-1 text-xs font-black uppercase tracking-wider text-pink-200 ring-1 ring-pink-400/40">
              {lockedMovies.length} {lockedMovies.length === 1 ? 'Movie' : 'Movies'} Locked
            </span>
          )}
        </div>
      </div>

      {/* Main 1v1 Matchup */}
      {match ? (
        <div className="relative grid flex-1 grid-cols-2 overflow-hidden rounded-3xl ring-1 ring-white/15 shadow-2xl">
          {[
            { uid: match.a, deck: deckA, card: cardA },
            { uid: match.b, deck: deckB, card: cardB }
          ].map((side) => {
            const won = match.winner === side.uid;
            return (
              <div
                key={side.uid}
                className="relative flex flex-col items-center justify-center gap-4 p-6 text-center"
                style={side.card ? leaderGradient(side.card) : { backgroundColor: '#16161c' }}
              >
                <div className="pointer-events-none absolute inset-0 bg-black/50" />
                <div className="relative z-10 flex flex-col items-center gap-3">
                  {won && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/25 px-4 py-1 text-xs font-black uppercase tracking-widest text-amber-200 ring-1 ring-amber-400/50">
                      <Trophy className="h-3.5 w-3.5" /> Winner
                    </span>
                  )}
                  <LeaderArt
                    deck={side.deck}
                    index={index}
                    className="w-40 lg:w-52 rounded-2xl border-4 border-white/30 shadow-2xl"
                  />
                  <p className="text-3xl font-black text-white drop-shadow">{names.get(side.uid)}</p>
                  <p className="rounded-full bg-black/70 px-4 py-1 text-sm font-bold text-zinc-200 ring-1 ring-white/15">
                    {side.deck?.name ?? 'Choosing deck…'}
                  </p>
                </div>
              </div>
            );
          })}
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <span className="-rotate-12 rounded-2xl bg-black/85 px-5 py-2 text-5xl font-black italic text-white ring-2 ring-white/25 shadow-2xl">
              <span className="text-pink-500">V</span>S
            </span>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center rounded-3xl bg-ink-850/80 text-lg font-bold text-zinc-400 ring-1 ring-white/10">
          Setting up Movie Night…
        </div>
      )}

      {/* Current Wheel Spin / Locked Lineup */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink-850/90 px-5 py-3 ring-1 ring-white/10">
        {current?.movie ? (
          <div className="flex items-center gap-2 text-sm font-black text-pink-200">
            <Sparkles className="h-4 w-4 text-pink-400" />
            Selected for Game {current.round}: <span className="text-white">{current.movie}</span>
          </div>
        ) : current?.spin?.data?.movie ? (
          <div className="flex items-center gap-2 text-sm font-black text-amber-200">
            <Film className="h-4 w-4 text-amber-300" />
            {names.get(current.spinner)} spun: <span className="text-white">{current.spin.data.movie}</span>
          </div>
        ) : current?.spinner ? (
          <div className="flex items-center gap-2 text-sm font-bold text-pink-300">
            <Film className="h-4 w-4" />
            {names.get(current.spinner)} is spinning the movie wheel…
          </div>
        ) : (
          <div className="text-sm font-bold text-zinc-400">
            Winner spins the movie wheel after the match!
          </div>
        )}

        {lockedMovies.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {lockedMovies.map((r) => (
              <span
                key={r.round}
                className="rounded-full bg-pink-500/20 px-3 py-1 text-xs font-black text-pink-200 ring-1 ring-pink-400/35"
              >
                #{r.round} {r.movie}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Pre-round Deck Pool Spin / Leader Lock-In Spotlight (waits for both phones to confirm) */}
      {showSpotlight && matchReady && match && (
        <TvMatchSpotlight
          key={match.id}
          match={match}
          names={names}
          index={index}
          allDecks={allDecks}
          label={`Movie Night · Game ${match.round ?? current?.round ?? 1}`}
          subtitle={isPool ? 'Deck Pool Leader Roll · Confirm on Phone' : 'Locked-In Leaders · Confirm on Phone'}
          spin={isPool}
          waitForConfirm
          confirmStatus={getMatchConfirmStatus(actions, match)}
          onDone={handleSpotlightDone}
        />
      )}
    </div>
  );
}
