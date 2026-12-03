import { useState } from 'react';
import Sheet from '../Sheet';
import { useAuth } from '../../auth/context';
import { useMovieWheel } from '../../hooks/useMovieWheel';
import { MODES, defaultSwissRounds, modeInfo, ownOnly, poolOnly, singleTable, twoPlayerOnly } from '../../lib/play';
import { createGame } from '../../lib/games';
import { MovieWheelSheet } from './Movie';
import { ErrorNote, PrimaryButton } from '../auth/fields';
import { ChoicePills, FieldLabel, QtyStepper } from '../inventory/parts';

function Toggle({ label, hint, value, onChange, disabled }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!value)}
      aria-pressed={value}
      className={`flex w-full items-center gap-3 rounded-2xl p-3.5 text-left ring-1 transition disabled:opacity-35 ${value ? 'bg-amber-400/10 ring-amber-400/60' : 'bg-ink-850 ring-white/10'}`}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-black uppercase italic tracking-wide">{label}</span>
        {hint && <span className="block text-xs text-zinc-400">{hint}</span>}
      </span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${value ? 'bg-amber-400' : 'bg-ink-600'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${value ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
    </button>
  );
}

function StepRow({ label, hint, children }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-ink-850 p-3.5 ring-1 ring-white/10">
      <span>
        <span className="block text-sm font-bold">{label}</span>
        {hint && <span className="text-xs text-zinc-500">{hint}</span>}
      </span>
      {children}
    </div>
  );
}

