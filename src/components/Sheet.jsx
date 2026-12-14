import { useEffect, useId, useRef, useState } from 'react';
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
  const [entered, setEntered] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const closing = closingSelf || closeNow;
  const id = useId();
  const blue = accent === 'blue';
  const panelRef = useRef(null);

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

  // Swipe down from the top of the sheet (or anywhere on the top grab bar) to dismiss.
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    let state = null;

    const onStart = (e) => {
      if (e.touches.length !== 1 || openSheets.at(-1) !== id) return;
      if (e.target.closest?.('input, select, textarea, [data-no-sheet-swipe]')) return;
      const t = e.touches[0];
      state = {
        startX: t.clientX,
        startY: t.clientY,
        startTime: Date.now(),
        startedAtTop: el.scrollTop <= 1,
        onHandle: Boolean(e.target.closest?.('[data-sheet-handle]')),
        active: false,
        dy: 0
      };
    };

    const onMove = (e) => {
      if (!state || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - state.startX;
      const dy = t.clientY - state.startY;

      if (!state.active) {
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) {
          state = null;
          return;
        }
        if (dy < -8) {
          // Scrolling upward inside the sheet
          state = null;
          return;
        }
        if (dy > 8 && (state.onHandle || (state.startedAtTop && el.scrollTop <= 1))) {
          state.active = true;
          setEntered(true);
          setDragging(true);
        } else {
          return;
        }
      }

      if (e.cancelable) e.preventDefault();
      state.dy = Math.max(0, dy);
      setDragY(state.dy);
    };

    const onEnd = () => {
      if (!state) return;
      const { active, dy, startTime } = state;
      state = null;
      if (!active) return;

      const vy = dy / Math.max(1, Date.now() - startTime);
      setDragging(false);
      if (dy > 95 || (dy > 35 && vy > 0.45)) {
        setClosing(true);
      } else {
        setDragY(0);
      }
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [id]);

  const backdropStyle =
    dragging && dragY > 0 ? { opacity: Math.max(0.15, 1 - dragY / 380) } : undefined;
  const panelStyle =
    !closing && dragY > 0 ? { transform: `translate3d(0, ${dragY}px, 0)` } : undefined;

  // Portal to <body> so animated/transformed ancestors can't trap the sheet under the tab bar.
  return createPortal(
    <div
      onClick={() => setClosing(true)}
      style={backdropStyle}
      className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm ${
        dragging ? '' : 'transition-opacity duration-200'
      } ${closing ? 'opacity-0' : entered ? '' : 'animate-fade-in'}`}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget) setEntered(true);
        }}
        style={panelStyle}
        className={`relative w-full ${SIZE_CLS[size] ?? SIZE_CLS.md} max-h-[92dvh] lg:max-h-[86dvh] overflow-y-auto overflow-x-hidden overscroll-contain no-scrollbar rounded-t-[28px] sm:rounded-[28px] bg-ink-900 ring-1 ring-white/10 ${
          dragging ? '' : 'transition-transform duration-200 ease-in'
        } ${
          blue
            ? 'shadow-[0_-20px_60px_-10px_rgba(37,99,235,0.35)]'
            : 'shadow-[0_-20px_60px_-10px_color-mix(in_srgb,var(--color-blood-600)_35%,transparent)]'
        } ${
          closing ? 'translate-y-full sm:translate-y-8' : entered ? '' : 'animate-sheet-up'
        }`}
      >
        {glow && (
          <div
            className={`pointer-events-none absolute inset-x-0 top-0 h-72 ${
              blue
                ? 'bg-[radial-gradient(70%_100%_at_50%_0%,rgba(56,189,248,0.3),transparent_70%)]'
                : 'bg-[radial-gradient(70%_100%_at_50%_0%,color-mix(in_srgb,var(--color-blood-500)_35%,transparent),transparent_70%)]'
            }`}
          />
        )}

        <div data-sheet-handle className="sticky top-0 z-10 flex items-center justify-between px-5 pt-3 pb-2">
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
