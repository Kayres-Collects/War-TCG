import { Suspense, lazy } from 'react';
import AuthProvider from './auth/AuthProvider.jsx';
import Root from './Root.jsx';
import { isAdminPage } from './lib/firebase.js';
import { getTvRoute } from './lib/tvCast.js';

// The admin page (Bounty Board management) lives at ?admin with its own isolated Firebase Auth session.
const AdminApp = lazy(() => import('./admin/AdminApp.jsx'));
// TV Broadcast Receiver (?cast=1 for Google Cast Web Receiver, ?tv=CODE for second-screen preview).
const TvReceiverApp = lazy(() => import('./tv/TvReceiverApp.jsx'));
const tvRoute = getTvRoute();

export default function Entry() {
  if (tvRoute.active) {
    return (
      <Suspense fallback={null}>
        <TvReceiverApp code={tvRoute.code} isCast={tvRoute.isCast} />
      </Suspense>
    );
  }
  if (isAdminPage) {
    return (
      <Suspense fallback={null}>
        <AdminApp />
      </Suspense>
    );
  }
  return (
    <AuthProvider>
      <Root />
    </AuthProvider>
  );
}
