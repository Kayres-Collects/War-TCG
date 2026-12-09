import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { APP_VERSION } from './changelog';

export const FEATURE_AREAS = [
  { id: 'cards', label: 'Cards & DB' },
  { id: 'scanner', label: 'Scanner' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'decks', label: 'Deck Builder' },
  { id: 'play', label: 'Play / Live' },
  { id: 'bounties', label: 'Bounties' },
  { id: 'shop', label: 'Proxy Shop' },
  { id: 'ui', label: 'UI / Themes' },
  { id: 'other', label: 'Other' }
];

export const FEATURE_STAGES = [
  {
    id: 'pending',
    label: 'Pending',
    short: 'Pending',
    cls: 'bg-amber-400/15 text-amber-300 ring-amber-400/35',
    dot: 'bg-amber-400',
    colBg: 'border-amber-400/25'
  },
  {
    id: 'possible',
    label: 'Possible',
    short: 'Possible',
    cls: 'bg-violet-500/15 text-violet-300 ring-violet-400/35',
    dot: 'bg-violet-400',
    colBg: 'border-violet-400/25'
  },
  {
    id: 'planned',
    label: 'Planned',
    short: 'Planned',
    cls: 'bg-sky-500/15 text-sky-300 ring-sky-400/35',
    dot: 'bg-sky-400',
    colBg: 'border-sky-400/25'
  },
  {
    id: 'working_on',
    label: 'Working On',
    short: 'Working On',
    cls: 'bg-orange-500/15 text-orange-300 ring-orange-400/35',
    dot: 'bg-orange-400',
    colBg: 'border-orange-400/25'
  },
  {
    id: 'completed',
    label: 'Completed',
    short: 'Completed',
    cls: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/35',
    dot: 'bg-emerald-400',
    colBg: 'border-emerald-400/25'
  },
  {
    id: 'archived',
    label: 'Archived',
    short: 'Archived',
    cls: 'bg-zinc-500/20 text-zinc-400 ring-white/15',
    dot: 'bg-zinc-400',
    colBg: 'border-white/10'
  }
];

export const STAGE_MAP = Object.fromEntries(FEATURE_STAGES.map((s) => [s.id, s]));
export const AREA_LABEL = Object.fromEntries(FEATURE_AREAS.map((a) => [a.id, a.label]));

export const FEATURE_PRIORITIES = {
  low: { label: 'Low', cls: 'bg-zinc-500/15 text-zinc-400 ring-white/10' },
  medium: { label: 'Normal', cls: 'bg-ink-800 text-zinc-300 ring-white/10' },
  high: { label: 'High Priority', cls: 'bg-blood-500/20 text-blood-300 ring-blood-500/35' }
};

export const GROUP_COLORS = [
  { id: 'amber', label: 'Gold', cls: 'bg-amber-400/15 text-amber-200 ring-amber-400/35', dot: 'bg-amber-400' },
  { id: 'sky', label: 'Blue', cls: 'bg-sky-500/15 text-sky-200 ring-sky-400/35', dot: 'bg-sky-400' },
  { id: 'violet', label: 'Purple', cls: 'bg-violet-500/15 text-violet-200 ring-violet-400/35', dot: 'bg-violet-400' },
  { id: 'emerald', label: 'Green', cls: 'bg-emerald-500/15 text-emerald-200 ring-emerald-400/35', dot: 'bg-emerald-400' },
  { id: 'rose', label: 'Red', cls: 'bg-blood-500/15 text-blood-200 ring-blood-400/35', dot: 'bg-blood-400' },
  { id: 'zinc', label: 'Slate', cls: 'bg-zinc-500/20 text-zinc-200 ring-white/15', dot: 'bg-zinc-400' }
];

export const GROUP_COLOR_MAP = Object.fromEntries(GROUP_COLORS.map((c) => [c.id, c]));

// Player submission — fire-and-forget; never surfaced back to the player or notified on status changes.
export async function submitFeatureRequest({ uid, username, area = 'other', title, description }) {
  const cleanTitle = String(title ?? '').trim().slice(0, 100);
  const cleanDesc = String(description ?? '').trim().slice(0, 1000);
  if (!cleanTitle) throw new Error('Enter a short title for your idea.');
  if (!cleanDesc) throw new Error('Tell us a bit more about what you have in mind.');

  const ref = await addDoc(collection(db, 'featureRequests'), {
    uid,
    username,
    origin: 'player',
    area: AREA_LABEL[area] ? area : 'other',
    title: cleanTitle,
    description: cleanDesc,
    version: String(APP_VERSION || '1.0').slice(0, 20),
    status: 'pending',
    groupId: null,
    priority: 'medium',
    targetDate: '',
    notes: [],
    createdAt: serverTimestamp(),
    statusUpdatedAt: serverTimestamp()
  });
  return ref.id;
}

