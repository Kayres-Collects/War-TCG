import {
  Timestamp,
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { db } from './firebase';
import { STARTING_BOUNTY, berries, tsToMs } from './bounty';

// Adjust a player's bounty atomically: 'add' (delta can be +/-), 'set' (exact amount >= 1), or 'reset' (to STARTING_BOUNTY).
export async function adminAdjustBounty({ targetUid, targetName, mode, amount, reason = '', adminUid }) {
  const cleanReason = reason.trim().slice(0, 160);
  const userRef = doc(db, 'users', targetUid);

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef);
    if (!snap.exists()) throw new Error('Player not found.');
    const data = snap.data();
    const before = Number(data.berries ?? 0);
    const username = data.username || targetName || 'Player';

    let after;
    if (mode === 'reset') after = STARTING_BOUNTY;
    else if (mode === 'set') after = Math.max(1, Math.floor(Number(amount) || 1));
    else after = Math.max(1, before + Math.trunc(Number(amount) || 0));

    const delta = after - before;
    if (delta === 0) return { before, after, delta: 0 };

    tx.update(userRef, { berries: after });
    const detail = cleanReason
      ? `Admin: ${cleanReason}`
      : mode === 'reset'
        ? 'Admin reset to starting bounty'
        : mode === 'set'
          ? `Admin set bounty to ${berries(after)}`
          : `Admin adjusted bounty (${delta > 0 ? '+' : '−'}${berries(Math.abs(delta))})`;

    tx.set(doc(collection(db, 'bountyEvents')), {
      uid: targetUid,
      username,
      delta,
      before,
      after,
      source: 'admin',
      mode: null,
      detail,
      gameCode: null,
      matchId: null,
      bountyId: null,
      opponentUid: null,
      opponentName: null,
      actorUid: adminUid ?? null,
      at: serverTimestamp()
    });

    tx.set(doc(collection(db, 'adminLogs')), {
      action: mode === 'reset' ? 'bounty_reset' : 'bounty_adjust',
      targetUid,
      targetName: username,
      detail: `${berries(before)} → ${berries(after)} (${delta >= 0 ? '+' : '−'}${berries(Math.abs(delta))})${cleanReason ? ` · ${cleanReason}` : ''}`,
      actorUid: adminUid ?? null,
      at: serverTimestamp()
    });

    return { before, after, delta };
  });
}

// Apply a temporary or permanent ban to a player.
export async function adminBanUser({ targetUid, targetName, type, durationHours = 24, reason = '', adminUid }) {
  const cleanReason = reason.trim().slice(0, 300) || (type === 'perma' ? 'Permanently banned by an administrator.' : 'Temporarily suspended by an administrator.');
  const until = type === 'temp' ? Timestamp.fromMillis(Date.now() + Math.max(1, Number(durationHours) || 1) * 3600 * 1000) : null;

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', targetUid), {
    ban: {
      type,
      reason: cleanReason,
      until,
      by: adminUid ?? null,
      at: serverTimestamp()
    }
  });
  batch.set(doc(collection(db, 'adminLogs')), {
    action: type === 'perma' ? 'perma_ban' : 'temp_ban',
    targetUid,
    targetName: targetName || 'Player',
    detail: type === 'perma' ? `Permanent ban · ${cleanReason}` : `Temp ban (${durationHours}h) · ${cleanReason}`,
    actorUid: adminUid ?? null,
    at: serverTimestamp()
  });
  await batch.commit();
}

// Lift any active ban on a player.
export async function adminUnbanUser({ targetUid, targetName, reason = '', adminUid }) {
  const cleanReason = reason.trim().slice(0, 200);
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', targetUid), { ban: null });
  batch.set(doc(collection(db, 'adminLogs')), {
    action: 'unban',
    targetUid,
    targetName: targetName || 'Player',
    detail: cleanReason ? `Unbanned · ${cleanReason}` : 'Ban lifted',
    actorUid: adminUid ?? null,
    at: serverTimestamp()
  });
  await batch.commit();
}

