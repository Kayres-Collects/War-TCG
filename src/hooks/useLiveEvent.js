import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../auth/context';
import { useNow } from './useNow';
import { isLiveEventActive } from '../lib/bounty';

// Subscribes to the global active live event (`events/active`) for signed-in players.
export function useLiveEvent() {
  const { status } = useAuth();
  const signedIn = status === 'signedIn';
  const [raw, setRaw] = useState(null);
  const now = useNow(30_000);

  useEffect(() => {
    if (!signedIn) return;
    return onSnapshot(
      doc(db, 'events', 'active'),
      (snap) => setRaw(snap.exists() ? { id: snap.id, ...snap.data() } : null),
      () => setRaw(null)
    );
  }, [signedIn]);

  if (!signedIn || !isLiveEventActive(raw, now)) return { event: null, now };
  return { event: raw, now };
}
