import { Download } from 'lucide-react'
import { useEffect, useState } from 'react'
import { APP_VERSION, checkForUpdate, type AppUpdate } from '../lib/app-update'

/** Appli Android : signale qu'un APK plus récent est disponible, avec le lien pour le télécharger. */
export function UpdateBanner() {
  const [update, setUpdate] = useState<AppUpdate | null>(null)
  useEffect(() => {
    let alive = true
    void checkForUpdate().then((u) => alive && setUpdate(u))
    return () => {
      alive = false
    }
  }, [])
  if (!update) return null
  return (
    <a href={update.url} target="_blank" rel="noreferrer" className="press mb-3 flex items-center gap-3 rounded-2xl bg-accent px-4 py-3 text-on-accent">
      <Download size={22} className="shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Mise à jour disponible : version {update.version}</span>
        <span className="block text-sm opacity-90">Tu as la {APP_VERSION}. Touche pour télécharger, puis ouvre le fichier pour l'installer : tes données sont conservées.</span>
      </span>
    </a>
  )
}
