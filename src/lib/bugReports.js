import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import { APP_VERSION } from './changelog';
import { adminSendNotification } from './admin';

export const BUG_CATEGORIES = [
  { id: 'cards', label: 'Cards' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'decks', label: 'Decks' },
  { id: 'play', label: 'Play / Live' },
  { id: 'bounties', label: 'Bounties' },
  { id: 'account', label: 'Account' },
  { id: 'other', label: 'Other' }
];

export const BUG_STATUS = {
  open: { label: 'Open', cls: 'bg-amber-400/15 text-amber-300 ring-amber-400/35' },
  in_progress: { label: 'In Progress', cls: 'bg-sky-500/15 text-sky-300 ring-sky-400/35' },
  resolved: { label: 'Resolved', cls: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/35' },
  dismissed: { label: 'Dismissed', cls: 'bg-zinc-500/20 text-zinc-400 ring-white/15' }
};

function detectDeviceSummary() {
  if (typeof window === 'undefined') return '';
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pwa = window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator?.standalone ? 'PWA' : 'Web';
  const ua = navigator.userAgent || '';
  const os = /iPhone|iPad|iPod/i.test(ua)
    ? 'iOS'
    : /Android/i.test(ua)
      ? 'Android'
      : /Mac OS X/i.test(ua)
        ? 'macOS'
        : /Windows/i.test(ua)
          ? 'Windows'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Unknown';
  return `${os} · ${pwa} · ${w}×${h}`.slice(0, 160);
}

export const MAX_BUG_SCREENSHOTS = 3;

export async function submitBugReport({ uid, username, category = 'other', title, description, screenshots = [] }) {
  const cleanTitle = String(title ?? '').trim().slice(0, 100);
  const cleanDesc = String(description ?? '').trim().slice(0, 1000);
  if (!cleanTitle) throw new Error('Enter a short summary of the bug.');
  if (!cleanDesc) throw new Error('Please describe what happened.');

  const cleanShots = Array.isArray(screenshots)
    ? screenshots.filter((s) => typeof s === 'string' && s.startsWith('data:image/')).slice(0, MAX_BUG_SCREENSHOTS)
    : [];

  const payload = {
    uid,
    username,
    category,
    title: cleanTitle,
    description: cleanDesc,
    version: String(APP_VERSION || '1.0').slice(0, 20),
    device: detectDeviceSummary(),
    status: 'open',
    adminNote: '',
    createdAt: serverTimestamp()
  };
  if (cleanShots.length > 0) {
    payload.screenshots = cleanShots;
  }

  const ref = await addDoc(collection(db, 'bugReports'), payload);
  return ref.id;
}

export function deleteBugReport(id) {
  return deleteDoc(doc(db, 'bugReports', id));
}

export async function adminUpdateBugReport({
  id,
  status,
  adminNote = '',
  notifyReporter = false,
  reporterUid = null,
  title = 'Bug report',
  adminUid
}) {
  const cleanNote = String(adminNote ?? '').trim().slice(0, 400);
  await updateDoc(doc(db, 'bugReports', id), {
    status,
    adminNote: cleanNote,
    updatedAt: serverTimestamp(),
    updatedBy: adminUid ?? null
  });

  await addDoc(collection(db, 'adminLogs'), {
    action: 'bug_update',
    targetUid: reporterUid ?? null,
    targetName: title.slice(0, 60),
    detail: `Status → ${BUG_STATUS[status]?.label ?? status}${cleanNote ? ` · ${cleanNote}` : ''}`,
    actorUid: adminUid ?? null,
    at: serverTimestamp()
  });

  if (notifyReporter && reporterUid) {
    const label = BUG_STATUS[status]?.label ?? status;
    await adminSendNotification({
      recipientUids: [reporterUid],
      audienceLabel: 'Bug reporter',
      kind: 'message',
      title: `Bug report update: ${label}`,
      body: cleanNote
        ? `Regarding "${title}":\n${cleanNote}`
        : `Your bug report "${title}" was marked as ${label}. Thanks for helping improve War TCG!`,
      adminUid
    });
  }
}
