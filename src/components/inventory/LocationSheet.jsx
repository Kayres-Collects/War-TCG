import { useState } from 'react';
import { Check, Layers, MapPin, Pencil, Plus } from 'lucide-react';
import Sheet from '../Sheet';

const qtyOf = (s) => s.items.reduce((n, i) => n + i.qty, 0);

// Bottom sheet for switching between "All" and individual locations (sections), kept in alphanumeric order.
export default function LocationSheet({ sections, selected, onSelect, onEdit, onCreate, onClose }) {
  const [closingWith, setClosingWith] = useState(null);
  const total = sections.reduce((n, s) => n + qtyOf(s), 0);

  // Let the sheet animate out, then apply the choice.
  const choose = (action) => setClosingWith(() => action);
  const finish = () => {
    onClose();
    closingWith?.();
  };

  const row = (id, name, count, icon) => {
    const active = selected === id;
    const Icon = icon;
    return (
      <li key={id} className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => choose(() => onSelect(id))}
          aria-pressed={active}
          className={`flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-4 py-3.5 text-left ring-1 transition active:scale-[0.99] ${
            active ? 'bg-white text-ink-900 ring-white' : 'bg-ink-850 ring-white/10'
          }`}
        >
          <Icon className={`h-5 w-5 shrink-0 ${active ? 'text-blood-500' : 'text-zinc-500'}`} />
          <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{name}</span>
          <span className="shrink-0 text-xs font-semibold tabular-nums text-zinc-500">
            {count.toLocaleString()} cards
          </span>
          {active && <Check className="h-4 w-4 shrink-0 text-blood-500" />}
        </button>
        {id !== 'all' && onEdit && (
          <button
            type="button"
            onClick={() => choose(() => onEdit(sections.find((s) => s.id === id)))}
            aria-label={`Edit ${name}`}
            className="grid h-12 w-11 shrink-0 place-items-center rounded-2xl text-zinc-500 active:bg-ink-800"
          >
            <Pencil className="h-4 w-4" />
          </button>
        )}
      </li>
    );
  };

  return (
    <Sheet label="Choose location" onClose={finish} glow={false} closeNow={Boolean(closingWith)}>
      <div className="space-y-4 pt-2">
        <h2 className="text-center text-2xl font-black tracking-tight">Location</h2>
        <ul className="space-y-2">
          {row('all', 'All locations', total, Layers)}
          {sections.map((s) => row(s.id, s.name, qtyOf(s), MapPin))}
        </ul>
        {onCreate && (
        <button
          type="button"
          onClick={() => choose(onCreate)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-ink-800 py-3.5 text-[15px] font-bold text-blood-300 ring-1 ring-white/10 transition active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" /> New location
        </button>
        )}
      </div>
    </Sheet>
  );
}
