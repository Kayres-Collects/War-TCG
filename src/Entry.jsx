import { Suspense, lazy } from 'react';
import AuthProvider from './auth/AuthProvider.jsx';
import Root from './Root.jsx';
import { isAdminPage } from './lib/firebase.js';

// The admin page (Bounty Board management) lives at ?admin with its own isolated Firebase Auth session.
const AdminApp = lazy(() => import('./admin/AdminApp.jsx'));

export default function Entry() {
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
