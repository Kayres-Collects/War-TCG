import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut
} from 'firebase/auth';
import { doc, getDoc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { STARTING_BOUNTY } from '../lib/bounty';
import { auth, db, firebaseConfigured } from '../lib/firebase';
import { AuthContext, USERNAME_RE } from './context';

const GUEST_KEY = 'wartcg:guest';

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

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(firebaseConfigured ? undefined : null); // undefined = still resolving
  const [profileSnap, setProfileSnap] = useState({ uid: null, data: undefined });
  const [guest, setGuest] = useState(() => localStorage.getItem(GUEST_KEY) === '1');
  const [creating, setCreating] = useState(false);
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
    if (user === undefined || creating) status = 'loading';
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
  }, [user, profile, guest, creating, redirectError, claimUsername]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