// Freeze a player's bounty gain (indefinitely if durationHours is null, or for N hours).
// Anyone who loses to a frozen player will not lose any bounty either.
export async function adminFreezeBounty({ targetUid, targetName, durationHours = null, reason = '', adminUid }) {
  const cleanReason = reason.trim().slice(0, 300) || 'Bounty gain frozen by an administrator.';
  const until = durationHours ? Timestamp.fromMillis(Date.now() + Math.max(1, Number(durationHours)) * 3600 * 1000) : null;

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', targetUid), {
    bountyFreeze: {
      reason: cleanReason,
      until,
      by: adminUid ?? null,
      at: serverTimestamp()
    }
  });
  batch.set(doc(collection(db, 'adminLogs')), {
    action: 'bounty_freeze',
    targetUid,
    targetName: targetName || 'Player',
    detail: durationHours ? `Frozen (${durationHours}h) · ${cleanReason}` : `Frozen indefinitely · ${cleanReason}`,
    actorUid: adminUid ?? null,
    at: serverTimestamp()
  });
  await batch.commit();
}

// Lift a player's bounty gain freeze.
export async function adminUnfreezeBounty({ targetUid, targetName, reason = '', adminUid }) {
  const cleanReason = reason.trim().slice(0, 200);
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', targetUid), { bountyFreeze: null });
  batch.set(doc(collection(db, 'adminLogs')), {
    action: 'bounty_unfreeze',
    targetUid,
    targetName: targetName || 'Player',
    detail: cleanReason ? `Unfrozen · ${cleanReason}` : 'Bounty freeze lifted',
    actorUid: adminUid ?? null,
    at: serverTimestamp()
  });
  await batch.commit();
}

// Dismiss or mark an automatic anti-farming flag as actioned.
export async function adminResolveFlag({ flagId, names = [], status = 'dismissed', note = '', adminUid }) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'adminFlags', flagId), {
    status,
    resolvedBy: adminUid ?? null,
    resolvedAt: serverTimestamp()
  });
  batch.set(doc(collection(db, 'adminLogs')), {
    action: 'flag_resolve',
    targetUid: null,
    targetName: names.join(' vs ') || flagId,
    detail: `${status === 'actioned' ? 'Actioned' : 'Dismissed'} farming flag${note ? ` · ${note}` : ''}`,
    actorUid: adminUid ?? null,
    at: serverTimestamp()
  });
  await batch.commit();
}

// Reset a pair's 24h diminishing-returns counter (e.g. if triggered legitimately at an event).
export async function adminResetPairCooldown({ pairId, names = [], adminUid }) {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'bountyPairs', pairId));
  batch.set(doc(collection(db, 'adminLogs')), {
    action: 'pair_reset',
    targetUid: null,
    targetName: names.join(' vs ') || pairId,
    detail: 'Reset 24h anti-farming pair cooldown',
    actorUid: adminUid ?? null,
    at: serverTimestamp()
  });
  await batch.commit();
}

// Private moderation note per player (stored in adminNotes/{uid}, invisible to players).
export async function adminSaveNote({ targetUid, note, adminUid }) {
  await setDoc(doc(db, 'adminNotes', targetUid), {
    note: note.trim().slice(0, 1000),
    updatedBy: adminUid ?? null,
    updatedAt: serverTimestamp()
  });
}

// Force-end a stalled live game.
export async function adminForceEndGame({ code, adminUid }) {
  await updateDoc(doc(db, 'games', code), { status: 'done', endedAt: Date.now() });
  await addDoc(collection(db, 'adminLogs'), {
    action: 'end_game',
    targetUid: null,
    targetName: code,
    detail: `Force-ended game ${code}`,
    actorUid: adminUid ?? null,
    at: serverTimestamp()
  });
}

// Permanently delete a hosted game and all its subcollections.
export async function adminDeleteGame({ code, adminUid }) {
  const snaps = await Promise.all(['players', 'results', 'actions', 'payouts'].map((c) => getDocs(collection(db, 'games', code, c)).catch(() => null)));
  const refs = [];
  snaps.forEach((s) => s?.docs.forEach((d) => refs.push(d.ref)));
  refs.push(doc(db, 'games', code));

  const CHUNK = 400;
  for (let i = 0; i < refs.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const ref of refs.slice(i, i + CHUNK)) batch.delete(ref);
    await batch.commit();
  }

  await addDoc(collection(db, 'adminLogs'), {
    action: 'delete_game',
    targetUid: null,
    targetName: code,
    detail: `Deleted game ${code}`,
    actorUid: adminUid ?? null,
    at: serverTimestamp()
  });
}

