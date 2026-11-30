import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App.tsx'
import { reloadForNewVersion } from './components/ErrorBoundary'
import { consumeStravaRedirect } from './lib/strava'
import { initTheme } from './lib/theme'
import '@fontsource-variable/inter'
import './index.css'

// Mises à jour : la nouvelle version s'installe et l'appli se recharge automatiquement.
// Vérifie aussi régulièrement s'il y en a une quand l'appli reste ouverte longtemps.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (registration) setInterval(() => void registration.update(), 30 * 60 * 1000)
  },
})

// Un fichier de l'ancienne version a disparu du serveur : on recharge sur la nouvelle
window.addEventListener('vite:preloadError', (event) => {
  if (reloadForNewVersion()) event.preventDefault()
})

initTheme()

// Retour de l'autorisation Strava : l'adresse est réécrite vers le profil avant le démarrage du routeur
consumeStravaRedirect()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
