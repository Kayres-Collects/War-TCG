import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FieldPath,
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../auth/context';
import { MAX_ITEMS_PER_SECTION, decodeItem, encodeItem, itemKey } from '../lib/inventory';
import { InventoryContext } from './context';

// Natural alphanumeric order: "Drawer 2" before "Drawer 10".
const sectionCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const bySectionName = (a, b) => sectionCollator.compare(a.name, b.name);

const fail = (message) => Object.assign(new Error(message), { code: 'inventory/too-large' });

// Each section (drawer, binder, box…) is one document: users/{uid}/sections/{id}
// { name, order, createdAt, items: { [itemKey]: encodedItem } }
export default function InventoryProvider({ children }) {
  const { status, user } = useAuth();
  const uid = status === 'signedIn' ? user?.uid : null;
  const [state, setState] = useState({ uid: null, loaded: false, sections: [] });

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(collection(db, 'users', uid, 'sections'), orderBy('order', 'asc')),
      (snap) =>
        setState({
          uid,
          loaded: true,
          sections: snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: data.name,
              order: data.order,
              items: Object.entries(data.items ?? {})
                .map(([key, raw]) => decodeItem(key, raw))
                .filter(Boolean)
            };
          })
          .sort(bySectionName)
        }),
      () => setState({ uid, loaded: true, sections: [] })
    );
  }, [uid]);

  const sections = useMemo(() => (state.uid === uid ? state.sections : []), [state, uid]);
  const loaded = state.uid === uid && state.loaded;
  const sectionRef = useCallback((id) => doc(db, 'users', uid, 'sections', id), [uid]);

  // changes: Map<sectionId, Array<[key, item | null]>>; null deletes the entry.
  const commit = useCallback(
    async (changes) => {
      const batch = writeBatch(db);
      for (const [sectionId, list] of changes) {
        if (!list.length) continue;
        const args = list.flatMap(([key, item]) => [
          new FieldPath('items', key),
          item ? encodeItem(item) : deleteField()
        ]);
        batch.update(sectionRef(sectionId), ...args);
      }
      await batch.commit();
    },
    [sectionRef]
  );

  const value = useMemo(() => {
    const byId = new Map(sections.map((s) => [s.id, s]));
    const findItem = (sectionId, key) => byId.get(sectionId)?.items.find((i) => i.key === key);

    const ownedByCard = new Map();
    for (const s of sections) {
      for (const it of s.items) if (it.card) ownedByCard.set(it.card, (ownedByCard.get(it.card) ?? 0) + it.qty);
    }

    const newSectionDoc = (name, items = {}) => ({
      name: name.trim().slice(0, 40),
      order: Date.now(),
      items,
      createdAt: serverTimestamp()
    });

    return {
      loaded,
      sections,
      ownedByCard,

      async createSection(name) {
        const ref = doc(collection(db, 'users', uid, 'sections'));
        const batch = writeBatch(db);
        batch.set(ref, newSectionDoc(name));
        await batch.commit();
        return ref.id;
      },

      renameSection: (id, name) => updateDoc(sectionRef(id), { name: name.trim().slice(0, 40) }),

      deleteSection: (id) => deleteDoc(sectionRef(id)),

      // Adds to an existing matching entry (same printing/variant/condition) or creates one.
      async addItem(sectionId, item) {
        const key = itemKey(item);
        const existing = findItem(sectionId, key);
        const section = byId.get(sectionId);
        if (!existing && section && section.items.length >= MAX_ITEMS_PER_SECTION) {
          throw fail('This section is full. Create another section for more cards.');
        }
        const next = existing ? { ...existing, qty: existing.qty + item.qty } : item;
        await commit(new Map([[sectionId, [[key, next]]]]));
      },

      setQty(sectionId, item, qty) {
        return commit(new Map([[sectionId, [[item.key, qty > 0 ? { ...item, qty } : null]]]]));
      },

      removeItem(sectionId, item) {
        return commit(new Map([[sectionId, [[item.key, null]]]]));
      },

      // Edits an entry; if its identity or section changes it's moved and merged into any match.
      async updateItem(fromSectionId, oldItem, toSectionId, newItem) {
        const newKey = itemKey(newItem);
        const changes = new Map();
        const push = (sid, change) => changes.set(sid, [...(changes.get(sid) ?? []), change]);
        if (fromSectionId === toSectionId && newKey === oldItem.key) {
          push(toSectionId, [newKey, newItem]);
        } else {
          const target = findItem(toSectionId, newKey);
          push(fromSectionId, [oldItem.key, null]);
          push(toSectionId, [newKey, target ? { ...target, qty: target.qty + newItem.qty } : newItem]);
        }
        await commit(changes);
      },

      // plan: { mode: 'add' | 'replace', targets: [{ sectionId | null, newName, items: [] }] }
      async importItems({ mode, targets }) {
        const batch = writeBatch(db);
        for (const t of targets) {
          const incoming = new Map();
          for (const it of t.items) {
            const key = itemKey(it);
            const prev = incoming.get(key);
            incoming.set(key, prev ? { ...prev, qty: prev.qty + it.qty } : it);
          }

          if (!t.sectionId) {
            if (incoming.size > MAX_ITEMS_PER_SECTION) throw fail(`“${t.newName}” has too many different cards for one section.`);
            const items = Object.fromEntries([...incoming].map(([k, it]) => [k, encodeItem(it)]));
            batch.set(doc(collection(db, 'users', uid, 'sections')), newSectionDoc(t.newName, items));
            continue;
          }

          const section = byId.get(t.sectionId);
          if (mode === 'replace') {
            if (incoming.size > MAX_ITEMS_PER_SECTION) throw fail(`“${section.name}” would have too many different cards.`);
            const items = Object.fromEntries([...incoming].map(([k, it]) => [k, encodeItem(it)]));
            batch.update(sectionRef(t.sectionId), { items });
          } else {
            const existing = new Map(section.items.map((i) => [i.key, i]));
            const newKeys = [...incoming.keys()].filter((k) => !existing.has(k)).length;
            if (existing.size + newKeys > MAX_ITEMS_PER_SECTION) throw fail(`“${section.name}” would have too many different cards.`);
            const args = [...incoming].flatMap(([k, it]) => {
              const cur = existing.get(k);
              return [new FieldPath('items', k), encodeItem(cur ? { ...cur, ...it, qty: cur.qty + it.qty } : it)];
            });
            if (args.length) batch.update(sectionRef(t.sectionId), ...args);
          }
        }
        await batch.commit();
      }
    };
  }, [uid, loaded, sections, sectionRef, commit]);

  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>;
}
