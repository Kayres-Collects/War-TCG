// Spark-plan compatible Firestore & Firebase Auth backup, Live -> Test sync, and safety-gated restore tool.
//
// Setup (one time — files are gitignored):
//   1. Firebase Console (war-tcg)      -> Project Settings -> Service accounts -> Generate new private key -> save as secrets/war-tcg-live.json
//   2. Firebase Console (war-tcg-test) -> Project Settings -> Service accounts -> Generate new private key -> save as secrets/war-tcg-test.json
//
// Commands:
//   npm run backup:live
//   npm run sync:live-to-test            (optional: -- --wipe  or  -- --skip-auth)
//   npm run restore:test-to-live -- --confirm-live-restore
//   npm run restore:from-backup -- backups/war-tcg-....json --target test
//   npm run restore:from-backup -- backups/war-tcg-....json --target live --confirm-live-restore

import fs from 'node:fs/promises';
import path from 'node:path';
import { cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { GeoPoint, Timestamp, getFirestore } from 'firebase-admin/firestore';

const LIVE_KEY = path.resolve(process.env.FIREBASE_LIVE_KEY || 'secrets/war-tcg-live.json');
const TEST_KEY = path.resolve(process.env.FIREBASE_TEST_KEY || 'secrets/war-tcg-test.json');
const BACKUPS_DIR = path.resolve('backups');
const BATCH_LIMIT = 400;

function formatStamp(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

function parseServiceAccount(raw, sourceLabel) {
  const trimmed = raw.trim();
  const text = trimmed.startsWith('{')
    ? trimmed
    : Buffer.from(trimmed, 'base64').toString('utf8').trim();
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error(`Could not parse Firebase service account JSON from ${sourceLabel}: ${err.message}`);
  }
}

async function loadAdminApp(name, keyPath, expectedProject) {
  const envVar = name === 'live' ? 'FIREBASE_LIVE_SA_JSON' : 'FIREBASE_TEST_SA_JSON';
  const envVal = process.env[envVar];
  let sa;
  let sourceLabel;
  if (envVal && envVal.trim()) {
    sourceLabel = `env ${envVar}`;
    sa = parseServiceAccount(envVal, sourceLabel);
  } else {
    sourceLabel = keyPath;
    let raw;
    try {
      raw = await fs.readFile(keyPath, 'utf8');
    } catch {
      throw new Error(
        `Missing service account key (${envVar} env var or ${keyPath}).\n` +
          `Download it from Firebase Console (${expectedProject}) -> Project Settings -> Service accounts -> Generate new private key.`
      );
    }
    sa = parseServiceAccount(raw, sourceLabel);
  }
  if (expectedProject && sa.project_id !== expectedProject) {
    throw new Error(
      `Safety check failed: ${sourceLabel} is for project "${sa.project_id}", expected "${expectedProject}".`
    );
  }
  const app = initializeApp({ credential: cert(sa) }, name);
  return { app, db: getFirestore(app), auth: getAuth(app), projectId: sa.project_id };
}

// Lossless JSON serialization for Firestore special types (Timestamp, GeoPoint, DocumentReference, Buffer/Uint8Array).
function serializeValue(val) {
  if (val === null || val === undefined) return val;
  if (val instanceof Timestamp) {
    return { __type: 'Timestamp', seconds: val.seconds, nanoseconds: val.nanoseconds };
  }
  if (val instanceof GeoPoint) {
    return { __type: 'GeoPoint', latitude: val.latitude, longitude: val.longitude };
  }
  if (val instanceof Uint8Array || Buffer.isBuffer(val)) {
    return { __type: 'Bytes', base64: Buffer.from(val).toString('base64') };
  }
  if (typeof val === 'object' && typeof val.path === 'string' && typeof val.firestore === 'object') {
    return { __type: 'DocumentReference', path: val.path };
  }
  if (Array.isArray(val)) return val.map(serializeValue);
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) out[k] = serializeValue(v);
    return out;
  }
  return val;
}

function deserializeValue(val, targetDb) {
  if (val === null || val === undefined) return val;
  if (Array.isArray(val)) return val.map((v) => deserializeValue(v, targetDb));
  if (typeof val === 'object') {
    if (val.__type === 'Timestamp') return new Timestamp(val.seconds, val.nanoseconds);
    if (val.__type === 'GeoPoint') return new GeoPoint(val.latitude, val.longitude);
    if (val.__type === 'Bytes') return Buffer.from(val.base64, 'base64');
    if (val.__type === 'DocumentReference') return targetDb.doc(val.path);
    const out = {};
    for (const [k, v] of Object.entries(val)) out[k] = deserializeValue(v, targetDb);
    return out;
  }
  return val;
}

// Recursively export every collection & nested subcollection in Firestore.
async function exportCollection(colRef, stats) {
  const out = {};
  const docRefs = await colRef.listDocuments();
  for (const docRef of docRefs) {
    const snap = await docRef.get();
    const subCols = await docRef.listCollections();
    const subcollections = {};
    for (const sub of subCols) {
      subcollections[sub.id] = await exportCollection(sub, stats);
    }
    const hasSub = Object.keys(subcollections).length > 0;
    if (snap.exists || hasSub) {
      out[docRef.id] = {
        exists: snap.exists,
        data: snap.exists ? serializeValue(snap.data()) : null,
        ...(hasSub ? { subcollections } : {})
      };
      if (snap.exists) stats.docs++;
    }
  }
  return out;
}

