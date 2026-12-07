import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, Clock, Hand, MapPin, X } from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../auth/context';
import { useBackClose } from '../hooks/useBackClose';
import { useCardDb } from '../hooks/useCardDb';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll';
import { useNow } from '../hooks/useNow';
import { buildCardIndex, conditionShort, decodeItem } from '../lib/inventory';
import { openShare, sendInterest, timeLeft } from '../lib/share';
import { PrimaryButton } from '../components/auth/fields';
import { ItemThumb, QtyStepper } from '../components/inventory/parts';
import LocationSheet from '../components/inventory/LocationSheet';
import SearchFilterBar from '../components/SearchFilterBar';
import { useSavedFilters } from '../hooks/useSavedFilters';
import { EMPTY_FILTER, buildPackLabels, buildSuggestions, isEmptyFilter, matchesItem } from '../lib/cardFilter';

const PAGE = 80;
const MAX_REQUEST_ENTRIES = 200;
const sectionCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const byNumber = (a, b) => (a.card || a.num).localeCompare(b.card || b.num, undefined, { numeric: true });

function Shell({ title, subtitle, onClose, children, footer, scrollRef }) {
  return (
    <div ref={scrollRef} className="fixed inset-0 z-[45] overflow-y-auto overscroll-contain bg-ink-900 animate-fade-in" role="dialog" aria-label={title}>
      <header className="glass sticky top-0 z-10 border-b border-white/5 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-4xl lg:max-w-7xl items-center gap-3 px-4 lg:px-6 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">Shared inventory</p>
            <h1 className="truncate text-lg font-black tracking-tight">{title}</h1>
          </div>
          {subtitle}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shared inventory"
            className="rounded-full bg-ink-800 p-2 text-zinc-300 ring-1 ring-white/10 hover:bg-ink-700 active:scale-90 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>
      <div className="mx-auto max-w-4xl lg:max-w-7xl px-3 lg:px-6 pb-36 pt-4 lg:pt-6">{children}</div>
      {footer}
    </div>
  );
}

