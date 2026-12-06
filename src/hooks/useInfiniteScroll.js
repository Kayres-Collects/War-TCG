import { useEffect, useRef, useState } from 'react';

// Reliable infinite scroll that survives tab switches, fast momentum scrolling, and multi-entry
// IntersectionObserver batches. Uses a callback ref so mounting/remounting the sentinel always
// rebinds cleanly, paired with a passive scroll/resize geometric fallback.
export function useInfiniteScroll({ hasMore, onLoadMore, root = null, rootMargin = 1200, triggerKey }) {
  const [sentinel, setSentinel] = useState(null);
  const loadMoreRef = useRef(onLoadMore);

  useEffect(() => {
    loadMoreRef.current = onLoadMore;
  }, [onLoadMore]);

  useEffect(() => {
    if (!sentinel || !hasMore) return;

    let fired = false;
    let rafId = 0;

    const trigger = () => {
      if (fired) return;
      fired = true;
      loadMoreRef.current();
    };

    const checkPosition = () => {
      if (fired) return;
      const rect = sentinel.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      const limit = root ? root.getBoundingClientRect().bottom + rootMargin : window.innerHeight + rootMargin;
      if (rect.top <= limit) trigger();
    };

    const scheduleCheck = () => {
      if (fired || rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        checkPosition();
      });
    };

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              if (entries.some((e) => e.isIntersecting)) trigger();
            },
            { root: root ?? null, rootMargin: `${rootMargin}px 0px` }
          )
        : null;
    observer?.observe(sentinel);

    const scrollTarget = root ?? window;
    scrollTarget.addEventListener('scroll', scheduleCheck, { passive: true });
    window.addEventListener('resize', scheduleCheck, { passive: true });

    // Re-check after layout in case the sentinel is still inside rootMargin after loading a batch.
    scheduleCheck();

    return () => {
      observer?.disconnect();
      scrollTarget.removeEventListener('scroll', scheduleCheck);
      window.removeEventListener('resize', scheduleCheck);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [sentinel, hasMore, root, rootMargin, triggerKey]);

  return setSentinel;
}
