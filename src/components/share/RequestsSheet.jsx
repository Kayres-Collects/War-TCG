import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Bell,
  Check,
  Copy,
  Eye,
  Layers,
  Megaphone,
  Sparkles,
  Swords,
  Trash2,
  TrendingDown,
  TrendingUp,
  UserPlus,
  X,
  Zap
} from 'lucide-react';
import Sheet from '../Sheet';
import Avatar from '../auth/Avatar';
import CardImage from '../CardImage';
import { useAuth } from '../../auth/context';
import { useCardDb } from '../../hooks/useCardDb';
import { formatPrice } from '../../hooks/usePrices';
import { useInventory } from '../../inventory/context';
import { buildCardIndex, conditionShort } from '../../lib/inventory';
import { berries } from '../../lib/bounty';
import { acceptFriendRequest, removeFriendship } from '../../lib/friends';
import { formatPriceDelta, formatPricePct } from '../../lib/priceWatch';
import { timeAgo } from '../../lib/share';
import { ItemThumb } from '../inventory/parts';

const KIND_STYLE = {
  event: {
    label: 'Event',
    icon: Sparkles,
    badge: 'bg-amber-400/20 text-amber-300 ring-amber-400/35',
    iconWrap: 'bg-amber-400/20 text-amber-300',
    unreadCard: 'bg-amber-400/10 ring-amber-400/40'
  },
  feature: {
    label: 'Update',
    icon: Zap,
    badge: 'bg-emerald-500/20 text-emerald-300 ring-emerald-500/35',
    iconWrap: 'bg-emerald-500/20 text-emerald-300',
    unreadCard: 'bg-emerald-500/10 ring-emerald-500/40'
  },
  message: {
    label: 'Announcement',
    icon: Megaphone,
    badge: 'bg-sky-500/20 text-sky-300 ring-sky-400/35',
    iconWrap: 'bg-sky-500/20 text-sky-300',
    unreadCard: 'bg-sky-500/10 ring-sky-400/40'
  },
  deck_removed: {
    label: 'Deck Backup',
    icon: Layers,
    badge: 'bg-fuchsia-500/20 text-fuchsia-300 ring-fuchsia-400/35',
    iconWrap: 'bg-fuchsia-500/20 text-fuchsia-300',
    unreadCard: 'bg-fuchsia-500/10 ring-fuchsia-400/40'
  }
};

const INVITE_STYLE = {
  game: {
    label: 'Game Invite',
    action: 'Join game',
    icon: Swords,
    badge: 'bg-blood-500/20 text-blood-300 ring-blood-500/35',
    iconWrap: 'bg-blood-500/20 text-blood-300',
    unreadCard: 'bg-blood-500/10 ring-blood-500/40'
  },
  inventory: {
    label: 'Shared Binder',
    action: 'View inventory',
    icon: Archive,
    badge: 'bg-sky-500/20 text-sky-300 ring-sky-400/35',
    iconWrap: 'bg-sky-500/20 text-sky-300',
    unreadCard: 'bg-sky-500/10 ring-sky-400/40'
  },
  deck: {
    label: 'Shared Deck',
    action: 'View deck',
    icon: Layers,
    badge: 'bg-emerald-500/20 text-emerald-300 ring-emerald-500/35',
    iconWrap: 'bg-emerald-500/20 text-emerald-300',
    unreadCard: 'bg-emerald-500/10 ring-emerald-500/40'
  },
  inventory_request: {
    label: 'Binder Request',
    action: 'Share inventory',
    icon: Archive,
    badge: 'bg-amber-400/20 text-amber-300 ring-amber-400/35',
    iconWrap: 'bg-amber-400/20 text-amber-300',
    unreadCard: 'bg-amber-400/10 ring-amber-400/40'
  }
};

function FriendRequestCard({ item, myUid }) {
  const [busy, setBusy] = useState(false);
  return (
    <li className="overflow-hidden rounded-2xl bg-amber-400/10 ring-1 ring-amber-400/40">
      <div className="flex items-center gap-3 px-4 py-3.5">
        <Avatar profile={item} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300 ring-1 ring-amber-400/35">
              Friend Request
            </span>
            <span className="text-[11px] text-zinc-500">{timeAgo(item.createdMs)}</span>
          </div>
          <p className="mt-1 truncate text-sm font-black text-white">{item.username}</p>
          <p className="text-xs font-bold text-amber-300 tabular-nums">Bounty: {berries(item.berries)}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 border-t border-white/5">
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await removeFriendship(myUid, item.uid).catch(() => setBusy(false));
          }}
          className="flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold text-zinc-400 hover:text-blood-300 active:bg-white/5 disabled:opacity-50"
        >
          <X className="h-3.5 w-3.5" /> Decline
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await acceptFriendRequest(myUid, item.uid).catch(() => setBusy(false));
          }}
          className="flex items-center justify-center gap-1.5 border-l border-white/5 py-2.5 text-xs font-black text-emerald-300 hover:bg-emerald-500/10 active:bg-white/5 disabled:opacity-50"
        >
          <Check className="h-3.5 w-3.5" /> Accept
        </button>
      </div>
    </li>
  );
}