// Load deep per-player stats + full bounty history + private admin note for the Player Inspector.
export async function adminLoadPlayerDetails(uid) {
  const [matchSnap, deckSnap, sectionSnap, gamesSnap, eventsSnap, noteSnap] = await Promise.all([
    getDocs(collection(db, 'users', uid, 'matchLogs')).catch(() => null),
    getDocs(collection(db, 'users', uid, 'decks')).catch(() => null),
    getDocs(collection(db, 'users', uid, 'sections')).catch(() => null),
    getDocs(collection(db, 'users', uid, 'games')).catch(() => null),
    getDocs(query(collection(db, 'bountyEvents'), where('uid', '==', uid))).catch(() => null),
    getDoc(doc(db, 'adminNotes', uid)).catch(() => null)
  ]);

  const matchLogs = (matchSnap?.docs ?? [])
    .map((d) => {
      const data = d.data();
      return { id: d.id, ...data, createdMs: tsToMs(data.createdAt) };
    })
    .sort((a, b) => b.createdMs - a.createdMs);

  const decks = (deckSnap?.docs ?? []).map((d) => ({ id: d.id, ...d.data() }));

  let inventoryCopies = 0;
  let inventoryUnique = 0;
  const sectionsCount = sectionSnap?.size ?? 0;
  for (const s of sectionSnap?.docs ?? []) {
    const items = s.data()?.items ?? {};
    for (const raw of Object.values(items)) {
      inventoryUnique++;
      try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        inventoryCopies += Number(parsed?.q ?? parsed?.qty ?? 1) || 1;
      } catch {
        inventoryCopies += 1;
      }
    }
  }

  const games = (gamesSnap?.docs ?? []).map((d) => ({ code: d.id, ...d.data(), joinedMs: tsToMs(d.data().joinedAt) }));

  const events = (eventsSnap?.docs ?? [])
    .map((d) => {
      const data = d.data();
      return { id: d.id, ...data, atMs: tsToMs(data.at) };
    })
    .sort((a, b) => b.atMs - a.atMs);

  return {
    matchLogs,
    decks,
    inventory: { sections: sectionsCount, unique: inventoryUnique, copies: inventoryCopies },
    games,
    events,
    note: noteSnap?.exists() ? noteSnap.data()?.note ?? '' : ''
  };
}

// Compute frequency, source breakdown, and opponent concentration metrics for a player's bountyEvents.
export function computeBountyAnalytics(events, nowMs = Date.now()) {
  const DAY = 24 * 3600 * 1000;
  let totalGained = 0;
  let totalLost = 0;
  let gainCount = 0;
  let lossCount = 0;
  let gains24h = 0;
  let gainAmt24h = 0;
  let gains7d = 0;
  let gainAmt7d = 0;
  let gains30d = 0;
  let gainAmt30d = 0;
  let firstGainMs = Infinity;
  let lastGainMs = 0;

  const bySource = {
    match: { count: 0, amount: 0 },
    bounty_board: { count: 0, amount: 0 },
    admin: { count: 0, amount: 0 }
  };
  const byMode = new Map();
  const byOpponent = new Map();

  for (const e of events) {
    const delta = Number(e.delta || 0);
    const t = e.atMs || 0;
    if (delta > 0) {
      totalGained += delta;
      gainCount++;
      if (t) {
        if (t < firstGainMs) firstGainMs = t;
        if (t > lastGainMs) lastGainMs = t;
        if (nowMs - t <= DAY) {
          gains24h++;
          gainAmt24h += delta;
        }
        if (nowMs - t <= 7 * DAY) {
          gains7d++;
          gainAmt7d += delta;
        }
        if (nowMs - t <= 30 * DAY) {
          gains30d++;
          gainAmt30d += delta;
        }
      }
      const bucket = bySource[e.source] ?? (bySource[e.source] = { count: 0, amount: 0 });
      bucket.count++;
      bucket.amount += delta;

      if (e.source === 'match' && e.mode) {
        const m = byMode.get(e.mode) ?? { mode: e.mode, count: 0, amount: 0 };
        m.count++;
        m.amount += delta;
        byMode.set(e.mode, m);
      }

      if (e.opponentUid || e.opponentName) {
        const key = e.opponentUid || e.opponentName;
        const opp = byOpponent.get(key) ?? { uid: e.opponentUid, name: e.opponentName || 'Unknown', count: 0, amount: 0, lastMs: 0 };
        opp.count++;
        opp.amount += delta;
        if (t > opp.lastMs) opp.lastMs = t;
        byOpponent.set(key, opp);
      }
    } else if (delta < 0) {
      totalLost += Math.abs(delta);
      lossCount++;
    }
  }

  const spanWeeks = firstGainMs < Infinity ? Math.max(1, (nowMs - firstGainMs) / (7 * DAY)) : 1;
  const avgPerWeek = gainCount > 0 ? Number((gainCount / spanWeeks).toFixed(1)) : 0;

  const topOpponents = [...byOpponent.values()].sort((a, b) => b.amount - a.amount || b.count - a.count);
  const topModes = [...byMode.values()].sort((a, b) => b.amount - a.amount || b.count - a.count);

  return {
    totalGained,
    totalLost,
    net: totalGained - totalLost,
    gainCount,
    lossCount,
    gains24h,
    gainAmt24h,
    gains7d,
    gainAmt7d,
    gains30d,
    gainAmt30d,
    lastGainMs,
    avgPerWeek,
    bySource,
    topModes,
    topOpponents
  };
}

