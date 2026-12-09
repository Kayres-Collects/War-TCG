import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

export const firebaseConfigured = Boolean(config.apiKey && config.projectId && config.appId);
export const isAdminPage =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('admin');

// Give the ?admin page its own named Firebase app instance so its IndexedDB Auth session
// (`firebase:authUser:<apiKey>:war-tcg-admin`) stays completely separate from the player login
// (`[DEFAULT]`), allowing simultaneous admin + player testing on the same device/browser.
const app = firebaseConfigured ? initializeApp(config, isAdminPage ? 'war-tcg-admin' : undefined) : null;
export const auth = app ? getAuth(app) : null;
export const db = app ? getFirestore(app) : null;

// Local testing against `firebase emulators:start` (set VITE_FIREBASE_EMULATORS=1 in .env.development.local).
if (app && import.meta.env.DEV && import.meta.env.VITE_FIREBASE_EMULATORS === '1') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
