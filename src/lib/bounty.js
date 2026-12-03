import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch
} from 'firebase/firestore';
import { db } from './firebase';
import { buildDeckMap, modeLabel } from './play';

export const STARTING_BOUNTY = 10;
export const LOSS_PERCENT = 5;
export const PAIR_WINDOW_MS = 24 * 3600 * 1000;

// Must match the math in firestore.rules (payouts).
export const lossFor = (bounty) => Math.max(1, Math.floor((bounty * LOSS_PERCENT) / 100));
export const afterLoss = (bounty) => Math.max(1, bounty - lossFor(bounty));
export const berries = (n) => `฿${Number(n || 0).toLocaleString()}`;
export const pairKey = (u1, u2) => (u1 < u2 ? `${u1}_${u2}` : `${u2}_${u1}`);

// Diminishing returns per opponent pair within a rolling 24h window: 100% -> 50% -> 25% -> 0% (capped).
export const pairMultiplier = (priorCount) => (priorCount <= 0 ? 100 : priorCount === 1 ? 50 : priorCount === 2 ? 25 : 0);

export const topBountiesQuery = () => query(collection(db, 'users'), orderBy('berries', 'desc'), limit(10));

// ---- Ban, Freeze, & Live Event helpers ----
export const tsToMs = (t) => (t?.toMillis ? t.toMillis() : typeof t === 'number' ? t : 0);

export function banUntilMs(ban) {
  if (!ban || ban.type !== 'temp') return 0;
  return tsToMs(ban.until);
}

export function isUserBanned(profile, nowMs = Date.now()) {
  const ban = profile?.ban;
  if (!ban) return false;
  if (ban.type === 'perma') return true;
  if (ban.type === 'temp') return banUntilMs(ban) > nowMs;
  return false;
}

export function freezeUntilMs(freeze) {
  if (!freeze?.until) return 0;
  return tsToMs(freeze.until);
}

export function isBountyFrozen(profile, nowMs = Date.now()) {
  const f = profile?.bountyFreeze;
  if (!f) return false;
  if (f.until == null) return true;
  return tsToMs(f.until) > nowMs;
}

export function isLiveEventActive(ev, nowMs = Date.now()) {
  if (!ev || !ev.active) return false;
  if (ev.endsAt == null) return true;
  return tsToMs(ev.endsAt) > nowMs;
}