export default function HostSheet({ onCreated, onClose }) {
  const { user, profile } = useAuth();
  const { movies: wheelMovies, saveMovies: saveWheelMovies } = useMovieWheel();
  const [mode, setMode] = useState('lgs');
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [tables, setTables] = useState(2);
  const [decks, setDecks] = useState('own');
  const [doubleElim, setDoubleElim] = useState(false);
  const [leaderElim, setLeaderElim] = useState(false);
  const [swissRounds, setSwissRounds] = useState(null);
  const [kothTarget, setKothTarget] = useState(3);
  const [longDraft, setLongDraft] = useState(true);
  const [movieChoose, setMovieChoose] = useState(false);
  const [loserSpins, setLoserSpins] = useState(false);
  const [matchMinutes, setMatchMinutes] = useState(30);
  const [overtimeMinutes, setOvertimeMinutes] = useState(5);
  const [bestOf, setBestOf] = useState(1);
  const [stakes, setStakes] = useState('fun');
  const [wheelOpen, setWheelOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isLgs = mode === 'lgs';
  const isMovie = mode === 'movie';
  const deckMode = poolOnly(mode) ? 'pool' : ownOnly(mode) ? 'own' : decks;
  const players = twoPlayerOnly(mode) ? 2 : maxPlayers;
  const canLeaderElim = deckMode === 'pool' && ['bracket', 'swiss', 'casual'].includes(mode);
  const info = modeInfo(mode);

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const code = await createGame({
        uid: user.uid,
        username: profile.username,
        settings: {
          mode,
          maxPlayers: players,
          tables: singleTable(mode) ? 1 : tables,
          decks: deckMode,
          bestOf: isLgs ? 1 : bestOf,
          doubleElim: mode === 'bracket' && doubleElim,
          leaderElim: canLeaderElim && leaderElim,
          swissRounds: mode === 'swiss' ? swissRounds : null,
          kothTarget,
          longDraft: mode === 'life' && longDraft,
          movieChoose: isMovie && deckMode === 'pool' && movieChoose,
          loserSpins: isMovie && loserSpins,
          matchMinutes,
          overtimeMinutes: matchMinutes ? overtimeMinutes : 0,
          stakes
        }
      });
      onCreated(code);
    } catch {
      setError('Couldn’t create the game. Check your connection and try again.');
      setBusy(false);
    }
  };

  const movieDeckValue = deckMode === 'own' ? 'own' : movieChoose ? 'choose' : 'random';

  return (
    <>
      <Sheet label="Host a game" onClose={onClose}>
        <div className="space-y-6 pt-2">
          <h2 className="-skew-x-6 text-center text-3xl font-black uppercase italic tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-blood-500 via-amber-400 to-blood-500">
            {isLgs ? 'LGS match' : 'Tournament setup'}
          </h2>

          <div>
            <FieldLabel>Stakes</FieldLabel>
            <ChoicePills
              options={[
                { value: 'fun', label: '🎉 Just for fun' },
                { value: 'bounty', label: '💰 For bounties' }
              ]}
              value={stakes}
              onChange={setStakes}
            />
            <p className="mt-1.5 px-1 text-xs text-zinc-500">
              {stakes === 'bounty'
                ? 'Every match is for real: the winner claims the loser’s whole bounty, the loser drops 5% of theirs (never below ฿1).'
                : 'No berries on the line.'}
            </p>
          </div>

          <div>
            <FieldLabel>Game mode</FieldLabel>
            <div className="grid grid-cols-2 gap-2">
              {MODES.map((m) => {
                const featured = m.id === 'lgs';
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    aria-pressed={active}
                    className={`rounded-2xl p-3 text-left ring-2 transition active:scale-[0.98] ${
                      featured ? 'col-span-2 flex items-center gap-3' : ''
                    } ${
                      active ? 'bg-amber-400/10 ring-amber-400 shadow-[0_0_24px_rgba(234,179,8,0.25)]' : 'bg-ink-850 ring-white/10'
                    }`}
                  >
                    <span className={featured ? 'text-3xl leading-none' : 'text-2xl'}>{m.emoji}</span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm font-black uppercase italic ${featured ? '' : 'mt-1'} ${active ? 'text-amber-300' : 'text-white'}`}>
                        {m.label}
                      </span>
                      {featured && (
                        <span className="mt-0.5 block text-[11px] font-semibold text-zinc-400">
                          1v1 · 1 round · Best of 1 · Auto-saves to Local Results
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 px-1 text-xs text-zinc-400">{info.blurb}</p>
          </div>

          {isLgs ? (
            <div className="rounded-2xl bg-sky-500/10 p-3.5 text-xs text-sky-200 ring-1 ring-sky-400/30">
              <p className="font-bold text-sky-300">2 players · 1 table · 1 round · Best of 1 · Own decks</p>
              <p className="mt-1 text-zinc-300">
                When the match result is confirmed, it automatically saves to both players’ Local Results stats and history.
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <FieldLabel>Mode options</FieldLabel>
                {mode === 'bracket' && (
                  <Toggle label="Double elimination" hint="Activates a losers bracket. Losers fight for a shot at the Grand Finals." value={doubleElim} onChange={setDoubleElim} />
                )}
                {mode === 'swiss' && (
                  <StepRow label="Rounds">
                    <QtyStepper value={swissRounds ?? defaultSwissRounds(players)} onChange={setSwissRounds} min={1} max={15} />
                  </StepRow>
                )}
                {mode === 'koth' && (
                  <StepRow label="First to" hint="Wins needed to be crowned">
                    <QtyStepper value={kothTarget} onChange={setKothTarget} min={1} max={20} />
                  </StepRow>
                )}
                {mode === 'life' && <Toggle label="Long draft" hint="Animate each life being rolled and dealt to its player." value={longDraft} onChange={setLongDraft} />}
                {isMovie && (
                  <>
                    <button
                      type="button"
                      onClick={() => setWheelOpen(true)}
                      className="flex w-full items-center gap-3 rounded-2xl border-2 border-pink-500/40 bg-pink-500/10 p-3.5 text-left transition hover:bg-pink-500/15 active:scale-[0.98]"
                    >
                      <span className="text-2xl leading-none">🎡</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-black uppercase italic tracking-wide text-pink-300">Movie wheel</span>
                        <span className="block text-xs text-zinc-300">
                          {wheelMovies.length
                            ? `${wheelMovies.length} ${wheelMovies.length === 1 ? 'movie' : 'movies'} saved to your account`
                            : 'Add movies — saved to your account'}
                        </span>
                      </span>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-black ${wheelMovies.length ? 'bg-pink-500/20 text-pink-200' : 'bg-blood-500/20 text-blood-300'}`}>
                        {wheelMovies.length ? 'Edit' : 'Set up'}
                      </span>
                    </button>
                    <div>
                      <p className="mb-1.5 px-1 text-xs font-bold text-zinc-400">Decks each round</p>
                      <ChoicePills
                        options={[
                          { value: 'random', label: '🎲 Random from pool' },
                          { value: 'choose', label: '✋ Choose from pool' },
                          { value: 'own', label: 'Own decks' }
                        ]}
                        value={movieDeckValue}
                        onChange={(v) => {
                          setDecks(v === 'own' ? 'own' : 'pool');
                          setMovieChoose(v === 'choose');
                        }}
                      />
                    </div>
                    <Toggle label="Loser spins instead" hint="The loser of each round spins their wheel." value={loserSpins} onChange={setLoserSpins} />
                  </>
                )}
                {!isMovie && !poolOnly(mode) && (
                  <div>
                    <p className="mb-1.5 px-1 text-xs font-bold text-zinc-400">Decks</p>
                    <ChoicePills
                      options={[
                        { value: 'own', label: 'Bring your own deck' },
                        { value: 'pool', label: '🎲 Deck Pool' }
                      ]}
                      value={decks}
                      onChange={setDecks}
                    />
                    <p className="mt-1.5 px-1 text-xs text-zinc-500">
                      {decks === 'pool' ? 'Everyone adds decks to a shared pool. Each match deals random leaders with a slot-machine reveal.' : 'Everyone plays the deck they pick when joining.'}
                    </p>
                  </div>
                )}
                {poolOnly(mode) && <p className="px-1 text-xs text-zinc-500">Life Mode always uses a shared Deck Pool; it’s split evenly between players.</p>}
                {canLeaderElim && <Toggle label="Leader elimination" hint="When a leader loses, it’s permanently removed from the pool." value={leaderElim} onChange={setLeaderElim} />}
              </div>

              <div className="space-y-2">
                <FieldLabel>Table setup</FieldLabel>
                {!twoPlayerOnly(mode) && (
                  <StepRow label="Players" hint="Including you">
                    <QtyStepper value={maxPlayers} onChange={setMaxPlayers} min={2} max={64} />
                  </StepRow>
                )}
                {!singleTable(mode) && (
                  <StepRow label="Tables" hint="Matches played at once">
                    <QtyStepper value={tables} onChange={setTables} min={1} max={32} />
                  </StepRow>
                )}
                {singleTable(mode) && <p className="px-1 text-xs text-zinc-500">{isMovie ? '2 players at 1 table.' : 'One match at a time, at 1 table.'}</p>}
              </div>
            </>
          )}

          <div className="space-y-2">
            <FieldLabel>Match timer</FieldLabel>
            <StepRow label="Timer" hint={matchMinutes ? `${matchMinutes} minutes` : 'Off'}>
              <QtyStepper value={matchMinutes} onChange={setMatchMinutes} min={0} max={120} step={5} />
            </StepRow>
            {matchMinutes > 0 && (
              <StepRow label="Overtime" hint={`${overtimeMinutes} minutes`}>
                <QtyStepper value={overtimeMinutes} onChange={setOvertimeMinutes} min={0} max={30} />
              </StepRow>
            )}
            {!isLgs && (
              <ChoicePills
                options={[
                  { value: 1, label: 'Best of 1' },
                  { value: 3, label: 'Best of 3' }
                ]}
                value={bestOf}
                onChange={setBestOf}
              />
            )}
          </div>

          <ErrorNote>{error}</ErrorNote>
          <PrimaryButton type="button" loading={busy} onClick={create}>
            {isMovie ? 'Start movie night lobby 🎬' : isLgs ? 'Create LGS match' : 'Create game'}
          </PrimaryButton>
        </div>
      </Sheet>
      {wheelOpen && (
        <MovieWheelSheet
          movies={wheelMovies}
          onChange={saveWheelMovies}
          name={profile?.username}
          onClose={() => setWheelOpen(false)}
        />
      )}
    </>
  );
}
