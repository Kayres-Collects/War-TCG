import { useState } from 'react';
import Sheet from '../Sheet';
import { isValidCode, normalizeCode, CODE_LENGTH } from '../../lib/share';
import { setPendingShare } from '../../share/pendingShare';
import { PrimaryButton } from '../auth/fields';

export default function EnterCodeSheet({ onClose }) {
  const [code, setCode] = useState('');
  const valid = isValidCode(code);

  const submit = (e) => {
    e.preventDefault();
    if (!valid) return;
    setPendingShare(code);
    onClose();
  };

  return (
    <Sheet label="Enter a share code" onClose={onClose}>
      <form onSubmit={submit} className="space-y-5 pt-2 text-center">
        <div>
          <h2 className="text-2xl font-black tracking-tight">Friend’s inventory</h2>
          <p className="mt-1 text-sm text-zinc-400">Type the {CODE_LENGTH}-character code they gave you.</p>
        </div>
        <input
          autoFocus
          value={code}
          onChange={(e) => setCode(normalizeCode(e.target.value))}
          placeholder="ABC234"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          aria-label="Share code"
          className="w-full rounded-2xl bg-ink-800/90 py-4 text-center font-mono text-3xl font-black uppercase tracking-[0.35em] ring-1 ring-white/10 placeholder:text-zinc-700 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
        />
        <PrimaryButton type="submit" disabled={!valid}>
          View cards
        </PrimaryButton>
        <p className="text-xs text-zinc-500">Got a QR code instead? Scan it with your phone’s camera.</p>
      </form>
    </Sheet>
  );
}
