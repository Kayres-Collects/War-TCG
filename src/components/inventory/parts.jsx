import { useState } from 'react';
import { Minus, Package, Plus } from 'lucide-react';
import CardImage from '../CardImage';

export function QtyStepper({ value, onChange, min = 1, max = 9999, step = 1, size = 'md' }) {
  const big = size === 'md';
  const btn = `grid place-items-center rounded-full bg-ink-700 text-white ring-1 ring-white/10 transition active:scale-90 disabled:opacity-30 ${
    big ? 'h-10 w-10' : 'h-8 w-8'
  }`;
  return (
    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
      <button type="button" aria-label="Decrease" className={btn} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        <Minus className="h-4 w-4" />
      </button>
      {big ? (
        <input
          type="number"
          inputMode="numeric"
          min={min}
          value={value}
          onChange={(e) => onChange(Math.max(min, Math.min(max, parseInt(e.target.value, 10) || min)))}
          className="w-16 rounded-xl bg-ink-800 py-2 text-center text-lg font-black tabular-nums ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
          aria-label="Quantity"
        />
      ) : (
        <span className="min-w-7 text-center text-sm font-black tabular-nums">{value}</span>
      )}
      <button type="button" aria-label="Increase" className={btn} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

export function ChoicePills({ options, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const val = typeof o === 'string' ? o : o.value;
        const label = typeof o === 'string' ? o : o.label;
        const active = value === val;
        return (
          <button
            key={val}
            type="button"
            onClick={() => onChange(val)}
            aria-pressed={active}
            className={`rounded-full px-3.5 py-2 text-xs font-bold ring-1 transition active:scale-95 ${
              active ? 'bg-white text-ink-900 ring-white' : 'bg-ink-800 text-zinc-300 ring-white/10'
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

// value: { sectionId, newName } — newName is used when sectionId is '' (create a new section).
export function SectionPicker({ sections, value, onChange }) {
  const [creating, setCreating] = useState(!sections.length);
  const showInput = creating || !sections.length;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => {
              setCreating(false);
              onChange({ sectionId: s.id, newName: '' });
            }}
            aria-pressed={!showInput && value.sectionId === s.id}
            className={`rounded-full px-3.5 py-2 text-xs font-bold ring-1 transition active:scale-95 ${
              !showInput && value.sectionId === s.id ? 'bg-white text-ink-900 ring-white' : 'bg-ink-800 text-zinc-300 ring-white/10'
            }`}
          >
            {s.name}
          </button>
        ))}
        {sections.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setCreating(true);
              onChange({ sectionId: '', newName: value.newName });
            }}
            className={`flex items-center gap-1 rounded-full px-3.5 py-2 text-xs font-bold ring-1 transition active:scale-95 ${
              showInput ? 'bg-blood-500 text-white ring-blood-400' : 'bg-ink-800 text-blood-300 ring-white/10'
            }`}
          >
            <Plus className="h-3.5 w-3.5" /> New
          </button>
        )}
      </div>
      {showInput && (
        <input
          value={value.newName}
          onChange={(e) => onChange({ sectionId: '', newName: e.target.value })}
          maxLength={40}
          placeholder="New section name (e.g. Drawer 1)"
          className="w-full rounded-2xl bg-ink-800/90 px-4 py-3 text-base ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
        />
      )}
    </div>
  );
}

export function ItemThumb({ card, item, className = '' }) {
  if (card) return <CardImage card={card} className={`rounded-lg ring-1 ring-white/10 ${className}`} />;
  return (
    <div className={`flex flex-col items-center justify-center gap-1 rounded-lg bg-ink-800 p-1 text-center ring-1 ring-white/10 ${className}`}>
      <Package className="h-4 w-4 text-zinc-500" />
      <span className="text-[8px] font-bold leading-tight text-zinc-400">{item?.num || '?'}</span>
    </div>
  );
}

export function FieldLabel({ children }) {
  return <h3 className="mb-2 px-0.5 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">{children}</h3>;
}
