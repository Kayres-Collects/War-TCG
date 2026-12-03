import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import AuthProvider from './auth/AuthProvider.jsx'
import Root from './Root.jsx'
import { registerSW } from 'virtual:pwa-register'
import { captureShareFromUrl } from './share/pendingShare'
import { captureGameFromUrl } from './play/pendingGame'

captureShareFromUrl()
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
    <AuthProvider>
      <Root />
    </AuthProvider>
  </StrictMode>,
)
