import { useMemo, useState } from 'react';
import { History, Trash2 } from 'lucide-react';
import Sheet from '../Sheet';
import CardImage from '../CardImage';
import { useCardDb } from '../../hooks/useCardDb';
import { buildCardIndex, leaderDisplay } from '../../lib/inventory';
import { baseLeaderId } from '../../lib/matchStats';

export default function MatchHistorySheet({ logs = [], onDelete, onClose }) {
  const { cards } = useCardDb();
  const index = useMemo(() => buildCardIndex(cards), [cards]);
  const [filterLeader, setFilterLeader] = useState('all');
  const [confirmId, setConfirmId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const leaderTabs = useMemo(() => {
    const seen = new Map();
    for (const l of logs) {
      const id = baseLeaderId(l.leader, index);
      if (!id || seen.has(id)) continue;
      seen.set(id, { id, name: index.byId.get(id)?.name ?? id });
    }
    return [...seen.values()];
  }, [logs, index]);

  const filtered = useMemo(
    () => (filterLeader === 'all' ? logs : logs.filter((l) => baseLeaderId(l.leader, index) === filterLeader)),
    [logs, filterLeader, index]
  );

  const handleDelete = async (id) => {
    if (confirmId !== id) {
      setConfirmId(id);
      return;
    }
    setDeletingId(id);
    try {
      await onDelete(id);
    } finally {
      setDeletingId(null);
      setConfirmId(null);
    }
  };

  return (
    <Sheet label="Match history" accent="blue" onClose={onClose}>
      <div className="space-y-4 pt-2">
        <div className="text-center">
          <h2 className="text-2xl font-black tracking-tight">Match history</h2>
          <p className="mt-1 text-sm text-zinc-400">
            {logs.length} {logs.length === 1 ? 'game' : 'games'} logged
          </p>
        </div>

        {leaderTabs.length > 1 && (
          <div className="-mx-5 flex gap-1.5 overflow-x-auto no-scrollbar px-5">
            <button
              type="button"
              onClick={() => setFilterLeader('all')}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition ${
                filterLeader === 'all' ? 'bg-sky-500 text-white ring-sky-400' : 'bg-ink-800 text-zinc-300 ring-white/10'
              }`}
            >
              All ({logs.length})
            </button>
            {leaderTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterLeader(t.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition ${
                  filterLeader === t.id ? 'bg-sky-500 text-white ring-sky-400' : 'bg-ink-800 text-zinc-300 ring-white/10'
                }`}
              >
                {t.name}
              </button>
            ))}
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="py-10 text-center text-zinc-500">
            <History className="mx-auto h-8 w-8" />
            <p className="mt-2 text-sm">No local matches logged yet.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {filtered.map((log) => {
              const selfCard = leaderDisplay(index, baseLeaderId(log.leader, index), log.leaderArt);
              const oppCard = index.byId.get(baseLeaderId(log.oppLeader, index)) ?? null;
              const isWin = log.result === 'win';
              const confirming = confirmId === log.id;
              return (
                <li
                  key={log.id}
                  className="flex items-center gap-2.5 rounded-2xl bg-ink-850 p-2.5 ring-1 ring-white/10"
                >
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl text-xs font-black ${
                      isWin ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {isWin ? 'W' : 'L'}
                  </span>

                  <div className="flex shrink-0 items-center -space-x-2">
                    <span className="relative aspect-[63/88] w-8 overflow-hidden rounded-md ring-1 ring-white/15">
                      {selfCard && <CardImage card={selfCard} className="absolute inset-0" />}
                    </span>
                    <span className="relative aspect-[63/88] w-8 overflow-hidden rounded-md ring-1 ring-white/15">
                      {oppCard && <CardImage card={oppCard} className="absolute inset-0" />}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">
                      {log.deckName || selfCard?.name || log.leader}{' '}
                      <span className="font-normal text-zinc-500">vs</span>{' '}
                      {oppCard?.name ?? log.oppLeader}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                      {log.playedAt && <span>{log.playedAt}</span>}
                      {log.turnOrder && (
                        <span className="rounded bg-ink-800 px-1.5 py-0.5 text-[10px] font-bold text-zinc-300">
                          {log.turnOrder === 'first' ? '1st' : '2nd'}
                        </span>
                      )}
                      {log.note && <span className="truncate text-zinc-400">· {log.note}</span>}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={deletingId === log.id}
                    onClick={() => handleDelete(log.id)}
                    aria-label={confirming ? 'Confirm delete match' : 'Delete match'}
                    className={`shrink-0 rounded-xl px-2 py-1.5 text-[11px] font-bold transition active:scale-95 ${
                      confirming
                        ? 'bg-rose-500/25 text-rose-300 ring-1 ring-rose-500/50'
                        : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    {confirming ? 'Delete?' : <Trash2 className="h-4 w-4" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
