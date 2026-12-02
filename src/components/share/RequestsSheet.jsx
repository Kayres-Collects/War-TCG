import { useEffect, useMemo, useState } from 'react';
import { Bell, Check, Copy, Trash2 } from 'lucide-react';
import Sheet from '../Sheet';
import { useCardDb } from '../../hooks/useCardDb';
import { useInventory } from '../../inventory/context';
import { buildCardIndex, conditionShort } from '../../lib/inventory';
import { timeAgo } from '../../lib/share';
import { ItemThumb } from '../inventory/parts';

// Request items are written by other players, so coerce everything before rendering.
const clean = (it) => ({
  card: typeof it?.card === 'string' ? it.card : null,
  num: String(it?.num ?? '').slice(0, 20),
  name: String(it?.name ?? '').slice(0, 80),
  variant: it?.variant === 'Foil' ? 'Foil' : 'Normal',
  cond: String(it?.cond ?? 'Near Mint').slice(0, 30),
  section: String(it?.section ?? '').slice(0, 40),
  qty: Math.max(0, Math.floor(Number(it?.qty) || 0))
});

function RequestCard({ request, index, ownedByCard, onDismiss }) {
  const [copied, setCopied] = useState(false);
  const items = request.items.map(clean).filter((i) => i.qty > 0);
  const total = items.reduce((n, i) => n + i.qty, 0);

  const copy = async () => {
    const lines = items.map((i) => `${i.qty}x ${i.name} (${i.card || i.num}${i.variant === 'Foil' ? ', Foil' : ''}, ${conditionShort(i.cond)})`);
    await navigator.clipboard?.writeText(`${request.fromName} wants:\n${lines.join('\n')}`).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <li className={`overflow-hidden rounded-2xl ring-1 ${request.read ? 'bg-ink-850 ring-white/10' : 'bg-blood-500/10 ring-blood-500/40'}`}>
      <div className="flex items-center gap-3 px-4 pt-3.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blood-500 to-blood-700 text-sm font-black text-white">
          {(request.fromName?.[0] ?? '?').toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm">
            <span className="font-black">{request.fromName}</span>
            <span className="text-zinc-400"> wants {total} {total === 1 ? 'card' : 'cards'}</span>
          </p>
          <p className="text-[11px] text-zinc-500">{timeAgo(request.createdAt)}</p>
        </div>
        {!request.read && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-blood-500" aria-label="New" />}
      </div>

      <ul className="mt-3 space-y-1.5 px-3">
        {items.map((it, i) => {
          const card = it.card ? index.byId.get(it.card) : null;
          const owned = it.card ? ownedByCard.get(it.card) ?? 0 : null;
          return (
            <li key={i} className="flex items-center gap-2.5 rounded-xl bg-black/20 p-1.5">
              <ItemThumb card={card} item={it} className="aspect-[63/88] w-9 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold">{card?.name ?? it.name}</p>
                <p className="flex flex-wrap items-center gap-x-1.5 text-[10px] text-zinc-500">
                  <span className="font-bold text-blood-400">{it.card || it.num}</span>
                  {it.variant === 'Foil' && <span className="font-bold text-amber-300">Foil</span>}
                  <span>{conditionShort(it.cond)}</span>
                  {it.section && <span className="truncate">· {it.section}</span>}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-black tabular-nums">×{it.qty}</p>
                {owned !== null && (
                  <p className={`text-[10px] font-semibold ${owned >= it.qty ? 'text-zinc-500' : 'text-amber-300'}`}>you have {owned}</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 grid grid-cols-2 border-t border-white/5">
        <button type="button" onClick={copy} className="flex items-center justify-center gap-1.5 py-3 text-xs font-bold text-zinc-300 active:bg-white/5">
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy list'}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="flex items-center justify-center gap-1.5 border-l border-white/5 py-3 text-xs font-bold text-blood-300 active:bg-white/5"
        >
          <Trash2 className="h-3.5 w-3.5" /> Dismiss
        </button>
      </div>
    </li>
  );
}

export default function RequestsSheet({ requests, onClose }) {
  const { cards } = useCardDb();
  const { ownedByCard } = useInventory();
  const index = useMemo(() => buildCardIndex(cards), [cards]);
  // Snapshot which ones were unread when opened, so the highlight stays while you look.
  const [unreadAtOpen] = useState(() => new Set(requests.list.filter((r) => !r.read).map((r) => r.id)));
  const { markAllRead } = requests;

  useEffect(() => {
    markAllRead().catch(() => {});
  }, [markAllRead]);

  return (
    <Sheet label="Requests" onClose={onClose}>
      <div className="space-y-4 pt-2">
        <div className="text-center">
          <h2 className="text-2xl font-black tracking-tight">Requests</h2>
          <p className="mt-1 text-sm text-zinc-400">Cards friends want from your shared inventory.</p>
        </div>
        {requests.list.length === 0 ? (
          <div className="py-10 text-center text-zinc-500">
            <Bell className="mx-auto h-8 w-8" />
            <p className="mt-2 text-sm">No requests yet. Share your inventory from the Inventory tab.</p>
          </div>
        ) : (
          <ul className="space-y-3">
            {requests.list.map((r) => (
              <RequestCard
                key={r.id}
                request={{ ...r, read: !unreadAtOpen.has(r.id) }}
                index={index}
                ownedByCard={ownedByCard}
                onDismiss={() => requests.dismiss(r.id).catch(() => {})}
              />
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
