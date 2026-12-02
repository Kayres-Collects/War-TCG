import { useAuth } from './auth/context';
import { usePendingShare } from './share/pendingShare';
import App from './App';
import InventoryProvider from './inventory/InventoryProvider';
import Splash from './screens/Splash';
import UsernameScreen from './screens/UsernameScreen';
import WelcomeScreen from './screens/WelcomeScreen';

export default function Root() {
  const { status } = useAuth();
  const pendingShare = usePendingShare();
  if (status === 'loading') return <Splash />;
  // Shared inventories need an account, so guests opening a share link land on the welcome screen.
  if (status === 'signedOut' || (status === 'guest' && pendingShare)) {
    return <WelcomeScreen shareInvite={Boolean(pendingShare)} />;
  }
  if (status === 'needsUsername') return <UsernameScreen />;
  return (
    <InventoryProvider>
      <App />
    </InventoryProvider>
  );
}
