import { useCallback, useState } from 'react';
import { QrCode } from 'lucide-react';
import QrScanner from '../QrScanner';
import Sheet from '../Sheet';
import { CODE_LENGTH, codeFromScan, isValidCode, normalizeCode } from '../../lib/share';
import { setPendingDeckShare } from '../../share/pendingDeckShare';
import { PrimaryButton } from '../auth/fields';

export default function EnterDeckCodeSheet({ onClose }) {
  const [code, setCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const valid = isValidCode(code);

  const onScan = useCallback(
    (text) => {
      const scanned = codeFromScan(text, 'd');
      setScanning(false);
      if (isValidCode(scanned)) {
        setPendingDeckShare(scanned);
        onClose();
      } else setScanError('That QR code isn’t a War TCG deck share. Try again or type the code.');
    },
    [onClose]
  );

  const submit = (e) => {
    e.preventDefault();
    if (!valid) return;
    setPendingDeckShare(code);
    onClose();
  };

  return (
    <Sheet label="View a shared deck" onClose={onClose}>
      {scanning && <QrScanner onResult={onScan} onClose={() => setScanning(false)} />}
      <form onSubmit={submit} className="space-y-5 pt-2 text-center">
        <div>
          <h2 className="text-2xl font-black tracking-tight">View a shared deck</h2>
          <p className="mt-1 text-sm text-zinc-400">Scan their QR code, or type the {CODE_LENGTH}-character deck code they gave you.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setScanError('');
            setScanning(true);
          }}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-4 text-base font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 transition hover:brightness-110 active:scale-[0.98]"
        >
          <QrCode className="h-5 w-5" /> Scan QR code
        </button>
        {scanError && <p className="text-sm text-amber-300">{scanError}</p>}
        <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
          <span className="h-px flex-1 bg-white/10" /> or enter code <span className="h-px flex-1 bg-white/10" />
        </div>
        <input
          value={code}
          onChange={(e) => setCode(normalizeCode(e.target.value))}
          placeholder="ABC234"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          aria-label="Deck share code"
          className="w-full rounded-2xl bg-ink-800/90 py-4 text-center font-mono text-3xl font-black uppercase tracking-[0.35em] ring-1 ring-white/10 placeholder:text-zinc-700 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
        />
        <PrimaryButton type="submit" disabled={!valid}>
          View deck
        </PrimaryButton>
      </form>
    </Sheet>
  );
}
