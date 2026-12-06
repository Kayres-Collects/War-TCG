import { useEffect, useRef, useState } from 'react';

const EDGE_GUARD_PX = 24;
const LOCK_DISTANCE_PX = 14;
const SWIPE_DISTANCE_PX = 64;
const FLICK_DISTANCE_PX = 36;
const FLICK_VELOCITY = 0.45; // px per ms

// Avoid hijacking inputs, sliders, explicit opt-outs, or horizontally scrollable containers.
function shouldIgnoreTarget(target) {
  let el = target instanceof Element ? target : target?.parentElement ?? null;
  while (el && el !== document.body) {
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable) return true;
    if (el.hasAttribute('data-no-swipe')) return true;
    if (el.scrollWidth > el.clientWidth + 4) {
      const ox = window.getComputedStyle(el).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
    el = el.parentElement;
  }
  return false;
}

// Mobile horizontal swipe between primary tabs with edge-guard, vertical-scroll lock,
// rubber-band resistance at first/last tab, and velocity-aware flick switching.
export function useTabSwipe({ enabled, tabs, activeTab, onSwipe }) {
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);

  const latestRef = useRef({ tabs, activeTab, onSwipe });
  useEffect(() => {
    latestRef.current = { tabs, activeTab, onSwipe };
  }, [tabs, activeTab, onSwipe]);

  useEffect(() => {
    if (!enabled) return;

    let gesture = null;

    const reset = () => {
      gesture = null;
      setDragX(0);
      setDragging(false);
    };

    const onTouchStart = (e) => {
      if (e.touches.length !== 1) {
        if (gesture) reset();
        return;
      }
      // Never intercept touches while any sheet, dialog, or modal is open.
      if (document.querySelector('[role="dialog"]')) return;
      const t = e.touches[0];
      if (t.clientX < EDGE_GUARD_PX || t.clientX > window.innerWidth - EDGE_GUARD_PX) return;
      if (shouldIgnoreTarget(e.target)) return;

      gesture = {
        startX: t.clientX,
        startY: t.clientY,
        lastDx: 0,
        startTime: Date.now(),
        lock: null // 'h' | 'v' | null
      };
    };

    const onTouchMove = (e) => {
      if (!gesture) return;
      if (e.touches.length !== 1) {
        reset();
        return;
      }
      const t = e.touches[0];
      const dx = t.clientX - gesture.startX;
      const dy = t.clientY - gesture.startY;
      gesture.lastDx = dx;

      if (!gesture.lock) {
        if (Math.hypot(dx, dy) < LOCK_DISTANCE_PX) return;
        if (Math.abs(dy) >= Math.abs(dx) * 0.75) {
          gesture.lock = 'v';
          return;
        }
        if (Math.abs(dx) > Math.abs(dy) * 1.4) {
          gesture.lock = 'h';
          setDragging(true);
        } else {
          return;
        }
      }

      if (gesture.lock !== 'h') return;

      const { tabs: curTabs, activeTab: curTab } = latestRef.current;
      const idx = curTabs.findIndex((item) => item.id === curTab);
      const hasTarget = (dx < 0 && idx >= 0 && idx < curTabs.length - 1) || (dx > 0 && idx > 0);
      const visual = hasTarget
        ? Math.sign(dx) * Math.min(72, Math.abs(dx) * 0.45)
        : Math.sign(dx) * Math.min(26, Math.abs(dx) * 0.16);
      setDragX(visual);
    };

    const onTouchEnd = () => {
      if (!gesture) return;
      const g = gesture;
      reset();
      if (g.lock !== 'h') return;

      const dx = g.lastDx;
      const elapsed = Math.max(1, Date.now() - g.startTime);
      const velocity = Math.abs(dx) / elapsed;
      const triggered = Math.abs(dx) >= SWIPE_DISTANCE_PX || (Math.abs(dx) >= FLICK_DISTANCE_PX && velocity >= FLICK_VELOCITY);
      if (!triggered) return;

      const { tabs: curTabs, activeTab: curTab, onSwipe: fireSwipe } = latestRef.current;
      const idx = curTabs.findIndex((item) => item.id === curTab);
      if (idx < 0) return;

      const step = dx < 0 ? 1 : -1;
      const nextIdx = idx + step;
      if (nextIdx < 0 || nextIdx >= curTabs.length) return;

      navigator.vibrate?.(8);
      fireSwipe(curTabs[nextIdx].id, step > 0 ? 'left' : 'right');
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', reset, { passive: true });

    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', reset);
    };
  }, [enabled]);

  return { dragX: enabled ? dragX : 0, dragging: enabled && dragging };
}
