import { useMemo, useState } from 'react';
import { BarChart3, ChevronDown, Eye, EyeOff, Flame, Plus, ShieldAlert, Sparkles } from 'lucide-react';
import CardImage from '../CardImage';
import { COLOR_DOT } from '../../lib/deck';
import { formatStreak, sortLeaders, sortMatchups, winRateTone } from '../../lib/matchStats';

function FormDots({ form }) {
  if (!form.length) return null;
  // Show oldest → newest left-to-right so the rightmost dot is the latest match.
  const chronological = [...form].reverse();
  return (
    <span className="inline-flex items-center gap-1" aria-label={`Recent form: ${chronological.map((r) => (r === 'win' ? 'W' : 'L')).join(' ')}`}>
      {chronological.map((r, i) => (
        <span
          key={i}
          className={`h-2 w-2 rounded-full ${r === 'win' ? 'bg-emerald-400' : 'bg-rose-400/90'}`}
          title={r === 'win' ? 'Win' : 'Loss'}
        />
      ))}
    </span>
  );
}

function RatioBar({ wins, losses, height = 'h-1.5' }) {
  const total = wins + losses;
  const pct = total > 0 ? (wins / total) * 100 : 0;
  return (
    <div className={`flex w-full overflow-hidden rounded-full bg-rose-500/35 ${height}`}>
      {pct > 0 && <div className="h-full bg-emerald-400 transition-all duration-300" style={{ width: `${pct}%` }} />}
    </div>
  );
}

