import { useEffect, useRef } from 'react';

let nextOverlayId = 1;

// Pushes a transient history entry while a fullscreen overlay or scanner is open
// so the mobile hardware/gesture Back button closes it instead of exiting the app.
export function useBackClose(onClose) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const id = nextOverlayId++;
    let closedByBack = false;
    let active = true;

    window.history.pushState({ ...(window.history.state || {}), __warBackId: id }, '');

    const onPopState = () => {
      if (!active) return;
      if (window.history.state?.__warBackId === id) return;
      if (onCloseRef.current?.() === false) {
        // Handler intercepted Back (e.g. unsaved-cards confirmation); re-arm the guard entry.
        window.history.pushState({ ...(window.history.state || {}), __warBackId: id }, '');
        return;
      }
      closedByBack = true;
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      active = false;
      window.removeEventListener('popstate', onPopState);
      if (!closedByBack && window.history.state?.__warBackId === id) {
        window.history.back();
      }
    };
  }, []);
}
