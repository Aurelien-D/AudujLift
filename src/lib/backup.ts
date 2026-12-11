import { db } from './db'
import { alertDialog } from './dialog'

const TABLES = [
  'exercises',
  'routines',
  'workouts',
  'foods',
  'entries',
  'days',
  'bodyweights',
  'settings',
  'meals',
  'measurements',
  'photos',
  'shopping',
  'friends',
  'bodyAnalyses',
] as const

export async function exportBackup(): Promise<Blob> {
  const data: Record<string, unknown[]> = {}
  for (const t of TABLES) data[t] = await db.table(t).toArray()
  const payload = { app: 'AudujLift', version: 1, exportedAt: new Date().toISOString(), data }
  return new Blob([JSON.stringify(payload)], { type: 'application/json' })
}

export async function importBackup(file: File) {
  const payload = JSON.parse(await file.text())
  if (payload?.app !== 'AudujLift' || typeof payload.data !== 'object') throw new Error("Ce fichier n'est pas une sauvegarde AudujLift")
  await db.transaction(
    'rw',
    TABLES.map((t) => db.table(t)),
    async () => {
      for (const t of TABLES) {
        const rows = payload.data[t]
        if (!Array.isArray(rows)) continue
        await db.table(t).clear()
        await db.table(t).bulkPut(rows)
      }
    },
  )
}

/** Télécharge le fichier sur le site ; dans l'appli Android, ouvre la feuille de partage (Drive, Fichiers…).
 *  Renvoie false si l'utilisateur a annulé le partage. */
export async function downloadBlob(blob: Blob, filename: string, title = 'Sauvegarde AudujLift'): Promise<boolean> {
  if (__NATIVE__) {
    const { shareNativeFile } = await import('./native-file')
    return shareNativeFile(blob, filename, title)
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}

/** Exporte la sauvegarde complète. Renvoie true si le fichier a été enregistré ou partagé. */
export async function saveBackupFile(filename: string): Promise<boolean> {
  try {
    return await downloadBlob(await exportBackup(), filename)
  } catch (e) {
    void alertDialog({ title: 'Export impossible', message: (e as Error).message })
    return false
  }
}
