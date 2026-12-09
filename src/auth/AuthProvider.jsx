import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  getRedirectResult,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  updatePassword
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { STARTING_BOUNTY } from '../lib/bounty';
import { ensureFriendCode } from '../lib/friends';
import { auth, db, firebaseConfigured } from '../lib/firebase';
import { AuthContext, USERNAME_RE } from './context';

const GUEST_KEY = 'wartcg:guest';
const USER_SUBCOLLECTIONS = [
  'filters',
  'sections',
  'grants',
  'requests',
  'decks',
  'games',
  'matchLogs',
  'hiddenLeaders',
  'notifications',
  'invites'
];

const fail = (code) => Object.assign(new Error(code), { code });
const requireFirebase = () => {
  if (!firebaseConfigured) throw fail('firebase/not-configured');
};

async function isUsernameAvailable(rawName) {
  requireFirebase();
  const name = rawName.trim();
  if (!USERNAME_RE.test(name)) throw fail('username/invalid');
  return !(await getDoc(doc(db, 'usernames', name.toLowerCase()))).exists();
}

async function deleteRefsInBatches(refs) {
  const CHUNK = 400;
  for (let i = 0; i < refs.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const ref of refs.slice(i, i + CHUNK)) batch.delete(ref);
    await batch.commit();
  }
}

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(firebaseConfigured ? undefined : null); // undefined = still resolving
  const [profileSnap, setProfileSnap] = useState({ uid: null, data: undefined });
  const [guest, setGuest] = useState(() => localStorage.getItem(GUEST_KEY) === '1');
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [redirectError, setRedirectError] = useState(null);

  useEffect(() => {
    if (!firebaseConfigured) return;
    getRedirectResult(auth).catch(setRedirectError);
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u) {
        localStorage.removeItem(GUEST_KEY);
        setGuest(false);
      }
    });
  }, []);

  const uid = user?.uid;
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      doc(db, 'users', uid),
      (snap) => setProfileSnap({ uid, data: snap.exists() ? { id: snap.id, ...snap.data() } : null }),
      () => setProfileSnap({ uid, data: null })
    );
  }, [uid]);

  // undefined = still loading, null = signed in but no profile yet (needs a username)
  const profile = !user ? null : profileSnap.uid === user.uid ? profileSnap.data : undefined;

  // Automatically assign a permanent 6-char friend code once a user has a profile.
  const hasFriendCode = Boolean(profile?.friendCode);
  const hasProfile = Boolean(profile);
  useEffect(() => {
    if (!uid || !hasProfile || hasFriendCode) return;
    ensureFriendCode(uid, null).catch(() => {});
  }, [uid, hasProfile, hasFriendCode]);

  const claimUsername = useCallback(async (rawName, u = auth?.currentUser) => {
    requireFirebase();
    const username = rawName.trim();
    if (!USERNAME_RE.test(username)) throw fail('username/invalid');
    const lower = username.toLowerCase();
    await runTransaction(db, async (tx) => {
      const nameRef = doc(db, 'usernames', lower);
      if ((await tx.get(nameRef)).exists()) throw fail('username/taken');
      tx.set(nameRef, { uid: u.uid });
      tx.set(doc(db, 'users', u.uid), {
        username,
        usernameLower: lower,
        displayName: u.displayName || username,
        photoURL: u.photoURL || null,
        berries: STARTING_BOUNTY,
        createdAt: serverTimestamp()
      });
    });
  }, []);

  const value = useMemo(() => {
    let status;
    if (user === undefined || creating || deleting) status = 'loading';
    else if (user) status = profile === undefined ? 'loading' : profile ? 'signedIn' : 'needsUsername';
    else status = guest ? 'guest' : 'signedOut';

    return {
      status,
      user,
      profile,
      configured: firebaseConfigured,
      redirectError,
      claimUsername,

      isUsernameAvailable,

      async signUpWithEmail({ email, password, username }) {
        requireFirebase();
        if (!(await isUsernameAvailable(username))) throw fail('username/taken');
        setCreating(true);
        try {
          const { user: u } = await createUserWithEmailAndPassword(auth, email.trim(), password);
          // If the name was grabbed in the meantime, the user lands on the username picker instead.
          await claimUsername(username, u).catch(() => {});
        } finally {
          setCreating(false);
        }
      },

      async signInWithEmail({ email, password }) {
        requireFirebase();
        await signInWithEmailAndPassword(auth, email.trim(), password);
      },

      async signInWithGoogle() {
        requireFirebase();
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        try {
          await signInWithPopup(auth, provider);
        } catch (err) {
          if (err.code === 'auth/popup-blocked') await signInWithRedirect(auth, provider);
          else throw err;
        }
      },

      async resetPassword(email) {
        requireFirebase();
        await sendPasswordResetEmail(auth, email.trim());
      },

      async changePassword({ currentPassword, newPassword }) {
        requireFirebase();
        const u = auth?.currentUser;
        if (!u || !u.email) throw fail('auth/user-not-found');
        if (!newPassword || newPassword.length < 6) throw fail('auth/weak-password');
        await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, currentPassword));
        await updatePassword(u, newPassword);
      },

      async changeUsername(rawName) {
        requireFirebase();
        const u = auth?.currentUser;
        if (!u) throw fail('auth/user-not-found');
        const username = rawName.trim();
        if (!USERNAME_RE.test(username)) throw fail('username/invalid');
        const newLower = username.toLowerCase();
        const COOLDOWN_MS = 24 * 60 * 60 * 1000;

        await runTransaction(db, async (tx) => {
          const userRef = doc(db, 'users', u.uid);
          const userSnap = await tx.get(userRef);
          if (!userSnap.exists()) throw fail('auth/user-not-found');
          const data = userSnap.data();
          if (data.username === username) throw fail('username/unchanged');

          const lastMs = data.usernameChangedAt?.toMillis?.() ?? 0;
          if (lastMs && Date.now() - lastMs < COOLDOWN_MS) throw fail('username/cooldown');

          const oldLower = data.usernameLower || data.username?.toLowerCase() || '';
          let oldNameRef = null;
          let newNameRef = null;
          let shouldDeleteOld = false;

          if (newLower !== oldLower) {
            newNameRef = doc(db, 'usernames', newLower);
            const newSnap = await tx.get(newNameRef);
            if (newSnap.exists()) throw fail('username/taken');

            if (oldLower) {
              oldNameRef = doc(db, 'usernames', oldLower);
              const oldSnap = await tx.get(oldNameRef);
              if (oldSnap.exists() && oldSnap.data()?.uid === u.uid) {
                shouldDeleteOld = true;
              }
            }
          }

          if (shouldDeleteOld && oldNameRef) tx.delete(oldNameRef);
          if (newNameRef) tx.set(newNameRef, { uid: u.uid });
          tx.update(userRef, {
            username,
            usernameLower: newLower,
            displayName: username,
            usernameChangedAt: serverTimestamp()
          });
        });
      },

      async updateAvatar(photoURL) {
        requireFirebase();
        const u = auth?.currentUser;
        if (!u) throw fail('auth/user-not-found');
        await updateDoc(doc(db, 'users', u.uid), { photoURL: photoURL || null });
      },

      async deleteAccount({ password } = {}) {
        requireFirebase();
        const u = auth?.currentUser;
        if (!u) throw fail('auth/user-not-found');

        // Re-authenticate FIRST so we never wipe Firestore data if verification fails or is canceled.
        const providers = (u.providerData ?? []).map((p) => p.providerId);
        if (providers.includes('password')) {
          if (!password) throw fail('auth/wrong-password');
          await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, password));
        } else if (providers.includes('google.com')) {
          const provider = new GoogleAuthProvider();
          provider.setCustomParameters({ prompt: 'select_account' });
          await reauthenticateWithPopup(u, provider);
        }

        setDeleting(true);
        try {
          const userUid = u.uid;
          const refsToDelete = [];

          const [subSnaps, shareSnap, deckShareSnap, friendSnap, wheelSnap] = await Promise.all([
            Promise.all(USER_SUBCOLLECTIONS.map((name) => getDocs(collection(db, 'users', userUid, name)).catch(() => null))),
            getDocs(query(collection(db, 'shares'), where('owner', '==', userUid))).catch(() => null),
            getDocs(query(collection(db, 'deckShares'), where('owner', '==', userUid))).catch(() => null),
            getDocs(query(collection(db, 'friendships'), where('uids', 'array-contains', userUid))).catch(() => null),
            getDoc(doc(db, 'users', userUid, 'settings', 'movieWheel')).catch(() => null)
          ]);

          for (const snap of subSnaps) snap?.docs.forEach((d) => refsToDelete.push(d.ref));
          shareSnap?.docs.forEach((d) => refsToDelete.push(d.ref));
          deckShareSnap?.docs.forEach((d) => refsToDelete.push(d.ref));
          friendSnap?.docs.forEach((d) => refsToDelete.push(d.ref));
          if (wheelSnap?.exists()) refsToDelete.push(wheelSnap.ref);
          if (profile?.friendCode) refsToDelete.push(doc(db, 'friendCodes', profile.friendCode));

          const lower = profile?.usernameLower ?? profile?.username?.toLowerCase();
          if (lower) refsToDelete.push(doc(db, 'usernames', lower));
          refsToDelete.push(doc(db, 'users', userUid));

          await deleteRefsInBatches(refsToDelete);
          try {
            localStorage.removeItem(GUEST_KEY);
            localStorage.removeItem('wartcg:movieWheel');
          } catch {
            // ignore storage errors
          }
          setGuest(false);
          await deleteUser(u);
        } finally {
          setDeleting(false);
        }
      },

      continueAsGuest() {
        localStorage.setItem(GUEST_KEY, '1');
        setGuest(true);
      },

      async signOut() {
        localStorage.removeItem(GUEST_KEY);
        setGuest(false);
        if (auth?.currentUser) await fbSignOut(auth);
      }
    };
  }, [user, profile, guest, creating, deleting, redirectError, claimUsername]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