function Message({ icon: Icon, title, body, action }) {
  return (
    <div className="mx-auto mt-16 max-w-sm text-center animate-rise">
      <Icon className="mx-auto h-12 w-12 text-blood-400" />
      <h2 className="mt-3 text-xl font-black">{title}</h2>
      <p className="mt-1 text-sm text-zinc-400">{body}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export default function SharedInventoryView({ code, onClose }) {
  useBackClose(onClose);
  const { user, profile } = useAuth();
  const { cards, packs } = useCardDb();
  const index = useMemo(() => buildCardIndex(cards), [cards]);
  const now = useNow(15_000);

  const [share, setShare] = useState(null);
  const [error, setError] = useState('');
  const [sections, setSections] = useState({});
  const [selected, setSelected] = useState('all');
  const [text, setText] = useState('');
  const q = useDeferredValue(text.trim().toLowerCase());
  const [filter, setFilter] = useState(EMPTY_FILTER);
  const deferredFilter = useDeferredValue(filter);
  const [filterOpen, setFilterOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const savedFilters = useSavedFilters();
  const packLabels = useMemo(() => buildPackLabels(packs), [packs]);
  const suggestionIndex = useMemo(() => buildSuggestions(cards, packs), [cards, packs]);
  const [basket, setBasket] = useState({});
  const [visible, setVisible] = useState(PAGE);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(null);
  const [sendError, setSendError] = useState('');
  const [scrollEl, setScrollEl] = useState(null);

  useEffect(() => {
    let active = true;
    openShare(code, user.uid)
      .then((s) => active && setShare(s))
      .catch((err) => active && setError(err.message || 'Couldn’t open that share.'));
    return () => {
      active = false;
    };
  }, [code, user.uid]);

  useEffect(() => {
    if (!share) return;
    const unsubs = share.sectionIds.map((id) =>
      onSnapshot(
        doc(db, 'users', share.owner, 'sections', id),
        (snap) =>
          setSections((prev) => ({
            ...prev,
            [id]: snap.exists()
              ? {
                  id,
                  name: snap.data().name,
                  items: Object.entries(snap.data().items ?? {})
                    .map(([k, raw]) => decodeItem(k, raw))
                    .filter((i) => i && i.qty > 0)
                }
              : null
          })),
        () => setSections((prev) => ({ ...prev, [id]: null }))
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [share]);

  const loadedSections = useMemo(
    () =>
      share
        ? share.sectionIds
            .map((id) => sections[id])
            .filter(Boolean)
            .sort((a, b) => sectionCollator.compare(a.name, b.name))
        : [],
    [share, sections]
  );
  const stillLoading = share && share.sectionIds.some((id) => !(id in sections));

  const rows = useMemo(() => {
    const scope = selected === 'all' ? loadedSections : loadedSections.filter((s) => s.id === selected);
    const list = scope.flatMap((s) => s.items.map((it) => ({ ...it, sectionId: s.id, sectionName: s.name, id: `${s.id}/${it.key}` })));
    return list.filter((i) => matchesItem(i, i.card ? index.byId.get(i.card) : null, q, deferredFilter, packLabels)).sort(byNumber);
  }, [loadedSections, selected, q, deferredFilter, packLabels, index]);

  const allItems = useMemo(
    () => new Map(loadedSections.flatMap((s) => s.items.map((it) => [`${s.id}/${it.key}`, { ...it, sectionName: s.name }]))),
    [loadedSections]
  );
  const picks = Object.entries(basket)
    .map(([id, qty]) => ({ id, qty, item: allItems.get(id) }))
    .filter((p) => p.item && p.qty > 0);
  const pickedQty = picks.reduce((n, p) => n + Math.min(p.qty, p.item.qty), 0);

  const shown = rows.slice(0, visible);
  const hasMore = visible < rows.length;
  const sentinel = useInfiniteScroll({
    hasMore,
    onLoadMore: () => setVisible((v) => v + PAGE),
    root: scrollEl,
    rootMargin: 800,
    triggerKey: shown.length
  });

  const setPick = (id, qty) => setBasket((b) => ({ ...b, [id]: qty }));

  const send = async () => {
    setSending(true);
    setSendError('');
    try {
      const items = picks.slice(0, MAX_REQUEST_ENTRIES).map(({ qty, item }) => ({
        card: item.card,
        num: item.num,
        name: item.name,
        variant: item.variant,
        cond: item.cond,
        qty: Math.min(qty, item.qty),
        section: item.sectionName
      }));
      await sendInterest({ ownerUid: share.owner, code, fromUid: user.uid, fromName: profile.username, items });
      setSent(pickedQty);
      setBasket({});
    } catch {
      setSendError(
        share.expiresAt.toMillis() <= Date.now()
          ? 'This share expired before your request went through.'
          : 'Couldn’t send. The share may have been stopped, or check your connection.'
      );
    } finally {
      setSending(false);
    }
  };

  if (error) {
    return (
      <Shell title="Can’t open share" onClose={onClose}>
        <Message icon={AlertTriangle} title="Can’t open that code" body={error} action={<PrimaryButton onClick={onClose}>Back</PrimaryButton>} />
      </Shell>
    );
  }
  if (!share) {
    return (
      <Shell title="Opening…" onClose={onClose}>
        <div className="space-y-2">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-20 rounded-2xl" />)}</div>
      </Shell>
    );
  }

  const msLeft = share.expiresAt.toMillis() - now;
  const selectedSection = loadedSections.find((s) => s.id === selected) ?? null;
  const isMine = share.owner === user.uid;
  const title = `${share.ownerName}’s cards`;
  const countdown = (
    <span className="flex shrink-0 items-center gap-1 rounded-full bg-ink-800 px-2.5 py-1 text-[11px] font-bold text-zinc-300 ring-1 ring-white/10">
      <Clock className="h-3.5 w-3.5 text-blood-400" />
      {timeLeft(msLeft)}
    </span>
  );

  if (msLeft <= 0) {
    return (
      <Shell title={title} onClose={onClose}>
        <Message icon={Clock} title="This share has expired" body={`Ask ${share.ownerName} for a new code.`} action={<PrimaryButton onClick={onClose}>Close</PrimaryButton>} />
      </Shell>
    );
  }

  if (sent) {
    return (
      <Shell title={title} subtitle={countdown} onClose={onClose}>
        <Message
          icon={CheckCircle2}
          title="Request sent"
          body={`${share.ownerName} can now see the ${sent} ${sent === 1 ? 'card' : 'cards'} you’re interested in and your username.`}
          action={
            <div className="space-y-2">
              <PrimaryButton onClick={() => setSent(null)}>Keep browsing</PrimaryButton>
              <button type="button" onClick={onClose} className="w-full py-2 text-sm font-bold text-zinc-400">
                Done
              </button>
            </div>
          }
        />
      </Shell>
    );
  }

  const footer = picks.length > 0 && (
    <div className="fixed inset-x-0 bottom-0 z-20 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] animate-rise">
      <div className="glass mx-auto max-w-md space-y-2 rounded-3xl p-3 ring-1 ring-white/10 shadow-2xl shadow-black/60">
        {sendError && <p className="px-1 text-center text-xs text-blood-300">{sendError}</p>}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setBasket({})}
            className="rounded-2xl bg-ink-800 px-4 text-sm font-bold text-zinc-300 ring-1 ring-white/10 active:scale-95"
          >
            Clear
          </button>
          <PrimaryButton type="button" loading={sending} onClick={send}>
            <Hand className="h-4 w-4" />
            I want {pickedQty} {pickedQty === 1 ? 'card' : 'cards'}
          </PrimaryButton>
        </div>
      </div>
    </div>
  );

  return (
    <Shell title={title} subtitle={countdown} onClose={onClose} footer={!isMine && footer} scrollRef={setScrollEl}>
      {isMine && (
        <p className="mb-4 rounded-2xl bg-sky-500/10 px-4 py-3 text-sm text-sky-200 ring-1 ring-sky-500/30">
          This is your own share. It’s exactly what your friend sees.
        </p>
      )}

      {loadedSections.length > 1 && (
        <button
          type="button"
          onClick={() => setLocationOpen(true)}
          aria-label={`Location: ${selectedSection ? selectedSection.name : 'All'}. Change location`}
          className="mb-3 flex w-full items-center gap-3 rounded-2xl bg-ink-850 px-4 py-3 text-left ring-1 ring-white/10 transition active:scale-[0.99]"
        >
          <MapPin className="h-5 w-5 shrink-0 text-blood-400" />
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">Location</span>
            <span className="block truncate text-base font-black">{selectedSection ? selectedSection.name : 'All locations'}</span>
          </span>
          <ChevronDown className="h-5 w-5 shrink-0 text-zinc-400" />
        </button>
      )}

      <div className="-mx-3 mb-3">
        <SearchFilterBar
          className="px-3"
          query={text}
          onQuery={(v) => {
            setText(v);
            setVisible(PAGE);
          }}
          filter={filter}
          onFilter={(f) => {
            setFilter(f);
            setVisible(PAGE);
          }}
          open={filterOpen}
          onOpenChange={setFilterOpen}
          placeholder={selectedSection ? `Search ${selectedSection.name}` : 'Search their cards'}
          suggestionIndex={suggestionIndex}
          savedFilters={savedFilters}
          showAlts={false}
        />
      </div>

      <p className="mb-2.5 px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
        {stillLoading ? 'Loading…' : `${rows.length.toLocaleString()} ${rows.length === 1 ? 'entry' : 'entries'}`}
        {!isMine && !stillLoading && rows.length > 0 && ' · tap + on the cards you want'}
      </p>

      {!stillLoading && rows.length === 0 ? (
        <p className="py-12 text-center text-sm text-zinc-500">{q || !isEmptyFilter({ ...filter, alts: false }) ? 'No matches. Try a different search or filter.' : 'Nothing here right now.'}</p>
      ) : (
        <ul className="space-y-2">
          {shown.map((it) => {
            const card = it.card ? index.byId.get(it.card) : null;
            const picked = Math.min(basket[it.id] ?? 0, it.qty);
            return (
              <li
                key={it.id}
                className={`flex items-center gap-3 rounded-2xl p-2.5 ring-1 transition ${
                  picked ? 'bg-blood-500/10 ring-blood-500/40' : 'bg-ink-850 ring-white/5'
                }`}
              >
                <ItemThumb card={card} item={it} className="aspect-[63/88] w-12 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{card?.name ?? it.name}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-zinc-500">
                    <span className="font-bold text-blood-400">{(it.card || it.num || '').split('_')[0]}</span>
                    {it.variant === 'Foil' && <span className="rounded bg-amber-400/15 px-1 font-bold text-amber-300">Foil</span>}
                    <span className="rounded bg-ink-700 px-1 font-bold text-zinc-300">{conditionShort(it.cond)}</span>
                    {selected === 'all' && loadedSections.length > 1 && <span className="truncate">· {it.sectionName}</span>}
                  </p>
                  <p className="mt-0.5 text-[11px] font-semibold text-zinc-400">{it.qty} available</p>
                </div>
                {!isMine &&
                  (picked ? (
                    <QtyStepper size="sm" min={0} max={it.qty} value={picked} onChange={(v) => setPick(it.id, v)} />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPick(it.id, 1)}
                      aria-label={`Want ${card?.name ?? it.name}`}
                      className="rounded-full bg-ink-700 px-3.5 py-2 text-xs font-black text-white ring-1 ring-white/10 active:scale-95 transition"
                    >
                      + Want
                    </button>
                  ))}
              </li>
            );
          })}
        </ul>
      )}
      {hasMore && <div ref={sentinel} className="h-10" />}
      {locationOpen && (
        <LocationSheet
          sections={loadedSections}
          selected={selected}
          onSelect={(id) => {
            setSelected(id);
            setVisible(PAGE);
          }}
          onClose={() => setLocationOpen(false)}
        />
      )}
    </Shell>
  );
}
