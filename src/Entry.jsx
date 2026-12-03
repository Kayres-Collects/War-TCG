import { Suspense, lazy } from 'react';
import AuthProvider from './auth/AuthProvider.jsx';
import Root from './Root.jsx';

// The admin page (Bounty Board management) lives at ?admin with its own login.
const AdminApp = lazy(() => import('./admin/AdminApp.jsx'));
const isAdminPage = new URLSearchParams(location.search).has('admin');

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
