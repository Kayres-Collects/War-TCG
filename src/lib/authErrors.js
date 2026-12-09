const MESSAGES = {
  'auth/email-already-in-use': 'That email already has an account. Try logging in.',
  'auth/invalid-email': 'That email address doesn’t look right.',
  'auth/weak-password': 'Password needs at least 6 characters.',
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/wrong-password': 'Wrong email or password.',
  'auth/user-not-found': 'No account with that email.',
  'auth/too-many-requests': 'Too many attempts. Wait a moment and try again.',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'auth/popup-closed-by-user': 'Google sign-in was closed before finishing.',
  'auth/cancelled-popup-request': 'Google sign-in was closed before finishing.',
  'auth/unauthorized-domain': 'This site isn’t authorized in Firebase yet (add it under Authentication → Settings → Authorized domains).',
  'auth/operation-not-allowed': 'This sign-in method isn’t enabled in Firebase yet.',
  'auth/requires-recent-login': 'For security, please verify your sign-in and try again.',
  'username/taken': 'That username is taken. Try another.',
  'username/invalid': 'Usernames are 3–20 letters, numbers, or underscores.',
  'username/cooldown': 'You can only change your screen name once every 24 hours.',
  'username/unchanged': 'That is already your current screen name.',
  'firebase/not-configured': 'Accounts aren’t connected yet. Add your Firebase config to .env.local.'
};

export const friendlyAuthError = (err) =>
  MESSAGES[err?.code] ?? err?.message ?? 'Something went wrong. Please try again.';