function FriendInviteCard({ item, onOpen, onDismiss }) {
  const style = INVITE_STYLE[item.kind] ?? INVITE_STYLE.game;
  const Icon = style.icon;
  return (
    <li className={`overflow-hidden rounded-2xl ring-1 ${item.read ? 'bg-ink-850 ring-white/10' : style.unreadCard}`}>
      <div className="flex items-start gap-3 px-4 pt-3.5 pb-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${style.iconWrap}`}>
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ring-1 ${style.badge}`}>
              {style.label}
            </span>
            <span className="text-[11px] text-zinc-500">{timeAgo(item.createdMs)}</span>
            {!item.read && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-amber-300" aria-label="New" />}
          </div>
          <p className="mt-1 text-sm font-black text-white">{item.title}</p>
          {item.subtitle && <p className="mt-0.5 text-xs text-zinc-300">{item.subtitle}</p>}
        </div>
      </div>
      <div className="grid grid-cols-2 border-t border-white/5">
        <button
          type="button"
          onClick={onOpen}
          className="flex items-center justify-center gap-1.5 py-2.5 text-xs font-black text-white hover:bg-white/5 active:bg-white/10"
        >
          <Icon className="h-3.5 w-3.5 text-amber-300" /> {style.action}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="flex items-center justify-center gap-1.5 border-l border-white/5 py-2.5 text-xs font-bold text-zinc-400 hover:text-blood-300 active:bg-white/5"
        >
          <Trash2 className="h-3.5 w-3.5" /> Dismiss
        </button>
      </div>
    </li>
  );
}

function NotificationCard({ item, onDismiss }) {
  const [copied, setCopied] = useState(false);
  const style = KIND_STYLE[item.kind] ?? KIND_STYLE.message;
  const Icon = style.icon;
  const decklist = typeof item.decklist === 'string' ? item.decklist.trim() : '';

  const copyDecklist = async () => {
    if (!decklist) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(decklist);
      ok = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = decklist;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <li className={`overflow-hidden rounded-2xl ring-1 ${item.read ? 'bg-ink-850 ring-white/10' : style.unreadCard}`}>
      <div className="flex items-start gap-3 px-4 pt-3.5 pb-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${style.iconWrap}`}>
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ring-1 ${style.badge}`}>
              {style.label}
            </span>
            <span className="text-[11px] text-zinc-500">{timeAgo(item.createdMs ? new Date(item.createdMs) : item.createdAt)}</span>
            {!item.read && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-amber-300" aria-label="New" />}
          </div>
          <p className="mt-1 text-sm font-black text-white">{item.title}</p>
          <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-zinc-300">{item.body}</p>
        </div>
      </div>
      {decklist && (
        <div className="px-4 pb-3">
          <div className="rounded-xl bg-black/35 p-2.5 ring-1 ring-white/10">
            <div className="mb-1 flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              <span>Saved decklist</span>
              <span className="tabular-nums text-zinc-500">
                {decklist.split('\n').filter(Boolean).length} lines
              </span>
            </div>
            <pre className="max-h-36 overflow-y-auto select-all whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-zinc-200">
              {decklist}
            </pre>
          </div>
        </div>
      )}
      {decklist ? (
        <div className="grid grid-cols-2 border-t border-white/5">
          <button
            type="button"
            onClick={copyDecklist}
            className="flex items-center justify-center gap-1.5 py-2.5 text-xs font-black text-fuchsia-200 hover:bg-fuchsia-500/10 active:bg-white/5"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied!' : 'Copy decklist'}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="flex items-center justify-center gap-1.5 border-l border-white/5 py-2.5 text-xs font-bold text-zinc-400 hover:text-blood-300 active:bg-white/5"
          >
            <Trash2 className="h-3.5 w-3.5" /> Dismiss
          </button>
        </div>
      ) : (
        <div className="border-t border-white/5">
          <button
            type="button"
            onClick={onDismiss}
            className="flex w-full items-center justify-center gap-1.5 py-2.5 text-xs font-bold text-zinc-400 hover:text-blood-300 active:bg-white/5"
          >
            <Trash2 className="h-3.5 w-3.5" /> Dismiss
          </button>
        </div>
      )}
    </li>
  );
}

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
  const items = (Array.isArray(request.items) ? request.items : []).map(clean).filter((i) => i.qty > 0);
  const total = items.reduce((n, i) => n + i.qty, 0);

  const copy = async () => {
    const lines = items.map((i) => `${i.qty}x ${i.name} (${(i.card || i.num || '').split('_')[0]}${i.variant === 'Foil' ? ', Foil' : ''}, ${conditionShort(i.cond)})`);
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
                  <span className="font-bold text-blood-400">{(it.card || it.num || '').split('_')[0]}</span>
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

function PriceAlertCard({ alert, card, onInspect, onDismiss }) {
  const isUp = alert.direction === 'up';
  return (
    <li
      className={`overflow-hidden rounded-2xl ring-1 ${
        alert.read
          ? 'bg-ink-850 ring-white/10'
          : isUp
            ? 'bg-emerald-500/10 ring-emerald-500/40'
            : 'bg-rose-500/10 ring-rose-500/40'
      }`}
    >
      <div className="flex items-start gap-3 px-3.5 pt-3 pb-2.5">
        <span className="relative aspect-[63/88] w-11 shrink-0 overflow-hidden rounded-lg bg-ink-900 ring-1 ring-white/15">
          {card && <CardImage card={card} className="absolute inset-0" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ring-1 ${
                isUp
                  ? 'bg-emerald-500/20 text-emerald-300 ring-emerald-500/35'
                  : 'bg-rose-500/20 text-rose-300 ring-rose-500/35'
              }`}
            >
              {isUp ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
              {isUp ? 'Low Up' : 'Low Dropped'}
            </span>
            <span className="font-mono text-[10px] font-bold text-blood-400">{card?.baseId ?? alert.baseId}</span>
            {!alert.read && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-sky-400" aria-label="New" />}
          </div>
          <p className="mt-1 truncate text-sm font-black text-white">{card?.name ?? alert.name}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
            <span className="text-zinc-400 line-through">{formatPrice(alert.prevLow)}</span>
            <span className="text-zinc-500">→</span>
            <span className="font-black text-white">{formatPrice(alert.currentLow)}</span>
            <span className={`font-black ${isUp ? 'text-emerald-300' : 'text-rose-300'}`}>
              ({formatPriceDelta(alert.diff)}
              {alert.pct !== 0 ? ` · ${formatPricePct(alert.pct)}` : ''})
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-500">Current Low changed {alert.periodLabel}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 border-t border-white/5">
        <button
          type="button"
          disabled={!card}
          onClick={onInspect}
          className="flex items-center justify-center gap-1.5 py-2.5 text-xs font-black text-sky-300 hover:bg-sky-500/10 active:bg-white/5 disabled:opacity-40"
        >
          <Eye className="h-3.5 w-3.5" /> View card
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="flex items-center justify-center gap-1.5 border-l border-white/5 py-2.5 text-xs font-bold text-zinc-400 hover:text-blood-300 active:bg-white/5"
        >
          <Trash2 className="h-3.5 w-3.5" /> Dismiss
        </button>
      </div>
    </li>
  );
}