async function exportDatabase(db) {
  const stats = { collections: 0, docs: 0 };
  const collections = {};
  const rootCols = await db.listCollections();
  for (const col of rootCols) {
    stats.collections++;
    collections[col.id] = await exportCollection(col, stats);
    console.log(`  Exported /${col.id} (${Object.keys(collections[col.id]).length} root docs)`);
  }
  return { collections, stats };
}

async function exportAuthUsers(auth) {
  const users = [];
  let nextPageToken;
  do {
    const page = await auth.listUsers(1000, nextPageToken);
    for (const u of page.users) {
      users.push({
        uid: u.uid,
        email: u.email ?? undefined,
        emailVerified: u.emailVerified,
        displayName: u.displayName ?? undefined,
        photoURL: u.photoURL ?? undefined,
        disabled: u.disabled,
        providerData: (u.providerData || []).map((p) => ({
          uid: p.uid,
          email: p.email,
          displayName: p.displayName,
          photoURL: p.photoURL,
          providerId: p.providerId
        }))
      });
    }
    nextPageToken = page.pageToken;
  } while (nextPageToken);
  return users;
}

// Recursively write exported collections & subcollections to targetDb using 400-op batches.
function flattenWrites(collections, prefix = '') {
  const writes = [];
  for (const [colId, docs] of Object.entries(collections || {})) {
    for (const [docId, entry] of Object.entries(docs || {})) {
      const docPath = prefix ? `${prefix}/${colId}/${docId}` : `${colId}/${docId}`;
      if (entry.exists && entry.data) {
        writes.push({ path: docPath, data: entry.data });
      }
      if (entry.subcollections) {
        writes.push(...flattenWrites(entry.subcollections, docPath));
      }
    }
  }
  return writes;
}

async function wipeDatabase(db) {
  const rootCols = await db.listCollections();
  for (const col of rootCols) {
    await db.recursiveDelete(col);
    console.log(`  Wiped /${col.id}`);
  }
}

async function importDatabase(db, collections) {
  const writes = flattenWrites(collections);
  for (let i = 0; i < writes.length; i += BATCH_LIMIT) {
    const chunk = writes.slice(i, i + BATCH_LIMIT);
    const batch = db.batch();
    for (const w of chunk) {
      batch.set(db.doc(w.path), deserializeValue(w.data, db));
    }
    await batch.commit();
    process.stdout.write(`\r  Written ${Math.min(i + chunk.length, writes.length)}/${writes.length} documents`);
  }
  if (writes.length) process.stdout.write('\n');
  return writes.length;
}

async function importAuthUsers(auth, users) {
  if (!users?.length) return 0;
  let imported = 0;
  for (let i = 0; i < users.length; i += 1000) {
    const chunk = users.slice(i, i + 1000).map((u) => {
      const rec = {
        uid: u.uid,
        emailVerified: Boolean(u.emailVerified),
        disabled: Boolean(u.disabled)
      };
      if (u.email) rec.email = u.email;
      if (u.displayName) rec.displayName = u.displayName;
      if (u.photoURL) rec.photoURL = u.photoURL;
      const federated = (u.providerData || []).filter(
        (p) => p.providerId && p.providerId !== 'password' && p.providerId !== 'phone' && p.providerId !== 'anonymous'
      );
      if (federated.length) rec.providerData = federated;
      return rec;
    });
    const res = await auth.importUsers(chunk);
    imported += res.successCount;
    if (res.failureCount > 0) {
      console.warn(`  Auth import warnings (${res.failureCount}):`, res.errors.slice(0, 3).map((e) => e.error.message));
    }
  }
  return imported;
}

async function saveBackupFile(projectId, collections, authUsers) {
  await fs.mkdir(BACKUPS_DIR, { recursive: true });
  const filename = `${projectId}-${formatStamp()}.json`;
  const outPath = path.join(BACKUPS_DIR, filename);
  const payload = {
    version: 1,
    projectId,
    exportedAt: new Date().toISOString(),
    authUsers,
    collections
  };
  await fs.writeFile(outPath, JSON.stringify(payload, null, 2));
  const stat = await fs.stat(outPath);
  console.log(`Saved backup: backups/${filename} (${(stat.size / 1024).toFixed(1)} KB)`);
  return outPath;
}

function parseArgs(argv) {
  const mode = argv[2];
  const flags = new Set();
  const positional = [];
  let target = null;
  for (let i = 3; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--target') {
      target = argv[++i] ?? null;
    } else if (arg.startsWith('--target=')) {
      target = arg.slice('--target='.length);
    } else if (arg.startsWith('--')) {
      flags.add(arg);
    } else {
      positional.push(arg);
    }
  }
  return { mode, flags, positional, target };
}

