import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { thumbUrl } from '../lib/images';

const GAP = 12;
const SLACK = 96; // extra width so rotated rows never show an empty corner
let nextKey = 0;

// One endlessly sliding row. Cards that leave on the right are dropped and a fresh
// random card is fed in on the left, so the wall never visibly repeats.
export default function CardWallRow({ pickCard, speed, cardWidth, reverseStart = false }) {
  const step = cardWidth + GAP;
  const containerRef = useRef(null);
  const trackRef = useRef(null);
  const offsetRef = useRef(-step);
  const pendingShift = useRef(0);
  const [slots, setSlots] = useState([]);

  // Fill enough slots to cover the row (plus a hidden buffer card at each end).
  useLayoutEffect(() => {
    const width = containerRef.current?.offsetWidth ?? 400;
    const count = Math.ceil((width + SLACK) / step) + 2;
    setSlots(Array.from({ length: count }, () => ({ key: nextKey++, card: pickCard(), fresh: false })));
    offsetRef.current = reverseStart ? -step * 1.5 : -step;
  }, [pickCard, step, reverseStart]);

  // Apply the offset correction for a recycled card in the same frame it renders, so nothing jumps.
  useLayoutEffect(() => {
    if (pendingShift.current) {
      offsetRef.current -= pendingShift.current;
      pendingShift.current = 0;
    }
    if (trackRef.current) trackRef.current.style.transform = `translate3d(${offsetRef.current}px,0,0)`;
  }, [slots]);

  useEffect(() => {
    if (!slots.length) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    let raf;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(now - last, 50) / 1000; // clamp so returning to the tab doesn't jump
      last = now;
      offsetRef.current += speed * dt;
      if (offsetRef.current > -step && !pendingShift.current) {
        pendingShift.current = step;
        setSlots((prev) => [{ key: nextKey++, card: pickCard(), fresh: true }, ...prev.slice(0, -1)]);
      }
      if (trackRef.current) trackRef.current.style.transform = `translate3d(${offsetRef.current}px,0,0)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [slots.length, speed, step, pickCard]);

  return (
    <div
      ref={containerRef}
      className="overflow-hidden [mask-image:linear-gradient(to_right,transparent_4%,black_26%,black_74%,transparent_96%)]"
    >
      <div ref={trackRef} className="flex w-max will-change-transform" style={{ gap: GAP }}>
        {slots.map(({ key, card, fresh }) => (
          <WallCard key={key} card={card} width={cardWidth} fresh={fresh} />
        ))}
      </div>
    </div>
  );
}

function WallCard({ card, width, fresh }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div
      className={`relative aspect-[63/88] shrink-0 overflow-hidden rounded-xl ring-1 ring-white/10 shadow-xl shadow-black/60 ${
        loaded ? 'bg-ink-800' : 'skeleton'
      }`}
      style={{ width }}
    >
      <img
        src={thumbUrl(card.img)}
        alt=""
        width={240}
        height={335}
        decoding="async"
        draggable={false}
        onLoad={() => setLoaded(true)}
        className={`h-full w-full object-cover transition-[opacity,transform,filter] duration-700 ease-smooth ${
          loaded ? 'opacity-100 scale-100 blur-0' : `opacity-0 ${fresh ? 'scale-90 blur-sm' : 'scale-[1.03]'}`
        }`}
      />
    </div>
  );
}