// ---- Mass Notification Push (broadcasts to groups or all registered accounts) ----
export async function adminSendNotification({ recipientUids, audienceLabel, kind = 'message', title, body, adminUid }) {
  const cleanTitle = String(title ?? '').trim().slice(0, 80);
  const cleanBody = String(body ?? '').trim().slice(0, 500);
  if (!cleanTitle || !cleanBody) throw new Error('Enter both a title and message.');
  const uids = [...new Set((recipientUids ?? []).filter(Boolean))];
  if (!uids.length) throw new Error('No recipients match that audience.');

  const broadcastRef = doc(collection(db, 'broadcasts'));
  await setDoc(broadcastRef, {
    kind,
    title: cleanTitle,
    body: cleanBody,
    audienceLabel: String(audienceLabel || 'Selected players').slice(0, 60),
    recipientCount: uids.length,
    actorUid: adminUid ?? null,
    at: serverTimestamp()
  });

  // Fan out to each recipient's notifications inbox in batches of 400.
  const CHUNK = 400;
  for (let i = 0; i < uids.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const uid of uids.slice(i, i + CHUNK)) {
      batch.set(doc(db, 'users', uid, 'notifications', broadcastRef.id), {
        broadcastId: broadcastRef.id,
        kind,
        title: cleanTitle,
        body: cleanBody,
        read: false,
        createdAt: serverTimestamp()
      });
    }
    await batch.commit();
  }

  await addDoc(collection(db, 'adminLogs'), {
    action: 'broadcast',
    targetUid: null,
    targetName: `${audienceLabel || 'Players'} (${uids.length})`,
    detail: `[${kind}] ${cleanTitle}`,
    actorUid: adminUid ?? null,
    at: serverTimestamp()
  });

  return { id: broadcastRef.id, sent: uids.length };
}

// ---- Global Live Events (Double First Matches, Leader Spotlight, New Era) ----
export async function adminStartEvent({
  type,
  title,
  description = '',
  durationHours = 24,
  bonusPct = 0,
  flatBonus = 0,
  leaders = [],
  trigger = 'either',
  notifyAll = false,
  players = [],
  adminUid
}) {
  const cleanTitle = String(title ?? '').trim().slice(0, 80);
  const cleanDesc = String(description ?? '').trim().slice(0, 240);
  if (!cleanTitle) throw new Error('Enter an event title.');
  if (type === 'leader_bonus' && !leaders.length) throw new Error('Pick at least one leader.');

  const endsAt = durationHours ? Timestamp.fromMillis(Date.now() + Math.max(1, Number(durationHours)) * 3600 * 1000) : null;
  const payload = {
    active: true,
    type,
    title: cleanTitle,
    description: cleanDesc,
    bonusPct: Math.max(0, Math.min(500, Math.floor(Number(bonusPct) || 0))),
    flatBonus: Math.max(0, Math.min(10000, Math.floor(Number(flatBonus) || 0))),
    leaders: type === 'leader_bonus' ? leaders.slice(0, 10) : [],
    trigger: type === 'leader_bonus' ? trigger : null,
    endsAt,
    startedBy: adminUid ?? null,
    startedAt: serverTimestamp()
  };

  await setDoc(doc(db, 'events', 'active'), payload);
  await addDoc(collection(db, 'adminLogs'), {
    action: 'event_start',
    targetUid: null,
    targetName: cleanTitle,
    detail: `${type}${durationHours ? ` (${durationHours}h)` : ' (indefinite)'}${payload.bonusPct ? ` · +${payload.bonusPct}%` : ''}${payload.flatBonus ? ` · +${berries(payload.flatBonus)}` : ''}`,
    actorUid: adminUid ?? null,
    at: serverTimestamp()
  });

  if (notifyAll && players.length) {
    const body =
      cleanDesc ||
      (type === 'double_first'
        ? `Earn +${payload.bonusPct}% bounty on your first bounty match against each opponent!`
        : `Earn bonus bounty in featured leader matches!`);
    await adminSendNotification({
      recipientUids: players.map((p) => p.id),
      audienceLabel: 'All players',
      kind: 'event',
      title: `🔥 Event Live: ${cleanTitle}`,
      body,
      adminUid
    });
  }
}

