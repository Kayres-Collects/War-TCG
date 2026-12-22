import { Film, Sparkles, Trophy } from 'lucide-react';
import { LeaderArt } from '../components/play/fx';
import { leaderGradient } from '../play/fxUtils';

export default function TvMovieView({ st, names, index }) {
  const movie = st.movie;
  const current = movie?.current ?? null;
  const match = current?.match ?? st.live[0] ?? null;
  const lockedMovies = (movie?.rows ?? []).filter((r) => r.movie);

  const deckA = match?.decks?.[match.a];
  const deckB = match?.decks?.[match.b];
  const cardA = deckA ? index.byId.get(deckA.leader) : null;
  const cardB = deckB ? index.byId.get(deckB.leader) : null;

  return (
    <div className="flex h-full w-full flex-col gap-5 overflow-hidden px-6 py-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Film className="h-6 w-6 text-pink-400" />
          <h2 className="text-2xl font-black uppercase italic tracking-[0.15em] text-white">
            Movie Night · Game {current?.round ?? 1}
          </h2>
        </div>
        {lockedMovies.length > 0 && (
          <span className="rounded-full bg-pink-500/20 px-4 py-1 text-xs font-black uppercase tracking-wider text-pink-200 ring-1 ring-pink-400/40">
            {lockedMovies.length} {lockedMovies.length === 1 ? 'Movie' : 'Movies'} Locked
          </span>
        )}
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
    </div>
  );
}
