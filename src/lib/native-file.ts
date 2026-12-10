// Fichiers dans l'appli Android native : la WebView ignore les téléchargements (<a download>)
// et n'a pas navigator.share. On écrit le fichier dans le cache de l'appli, puis on ouvre la
// feuille de partage Android (Drive, Fichiers, Gmail, WhatsApp…).

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '')
    reader.onerror = () => reject(reader.error ?? new Error('Lecture du fichier impossible'))
    reader.readAsDataURL(blob)
  })
}

/** Partage un fichier par la feuille de partage Android. Renvoie false si l'utilisateur annule. */
export async function shareNativeFile(blob: Blob, filename: string, title: string): Promise<boolean> {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
  const { uri } = await Filesystem.writeFile({ path: filename, data: await blobToBase64(blob), directory: Directory.Cache })
  try {
    await Share.share({ title, files: [uri], dialogTitle: title })
    return true
  } catch (e) {
    // Fermeture de la feuille de partage sans choisir d'appli
    if (/cancel/i.test((e as Error)?.message ?? '')) return false
    throw e
  }
}
