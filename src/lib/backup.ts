import { AudujLiftDB, db, forgetLibrarySync, saveSettings, syncDefaultExercises } from './db'
import { alertDialog } from './dialog'
import { hasImages, IMAGE_PREFIX, joinImages, splitImages, type StoredImage } from './image-store'
import { shareNativeFile } from './native-file'
import { activeProfileId, dbNameFor, listProfiles, putProfile, type Profile } from './profiles'
import { formatShortDate } from './utils'

export const TABLES = [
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
  'health',
] as const

export type ProfileData = Partial<Record<(typeof TABLES)[number], unknown[]>>

/** Contenu d'une sauvegarde. Version 1 : un seul profil, sans son nom (`profile` absent). Version 2 : tous les profils. */
export interface Backup {
  exportedAt?: string
  profiles: { profile?: Profile; data: ProfileData }[]
}

/** Ouvre la base d'un profil le temps d'une opération (celle du profil actif reste ouverte). */
export async function withProfileDb<T>(id: string, fn: (d: AudujLiftDB) => Promise<T>): Promise<T> {
  if (id === activeProfileId()) return fn(db)
  const other = new AudujLiftDB(dbNameFor(id))
  try {
    return await fn(other)
  } finally {
    other.close()
  }
}

/** Sauvegarde de tous les profils de l'appareil. */
export async function exportBackup(): Promise<Blob> {
  // Un morceau de texte par profil : le fichier entier n'a jamais à tenir dans une seule chaîne
  const parts: string[] = [`{"app":"AudujLift","version":2,"exportedAt":${JSON.stringify(new Date().toISOString())},"profiles":[`]
  for (const [i, profile] of listProfiles().entries()) {
    const data = await withProfileDb(profile.id, async (d) => {
      const out: ProfileData = {}
      for (const t of TABLES) {
        const rows = await d.table(t).toArray()
        if (!hasImages(t)) {
          out[t] = rows
          continue
        }
        const images = new Map((await d.images.where('id').startsWith(IMAGE_PREFIX[t]).toArray()).map((i) => [i.id, i]))
        out[t] = rows.map((r) => joinImages(t, r, images.get(IMAGE_PREFIX[t] + r.id)))
      }
      return out
    })
    parts.push(i ? ',' : '', JSON.stringify({ profile, data }))
  }
  parts.push(']}')
  return new Blob(parts, { type: 'application/json' })
}

/** Ce que l'utilisateur crée lui-même (la bibliothèque d'exercices et les réglages n'en font pas partie). */
const USER_TABLES = ['workouts', 'entries', 'bodyweights', 'routines', 'foods', 'measurements', 'photos', 'meals', 'bodyAnalyses'] as const

/** Au moins un profil contient-il quelque chose à protéger ? */
export async function hasUserData(): Promise<boolean> {
  for (const { id } of listProfiles()) if (await withProfileDb(id, async (d) => (await Promise.all(USER_TABLES.map((t) => d.table(t).count()))).some((n) => n > 0))) return true
  return false
}

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export function isProfile(v: unknown): v is Profile {
  return isObject(v) && typeof v.id === 'string' && /^[\w-]{1,64}$/.test(v.id) && typeof v.name === 'string' && typeof v.color === 'string'
}

/** Chaque table présente est une liste de lignes avec leur clé : une ligne invalide arrêterait la restauration en cours de route. */
export function isProfileData(v: unknown): v is ProfileData {
  if (!isObject(v)) return false
  return TABLES.every((t) => {
    const rows = v[t]
    const key = t === 'settings' ? 'key' : t === 'days' || t === 'health' ? 'date' : 'id'
    return rows === undefined || (Array.isArray(rows) && rows.every((r) => isObject(r) && typeof r[key] === 'string'))
  })
}

/** Lit et contrôle un fichier de sauvegarde, sans rien modifier. */
export async function readBackup(file: Blob): Promise<Backup> {
  let payload: unknown
  try {
    payload = JSON.parse(await file.text())
  } catch {
    payload = null
  }
  if (!isObject(payload) || payload.app !== 'AudujLift') throw new Error("Ce fichier n'est pas une sauvegarde AudujLift")
  const exportedAt = typeof payload.exportedAt === 'string' ? payload.exportedAt : undefined
  if (payload.version === 1 && isProfileData(payload.data)) return { exportedAt, profiles: [{ data: payload.data }] }
  if (typeof payload.version === 'number' && payload.version > 2) throw new Error("Cette sauvegarde vient d'une version plus récente de l'appli : mets-la à jour.")
  const list = payload.profiles
  if (!Array.isArray(list) || !list.length || !list.every((p) => isObject(p) && isProfile(p.profile) && isProfileData(p.data)))
    throw new Error('Cette sauvegarde est abîmée ou incomplète')
  return { exportedAt, profiles: list as Backup['profiles'] }
}

/** Ce que la restauration va changer, à faire confirmer. */
export function describeRestore(b: Backup, current: Profile[] = listProfiles()): string {
  const date = b.exportedAt ? `Sauvegarde du ${formatShortDate(new Date(b.exportedAt))} :\n` : ''
  const lines = b.profiles.map(({ profile }) => {
    if (!profile) return 'Les données du profil actif seront remplacées.'
    const mine = current.find((p) => p.id === profile.id)
    if (!mine) return `« ${profile.name} » sera ajouté.`
    return mine.name === profile.name ? `« ${mine.name} » sera remplacé.` : `« ${mine.name} » sera remplacé par « ${profile.name} ».`
  })
  return date + lines.join('\n')
}

/** Restaure chaque profil de la sauvegarde. Les autres profils de l'appareil ne sont pas touchés. */
export async function restoreBackup(b: Backup) {
  for (const { profile, data } of b.profiles) {
    const id = profile?.id ?? activeProfileId()
    await withProfileDb(id, (d) =>
      d.transaction('rw', [...TABLES.map((t) => d.table(t)), d.images], async () => {
        for (const t of TABLES) {
          const rows = data[t]
          if (!Array.isArray(rows)) continue
          await d.table(t).clear()
          if (!hasImages(t)) {
            await d.table(t).bulkPut(rows)
            continue
          }
          // Les miniatures sont refaites au prochain démarrage
          const split = rows.map((r) => splitImages(t, r as { id: string }))
          await d.table(t).bulkPut(split.map((x) => x.row))
          await d.images.where('id').startsWith(IMAGE_PREFIX[t]).delete()
          await d.images.bulkPut(split.map((x) => x.image).filter((x): x is StoredImage => !!x))
        }
      }),
    )
    forgetLibrarySync(dbNameFor(id))
    if (profile) putProfile(profile)
  }
  await syncDefaultExercises()
}

/** Télécharge le fichier sur le site ; dans l'appli Android, ouvre la feuille de partage (Drive, Fichiers…).
 *  Renvoie false si l'utilisateur a annulé le partage. */
export async function downloadBlob(blob: Blob, filename: string, title = 'Sauvegarde AudujLift'): Promise<boolean> {
  if (__NATIVE__) return shareNativeFile(blob, filename, title)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}

/** Exporte tous les profils et note la date dans chacun, pour le rappel. Renvoie true si le fichier a été enregistré ou partagé. */
export async function saveBackupFile(filename: string): Promise<boolean> {
  try {
    if (!(await downloadBlob(await exportBackup(), filename))) return false
    const lastBackupAt = Date.now()
    for (const { id } of listProfiles()) await withProfileDb(id, (d) => saveSettings({ lastBackupAt }, d))
    return true
  } catch (e) {
    void alertDialog({ title: 'Export impossible', message: (e as Error).message })
    return false
  }
}