async function run() {
  const { mode, flags, positional, target } = parseArgs(process.argv);
  const wipe = flags.has('--wipe');
  const skipAuth = flags.has('--skip-auth');
  const confirmedLive = flags.has('--confirm-live-restore');

  if (mode === 'backup-live') {
    console.log('Backing up Live (war-tcg)...');
    const live = await loadAdminApp('live', LIVE_KEY, 'war-tcg');
    const { collections, stats } = await exportDatabase(live.db);
    const authUsers = skipAuth ? [] : await exportAuthUsers(live.auth);
    await saveBackupFile(live.projectId, collections, authUsers);
    console.log(`Done! Exported ${stats.docs} Firestore docs across ${stats.collections} collections and ${authUsers.length} Auth users.`);
    return;
  }

  if (mode === 'live-to-test') {
    console.log('Cloning Live (war-tcg) -> Test (war-tcg-test)...');
    const live = await loadAdminApp('live', LIVE_KEY, 'war-tcg');
    const test = await loadAdminApp('test', TEST_KEY, 'war-tcg-test');

    console.log('1/3 Exporting Live Firestore & Auth...');
    const { collections, stats } = await exportDatabase(live.db);
    const authUsers = skipAuth ? [] : await exportAuthUsers(live.auth);
    await saveBackupFile(live.projectId, collections, authUsers);

    if (wipe) {
      console.log('2/3 Wiping existing Test Firestore before mirror...');
      await wipeDatabase(test.db);
    }

    console.log('3/3 Writing to Test (war-tcg-test)...');
    const written = await importDatabase(test.db, collections);
    const importedUsers = skipAuth ? 0 : await importAuthUsers(test.auth, authUsers);
    console.log(`Done! Synced ${written}/${stats.docs} docs and ${importedUsers} Auth users into war-tcg-test.`);
    return;
  }

  if (mode === 'test-to-live') {
    if (!confirmedLive) {
      throw new Error(
        'Refusing to overwrite Live (war-tcg) without explicit confirmation.\n' +
          'Re-run with: npm run restore:test-to-live -- --confirm-live-restore'
      );
    }
    const live = await loadAdminApp('live', LIVE_KEY, 'war-tcg');
    const test = await loadAdminApp('test', TEST_KEY, 'war-tcg-test');

    console.log('1/3 Safety backup of current Live (war-tcg) before restoring...');
    const liveSnap = await exportDatabase(live.db);
    const liveUsers = skipAuth ? [] : await exportAuthUsers(live.auth);
    await saveBackupFile(`${live.projectId}-pre-restore`, liveSnap.collections, liveUsers);

    console.log('2/3 Exporting Test (war-tcg-test)...');
    const { collections, stats } = await exportDatabase(test.db);

    if (wipe) {
      console.log('Wiping Live Firestore before restore...');
      await wipeDatabase(live.db);
    }

    console.log('3/3 Restoring Test -> Live (war-tcg)...');
    const written = await importDatabase(live.db, collections);
    console.log(`Done! Restored ${written}/${stats.docs} docs into Live (war-tcg).`);
    return;
  }

  if (mode === 'restore-backup') {
    const file = positional[0];
    if (!file) throw new Error('Pass a backup JSON file path: npm run restore:from-backup -- backups/<file>.json --target test');
    if (target !== 'test' && target !== 'live') {
      throw new Error('Specify --target test or --target live');
    }
    if (target === 'live' && !confirmedLive) {
      throw new Error(
        'Refusing to restore into Live (war-tcg) without --confirm-live-restore.\n' +
          `Re-run with: npm run restore:from-backup -- ${file} --target live --confirm-live-restore`
      );
    }
    const backup = JSON.parse(await fs.readFile(path.resolve(file), 'utf8'));
    const dest =
      target === 'live'
        ? await loadAdminApp('live', LIVE_KEY, 'war-tcg')
        : await loadAdminApp('test', TEST_KEY, 'war-tcg-test');

    if (target === 'live') {
      console.log('Safety backup of current Live (war-tcg) before restoring...');
      const liveSnap = await exportDatabase(dest.db);
      const liveUsers = skipAuth ? [] : await exportAuthUsers(dest.auth);
      await saveBackupFile(`${dest.projectId}-pre-restore`, liveSnap.collections, liveUsers);
    }
    if (wipe) {
      console.log(`Wiping ${dest.projectId} Firestore before restore...`);
      await wipeDatabase(dest.db);
    }
    console.log(`Restoring ${file} (exported ${backup.exportedAt}) -> ${dest.projectId}...`);
    const written = await importDatabase(dest.db, backup.collections);
    const importedUsers = !skipAuth && backup.authUsers?.length ? await importAuthUsers(dest.auth, backup.authUsers) : 0;
    console.log(`Done! Restored ${written} docs and ${importedUsers} Auth users into ${dest.projectId}.`);
    return;
  }

  console.log('Usage:');
  console.log('  npm run backup:live');
  console.log('  npm run sync:live-to-test');
  console.log('  npm run restore:test-to-live -- --confirm-live-restore');
  console.log('  npm run restore:from-backup -- backups/<file>.json --target test');
  process.exit(1);
}

run().catch((err) => {
  console.error(`\nError: ${err.message}`);
  process.exit(1);
});
