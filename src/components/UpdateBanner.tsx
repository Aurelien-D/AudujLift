import { Download } from 'lucide-react'
import { useEffect, useState } from 'react'
import { APP_VERSION, checkForUpdate, type AppUpdate } from '../lib/app-update'
import { downloadAndInstall, installStepLabel } from '../lib/app-install'

/** Appli Android : signale qu'un APK plus récent est disponible ; un toucher le télécharge et ouvre l'installeur. */
export function UpdateBanner() {
  const [update, setUpdate] = useState<AppUpdate | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let alive = true
    void checkForUpdate().then((u) => alive && setUpdate(u))
    return () => {
      alive = false
    }
  }, [])
  if (!update) return null

  const install = async () => {
    if (busy) return
    setBusy(true)
    try {
      await downloadAndInstall(update, (s) => setStatus(installStepLabel(s)))
    } catch (e) {
      // Repli : téléchargement par le navigateur, comme avant
      setStatus(`Téléchargement dans l'appli impossible (${(e as Error).message}) : ouverture du navigateur.`)
      window.open(update.url, '_blank')
    } finally {
      setBusy(false)
    }
  }

  return (
    <button type="button" onClick={install} disabled={busy} className="press mb-3 flex w-full items-center gap-3 rounded-2xl bg-accent px-4 py-3 text-left text-on-accent">
      <Download size={22} className="shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Mise à jour disponible : version {update.version}</span>
        <span className="block text-sm opacity-90">{status ?? `Tu as la ${APP_VERSION}. Touche pour la télécharger et l'installer : tes données sont conservées.`}</span>
      </span>
    </button>
  )
}
