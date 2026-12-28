import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App.tsx'
import { reloadForNewVersion } from './components/ErrorBoundary'
import { listenToAndroidBack } from './lib/back'
import { initSecrets } from './lib/secrets'
import { consumeStravaRedirect } from './lib/strava'
import { initTheme } from './lib/theme'
import '@fontsource-variable/inter'
import './index.css'

// Mises à jour : la nouvelle version s'installe seule, et la page se recharge dès que rien n'est en cours de saisie
// (écran d'un onglet, jamais un formulaire). Entre-temps, l'ancienne version continue de fonctionner.
let stale = false
const reloadIfIdle = () => {
  if (
    stale &&
    /^#?\/?(workouts|nutrition|progress)?$/.test(location.hash.split('?')[0]) &&
    !document.querySelector('[role=dialog], [role=alertdialog], input:focus, textarea:focus')
  )
    location.reload()
}
window.addEventListener('hashchange', reloadIfIdle)
document.addEventListener('visibilitychange', reloadIfIdle)

// Vérifie aussi régulièrement s'il y en a une quand l'appli reste ouverte longtemps.
registerSW({
  immediate: true,
  onNeedReload() {
    stale = true
    if (document.hidden) reloadIfIdle()
  },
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

const start = () =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
if (__NATIVE__) {
  listenToAndroidBack()
  void initSecrets().finally(start)
} else start()
