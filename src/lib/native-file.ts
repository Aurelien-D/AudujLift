// Fichiers dans l'appli Android native : la WebView ignore les téléchargements (<a download>)
// et n'a pas navigator.share. On écrit le fichier dans le cache de l'appli, puis on ouvre la
// feuille de partage Android (Drive, Fichiers, Gmail, WhatsApp…).
import type { Directory } from '@capacitor/filesystem'

/** Taille des morceaux envoyés à Android : une sauvegarde avec photos peut peser des dizaines de Mo. */
const CHUNK = 3 * 1024 * 1024

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '')
    reader.onerror = () => reject(reader.error ?? new Error('Lecture du fichier impossible'))
    reader.readAsDataURL(blob)
  })
}

/** Écrit un fichier morceau par morceau et renvoie son adresse. */
async function writeInChunks(blob: Blob, path: string, directory: Directory): Promise<string> {
  const { Filesystem } = await import('@capacitor/filesystem')
  const { uri } = await Filesystem.writeFile({ path, directory, data: await blobToBase64(blob.slice(0, CHUNK)), recursive: true })
  for (let i = CHUNK; i < blob.size; i += CHUNK) await Filesystem.appendFile({ path, directory, data: await blobToBase64(blob.slice(i, i + CHUNK)) })
  return uri
}

/**
 * Efface du cache les anciens fichiers de l'appli (mises à jour installées, sauvegardes et images déjà partagées) : Android
 * ne le fait que s'il manque de place. Ceux de moins d'une heure restent : une autre appli peut être en train de les lire.
 */
export async function clearOldFiles(now = Date.now()): Promise<void> {
  const { Directory, Filesystem } = await import('@capacitor/filesystem')
  try {
    const { files } = await Filesystem.readdir({ path: '', directory: Directory.Cache })
    const old = files.filter((f) => f.type === 'file' && /audujlift/i.test(f.name) && now - f.mtime > 3600_000)
    for (const f of old) await Filesystem.deleteFile({ path: f.name, directory: Directory.Cache })
  } catch {
    /* simple ménage : on réessaiera la prochaine fois */
  }
}

/** Partage un fichier par la feuille de partage Android. Renvoie false si l'utilisateur annule. */
export async function shareNativeFile(blob: Blob, filename: string, title: string): Promise<boolean> {
  const [{ Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
  await clearOldFiles()
  const uri = await writeInChunks(blob, filename, Directory.Cache)
  try {
    await Share.share({ title, files: [uri], dialogTitle: title })
    return true
  } catch (e) {
    // Fermeture de la feuille de partage sans choisir d'appli
    if (/cancel/i.test((e as Error)?.message ?? '')) return false
    throw e
  }
}

/**
 * L'appli peut-elle écrire dans le dossier Documents ? Toujours vrai à partir d'Android 11 ;
 * avant, il faut une autorisation (demandée seulement si `ask`, pour ne pas surprendre l'utilisateur).
 */
export async function canWriteDocuments(ask: boolean): Promise<boolean> {
  const { Filesystem } = await import('@capacitor/filesystem')
  const { publicStorage } = ask ? await Filesystem.requestPermissions() : await Filesystem.checkPermissions()
  return publicStorage === 'granted'
}

/** Écrit un fichier dans le dossier Documents du téléphone. Un fichier resté incomplet est effacé. */
export async function writeDocument(blob: Blob, path: string): Promise<void> {
  const { Directory } = await import('@capacitor/filesystem')
  try {
    await writeInChunks(blob, path, Directory.Documents)
  } catch (e) {
    await deleteDocument(path)
    throw e
  }
}

/** Efface un fichier de Documents (sans erreur s'il a déjà été déplacé ou supprimé). */
export async function deleteDocument(path: string): Promise<void> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  await Filesystem.deleteFile({ path, directory: Directory.Documents }).catch(() => {})
}