// Admin-only: create an internal admin idea in the shared planning board.
export async function adminCreateFeatureIdea({
  title,
  description = '',
  area = 'other',
  status = 'possible',
  groupId = null,
  priority = 'medium',
  targetDate = '',
  adminUid,
  adminName = 'Admin'
}) {
  const cleanTitle = String(title ?? '').trim().slice(0, 100);
  const cleanDesc = String(description ?? '').trim().slice(0, 1000);
  if (!cleanTitle) throw new Error('Enter a title for the idea.');

  const safeStatus = STAGE_MAP[status] ? status : 'possible';
  const ref = await addDoc(collection(db, 'featureRequests'), {
    uid: adminUid ?? null,
    username: String(adminName || 'Admin').slice(0, 40),
    origin: 'admin',
    area: AREA_LABEL[area] ? area : 'other',
    title: cleanTitle,
    description: cleanDesc,
    version: String(APP_VERSION || '1.0').slice(0, 20),
    status: safeStatus,
    groupId: groupId || null,
    priority: FEATURE_PRIORITIES[priority] ? priority : 'medium',
    targetDate: String(targetDate || '').slice(0, 32),
    notes: [],
    createdAt: serverTimestamp(),
    statusUpdatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    updatedBy: adminUid ?? null
  });

  await addDoc(collection(db, 'adminLogs'), {
    action: 'feature_idea',
    targetUid: null,
    targetName: cleanTitle.slice(0, 60),
    detail: `Added admin idea (${STAGE_MAP[safeStatus].label})`,
    actorUid: adminUid ?? null,
    at: serverTimestamp()
  });

  return ref.id;
}

// Admin-only: update status, group, priority, targetDate, or edited title/description.
export async function adminUpdateFeatureRequest({ id, patch, logDetail = '', title = 'Feature', adminUid }) {
  const payload = {
    ...patch,
    updatedAt: serverTimestamp(),
    updatedBy: adminUid ?? null
  };
  if (patch.status) {
    payload.statusUpdatedAt = serverTimestamp();
  }
  await updateDoc(doc(db, 'featureRequests', id), payload);

  if (logDetail) {
    await addDoc(collection(db, 'adminLogs'), {
      action: 'feature_update',
      targetUid: null,
      targetName: String(title || 'Feature').slice(0, 60),
      detail: logDetail.slice(0, 180),
      actorUid: adminUid ?? null,
      at: serverTimestamp()
    });
  }
}

// Admin-only: append a timestamped collaborative note to a feature request / idea.
export async function adminAddFeatureNote({ id, existingNotes = [], text, adminUid, adminName = 'Admin' }) {
  const clean = String(text ?? '').trim().slice(0, 500);
  if (!clean) throw new Error('Enter a note first.');
  const note = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text: clean,
    authorUid: adminUid ?? null,
    authorName: String(adminName || 'Admin').slice(0, 40),
    createdAtMs: Date.now()
  };
  const next = [...existingNotes, note];
  await updateDoc(doc(db, 'featureRequests', id), {
    notes: next,
    updatedAt: serverTimestamp(),
    updatedBy: adminUid ?? null
  });
  return note;
}

export async function adminDeleteFeatureNote({ id, existingNotes = [], noteId, adminUid }) {
  const next = existingNotes.filter((n) => n.id !== noteId);
  await updateDoc(doc(db, 'featureRequests', id), {
    notes: next,
    updatedAt: serverTimestamp(),
    updatedBy: adminUid ?? null
  });
}

export async function adminDeleteFeatureRequest(id, { title = 'Feature', adminUid } = {}) {
  await deleteDoc(doc(db, 'featureRequests', id));
  await addDoc(collection(db, 'adminLogs'), {
    action: 'feature_update',
    targetUid: null,
    targetName: String(title || 'Feature').slice(0, 60),
    detail: 'Deleted feature request',
    actorUid: adminUid ?? null,
    at: serverTimestamp()
  });
}

// Admin-only: shared planning groups for bundling related requests & ideas.
export async function adminCreateFeatureGroup({ name, color = 'amber', description = '', adminUid, adminName = 'Admin' }) {
  const cleanName = String(name ?? '').trim().slice(0, 50);
  if (!cleanName) throw new Error('Enter a group name.');
  const ref = await addDoc(collection(db, 'featureGroups'), {
    name: cleanName,
    color: GROUP_COLOR_MAP[color] ? color : 'amber',
    description: String(description ?? '').trim().slice(0, 200),
    createdBy: adminUid ?? null,
    createdByName: String(adminName || 'Admin').slice(0, 40),
    createdAt: serverTimestamp()
  });
  return ref.id;
}

export async function adminUpdateFeatureGroup(groupId, patch) {
  await updateDoc(doc(db, 'featureGroups', groupId), {
    ...patch,
    updatedAt: serverTimestamp()
  });
}

export async function adminDeleteFeatureGroup(groupId, assignedRequests = []) {
  const batch = writeBatch(db);
  for (const r of assignedRequests) {
    batch.update(doc(db, 'featureRequests', r.id), { groupId: null, updatedAt: serverTimestamp() });
  }
  batch.delete(doc(db, 'featureGroups', groupId));
  await batch.commit();
}
