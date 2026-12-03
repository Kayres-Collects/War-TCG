import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { today } from './inventory';
import { baseLeaderId } from './matchStats';
import { deriveGame } from './play';

const storageKey = (uid, code, matchId) => `wartcg:lgsLogged:${uid}:${code}:${matchId}`;
const inFlight = new Set();

export function isLgsMatchLogged(uid, code, matchId) {
  if (!uid || !code || !matchId) return false;
  try {
    return localStorage.getItem(storageKey(uid, code, matchId)) === '1';
  } catch {
    return false;
  }
}

function markLogged(uid, code, matchId) {
  try {
    localStorage.setItem(storageKey(uid, code, matchId), '1');
  } catch {
    // storage unavailable
  }
}

function playedDate(at) {
  if (typeof at === 'number' && at > 0) {
    try {
      return new Date(at).toISOString().slice(0, 10);
    } catch {
      // fall through
    }
  }
  return today();
}

// Writes a confirmed LGS 1v1 match into the signed-in player's Local Results once (idempotent by doc ID).
export async function syncLgsMatchLog({ code, game, match, uid, names, index = null }) {
  if (!code || !game || game.settings?.mode !== 'lgs' || !match || !uid) return false;
  if (!match.result || match.result.auto) return false;
  if (match.a !== uid && match.b !== uid) return false;

  const myDeck = match.decks?.[uid];
  const oppUid = match.a === uid ? match.b : match.a;
  const oppDeck = match.decks?.[oppUid];
  const leader = baseLeaderId(myDeck?.leader, index).slice(0, 20);
  const oppLeader = baseLeaderId(oppDeck?.leader, index).slice(0, 20);
  if (!leader || !oppLeader) return false;

  if (isLgsMatchLogged(uid, code, match.id)) return true;

  const flightKey = `${uid}:${code}:${match.id}`;
  if (inFlight.has(flightKey)) return false;
  inFlight.add(flightKey);

  try {
    const logRef = doc(db, 'users', uid, 'matchLogs', `lgs_${code}_${match.id}`);
    const existing = await getDoc(logRef);
    if (existing.exists()) {
      markLogged(uid, code, match.id);
      return true;
    }

    const oppName = names?.get(oppUid) ?? game.roster?.find((p) => p.uid === oppUid)?.name ?? 'Opponent';
    const prefix = game.settings?.stakes === 'bounty' ? 'LGS Bounty' : 'LGS';
    const score = match.result.score ? ` (${match.result.score})` : '';
    const note = `${prefix} vs ${oppName}${score}`.trim().slice(0, 120);

    await setDoc(logRef, {
      leader,
      leaderArt: myDeck?.art ? String(myDeck.art).slice(0, 40) : null,
      deckId: myDeck?.id ? String(myDeck.id).slice(0, 40) : null,
      deckName: String(myDeck?.name ?? '').trim().slice(0, 40),
      oppLeader,
      result: match.winner === uid ? 'win' : 'loss',
      turnOrder: '',
      note,
      playedAt: playedDate(match.result.at).slice(0, 10),
      createdAt: serverTimestamp()
    });

    // If this leader was previously hidden in Local Results, bring its stats back automatically.
    await deleteDoc(doc(db, 'users', uid, 'hiddenLeaders', leader)).catch(() => {});
    markLogged(uid, code, match.id);
    return true;
  } finally {
    inFlight.delete(flightKey);
  }
}

// Fallback sync when a finished LGS game appears on the Play tab before the player reopens GameView.
export async function syncLgsFromGameDoc(code, game, uid) {
  if (!code || !game || game.settings?.mode !== 'lgs' || game.status !== 'done') return false;
  if (!game.rosterUids?.includes(uid)) return false;

  const firstMatchId = (game.events ?? []).find((e) => e.t === 'round')?.matches?.[0]?.id ?? 'G1';
  if (isLgsMatchLogged(uid, code, firstMatchId)) return true;

  const snap = await getDoc(doc(db, 'games', code, 'results', firstMatchId));
  if (!snap.exists()) return false;
  const data = snap.data();
  const at = data.at?.toMillis ? data.at.toMillis() : typeof data.at === 'number' ? data.at : 0;
  const st = deriveGame(game, { [snap.id]: { ...data, at } });
  const match = st.byId.get(firstMatchId);
  if (!match?.result || match.result.auto) return false;
  const names = new Map((game.roster ?? []).map((p) => [p.uid, p.name]));
  return syncLgsMatchLog({ code, game, match, uid, names });
}
