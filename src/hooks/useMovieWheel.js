import { useCallback, useEffect, useRef, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../auth/context';
import { normalizeMovie } from '../lib/play';
import { loadSavedWheel, saveWheel } from '../play/fxUtils';

function sanitizeMovies(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const title = item.trim();
    if (!title) continue;
    const key = normalizeMovie(title);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(title);
    if (out.length >= 200) break;
  }
  return out;
}

// Syncs the signed-in player's Movie Night wheel with Firestore (`users/{uid}/settings/movieWheel`),
// mirrored to localStorage for instant initial loads and automatic migration of existing local wheels.
export function useMovieWheel() {
  const { status, user } = useAuth();
  const uid = status === 'signedIn' ? user?.uid : null;
  const [state, setState] = useState(() => ({ uid: null, loaded: false, movies: sanitizeMovies(loadSavedWheel()) }));
  const migrated = useRef(new Set());

  useEffect(() => {
    if (!uid) return;
    const ref = doc(db, 'users', uid, 'settings', 'movieWheel');
    return onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const movies = sanitizeMovies(snap.data()?.movies);
          saveWheel(movies);
          setState({ uid, loaded: true, movies });
          return;
        }
        const local = sanitizeMovies(loadSavedWheel());
        setState({ uid, loaded: true, movies: local });
        if (local.length && !migrated.current.has(uid)) {
          migrated.current.add(uid);
          setDoc(ref, { movies: local, updatedAt: serverTimestamp() }).catch(() => {});
        }
      },
      () => {
        setState({ uid, loaded: true, movies: sanitizeMovies(loadSavedWheel()) });
      }
    );
  }, [uid]);

  const saveMovies = useCallback(
    async (nextList) => {
      const clean = sanitizeMovies(nextList);
      saveWheel(clean);
      setState({ uid, loaded: true, movies: clean });
      if (!uid) return clean;
      await setDoc(doc(db, 'users', uid, 'settings', 'movieWheel'), {
        movies: clean,
        updatedAt: serverTimestamp()
      });
      return clean;
    },
    [uid]
  );

  return {
    movies: state.uid === uid ? state.movies : sanitizeMovies(loadSavedWheel()),
    loaded: state.uid === uid && state.loaded,
    saveMovies
  };
}
