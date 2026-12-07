import { useDeferredValue, useMemo, useState } from 'react';
import { ChevronLeft, Maximize2, ScanLine, Search, Sparkles } from 'lucide-react';
import CardSheet from '../CardSheet';
import Sheet from '../Sheet';
import { useCardDb } from '../../hooks/useCardDb';
import { useInventory } from '../../inventory/context';
import { matchesSearch } from '../../lib/cardFilter';
import { CONDITIONS, VARIANTS, today } from '../../lib/inventory';
import { ErrorNote, PrimaryButton } from '../auth/fields';
import { ChoicePills, FieldLabel, ItemThumb, QtyStepper, SectionPicker } from './parts';

function CardPicker({ onPick, onBulkScan }) {
  const { cards } = useCardDb();
  const [text, setText] = useState('');
  const q = useDeferredValue(text.trim().toLowerCase());
  const results = useMemo(() => (q.length < 2 ? [] : cards.filter((c) => matchesSearch(c, q)).slice(0, 40)), [cards, q]);

  return (
    <div className="space-y-3 pt-2">
      <h2 className="text-center text-2xl font-black tracking-tight">Add cards</h2>
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
        <input
          autoFocus={!onBulkScan}
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Search name or number (OP15-029)"
          className="w-full rounded-2xl bg-ink-800/90 py-3 pl-11 pr-4 text-base ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
        />
      </div>

      {onBulkScan && q.length < 2 && (
        <>
          <div className="flex items-center gap-3 pt-1 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
            <span className="h-px flex-1 bg-white/10" /> or <span className="h-px flex-1 bg-white/10" />
          </div>
          <button
            type="button"
            onClick={onBulkScan}
            className="flex w-full items-center gap-3.5 rounded-2xl bg-gradient-to-r from-blood-600/20 via-ink-850 to-ink-850 p-3.5 text-left ring-1 ring-blood-500/35 transition hover:ring-blood-400/60 active:scale-[0.98]"
          >
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-b from-blood-500 to-blood-600 text-white shadow-lg shadow-blood-600/35">
              <ScanLine className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-black text-white">Bulk scan with camera</span>
              <span className="block text-xs text-zinc-400">Continuously scan a stack of cards into your inventory</span>
            </span>
          </button>
        </>
      )}

      {q.length < 2 ? (
        <p className="py-4 text-center text-xs text-zinc-500">Type at least 2 characters to search the card database.</p>
      ) : results.length === 0 ? (
        <p className="py-6 text-center text-sm text-zinc-500">No cards match “{text}”.</p>
      ) : (
        <ul className="divide-y divide-white/5 overflow-hidden rounded-2xl bg-ink-850 ring-1 ring-white/10">
          {results.map((c) => (
            <li key={c.uid}>
              <button type="button" onClick={() => onPick(c)} className="flex w-full items-center gap-3 p-2.5 text-left active:bg-ink-700">
                <ItemThumb card={c} className="aspect-[63/88] w-10 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{c.name}</span>
                  <span className="flex items-center gap-1.5 text-xs text-zinc-500">
                    <span className="font-bold text-blood-400">{c.baseId}</span>
                    {c.rarity}
                    {c.isAlt && (
                      <span className="flex items-center gap-0.5 text-amber-300">
                        <Sparkles className="h-3 w-3" /> Alt art
                      </span>
                    )}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AddCardSheet({ initialCard = null, defaultSectionId = '', onBulkScan = null, onClose }) {
  const inv = useInventory();
  const [card, setCard] = useState(initialCard);
  const [qty, setQty] = useState(1);
  const [variant, setVariant] = useState('Normal');
  const [cond, setCond] = useState('Near Mint');
  const [target, setTarget] = useState({
    sectionId: defaultSectionId || inv.sections[0]?.id || '',
    newName: inv.sections.length ? '' : 'My Collection'
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState('');
  const [inspecting, setInspecting] = useState(false);

  const owned = card ? inv.ownedByCard.get(card.id) ?? 0 : 0;

  const submit = async (e) => {
    e.preventDefault();
    if (!target.sectionId && !target.newName.trim()) return setError('Name the new section first.');
    setBusy(true);
    setError('');
    try {
      const sectionId = target.sectionId || (await inv.createSection(target.newName));
      await inv.addItem(sectionId, {
        card: card.id,
        num: card.baseId,
        name: card.name,
        variant,
        cond,
        grade: '',
        qty,
        price: 0,
        cost: 0,
        added: today(),
        notes: ''
      });
      const name = target.sectionId ? inv.sections.find((s) => s.id === target.sectionId)?.name : target.newName;
      setAdded(`Added ${qty} × ${card.name} to ${name}`);
      setTarget({ sectionId, newName: '' });
      setQty(1);
      if (!initialCard) setCard(null);
    } catch (err) {
      setError(err.code === 'inventory/too-large' ? err.message : 'Couldn’t add that card. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Sheet label="Add to inventory" onClose={onClose}>
        {added && (
          <p className="mb-3 mt-8 rounded-2xl bg-emerald-500/10 px-4 py-2.5 text-center text-sm font-semibold text-emerald-300 ring-1 ring-emerald-500/30 animate-fade-in">
            ✓ {added}
          </p>
        )}
        {!card ? (
          <CardPicker onPick={(c) => { setCard(c); setAdded(''); }} onBulkScan={onBulkScan} />
        ) : (
          <form onSubmit={submit} className="space-y-5 pt-2">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setInspecting(true)}
                aria-label={`Inspect ${card.name} in database`}
                className="group relative aspect-[63/88] w-20 shrink-0 rounded-lg shadow-xl shadow-black/60 transition hover:scale-[1.03] active:scale-95 focus-visible:outline-2 focus-visible:outline-blood-500"
              >
                <ItemThumb card={card} className="h-full w-full ring-1 ring-white/15 group-hover:ring-white/40" />
                <span className="pointer-events-none absolute bottom-1 right-1 grid h-5 w-5 place-items-center rounded-md bg-black/75 text-zinc-200 ring-1 ring-white/15 backdrop-blur-xs">
                  <Maximize2 className="h-3 w-3" />
                </span>
              </button>
              <div className="min-w-0">
                {!initialCard && (
                  <button type="button" onClick={() => setCard(null)} className="mb-1 flex items-center gap-0.5 text-xs font-bold text-blood-400">
                    <ChevronLeft className="h-3.5 w-3.5" /> Pick a different card
                  </button>
                )}
                <p className="text-xs font-bold text-blood-400">{card.baseId}</p>
                <h2 className="truncate text-xl font-black tracking-tight">{card.name}</h2>
                <p className="text-xs text-zinc-500">
                  {card.rarity}
                  {owned > 0 && <span className="text-zinc-300"> · You own {owned}</span>}
                </p>
                <button
                  type="button"
                  onClick={() => setInspecting(true)}
                  className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-zinc-400 hover:text-white"
                >
                  Tap card to view details
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <FieldLabel>Quantity</FieldLabel>
              <QtyStepper value={qty} onChange={setQty} />
            </div>
            <div>
              <FieldLabel>Variant</FieldLabel>
              <ChoicePills options={VARIANTS} value={variant} onChange={setVariant} />
            </div>
            <div>
              <FieldLabel>Condition</FieldLabel>
              <ChoicePills options={CONDITIONS.map((c) => ({ value: c.name, label: c.short }))} value={cond} onChange={setCond} />
            </div>
            <div>
              <FieldLabel>Section</FieldLabel>
              <SectionPicker sections={inv.sections} value={target} onChange={setTarget} />
            </div>

            <ErrorNote>{error}</ErrorNote>
            <PrimaryButton type="submit" loading={busy}>
              Add {qty} to inventory
            </PrimaryButton>
          </form>
        )}
      </Sheet>
      {inspecting && card && <CardSheet card={card} onClose={() => setInspecting(false)} />}
    </>
  );
}
