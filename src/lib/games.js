import {
  Timestamp,
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch
} from 'firebase/firestore';
import { db } from './firebase';
import { randomCode } from './share';
import { dealLives, initialEvents, seededRandom, seededShuffle } from './play';

export const gameLink = (code) => `${location.origin}${import.meta.env.BASE_URL}?g=${code}`;

const gameRef = (code) => doc(db, 'games', code);
const myGameRef = (uid, code) => doc(db, 'users', uid, 'games', code);

// Deck snapshot stored with a player entry (and frozen into the game when it starts).
export const deckSnapshot = (deck, total, valid) => ({
  id: deck.id,
  name: deck.name,
  leader: deck.leader,
  art: deck.leaderArt ?? null,
  total,
  valid
});

export async function createGame({ uid, username, settings }) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    try {
      // Rules only allow creating a game doc, never overwriting one, so a taken code just fails.
      await setDoc(gameRef(code), { host: uid, hostName: username, settings, status: 'lobby', createdAt: serverTimestamp() });
      await setDoc(myGameRef(uid, code), { role: 'host', joinedAt: serverTimestamp() });
      return code;
    } catch (err) {
      if (err.code !== 'permission-denied' || attempt === 4) throw err;
    }
  }
}

export async function joinGame({ code, uid, username, decks, movies = [], joinedAt }) {
  await setDoc(doc(db, 'games', code, 'players', uid), {
    name: username,
    decks,
    movies,
    joinedAt: joinedAt ?? Timestamp.now()
  });
  await setDoc(myGameRef(uid, code), { role: 'player', joinedAt: serverTimestamp() }, { merge: true });
}

export async function leaveGame(code, uid) {
  await deleteDoc(doc(db, 'games', code, 'players', uid));
  await deleteDoc(myGameRef(uid, code)).catch(() => {});
}

export const kickPlayer = (code, uid) => deleteDoc(doc(db, 'games', code, 'players', uid));
export const forgetGame = (uid, code) => deleteDoc(myGameRef(uid, code));

export async function startGame(code, game, players) {
  const seed = Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) => n.toString(36)).join('');
  const ordered = [...players].sort((a, b) => a.joinedAt - b.joinedAt).slice(0, game.settings.maxPlayers);
  const roster = seededShuffle(ordered, seededRandom(seed)).map((p) => ({
    uid: p.uid,
    name: p.name,
    decks: p.decks,
    movies: game.settings.mode === 'movie' ? (p.movies ?? []).slice(0, 200) : []
  }));
  const update = {
    status: 'running',
    seed,
    roster,
    rosterUids: roster.map((p) => p.uid),
    dropped: [],
    startedAt: Date.now()
  };
  if (game.settings.decks === 'pool' || game.settings.mode === 'life') {
    update.pool = roster.flatMap((p) =>
      p.decks.map((d) => ({ key: `${p.uid}:${d.id}`, owner: p.uid, ownerName: p.name, id: d.id, name: d.name, leader: d.leader, art: d.art ?? null }))
    );
  }
  if (game.settings.mode === 'life') update.lives = dealLives(roster, update.pool, seed).lives;
  update.events = initialEvents({ ...game, ...update });
  await updateDoc(gameRef(code), update);
}

// Host's next step (pairings and/or seating matches at tables).
export const hostEvents = (code, events) => updateDoc(gameRef(code), { events: arrayUnion(...events) });

// Player actions in a running game (Movie Night picks, spins, lock-ins).
export const sendAction = (code, uid, type, round, data = {}) =>
  addDoc(collection(db, 'games', code, 'actions'), { uid, type, round, data, at: serverTimestamp() });

export const dropPlayer = (code, uid) => updateDoc(gameRef(code), { dropped: arrayUnion({ uid, at: Date.now() }) });
export const endGame = (code) => updateDoc(gameRef(code), { status: 'done', endedAt: Date.now() });
export const reopenGame = (code) => updateDoc(gameRef(code), { status: 'running', endedAt: deleteField() });

export async function deleteGame(code, uid) {
  const batch = writeBatch(db);
  const snaps = await Promise.all(['players', 'results', 'actions'].map((c) => getDocs(collection(db, 'games', code, c))));
  snaps.forEach((snap) => snap.docs.forEach((d) => batch.delete(d.ref)));
  batch.delete(gameRef(code));
  batch.delete(myGameRef(uid, code));
  await batch.commit();
}

const resultRef = (code, matchId) => doc(db, 'games', code, 'results', matchId);

export const reportResult = (code, match, winner, score, me) =>
  setDoc(resultRef(code, match.id), {
    a: match.a,
    b: match.b,
    winner,
    score,
    reporter: me,
    confirmed: false,
    confirmedBy: null,
    at: serverTimestamp()
  });

export const confirmResult = (code, matchId, me) =>
  updateDoc(resultRef(code, matchId), { confirmed: true, confirmedBy: me, at: serverTimestamp() });

export const hostSetResult = (code, match, winner, score, me) =>
  setDoc(resultRef(code, match.id), {
    a: match.a,
    b: match.b,
    winner,
    score,
    reporter: me,
    confirmed: true,
    confirmedBy: me,
    at: serverTimestamp()
  });

export const clearResult = (code, matchId) => deleteDoc(resultRef(code, matchId));
