import { useAuth } from './auth/context';
import { usePendingShare } from './share/pendingShare';
import { useOpenGame } from './play/pendingGame';
import App from './App';
import InventoryProvider from './inventory/InventoryProvider';
import Splash from './screens/Splash';
import UsernameScreen from './screens/UsernameScreen';
import WelcomeScreen from './screens/WelcomeScreen';

export default function Root() {
  const { status } = useAuth();
  const pendingShare = usePendingShare();
  const openGame = useOpenGame();
  if (status === 'loading') return <Splash />;
  // Shared inventories need an account, so guests opening a share link land on the welcome screen.
  if (status === 'signedOut' || (status === 'guest' && (pendingShare || openGame))) {
    return <WelcomeScreen invite={openGame ? 'game' : pendingShare ? 'share' : null} />;
  }
  if (status === 'needsUsername') return <UsernameScreen />;
  return (
    <InventoryProvider>
      <App />
    </InventoryProvider>
  );
}