export default function RequestsSheet({
  requests,
  notifications,
  invites,
  priceWatch,
  friendRequests = [],
  onOpenInvite,
  onInspectCard,
  onOpenPriceWatch,
  onClose
}) {
  const { user } = useAuth();
  const { cards } = useCardDb();
  const { ownedByCard } = useInventory();
  const index = useMemo(() => buildCardIndex(cards), [cards]);
  const notifList = notifications?.list ?? [];
  const inviteList = invites?.list ?? [];
  const priceAlerts = priceWatch?.alerts ?? [];

  // Snapshot which ones were unread when opened, so the highlight stays while you look.
  const [unreadReqAtOpen] = useState(() => new Set(requests.list.filter((r) => !r.read).map((r) => r.id)));
  const [unreadNotifAtOpen] = useState(() => new Set(notifList.filter((n) => !n.read).map((n) => n.id)));
  const [unreadInviteAtOpen] = useState(() => new Set(inviteList.filter((i) => !i.read).map((i) => i.id)));
  const [unreadPriceAtOpen] = useState(() => new Set(priceAlerts.filter((a) => !a.read).map((a) => a.id)));
  const { markAllRead: markReqsRead } = requests;
  const markNotifsRead = notifications?.markAllRead;
  const markInvitesRead = invites?.markAllRead;
  const markPriceRead = priceWatch?.markAllRead;

  useEffect(() => {
    markReqsRead().catch(() => {});
    markNotifsRead?.().catch(() => {});
    markInvitesRead?.().catch(() => {});
    markPriceRead?.().catch(() => {});
  }, [markReqsRead, markNotifsRead, markInvitesRead, markPriceRead]);

  const empty =
    friendRequests.length === 0 &&
    inviteList.length === 0 &&
    priceAlerts.length === 0 &&
    notifList.length === 0 &&
    requests.list.length === 0;

  return (
    <Sheet label="Notifications" onClose={onClose}>
      <div className="space-y-5 pt-2">
        <div className="text-center">
          <h2 className="text-2xl font-black tracking-tight">Notifications</h2>
          <p className="mt-1 text-sm text-zinc-400">Price alerts, friend invites, announcements, and card requests.</p>
          {onOpenPriceWatch && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPriceWatch();
              }}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 px-3.5 py-1.5 text-xs font-black text-sky-200 ring-1 ring-sky-400/35 transition hover:bg-sky-500/25 active:scale-95"
            >
              <Eye className="h-3.5 w-3.5 text-sky-300" />
              Price Watch ({priceWatch?.watchedCount ?? 0})
            </button>
          )}
        </div>
        {empty ? (
          <div className="py-10 text-center text-zinc-500">
            <Bell className="mx-auto h-8 w-8" />
            <p className="mt-2 text-sm">You’re all caught up! Price Watch alerts, friend invites, announcements, and card requests show up here.</p>
          </div>
        ) : (
          <>
            {priceAlerts.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-sky-300">
                    <Eye className="h-3.5 w-3.5" /> Price Watch ({priceAlerts.length})
                  </h3>
                  {priceAlerts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => priceWatch?.dismissAllAlerts?.().catch(() => {})}
                      className="text-[11px] font-bold text-zinc-400 hover:text-white"
                    >
                      Clear all
                    </button>
                  )}
                </div>
                <ul className="space-y-2.5">
                  {priceAlerts.map((alert) => {
                    const card = index.byId.get(alert.cardId) ?? null;
                    return (
                      <PriceAlertCard
                        key={alert.id}
                        alert={{ ...alert, read: !unreadPriceAtOpen.has(alert.id) }}
                        card={card}
                        onInspect={() => {
                          if (!card) return;
                          onClose();
                          onInspectCard?.(card);
                        }}
                        onDismiss={() => priceWatch?.dismissAlert?.(alert).catch(() => {})}
                      />
                    );
                  })}
                </ul>
              </section>
            )}

            {friendRequests.length > 0 && (
              <section className="space-y-2.5">
                <h3 className="flex items-center gap-1.5 px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-amber-300">
                  <UserPlus className="h-3.5 w-3.5" /> Friend requests ({friendRequests.length})
                </h3>
                <ul className="space-y-2.5">
                  {friendRequests.map((fr) => (
                    <FriendRequestCard key={fr.pairId} item={fr} myUid={user?.uid} />
                  ))}
                </ul>
              </section>
            )}

            {inviteList.length > 0 && (
              <section className="space-y-2.5">
                <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
                  Friend invites ({inviteList.length})
                </h3>
                <ul className="space-y-2.5">
                  {inviteList.map((inv) => (
                    <FriendInviteCard
                      key={inv.id}
                      item={{ ...inv, read: !unreadInviteAtOpen.has(inv.id) }}
                      onOpen={() => onOpenInvite?.(inv)}
                      onDismiss={() => invites?.dismiss?.(inv.id).catch(() => {})}
                    />
                  ))}
                </ul>
              </section>
            )}

            {notifList.length > 0 && (
              <section className="space-y-2.5">
                <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
                  Announcements & updates ({notifList.length})
                </h3>
                <ul className="space-y-2.5">
                  {notifList.map((n) => (
                    <NotificationCard
                      key={n.id}
                      item={{ ...n, read: !unreadNotifAtOpen.has(n.id) }}
                      onDismiss={() => notifications?.dismiss?.(n.id).catch(() => {})}
                    />
                  ))}
                </ul>
              </section>
            )}

            {requests.list.length > 0 && (
              <section className="space-y-2.5">
                <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
                  Card requests ({requests.list.length})
                </h3>
                <ul className="space-y-3">
                  {requests.list.map((r) => (
                    <RequestCard
                      key={r.id}
                      request={{ ...r, read: !unreadReqAtOpen.has(r.id) }}
                      index={index}
                      ownedByCard={ownedByCard}
                      onDismiss={() => requests.dismiss(r.id).catch(() => {})}
                    />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
