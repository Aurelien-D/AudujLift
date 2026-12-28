// Mise à jour de l'appli Android sans passer par le navigateur : l'APK est téléchargé par l'appli,
// rangé dans son cache, puis l'installeur Android s'ouvre dessus (plugin natif ApkInstaller).
import { registerPlugin } from '@capacitor/core'
import type { AppUpdate } from './app-update'
import { blobToBase64, clearOldFiles } from './native-file'

interface ApkInstallerPlugin {
  install(options: { path: string }): Promise<{ status: 'installer' | 'permission' }>
}
const ApkInstaller = registerPlugin<ApkInstallerPlugin>('ApkInstaller')

export type InstallStep = { step: 'download'; percent?: number } | { step: 'installer' } | { step: 'permission' }

/** Télécharge l'APK de la mise à jour, avec la progression si le serveur donne la taille. */
async function downloadApk(url: string, onProgress: (percent?: number) => void): Promise<Blob> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok || !res.body) throw new Error(`téléchargement refusé (${res.status})`)
  const total = Number(res.headers.get('content-length')) || 0
  const reader = res.body.getReader()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let received = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    received += value.length
    onProgress(total ? Math.min(100, Math.round((received / total) * 100)) : undefined)
  }
  return new Blob(chunks, { type: 'application/vnd.android.package-archive' })
}

/** Version téléchargée en attente de l'autorisation d'installer */
let waiting: string | undefined

const apkPath = (update: AppUpdate) => `AudujLift-${update.version.replace(/[^\w.-]/g, '')}.apk`

async function install(update: AppUpdate, onStep: (s: InstallStep) => void): Promise<true> {
  const { status } = await ApkInstaller.install({ path: apkPath(update) })
  waiting = status === 'permission' ? update.version : undefined
  onStep({ step: status })
  return true
}

/**
 * Télécharge la mise à jour puis ouvre l'installeur Android. Si Android demande d'abord d'autoriser
 * AudujLift à installer des applis, l'écran de réglage s'ouvre : il suffit ensuite de relancer.
 */
export async function downloadAndInstall(update: AppUpdate, onStep: (s: InstallStep) => void): Promise<void> {
  // Déjà téléchargée, mais Android demandait d'abord l'autorisation d'installer : inutile de tout retélécharger
  if (waiting === update.version && (await install(update, onStep).catch(() => false))) return
  onStep({ step: 'download' })
  await clearOldFiles()
  const blob = await downloadApk(update.url, (percent) => onStep({ step: 'download', percent }))
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  await Filesystem.writeFile({ path: apkPath(update), data: await blobToBase64(blob), directory: Directory.Cache })
  await install(update, onStep)
}

/** Texte à afficher pour chaque étape. */
export function installStepLabel(s: InstallStep): string {
  if (s.step === 'download') return s.percent != null ? `Téléchargement… ${s.percent} %` : 'Téléchargement…'
  if (s.step === 'permission') return 'Autorise AudujLift à installer des applis, puis touche de nouveau « Mettre à jour ».'
  return 'Touche « Mettre à jour » dans la fenêtre d’Android : tes données sont conservées.'
}
