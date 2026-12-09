import { useState } from 'react';
import { Maximize2, Trash2 } from 'lucide-react';
import CardSheet from '../CardSheet';
import Sheet from '../Sheet';
import { useInventory } from '../../inventory/context';
import { formatPrice, inventoryUnitPrice, pickCardPrice, usePrices } from '../../hooks/usePrices';
import { CONDITIONS, VARIANTS, money } from '../../lib/inventory';
import { useSettings } from '../../lib/settings';
import { ErrorNote, PrimaryButton } from '../auth/fields';
import { ChoicePills, FieldLabel, ItemThumb, QtyStepper, SectionPicker } from './parts';

export default function ItemSheet({ sectionId, item, index, onClose }) {
  const inv = useInventory();
  const { prices } = usePrices();
  const { inventoryPriceMode } = useSettings();
  const [cardId, setCardId] = useState(item.card);
  const [qty, setQty] = useState(item.qty);
  const [variant, setVariant] = useState(item.variant);
  const [cond, setCond] = useState(item.cond);
  const [price, setPrice] = useState(item.price ? String(item.price) : '');
  const [target, setTarget] = useState({ sectionId, newName: '' });
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [inspecting, setInspecting] = useState(false);

  const card = cardId ? index.byId.get(cardId) : null;
  const printings = card
    ? card.category === 'DON!!'
      ? index.byDonGroup?.get(card.donGroup) ?? []
      : index.byBase.get(card.baseId) ?? []
    : [];
  const { unitPrice: effectiveUnit, isLive, info: liveInfo } = inventoryUnitPrice(
    prices,
    { ...item, card: cardId, variant },
    inventoryPriceMode
  );
  const livePreferred = pickCardPrice(liveInfo, inventoryPriceMode);
  const modeLabel = inventoryPriceMode === 'market' ? 'live market' : 'live low';

  const run = async (kind, fn) => {
    setBusy(kind);
    setError('');
    try {
      await fn();
      onClose();
    } catch (err) {
      setError(err.code === 'inventory/too-large' ? err.message : 'Couldn’t save. Check your connection and try again.');
      setBusy(null);
    }
  };

  const save = (e) => {
    e.preventDefault();
    if (!target.sectionId && !target.newName.trim()) return setError('Name the new section first.');
    run('save', async () => {
      const toSection = target.sectionId || (await inv.createSection(target.newName));
      await inv.updateItem(sectionId, item, toSection, {
        ...item,
        card: cardId,
        name: card?.name ?? item.name,
        qty,
        variant,
        cond,
        price: Math.max(0, parseFloat(price) || 0)
      });
    });
  };

  return (
    <>
      <Sheet label={item.name} onClose={onClose}>
        <form onSubmit={save} className="space-y-5 pt-2">
          <div className="flex items-center gap-4">
            {card ? (
              <button
                type="button"
                onClick={() => setInspecting(true)}
                aria-label={`Inspect ${card.name} in database`}
                className="group relative aspect-[63/88] w-20 shrink-0 rounded-lg shadow-xl shadow-black/60 transition hover:scale-[1.03] active:scale-95 focus-visible:outline-2 focus-visible:outline-blood-500"
              >
                <ItemThumb card={card} item={item} className="h-full w-full ring-1 ring-white/15 group-hover:ring-white/40" />
                <span className="pointer-events-none absolute bottom-1 right-1 grid h-5 w-5 place-items-center rounded-md bg-black/75 text-zinc-200 ring-1 ring-white/15 backdrop-blur-xs">
                  <Maximize2 className="h-3 w-3" />
                </span>
              </button>
            ) : (
              <ItemThumb card={card} item={item} className="aspect-[63/88] w-20 shrink-0 shadow-xl shadow-black/60" />
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold text-blood-400">{(cardId || item.num || '').split('_')[0]}</p>
              <h2 className="truncate text-xl font-black tracking-tight">{card?.name ?? item.name}</h2>
              <p className="text-xs text-zinc-500">
                {effectiveUnit > 0
                  ? `${money(effectiveUnit)} each · ${money(effectiveUnit * qty)} total${isLive ? ` (${modeLabel})` : ''}`
                  : 'No price set'}
              </p>
              {liveInfo && (
                <p className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                  Low <span className="font-bold text-white">{formatPrice(liveInfo.low)}</span>
                  {liveInfo.market ? (
                    <>
                      {' · '}Market <span className="font-bold text-emerald-400">{formatPrice(liveInfo.market)}</span>
                    </>
                  ) : null}
                </p>
              )}
              {card ? (
                <button
                  type="button"
                  onClick={() => setInspecting(true)}
                  className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-zinc-400 hover:text-white"
                >
                  Tap card to view details
                </button>
              ) : (
                <p className="mt-1 text-xs text-amber-300">Not found in the card database.</p>
              )}
            </div>
          </div>

        <div className="flex items-center justify-between">
          <FieldLabel>Quantity</FieldLabel>
          <QtyStepper value={qty} onChange={setQty} />
        </div>

        {printings.length > 1 && (
          <div>
            <FieldLabel>Art</FieldLabel>
            <div className="-mx-5 flex gap-2 overflow-x-auto no-scrollbar px-5 pb-1">
              {printings.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setCardId(p.id)}
                  aria-label={p.isAlt ? `Alt art ${p.id}` : `Standard art ${p.id}`}
                  aria-pressed={cardId === p.id}
                  className={`relative aspect-[63/88] w-16 shrink-0 rounded-lg transition ${
                    cardId === p.id ? 'ring-2 ring-blood-500 ring-offset-2 ring-offset-ink-900' : 'opacity-60'
                  }`}
                >
                  <ItemThumb card={p} className="absolute inset-0" />
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <FieldLabel>Variant</FieldLabel>
          <ChoicePills options={VARIANTS} value={variant} onChange={setVariant} />
        </div>
        <div>
          <FieldLabel>Condition</FieldLabel>
          <ChoicePills options={CONDITIONS.map((c) => ({ value: c.name, label: c.short }))} value={cond} onChange={setCond} />
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <FieldLabel>{item.grade ? 'Custom slab value (USD)' : 'Fallback value (used if no live price)'}</FieldLabel>
          </div>
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder={livePreferred ? `${inventoryPriceMode === 'market' ? 'Live market' : 'Live low'}: ${livePreferred.toFixed(2)}` : '0.00'}
            className="w-full rounded-2xl bg-ink-800/90 px-4 py-3 text-base ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
          />
        </div>
        <div>
          <FieldLabel>Section</FieldLabel>
          <SectionPicker sections={inv.sections} value={target} onChange={setTarget} />
        </div>

        <ErrorNote>{error}</ErrorNote>
        <PrimaryButton type="submit" loading={busy === 'save'} disabled={!!busy}>
          Save changes
        </PrimaryButton>
        <button
          type="button"
          disabled={!!busy}
          onClick={() => (confirmDelete ? run('delete', () => inv.removeItem(sectionId, item)) : setConfirmDelete(true))}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-ink-800 py-3.5 text-[15px] font-bold text-blood-300 ring-1 ring-white/10 transition active:scale-[0.98] disabled:opacity-60"
        >
          <Trash2 className="h-4 w-4" />
          {confirmDelete ? `Tap again to remove all ${item.qty}` : 'Remove from inventory'}
        </button>
        </form>
      </Sheet>
      {inspecting && card && <CardSheet card={card} onClose={() => setInspecting(false)} />}
    </>
  );
}
