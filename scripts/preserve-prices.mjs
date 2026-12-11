#!/usr/bin/env node
// Keeps the freshest data/prices.json already published on the target repo's gh-pages branch
// so deploying an app update never rolls back nightly GitHub Action price syncs or synced overrides.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const isTest = process.argv.includes('--test');
const remote = isTest
  ? 'https://github.com/Kayres-Collects/War-TCG-Test.git'
  : 'https://github.com/Kayres-Collects/War-TCG.git';
const distPricesPath = resolve('dist/data/prices.json');

function parseUpdatedMs(raw) {
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || !data.prices || typeof data.prices !== 'object') {
      return { ms: -1, updatedAt: null, count: 0 };
    }
    const ms = data.updatedAt ? Date.parse(data.updatedAt) : -1;
    return {
      ms: Number.isFinite(ms) ? ms : -1,
      updatedAt: data.updatedAt ?? null,
      count: Object.keys(data.prices).length
    };
  } catch {
    return { ms: -1, updatedAt: null, count: 0 };
  }
}

if (!existsSync(distPricesPath)) {
  console.log('[preserve-prices] dist/data/prices.json not found — skipping.');
  process.exit(0);
}

const localRaw = readFileSync(distPricesPath, 'utf8');
const localInfo = parseUpdatedMs(localRaw);

let remoteRaw = '';
try {
  execFileSync('git', ['fetch', '--depth=1', remote, 'gh-pages'], { stdio: 'ignore' });
  remoteRaw = execFileSync('git', ['show', 'FETCH_HEAD:data/prices.json'], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore']
  });
} catch {
  console.log('[preserve-prices] Could not fetch existing gh-pages prices.json — keeping built file.');
  process.exit(0);
}

const remoteInfo = parseUpdatedMs(remoteRaw);
if (remoteInfo.count > 0 && remoteInfo.ms > localInfo.ms) {
  writeFileSync(distPricesPath, remoteRaw, 'utf8');
  console.log(
    `[preserve-prices] Preserved newer gh-pages data/prices.json (${remoteInfo.updatedAt}, ${remoteInfo.count} cards) over local snapshot (${localInfo.updatedAt || 'none'}).`
  );
} else {
  console.log(
    `[preserve-prices] Built data/prices.json (${localInfo.updatedAt || 'none'}) is already up to date.`
  );
}
