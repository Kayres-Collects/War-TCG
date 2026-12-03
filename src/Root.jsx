import { useAuth } from './auth/context';
import { useNow } from './hooks/useNow';
import { isUserBanned } from './lib/bounty';
import { usePendingShare } from './share/pendingShare';
import { usePendingDeckShare } from './share/pendingDeckShare';
import { useOpenGame } from './play/pendingGame';
import App from './App';
import InventoryProvider from './inventory/InventoryProvider';
import BannedScreen from './screens/BannedScreen';
import Splash from './screens/Splash';
import UsernameScreen from './screens/UsernameScreen';
import WelcomeScreen from './screens/WelcomeScreen';

export default function Root() {
  const { status, profile } = useAuth();
  const now = useNow(15_000);
  const pendingShare = usePendingShare();
  const pendingDeckShare = usePendingDeckShare();
  const openGame = useOpenGame();
  if (status === 'loading') return <Splash />;
  // Shared inventories, decks, and games need an account, so guests opening a link land on the welcome screen.
  if (status === 'signedOut' || (status === 'guest' && (pendingShare || pendingDeckShare || openGame))) {
    return <WelcomeScreen invite={openGame ? 'game' : pendingDeckShare ? 'deck' : pendingShare ? 'share' : null} />;
  }
  if (status === 'needsUsername') return <UsernameScreen />;
  if (status === 'signedIn' && isUserBanned(profile, now)) return <BannedScreen />;
  return (
    <InventoryProvider>
      <App />
    </InventoryProvider>
  );
}