export function formatBanRemaining(untilMs, nowMs = Date.now()) {
  const diff = Math.max(0, untilMs - nowMs);
  if (diff <= 0) return 'Expired';
  const totalMin = Math.ceil(diff / 60000);
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function computeEventBonus({ event, priorPairCount, winnerLeader = '', loserLeader = '', baseGain, nowMs = Date.now() }) {
  if (!isLiveEventActive(event, nowMs) || baseGain <= 0) return { bonus: 0, eventTitle: null };
  let qualifies = false;
  if (event.type === 'double_first') {
    qualifies = priorPairCount === 0;
  } else if (event.type === 'leader_bonus') {
    const leaders = Array.isArray(event.leaders) ? event.leaders : [];
    if (event.trigger === 'use') qualifies = leaders.includes(winnerLeader);
    else if (event.trigger === 'beat') qualifies = leaders.includes(loserLeader);
    else if (event.trigger === 'either') qualifies = leaders.includes(winnerLeader) || leaders.includes(loserLeader);
  }
  if (!qualifies) return { bonus: 0, eventTitle: null };
  const pct = Math.max(0, Math.floor(Number(event.bonusPct) || 0));
  const flat = Math.max(0, Math.floor(Number(event.flatBonus) || 0));
  const bonus = Math.floor((baseGain * pct) / 100) + flat;
  return { bonus, eventTitle: bonus > 0 ? event.title || 'Live Event' : null };
}

// Compute exact payout amounts for a confirmed bounty match (mirrors firestore.rules).
export function computeMatchPayout({
  winnerBerries,
  loserBerries,
  priorPairCount,
  winnerFrozen,
  event = null,
  winnerLeader = '',
  loserLeader = '',
  nowMs = Date.now()
}) {
  const mult = pairMultiplier(priorPairCount);
  if (winnerFrozen) {
    return { gain: 0, loss: 0, multiplier: 0, eventBonus: 0, eventTitle: null, reason: 'winner_frozen', wAfter: winnerBerries, lAfter: loserBerries };
  }
  if (mult === 0) {
    return { gain: 0, loss: 0, multiplier: 0, eventBonus: 0, eventTitle: null, reason: 'pair_cap', wAfter: winnerBerries, lAfter: loserBerries };
  }
  const baseGain = Math.max(1, Math.floor((loserBerries * mult) / 100));
  const { bonus: eventBonus, eventTitle } = computeEventBonus({
    event,
    priorPairCount,
    winnerLeader,
    loserLeader,
    baseGain,
    nowMs
  });
  const gain = baseGain + eventBonus;
  const baseLoss = lossFor(loserBerries);
  const loss = Math.max(1, Math.floor((baseLoss * mult) / 100));
  return {
    gain,
    loss,
    multiplier: mult,
    eventBonus,
    eventTitle,
    reason: mult === 100 ? 'normal' : 'diminished',
    wAfter: winnerBerries + gain,
    lAfter: Math.max(1, loserBerries - loss)
  };
}

function leaderForPlayerInMatch(gameData, matchId, uid) {
  if (!gameData || !uid) return '';
  const deckMap = buildDeckMap(gameData);
  for (const ev of gameData.events ?? []) {
    if (ev.t !== 'deal') continue;
    for (const seat of ev.seats ?? []) {
      if (seat.id === matchId && seat.decks?.[uid]) {
        const deck = deckMap.get(seat.decks[uid]);
        if (deck?.leader) return String(deck.leader).split('_')[0];
      }
    }
  }
  const rosterDeck = (gameData.roster ?? []).find((p) => p.uid === uid)?.decks?.[0];
  return rosterDeck?.leader ? String(rosterDeck.leader).split('_')[0] : '';
}

// Pays out a confirmed bounty match exactly once with:
// 1) Admin bounty-gain freeze enforcement (frozen winner gains 0 AND loser loses 0)
// 2) Rolling 24h per-pair diminishing returns (100% -> 50% -> 25% -> 0% cap)
// 3) Active live event bonus (double first matches / leader spotlight)
// 4) Automatic admin farming flag on 3rd+ match between the same pair within 24h
export async function claimPayout(code, matchId) {
  const payoutRef = doc(db, 'games', code, 'payouts', matchId);
  return runTransaction(db, async (tx) => {
    if ((await tx.get(payoutRef)).exists()) return null;
    const [gameSnap, resultSnap] = await Promise.all([
      tx.get(doc(db, 'games', code)),
      tx.get(doc(db, 'games', code, 'results', matchId))
    ]);
    const result = resultSnap.data();
    if (!result?.confirmed) return null;
    const gameData = gameSnap.data() ?? {};
    const winner = result.winner;
    const loser = winner === result.a ? result.b : result.a;
    const pId = pairKey(winner, loser);
    const wRef = doc(db, 'users', winner);
    const lRef = doc(db, 'users', loser);
    const pairRef = doc(db, 'bountyPairs', pId);
    const eventRef = doc(db, 'events', 'active');

    const [w, l, pairSnap, eventSnap] = await Promise.all([tx.get(wRef), tx.get(lRef), tx.get(pairRef), tx.get(eventRef)]);
    const wData = w.data() ?? {};
    const lData = l.data() ?? {};
    const wb = Number(wData.berries ?? 0);
    const lb = Number(lData.berries ?? 0);
    const wName = wData.username ?? 'Player';
    const lName = lData.username ?? 'Player';

    const nowMs = Date.now();
    const pairData = pairSnap.exists() ? pairSnap.data() : null;
    const pairActive = Boolean(pairData && tsToMs(pairData.windowStart) + PAIR_WINDOW_MS > nowMs);
    const prior = pairActive ? Number(pairData.count || 0) : 0;
    const newCount = prior + 1;
    const winnerFrozen = isBountyFrozen(wData, nowMs);
    const activeEvent = eventSnap.exists() ? eventSnap.data() : null;
    const winnerLeader = leaderForPlayerInMatch(gameData, matchId, winner);
    const loserLeader = leaderForPlayerInMatch(gameData, matchId, loser);

    const { gain, loss, multiplier, eventBonus, eventTitle, reason, wAfter, lAfter } = computeMatchPayout({
      winnerBerries: wb,
      loserBerries: lb,
      priorPairCount: prior,
      winnerFrozen,
      event: activeEvent,
      winnerLeader,
      loserLeader,
      nowMs
    });

    const mode = gameData.settings?.mode ?? 'match';
    const modeName = modeLabel(mode);
    const lastPayout = { code, match: matchId };

    tx.set(payoutRef, {
      winner,
      loser,
      gain,
      loss,
      multiplier,
      pairCount: newCount,
      eventBonus,
      eventTitle: eventTitle ?? null,
      winnerLeader,
      loserLeader,
      reason,
      at: serverTimestamp()
    });

    const [aUid, bUid] = winner < loser ? [winner, loser] : [loser, winner];
    const [aName, bName] = winner < loser ? [wName, lName] : [lName, wName];
    const nextWindowStart = pairActive ? pairData.windowStart : serverTimestamp();

    tx.set(pairRef, {
      a: aUid,
      b: bUid,
      aName,
      bName,
      windowStart: nextWindowStart,
      count: newCount,
      lastMatchAt: serverTimestamp(),
      lastGameCode: code,
      lastMatchId: matchId
    });

    if (gain > 0 || loss > 0) {
      tx.update(wRef, { berries: wAfter, lastPayout });
      tx.update(lRef, { berries: lAfter, lastPayout });
    }

    const suffix =
      reason === 'winner_frozen'
        ? ' · Bounty frozen'
        : reason === 'pair_cap'
          ? ` · Daily cap (#${newCount} in 24h)`
          : reason === 'diminished'
            ? ` · ${multiplier}% penalty (#${newCount} in 24h)`
            : '';
    const evSuffix = eventBonus > 0 ? ` · ✨ ${eventTitle} (+${berries(eventBonus)})` : '';

    tx.set(doc(db, 'bountyEvents', `m_${code}_${matchId}_w`), {
      uid: winner,
      username: wName,
      delta: gain,
      before: wb,
      after: wAfter,
      source: 'match',
      mode,
      detail: `Beat ${lName} (${modeName} · ${code})${suffix}${evSuffix}`,
      gameCode: code,
      matchId,
      bountyId: null,
      opponentUid: loser,
      opponentName: lName,
      actorUid: null,
      at: serverTimestamp()
    });
    tx.set(doc(db, 'bountyEvents', `m_${code}_${matchId}_l`), {
      uid: loser,
      username: lName,
      delta: -loss,
      before: lb,
      after: lAfter,
      source: 'match',
      mode,
      detail: `Lost to ${wName} (${modeName} · ${code})${suffix}`,
      gameCode: code,
      matchId,
      bountyId: null,
      opponentUid: winner,
      opponentName: wName,
      actorUid: null,
      at: serverTimestamp()
    });

    // Flag all admins when the same pair keeps playing repeated bounty matches in 24h (3rd+ match).
    if (newCount >= 3) {
      tx.set(doc(db, 'adminFlags', pId), {
        pairId: pId,
        type: 'bounty_farming',
        uids: [aUid, bUid],
        names: [aName, bName],
        count: newCount,
        severity: newCount >= 4 ? 'high' : 'medium',
        windowStart: nextWindowStart,
        lastGameCode: code,
        lastMatchId: matchId,
        status: 'open',
        updatedAt: serverTimestamp()
      });
    }

    return { winner, loser, gain, loss, multiplier, pairCount: newCount, eventBonus, eventTitle, reason };
  });
}

// ---- Bounty Board (honor system, approved by the admin) ----
export const bountiesRef = () => collection(db, 'bounties');
export const claimRef = (bountyId, uid) => doc(db, 'bounties', bountyId, 'claims', uid);

export const submitClaim = (bountyId, uid, name, note) =>
  setDoc(claimRef(bountyId, uid), { name, note: note.trim().slice(0, 300), status: 'pending', createdAt: serverTimestamp() });

export const withdrawClaim = (bountyId, uid) => deleteDoc(claimRef(bountyId, uid));

// Admin-only (enforced by rules).
export const isAdminUid = async (uid) => (await getDoc(doc(db, 'admins', uid)).catch(() => null))?.exists() ?? false;

export const postBounty = ({ leader, reward, note }) =>
  addDoc(bountiesRef(), { leader, reward, note: note.trim().slice(0, 200), active: true, createdAt: serverTimestamp() });

export const setBountyActive = (id, active) => updateDoc(doc(db, 'bounties', id), { active });
export const deleteBounty = (id) => deleteDoc(doc(db, 'bounties', id));

export async function decideClaim(bountyId, uid, approve, reward, meta = {}) {
  const batch = writeBatch(db);
  batch.update(claimRef(bountyId, uid), { status: approve ? 'approved' : 'denied', decidedAt: serverTimestamp() });
  const targetName = meta.playerName || 'Player';
  const leaderLabel = meta.leaderName || 'Bounty';

  if (approve) {
    const userSnap = await getDoc(doc(db, 'users', uid));
    const before = userSnap.data()?.berries ?? 0;
    const after = before + reward;
    const uname = userSnap.data()?.username || targetName;
    batch.update(doc(db, 'users', uid), { berries: after });
    batch.set(doc(collection(db, 'bountyEvents')), {
      uid,
      username: uname,
      delta: reward,
      before,
      after,
      source: 'bounty_board',
      mode: null,
      detail: `Bounty Board: ${leaderLabel}`,
      gameCode: null,
      matchId: null,
      bountyId,
      opponentUid: null,
      opponentName: null,
      actorUid: meta.adminUid ?? null,
      at: serverTimestamp()
    });
  }

  batch.set(doc(collection(db, 'adminLogs')), {
    action: approve ? 'claim_approve' : 'claim_deny',
    targetUid: uid,
    targetName,
    detail: approve ? `Approved ${berries(reward)} claim on ${leaderLabel}` : `Denied claim on ${leaderLabel}`,
    actorUid: meta.adminUid ?? null,
    at: serverTimestamp()
  });

  await batch.commit();
}
