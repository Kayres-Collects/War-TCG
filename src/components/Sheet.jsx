import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useBackClose } from '../hooks/useBackClose';

// Open sheets, newest last: Escape closes only the top one, and page scroll stays locked until all are closed.
const openSheets = [];

const SIZE_CLS = {
  md: 'max-w-md lg:max-w-lg',
  lg: 'max-w-md lg:max-w-2xl',
  xl: 'max-w-md lg:max-w-3xl'
};

// Bottom sheet on phones, centered dialog on wider screens. Animates out before calling onClose.
// closeNow lets the parent trigger the close animation (e.g. after picking an option).
export default function Sheet({ label, onClose, children, glow = true, accent = 'red', size = 'md', closeNow = false }) {
  const [closingSelf, setClosing] = useState(false);
  const closing = closingSelf || closeNow;
  const id = useId();
  const blue = accent === 'blue';

  useBackClose(() => setClosing(true));

  useEffect(() => {
    if (!closing) return;
    const t = setTimeout(onClose, 220);
    return () => clearTimeout(t);
  }, [closing, onClose]);

  useEffect(() => {
    openSheets.push(id);
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && openSheets.at(-1) === id && setClosing(true);
    window.addEventListener('keydown', onKey);
    return () => {
      openSheets.splice(openSheets.indexOf(id), 1);
      if (!openSheets.length) document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [id]);

  // Portal to <body> so animated/transformed ancestors can't trap the sheet under the tab bar.
  return createPortal(
    <div
      onClick={() => setClosing(true)}
      className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm transition-opacity duration-200 ${
        closing ? 'opacity-0' : 'animate-fade-in'
      }`}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full ${SIZE_CLS[size] ?? SIZE_CLS.md} max-h-[92dvh] lg:max-h-[86dvh] overflow-y-auto overscroll-contain no-scrollbar rounded-t-[28px] sm:rounded-[28px] bg-ink-900 ring-1 ring-white/10 transition-transform duration-200 ease-in ${
          blue ? 'shadow-[0_-20px_60px_-10px_rgba(37,99,235,0.35)]' : 'shadow-[0_-20px_60px_-10px_rgba(200,20,28,0.35)]'
        } ${
          closing ? 'translate-y-full sm:translate-y-8' : 'animate-sheet-up'
        }`}
      >
        {glow && (
          <div
            className={`pointer-events-none absolute inset-x-0 top-0 h-72 ${
              blue
                ? 'bg-[radial-gradient(70%_100%_at_50%_0%,rgba(56,189,248,0.3),transparent_70%)]'
                : 'bg-[radial-gradient(70%_100%_at_50%_0%,rgba(239,43,45,0.35),transparent_70%)]'
            }`}
          />
        )}

        <div className="sticky top-0 z-10 flex items-center justify-between px-5 pt-3 pb-2">
          <span className="mx-auto h-1.5 w-10 rounded-full bg-white/20 sm:hidden" />
          <button
            onClick={() => setClosing(true)}
            aria-label="Close"
            className="absolute right-4 top-3 rounded-full bg-black/50 p-2 text-zinc-300 ring-1 ring-white/10 backdrop-blur active:scale-90 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>,
    document.body
  );
}