function MatchupRow({ matchup }) {
  const { card, oppLeaderId, wins, losses, games, winRate, first, second } = matchup;
  const hasOrder = first.games > 0 || second.games > 0;
  return (
    <li className="rounded-xl bg-ink-900/75 p-2.5 ring-1 ring-white/5">
      <div className="flex items-center gap-2.5">
        <span className="relative aspect-[63/88] w-8 shrink-0 overflow-hidden rounded-md ring-1 ring-white/10">
          {card && <CardImage card={card} className="absolute inset-0" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-bold text-white">{card?.name ?? oppLeaderId}</span>
            <span className={`shrink-0 text-xs font-black tabular-nums ${winRateTone(winRate, games)}`}>
              {winRate}%
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-zinc-500">
            <span className="flex items-center gap-1 truncate">
              {card?.colors.map((c) => (
                <span key={c} className={`h-1.5 w-1.5 shrink-0 rounded-full ${COLOR_DOT[c]}`} />
              ))}
              <span>{oppLeaderId}</span>
            </span>
            <span className="shrink-0 tabular-nums">
              <span className="font-bold text-emerald-400">{wins}W</span>
              <span className="mx-0.5 text-zinc-600">–</span>
              <span className="font-bold text-rose-400">{losses}L</span>
              <span className="ml-1 text-zinc-500">({games})</span>
            </span>
          </div>
        </div>
      </div>
      <div className="mt-2">
        <RatioBar wins={wins} losses={losses} height="h-1" />
      </div>
      {hasOrder && (
        <div className="mt-1.5 flex items-center gap-3 text-[10px] text-zinc-500 tabular-nums">
          {first.games > 0 && (
            <span>
              1st: <span className="font-bold text-zinc-300">{first.wins}–{first.losses}</span> ({first.winRate}%)
            </span>
          )}
          {second.games > 0 && (
            <span>
              2nd: <span className="font-bold text-zinc-300">{second.wins}–{second.losses}</span> ({second.winRate}%)
            </span>
          )}
        </div>
      )}
    </li>
  );
}

function LeaderStatCard({ stat, expanded, twoColMatchups, onToggle, onLogForLeader, onHide }) {
  const [matchupSort, setMatchupSort] = useState('most');
  const [hiding, setHiding] = useState(false);

  const orderedMatchups = useMemo(() => sortMatchups(stat.matchups, matchupSort), [stat.matchups, matchupSort]);
  const hasOrder = stat.first.games > 0 || stat.second.games > 0;
  const noActiveDeck = stat.activeDecks.length === 0;

  const handleHide = async () => {
    setHiding(true);
    try {
      await onHide(stat.leaderId);
    } finally {
      setHiding(false);
    }
  };

  return (
    <li className="overflow-hidden rounded-2xl bg-ink-850 ring-1 ring-white/10 transition lg:hover:ring-white/20">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="w-full p-3.5 text-left transition lg:hover:bg-white/[0.02] active:bg-white/[0.02]"
      >
        <div className="flex items-center gap-3">
          <span className="relative aspect-[63/88] w-12 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/15 shadow-md shadow-black/50">
            {stat.displayCard && <CardImage card={stat.displayCard} className="absolute inset-0" />}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-sm font-black text-white">{stat.card?.name ?? stat.leaderId}</p>
                  {noActiveDeck && (
                    <span className="shrink-0 rounded-full bg-zinc-800 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-zinc-400 ring-1 ring-white/10">
                      No deck
                    </span>
                  )}
                </div>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-500">
                  {stat.card?.colors.map((c) => (
                    <span key={c} className={`h-2 w-2 rounded-full ${COLOR_DOT[c]}`} />
                  ))}
                  <span>{stat.leaderId}</span>
                  <span className="text-zinc-700">·</span>
                  <span className="tabular-nums">
                    {stat.games} {stat.games === 1 ? 'game' : 'games'} ({stat.playShare}%)
                  </span>
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <div className="text-right tabular-nums">
                  <p className={`text-base font-black leading-none ${winRateTone(stat.winRate, stat.games)}`}>
                    {stat.winRate}%
                  </p>
                  <p className="mt-1 text-[11px] font-bold text-zinc-400">
                    <span className="text-emerald-400">{stat.wins}W</span>
                    <span className="mx-0.5 text-zinc-600">–</span>
                    <span className="text-rose-400">{stat.losses}L</span>
                  </p>
                </div>
                <ChevronDown
                  className={`h-4 w-4 text-zinc-500 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
                />
              </div>
            </div>

            <div className="mt-2.5 flex items-center gap-2.5">
              <div className="flex-1">
                <RatioBar wins={stat.wins} losses={stat.losses} />
              </div>
              <FormDots form={stat.recentForm} />
            </div>
          </div>
        </div>
      </button>

      {expanded && (
        <div className="space-y-3.5 border-t border-white/5 px-3.5 pb-3.5 pt-3 animate-fade-in">
          {/* Quick highlight strip */}
          <div className="grid grid-cols-2 gap-2">
            {stat.streak && (
              <div className="rounded-xl bg-ink-900/75 px-3 py-2 ring-1 ring-white/5">
                <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-500">
                  <Flame className="h-3 w-3 text-sky-400" /> Streak
                </p>
                <p
                  className={`mt-0.5 text-sm font-black tabular-nums ${
                    stat.streak.type === 'win' ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatStreak(stat.streak)}
                </p>
              </div>
            )}

            <div className="rounded-xl bg-ink-900/75 px-3 py-2 ring-1 ring-white/5">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-500">Matchups faced</p>
              <p className="mt-0.5 text-sm font-black text-white tabular-nums">
                {stat.matchups.length} {stat.matchups.length === 1 ? 'leader' : 'leaders'}
              </p>
            </div>

            {hasOrder && (
              <div className="col-span-2 grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-ink-900/75 px-3 py-2 ring-1 ring-white/5">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-500">Going 1st</p>
                  <p className="mt-0.5 text-xs font-bold tabular-nums">
                    {stat.first.games > 0 ? (
                      <>
                        <span className={winRateTone(stat.first.winRate, stat.first.games)}>{stat.first.winRate}%</span>
                        <span className="ml-1.5 text-zinc-500">
                          ({stat.first.wins}W–{stat.first.losses}L)
                        </span>
                      </>
                    ) : (
                      <span className="text-zinc-600">—</span>
                    )}
                  </p>
                </div>
                <div className="rounded-xl bg-ink-900/75 px-3 py-2 ring-1 ring-white/5">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-500">Going 2nd</p>
                  <p className="mt-0.5 text-xs font-bold tabular-nums">
                    {stat.second.games > 0 ? (
                      <>
                        <span className={winRateTone(stat.second.winRate, stat.second.games)}>{stat.second.winRate}%</span>
                        <span className="ml-1.5 text-zinc-500">
                          ({stat.second.wins}W–{stat.second.losses}L)
                        </span>
                      </>
                    ) : (
                      <span className="text-zinc-600">—</span>
                    )}
                  </p>
                </div>
              </div>
            )}

            {stat.bestMatchup && stat.toughestMatchup && (
              <>
                <div className="rounded-xl bg-emerald-500/8 px-3 py-2 ring-1 ring-emerald-500/20">
                  <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-400">
                    <Sparkles className="h-3 w-3" /> Best vs.
                  </p>
                  <p className="mt-0.5 truncate text-xs font-bold text-white">
                    {stat.bestMatchup.card?.name ?? stat.bestMatchup.oppLeaderId}
                  </p>
                  <p className="text-[11px] font-bold text-emerald-400 tabular-nums">
                    {stat.bestMatchup.wins}W–{stat.bestMatchup.losses}L ({stat.bestMatchup.winRate}%)
                  </p>
                </div>
                <div className="rounded-xl bg-rose-500/8 px-3 py-2 ring-1 ring-rose-500/20">
                  <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.12em] text-rose-400">
                    <ShieldAlert className="h-3 w-3" /> Toughest vs.
                  </p>
                  <p className="mt-0.5 truncate text-xs font-bold text-white">
                    {stat.toughestMatchup.card?.name ?? stat.toughestMatchup.oppLeaderId}
                  </p>
                  <p className="text-[11px] font-bold text-rose-400 tabular-nums">
                    {stat.toughestMatchup.wins}W–{stat.toughestMatchup.losses}L ({stat.toughestMatchup.winRate}%)
                  </p>
                </div>
              </>
            )}
          </div>

          {/* Deck builds breakdown if player used multiple named decks under this leader */}
          {stat.deckBreakdown.length > 1 && (
            <div>
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">By deck list</p>
              <div className="flex flex-wrap gap-1.5">
                {stat.deckBreakdown.map((d) => (
                  <span
                    key={d.name}
                    className="rounded-full bg-ink-900 px-2.5 py-1 text-[11px] font-bold text-zinc-300 ring-1 ring-white/10 tabular-nums"
                  >
                    {d.name} · <span className={winRateTone(d.winRate, d.games)}>{d.wins}–{d.losses}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Opponent leader matchups */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">
                Record vs. leaders ({stat.matchups.length})
              </span>
              {stat.matchups.length >= 4 && (
                <div className="flex items-center gap-1 rounded-lg bg-ink-900 p-0.5 ring-1 ring-white/10">
                  {[
                    ['most', 'Most'],
                    ['best', 'Best'],
                    ['worst', 'Worst']
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setMatchupSort(id)}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition ${
                        matchupSort === id ? 'bg-sky-500 text-white' : 'text-zinc-500 hover:text-zinc-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <ul className={twoColMatchups ? 'space-y-1.5 lg:grid lg:grid-cols-2 lg:gap-2 lg:space-y-0' : 'space-y-1.5'}>
              {orderedMatchups.map((m) => (
                <MatchupRow key={m.oppLeaderId} matchup={m} />
              ))}
            </ul>
          </div>

          {/* Card footer actions */}
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onLogForLeader(stat.leaderId)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-500/15 py-2.5 text-xs font-black text-sky-300 ring-1 ring-sky-500/35 transition hover:bg-sky-500/25 active:scale-[0.98]"
            >
              <Plus className="h-3.5 w-3.5" /> Log match
            </button>
            <button
              type="button"
              disabled={hiding}
              onClick={handleHide}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-ink-800 px-3.5 py-2.5 text-xs font-bold text-zinc-400 ring-1 ring-white/10 transition hover:bg-ink-700 hover:text-zinc-200 active:scale-[0.98] disabled:opacity-50"
            >
              <EyeOff className="h-3.5 w-3.5" /> Hide
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

export default function LeaderStatsSection({ stats, loaded, error, wide = false, onLogForLeader, onHideLeader, onUnhideLeader }) {
  const [sortBy, setSortBy] = useState('most');
  const [expandedId, setExpandedId] = useState(null);
  const [showHidden, setShowHidden] = useState(false);
  const [unhidingId, setUnhidingId] = useState(null);

  const visibleLeaders = useMemo(() => sortLeaders(stats.visibleLeaders, sortBy), [stats.visibleLeaders, sortBy]);
  const { overall, hiddenLeaders, allTotal } = stats;
  const hasOverallOrder = overall.first.games > 0 || overall.second.games > 0;

  const handleUnhide = async (leaderId) => {
    setUnhidingId(leaderId);
    try {
      await onUnhideLeader(leaderId);
    } finally {
      setUnhidingId(null);
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">Leader stats</h3>
        {visibleLeaders.length > 1 && (
          <div className="flex items-center gap-1 rounded-xl bg-ink-850 p-0.5 ring-1 ring-white/10">
            {[
              ['most', 'Most played'],
              ['winrate', 'Win %'],
              ['recent', 'Recent']
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSortBy(id)}
                className={`rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                  sortBy === id ? 'bg-sky-500 text-white' : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {error === 'permission-denied' && (
        <div className="rounded-2xl bg-amber-500/10 p-3.5 text-xs text-amber-200 ring-1 ring-amber-500/30">
          Local match tracking needs the updated <code className="font-mono font-bold">firestore.rules</code> published in Firebase Console.
        </div>
      )}

      {!loaded ? (
        <div className="space-y-2.5">
          <div className="skeleton h-24 rounded-2xl" />
          <div className="skeleton h-24 rounded-2xl" />
        </div>
      ) : allTotal === 0 ? (
        <div className="rounded-2xl bg-ink-850 px-5 py-7 text-center ring-1 ring-white/10">
          <BarChart3 className="mx-auto h-8 w-8 text-sky-400/70" />
          <p className="mt-2.5 text-sm font-bold text-white">No local stats yet</p>
          <p className="mx-auto mt-1 max-w-xs text-xs text-zinc-500">
            Log a win or loss above to track how often you play each leader and your matchup ratios against specific leaders.
          </p>
        </div>
      ) : (
        <>
          {/* Overall summary strip for active (visible) leaders */}
          {overall.games > 0 && (
            <div className="rounded-2xl bg-ink-850 p-3.5 lg:p-4 ring-1 ring-white/10">
              <div className="grid grid-cols-3 divide-x divide-white/5 text-center">
                <div className="px-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-500">Win rate</p>
                  <p className={`mt-0.5 text-xl lg:text-2xl font-black tabular-nums ${winRateTone(overall.winRate, overall.games)}`}>
                    {overall.winRate}%
                  </p>
                  <p className="text-[11px] font-bold text-zinc-400 tabular-nums">
                    {overall.wins}W–{overall.losses}L
                  </p>
                </div>
                <div className="px-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-500">Played</p>
                  <p className="mt-0.5 text-xl lg:text-2xl font-black text-white tabular-nums">{overall.games}</p>
                  <p className="text-[11px] text-zinc-500 tabular-nums">
                    {overall.leaderCount} {overall.leaderCount === 1 ? 'leader' : 'leaders'}
                  </p>
                </div>
                <div className="px-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-500">Form</p>
                  <p
                    className={`mt-0.5 text-xl lg:text-2xl font-black tabular-nums ${
                      overall.streak?.type === 'win'
                        ? 'text-emerald-400'
                        : overall.streak?.type === 'loss'
                          ? 'text-rose-400'
                          : 'text-zinc-400'
                    }`}
                  >
                    {formatStreak(overall.streak)}
                  </p>
                  <div className="mt-1 flex justify-center">
                    <FormDots form={overall.recentForm} />
                  </div>
                </div>
              </div>

              {hasOverallOrder && (
                <div className="mt-3 flex items-center justify-center gap-4 border-t border-white/5 pt-2.5 text-[11px] text-zinc-400 tabular-nums">
                  <span>
                    1st:{' '}
                    {overall.first.games > 0 ? (
                      <strong className={winRateTone(overall.first.winRate, overall.first.games)}>
                        {overall.first.winRate}% ({overall.first.wins}–{overall.first.losses})
                      </strong>
                    ) : (
                      '—'
                    )}
                  </span>
                  <span className="text-zinc-700">·</span>
                  <span>
                    2nd:{' '}
                    {overall.second.games > 0 ? (
                      <strong className={winRateTone(overall.second.winRate, overall.second.games)}>
                        {overall.second.winRate}% ({overall.second.wins}–{overall.second.losses})
                      </strong>
                    ) : (
                      '—'
                    )}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Visible leader cards */}
          {visibleLeaders.length > 0 ? (
            <ul className={wide ? 'space-y-2.5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0' : 'space-y-2.5'}>
              {visibleLeaders.map((stat) => (
                <LeaderStatCard
                  key={stat.leaderId}
                  stat={stat}
                  expanded={expandedId === stat.leaderId}
                  twoColMatchups={!wide}
                  onToggle={() => setExpandedId((cur) => (cur === stat.leaderId ? null : stat.leaderId))}
                  onLogForLeader={onLogForLeader}
                  onHide={onHideLeader}
                />
              ))}
            </ul>
          ) : (
            <div className="rounded-2xl bg-ink-850 px-4 py-5 text-center text-xs text-zinc-400 ring-1 ring-white/10">
              All your tracked leaders are hidden right now. Expand <strong className="text-zinc-200">Hidden leaders</strong> below to bring any back.
            </div>
          )}

          {/* Small Hidden Leaders zone */}
          {hiddenLeaders.length > 0 && (
            <div className="overflow-hidden rounded-2xl bg-ink-850/70 ring-1 ring-white/10">
              <button
                type="button"
                onClick={() => setShowHidden((v) => !v)}
                aria-expanded={showHidden}
                className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-white/[0.02] active:bg-white/[0.02]"
              >
                <span className="flex items-center gap-2 text-xs font-bold text-zinc-400">
                  <EyeOff className="h-4 w-4 text-zinc-500" />
                  Hidden leaders
                  <span className="rounded-full bg-ink-800 px-2 py-0.5 text-[10px] font-black text-zinc-300 tabular-nums">
                    {hiddenLeaders.length}
                  </span>
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-zinc-500 transition-transform duration-200 ${showHidden ? 'rotate-180' : ''}`}
                />
              </button>

              {showHidden && (
                <div className="border-t border-white/5 px-3 pb-3 pt-2 animate-fade-in">
                  <p className="mb-2 px-1 text-[11px] text-zinc-500">
                    Hidden stats keep all their match data safe. Unhide anytime if you pick the leader back up.
                  </p>
                  <ul className="space-y-1.5 lg:grid lg:grid-cols-2 lg:gap-2 lg:space-y-0">
                    {hiddenLeaders.map((stat) => (
                      <li
                        key={stat.leaderId}
                        className="flex items-center gap-2.5 rounded-xl bg-ink-900/75 p-2 ring-1 ring-white/5"
                      >
                        <span className="relative aspect-[63/88] w-8 shrink-0 overflow-hidden rounded-md ring-1 ring-white/10">
                          {stat.displayCard && <CardImage card={stat.displayCard} className="absolute inset-0" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-xs font-bold text-zinc-200">
                              {stat.card?.name ?? stat.leaderId}
                            </p>
                            {stat.activeDecks.length > 0 && (
                              <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                                Deck active
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-500 tabular-nums">
                            {stat.wins}W–{stat.losses}L ({stat.winRate}%) · {stat.games}{' '}
                            {stat.games === 1 ? 'game' : 'games'}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={unhidingId === stat.leaderId}
                          onClick={() => handleUnhide(stat.leaderId)}
                          className="flex shrink-0 items-center gap-1 rounded-xl bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-bold text-sky-300 ring-1 ring-sky-500/35 transition hover:bg-sky-500/25 active:scale-95 disabled:opacity-50"
                        >
                          <Eye className="h-3.5 w-3.5" /> Unhide
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