export async function adminEndEvent({ title = 'Active event', adminUid }) {
  await setDoc(doc(db, 'events', 'active'), { active: false, endedAt: serverTimestamp(), endedBy: adminUid ?? null }, { merge: true });
  await addDoc(collection(db, 'adminLogs'), {
    action: 'event_end',
    targetUid: null,
    targetName: title,
    detail: 'Ended live event',
    actorUid: adminUid ?? null,
    at: serverTimestamp()
  });
}

// New Era: wipes every registered player's bounty back to startingBounty (default ฿10) for a fresh season.
export async function adminTriggerNewEra({
  eraName = 'New Era',
  startingBounty = STARTING_BOUNTY,
  clearCooldowns = true,
  showBannerHours = 48,
  notifyAll = true,
  message = '',
  players = [],
  adminUid
}) {
  const cleanName = String(eraName || 'New Era').trim().slice(0, 80);
  const startVal = Math.max(1, Math.floor(Number(startingBounty) || STARTING_BOUNTY));

  let changedCount = 0;
  let totalWiped = 0;
  const CHUNK = 180; // 2 writes per player (user + bountyEvent) => <= 360 writes per batch
  for (let i = 0; i < players.length; i += CHUNK) {
    const batch = writeBatch(db);
    let ops = 0;
    for (const p of players.slice(i, i + CHUNK)) {
      const before = Number(p.berries ?? 0);
      if (before === startVal) continue;
      changedCount++;
      if (before > startVal) totalWiped += before - startVal;
      batch.update(doc(db, 'users', p.id), { berries: startVal });
      batch.set(doc(collection(db, 'bountyEvents')), {
        uid: p.id,
        username: p.username || 'Player',
        delta: startVal - before,
        before,
        after: startVal,
        source: 'admin',
        mode: null,
        detail: `New Era Reset: ${cleanName}`,
        gameCode: null,
        matchId: null,
        bountyId: null,
        opponentUid: null,
        opponentName: null,
        actorUid: adminUid ?? null,
        at: serverTimestamp()
      });
      ops += 2;
    }
    if (ops > 0) await batch.commit();
  }

  if (clearCooldowns) {
    const pairSnap = await getDocs(collection(db, 'bountyPairs')).catch(() => null);
    const pairRefs = (pairSnap?.docs ?? []).map((d) => d.ref);
    for (let i = 0; i < pairRefs.length; i += 400) {
      const batch = writeBatch(db);
      for (const ref of pairRefs.slice(i, i + 400)) batch.delete(ref);
      await batch.commit();
    }
  }

  if (showBannerHours > 0) {
    await setDoc(doc(db, 'events', 'active'), {
      active: true,
      type: 'new_era',
      title: cleanName,
      description: message.trim().slice(0, 240) || `A fresh era begins! All bounties have been reset to ${berries(startVal)}.`,
      bonusPct: 0,
      flatBonus: 0,
      leaders: [],
      trigger: null,
      endsAt: Timestamp.fromMillis(Date.now() + showBannerHours * 3600 * 1000),
      startedBy: adminUid ?? null,
      startedAt: serverTimestamp()
    });
  }

  await addDoc(collection(db, 'adminLogs'), {
    action: 'new_era',
    targetUid: null,
    targetName: cleanName,
    detail: `Reset ${changedCount}/${players.length} players to ${berries(startVal)} (${berries(totalWiped)} cleared)${clearCooldowns ? ' · cooldowns cleared' : ''}`,
    actorUid: adminUid ?? null,
    at: serverTimestamp()
  });

  if (notifyAll && players.length) {
    await adminSendNotification({
      recipientUids: players.map((p) => p.id),
      audienceLabel: 'All players',
      kind: 'event',
      title: `🌊 ${cleanName}`,
      body: message.trim() || `A New Era has begun! Every player's bounty has been reset to ${berries(startVal)}. Good luck on the new climb!`,
      adminUid
    });
  }

  return { changedCount, totalPlayers: players.length, totalWiped };
}
