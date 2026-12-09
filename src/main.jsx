import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import Entry from './Entry.jsx'
import { registerSW } from 'virtual:pwa-register'
import { captureShareFromUrl } from './share/pendingShare'
import { captureDeckShareFromUrl } from './share/pendingDeckShare'
import { captureFriendFromUrl } from './share/pendingFriend'
import { captureGameFromUrl } from './play/pendingGame'
import { initTheme } from './lib/themes'
import { initPwaInstall } from './hooks/usePwaInstall'

initTheme()
initPwaInstall()
captureShareFromUrl()
captureDeckShareFromUrl()
captureFriendFromUrl()
captureGameFromUrl()

// Reload into the newest deploy as soon as it's available, and re-check
// whenever the installed app is brought back to the foreground.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return
    const check = () => registration.update().catch(() => {})
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check()
    })
    setInterval(check, 30 * 60 * 1000)
  },
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Entry />
  </StrictMode>,
)
