import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import Sheet from '../Sheet';
import { useInventory } from '../../inventory/context';
import { ErrorNote, PrimaryButton, TextInput } from '../auth/fields';

// Create a section (no `section` prop) or rename/delete an existing one.
export default function SectionSheet({ section = null, onClose, onCreated }) {
  const inv = useInventory();
  const [name, setName] = useState(section?.name ?? '');
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const count = section?.items.reduce((n, i) => n + i.qty, 0) ?? 0;

  const run = async (kind, fn) => {
    setBusy(kind);
    setError('');
    try {
      await fn();
      onClose();
    } catch {
      setError('Something went wrong. Check your connection and try again.');
      setBusy(null);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    run('save', async () => {
      if (section) await inv.renameSection(section.id, name);
      else onCreated?.(await inv.createSection(name));
    });
  };

  return (
    <Sheet label={section ? 'Edit section' : 'New section'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4 pt-2">
        <div className="text-center">
          <h2 className="text-2xl font-black tracking-tight">{section ? 'Edit section' : 'New section'}</h2>
          <p className="mt-1 text-sm text-zinc-400">A drawer, binder, box, or any place you keep cards.</p>
        </div>
        <TextInput
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          placeholder="e.g. Drawer 2 – Lane 3"
        />
        <ErrorNote>{error}</ErrorNote>
        <PrimaryButton type="submit" loading={busy === 'save'} disabled={!name.trim() || !!busy}>
          {section ? 'Save' : 'Create section'}
        </PrimaryButton>
        {section && (
          <button
            type="button"
            disabled={!!busy}
            onClick={() => (confirmDelete || count === 0 ? run('delete', () => inv.deleteSection(section.id)) : setConfirmDelete(true))}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-ink-800 py-3.5 text-[15px] font-bold text-blood-300 ring-1 ring-white/10 transition active:scale-[0.98] disabled:opacity-60"
          >
            <Trash2 className="h-4 w-4" />
            {confirmDelete ? `Tap again to delete it and its ${count.toLocaleString()} cards` : 'Delete section'}
          </button>
        )}
      </form>
    </Sheet>
  );
}
