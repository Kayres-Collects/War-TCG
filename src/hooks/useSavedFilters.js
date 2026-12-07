import { useCallback, useEffect, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../auth/context';

const DON_INCLUDE_MARKER = '__don_include__';
const DON_ONLY_MARKER = '__don_only__';

function decodeSavedFilter(raw) {
  const rawCats = Array.isArray(raw?.categories) ? raw.categories : [];
  const don = rawCats.includes(DON_ONLY_MARKER)
    ? 'only'
    : rawCats.includes(DON_INCLUDE_MARKER)
      ? 'include'
      : raw?.don || 'off';
  const categories = rawCats.filter((c) => c !== DON_INCLUDE_MARKER && c !== DON_ONLY_MARKER);
  return { ...raw, categories, don };
}

function encodeCategories(categories = [], don = 'off') {
  const clean = categories.filter((c) => c !== DON_INCLUDE_MARKER && c !== DON_ONLY_MARKER);
  if (don === 'only') return [...clean, DON_ONLY_MARKER];
  if (don === 'include') return [...clean, DON_INCLUDE_MARKER];
  return clean;
}

const LOCAL_KEY = 'wartcg:savedFilters';
const readLocal = () => {
  try {
    return (JSON.parse(localStorage.getItem(LOCAL_KEY)) ?? []).map(decodeSavedFilter);
  } catch {
    return [];
  }
};

// Signed-in players: synced to users/{uid}/filters. Guests: kept on this device.
export function useSavedFilters() {
  const { status, user } = useAuth();
  const uid = status === 'signedIn' ? user?.uid : null;
  const [remote, setRemote] = useState({ uid: null, items: [] });
  const [local, setLocal] = useState(readLocal);

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(collection(db, 'users', uid, 'filters'), orderBy('createdAt', 'asc')),
      (snap) => setRemote({ uid, items: snap.docs.map((d) => decodeSavedFilter({ id: d.id, ...d.data() })) }),
      () => setRemote({ uid, items: [] })
    );
  }, [uid]);

  const saved = uid ? (remote.uid === uid ? remote.items : []) : local;

  const save = useCallback(
    async (name, filter) => {
      const entry = {
        name: name.trim().slice(0, 40),
        keywords: filter.keywords,
        colors: filter.colors,
        categories: encodeCategories(filter.categories, filter.don),
        alts: filter.alts
      };
      if (uid) {
        await addDoc(collection(db, 'users', uid, 'filters'), { ...entry, createdAt: serverTimestamp() });
      } else {
        setLocal((prev) => {
          const next = [...prev, decodeSavedFilter({ id: crypto.randomUUID(), ...entry })];
          localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
          return next;
        });
      }
    },
    [uid]
  );

  const remove = useCallback(
    async (id) => {
      if (uid) {
        await deleteDoc(doc(db, 'users', uid, 'filters', id));
      } else {
        setLocal((prev) => {
          const next = prev.filter((f) => f.id !== id);
          localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
          return next;
        });
      }
    },
    [uid]
  );

  return { saved, save, remove, synced: Boolean(uid) };
}
