// Contenu de la copie dans Google Drive : un fichier compressé pour les données de tous les profils,
// et un fichier par photo, nommé d'après son contenu pour n'envoyer et ne télécharger que les nouvelles.
import { isObject, isProfile, isProfileData, TABLES, withProfileDb, type ProfileData } from './backup'
import type { DriveFile } from './drive-api'
import { listProfiles, type Profile } from './profiles'

export const DATA_FILE = 'audujlift-donnees.json.gz'
const VERSION = 1

export interface Copy {
  sentAt: number
  profiles: { profile: Profile; data: ProfileData }[]
}

export async function pack(value: unknown): Promise<Blob> {
  return new Response(new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('gzip'))).blob()
}

export async function unpack(file: Blob): Promise<unknown> {
  return JSON.parse(await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text())
}

/** Données de tous les profils, sans les photos en pleine taille. `photos` faux : ni miniatures, ni photos de progression. */
export async function readCopy(photos: boolean): Promise<Copy> {
  const profiles: Copy['profiles'] = []
  for (const profile of listProfiles()) {
    const data = await withProfileDb(profile.id, async (d) => {
      const out: ProfileData = {}
      for (const t of TABLES) {
        const rows = (await d.table(t).toArray()) as Record<string, unknown>[]
        if (t === 'photos') out[t] = photos ? rows.map(({ dataUrl: _d, ...r }) => r) : []
        else if (t === 'foods') out[t] = rows.map(({ photos: _p, thumb, ...r }) => (photos && thumb ? { ...r, thumb } : r))
        // Séance en cours : elle partira une fois terminée
        else if (t === 'workouts') out[t] = rows.filter((w) => w.status !== 'active')
        else out[t] = rows
      }
      return out
    })
    profiles.push({ profile, data })
  }
  return { sentAt: Date.now(), profiles }
}

export const packCopy = (copy: Copy) => pack({ app: 'AudujLift', kind: 'drive', version: VERSION, ...copy })

export async function unpackCopy(file: Blob): Promise<Copy> {
  const v = await unpack(file).catch(() => null)
  if (!isObject(v) || v.app !== 'AudujLift' || v.kind !== 'drive') throw new Error('La copie dans Google Drive est illisible : relance un envoi depuis ton téléphone')
  if (typeof v.version === 'number' && v.version > VERSION) throw new Error("Cette copie vient d'une version plus récente de l'appli : recharge cette page")
  if (typeof v.sentAt !== 'number' || !Array.isArray(v.profiles) || !v.profiles.length || !v.profiles.every((p) => isObject(p) && isProfile(p.profile) && isProfileData(p.data)))
    throw new Error('La copie dans Google Drive est incomplète : relance un envoi depuis ton téléphone')
  return { sentAt: v.sentAt, profiles: v.profiles as Copy['profiles'] }
}

// ---------- Photos ----------

export interface ImageRef {
  profileId: string
  hash: string
  /** Identifiant dans la table `images` (« food:… », « photo:… ») */
  id: string
}

export const imageName = ({ profileId, hash, id }: ImageRef) => `image/${profileId}/${hash}/${id}`

export function parseImageName(name: string): ImageRef | undefined {
  const m = /^image\/([\w-]+)\/([0-9a-f]+)\/(.+)$/.exec(name)
  return m ? { profileId: m[1], hash: m[2], id: m[3] } : undefined
}

export async function hashImage(data: string[]): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(data)))
  return Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Le plus récent d'abord : un envoi interrompu peut laisser deux versions. */
export const newestFirst = (files: DriveFile[]) => [...files].sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime))

export const findData = (files: DriveFile[]): DriveFile | undefined => newestFirst(files).find((f) => f.name === DATA_FILE)
