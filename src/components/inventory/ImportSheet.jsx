import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileUp } from 'lucide-react';
import Sheet from '../Sheet';
import { useInventory } from '../../inventory/context';
import { money, parseInventoryCsv } from '../../lib/inventory';
import { ErrorNote, PrimaryButton } from '../auth/fields';
import { ChoicePills, FieldLabel } from './parts';

const NEW = 'new:';

export default function ImportSheet({ index, onClose }) {
  const inv = useInventory();
  const fileRef = useRef(null);
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState(null);
  const [mapping, setMapping] = useState({});
  const [mode, setMode] = useState('add');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);

  const readFile = async (file) => {
    if (!file) return;
    setError('');
    setFileName(file.name);
    try {
      const result = parseInventoryCsv(await file.text(), index);
      if (!result.entries.length) throw new Error('No One Piece cards were found in that file.');
      setParsed(result);
      setMapping(
        Object.fromEntries(
          result.sections.map((name) => {
            const existing = inv.sections.find((s) => s.name.toLowerCase() === name.toLowerCase());
            return [name, existing ? existing.id : NEW + (name || 'Imported cards')];
          })
        )
      );
    } catch (err) {
      setParsed(null);
      setError(err.message || 'Couldn’t read that file.');
    }
  };

  const touchesExisting = useMemo(
    () => Object.values(mapping).some((v) => !v.startsWith(NEW) && inv.sections.find((s) => s.id === v)?.items.length),
    [mapping, inv.sections]
  );

  const value = parsed?.entries.reduce((n, e) => n + e.item.qty * e.item.price, 0) ?? 0;

  const runImport = async () => {
    setBusy(true);
    setError('');
    try {
      // Group by destination so two CSV locations pointed at the same section are merged.
      const groups = new Map();
      for (const e of parsed.entries) {
        const dest = mapping[e.section];
        if (!groups.has(dest)) groups.set(dest, []);
        groups.get(dest).push(e.item);
      }
      await inv.importItems({
        mode: touchesExisting ? mode : 'add',
        targets: [...groups].map(([dest, items]) =>
          dest.startsWith(NEW)
            ? { sectionId: null, newName: dest.slice(NEW.length), items }
            : { sectionId: dest, items }
        )
      });
      setDone({ qty: parsed.totalQty, entries: parsed.entries.length, sections: groups.size });
    } catch (err) {
      setError(err.code === 'inventory/too-large' ? err.message : 'Import failed. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet label="Import cards" onClose={onClose}>
      <div className="space-y-5 pt-2">
        <div className="text-center">
          <h2 className="text-2xl font-black tracking-tight">Import cards</h2>
          <p className="mt-1 text-sm text-zinc-400">Upload a CSV export from Collectr or any app with card numbers and quantities.</p>
        </div>

        {done ? (
          <div className="space-y-4 text-center animate-fade-in">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
            <p className="text-lg font-black">
              Imported {done.qty.toLocaleString()} cards
            </p>
            <p className="text-sm text-zinc-400">
              {done.entries.toLocaleString()} entries into {done.sections} {done.sections === 1 ? 'section' : 'sections'}.
            </p>
            <PrimaryButton type="button" onClick={onClose}>
              View inventory
            </PrimaryButton>
          </div>
        ) : (
          <>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv,text/comma-separated-values,application/vnd.ms-excel"
              className="hidden"
              onChange={(e) => readFile(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-white/15 bg-ink-850 px-4 py-6 transition active:scale-[0.99]"
            >
              <FileUp className="h-7 w-7 text-blood-400" />
              <span className="text-sm font-bold">{fileName || 'Choose CSV file'}</span>
              {fileName && <span className="text-xs text-zinc-500">Tap to choose a different file</span>}
            </button>

            <ErrorNote>{error}</ErrorNote>

            {parsed && (
              <div className="space-y-5 animate-fade-in">
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[
                    ['Cards', parsed.totalQty.toLocaleString()],
                    ['Entries', parsed.entries.length.toLocaleString()],
                    ['Value', money(value)]
                  ].map(([label, v]) => (
                    <div key={label} className="rounded-2xl bg-ink-800/80 px-2 py-2.5 ring-1 ring-white/5">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">{label}</p>
                      <p className="mt-0.5 text-base font-black tabular-nums">{v}</p>
                    </div>
                  ))}
                </div>

                {(parsed.unmatched.length > 0 || parsed.otherGame > 0 || parsed.invalid > 0) && (
                  <div className="space-y-1 rounded-2xl bg-amber-500/10 p-3.5 text-xs text-amber-200 ring-1 ring-amber-500/30">
                    <p className="flex items-center gap-1.5 font-bold">
                      <AlertTriangle className="h-4 w-4" /> Heads up
                    </p>
                    {parsed.unmatched.length > 0 && (
                      <p>
                        {parsed.unmatched.length} {parsed.unmatched.length === 1 ? 'entry isn’t' : 'entries aren’t'} in the card
                        database yet ({parsed.unmatched.slice(0, 3).map((e) => e.item.num || e.item.name).join(', ')}
                        {parsed.unmatched.length > 3 ? '…' : ''}). They’ll still be imported.
                      </p>
                    )}
                    {parsed.otherGame > 0 && <p>{parsed.otherGame} non–One Piece rows will be skipped.</p>}
                    {parsed.invalid > 0 && <p>{parsed.invalid} rows without a card or quantity will be skipped.</p>}
                  </div>
                )}

                <div>
                  <FieldLabel>Put cards into</FieldLabel>
                  <div className="space-y-2">
                    {parsed.sections.map((name) => {
                      const n = parsed.entries.filter((e) => e.section === name).reduce((s, e) => s + e.item.qty, 0);
                      const newName = name || 'Imported cards';
                      return (
                        <label key={name} className="block rounded-2xl bg-ink-850 p-3 ring-1 ring-white/10">
                          <span className="mb-2 flex items-center justify-between text-xs">
                            <span className="font-bold text-zinc-300">{name || 'Cards without a location'}</span>
                            <span className="text-zinc-500">{n.toLocaleString()} cards</span>
                          </span>
                          <select
                            value={mapping[name]}
                            onChange={(e) => setMapping((m) => ({ ...m, [name]: e.target.value }))}
                            className="w-full appearance-none rounded-xl bg-ink-800 px-3 py-2.5 text-sm font-semibold ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
                          >
                            {!inv.sections.some((s) => s.name.toLowerCase() === newName.toLowerCase()) && (
                              <option value={NEW + newName}>➕ New section: {newName}</option>
                            )}
                            {inv.sections.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} ({s.items.reduce((t, i) => t + i.qty, 0).toLocaleString()} cards)
                              </option>
                            ))}
                          </select>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {touchesExisting && (
                  <div>
                    <FieldLabel>Existing sections</FieldLabel>
                    <ChoicePills
                      options={[
                        { value: 'add', label: 'Add to current counts' },
                        { value: 'replace', label: 'Replace with this file' }
                      ]}
                      value={mode}
                      onChange={setMode}
                    />
                    <p className="mt-2 px-0.5 text-xs text-zinc-500">
                      {mode === 'add'
                        ? 'Quantities from the file are added on top of what’s already there.'
                        : 'Use this when re-importing a fresh export: those sections will match the file exactly.'}
                    </p>
                  </div>
                )}

                <PrimaryButton type="button" loading={busy} onClick={runImport}>
                  Import {parsed.totalQty.toLocaleString()} cards
                </PrimaryButton>
              </div>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
