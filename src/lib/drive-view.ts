// Site : affiche en lecture seule la copie envoyée dans Google Drive par le téléphone (drive-sync.ts).
import Dexie from 'dexie'
import { useSyncExternalStore } from 'react'
import { TABLES } from './backup'
import { AudujLiftDB } from './db'
import { downloadFile, listFiles, type DriveFile } from './drive-api'
import { driveToken, SignInNeeded, signOut } from './drive-auth'
import { findData, newestFirst, parseImageName, unpack, unpackCopy, type Copy, type ImageRef } from './drive-copy'
import { activeProfileId, type Profile } from './profiles'
import { setViewerState, VIEWER, VIEWER_ACTIVE_KEY, VIEWER_PROFILES_KEY, viewerDbName, viewerState } from './viewer'

interface Status {
  sentAt?: number
  step?: string
  error?: string
}
let status: Status = { sentAt: viewerState()?.sentAt }
const listeners = new Set<() => void>()
function update(patch: Partial<Status>) {
  status = { ...status, ...patch }
  listeners.forEach((l) => l())
}
export function useDriveView(): Status {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => status,
  )
}

const copiedProfiles = (): Profile[] => {
  try {
    return (JSON.parse(localStorage.getItem(VIEWER_PROFILES_KEY) ?? '[]') as Profile[]) ?? []
  } catch {
    return []
  }
}

/** Ouvre la copie d'un profil en écriture : réservé à la mise à jour depuis Drive. */
async function withCopyDb<T>(profileId: string, fn: (d: AudujLiftDB) => Promise<T>): Promise<T> {
  const d = new AudujLiftDB(viewerDbName(profileId))
  try {
    return await fn(d)
  } finally {
    d.close()
  }
}

async function writeCopy(copy: Copy) {
  for (const { profile, data } of copy.profiles)
    await withCopyDb(profile.id, (d) =>
      d.transaction(
        'rw',
        TABLES.map((t) => d.table(t)),
        async () => {
          for (const t of TABLES) {
            await d.table(t).clear()
            await d.table(t).bulkPut(data[t] ?? [])
          }
        },
      ),
    )
  const kept = copy.profiles.map(({ profile: { id, name, color } }) => ({ id, name, color }))
  const removed = copiedProfiles().filter((p) => !kept.some((k) => k.id === p.id))
  localStorage.setItem(VIEWER_PROFILES_KEY, JSON.stringify(kept))
  for (const p of removed) await Dexie.delete(viewerDbName(p.id))
}

/** Télécharge les photos nouvelles ou modifiées, et retire celles qui ne sont plus sur le téléphone. */
async function loadImages(files: DriveFile[]) {
  const wanted = new Map<string, ImageRef & { file: string }>()
  for (const f of newestFirst(files)) {
    const ref = parseImageName(f.name)
    if (ref && !wanted.has(`${ref.profileId}/${ref.id}`)) wanted.set(`${ref.profileId}/${ref.id}`, { ...ref, file: f.id })
  }
  const missing: (ImageRef & { file: string })[] = []
  for (const { id: profileId } of copiedProfiles()) {
    const refs = [...wanted.values()].filter((r) => r.profileId === profileId)
    await withCopyDb(profileId, async (d) => {
      const here = new Map<string, string | undefined>()
      await d.images.each((i) => void here.set(i.id, i.hash))
      const gone = [...here.keys()].filter((id) => !refs.some((r) => r.id === id))
      if (gone.length) await d.images.bulkDelete(gone)
      missing.push(...refs.filter((r) => here.get(r.id) !== r.hash))
    })
  }
  let done = 0
  let failed = 0
  const queue = [...missing]
  const worker = async () => {
    for (let ref = queue.shift(); ref; ref = queue.shift()) {
      update({ step: `Photos : ${++done} sur ${missing.length}` })
      const { id, hash, file, profileId } = ref
      try {
        const data = await unpack(await downloadFile(file))
        if (!Array.isArray(data) || !data.every((x) => typeof x === 'string')) throw new Error('Photo illisible')
        await withCopyDb(profileId, (d) => d.images.put({ id, data, hash }))
      } catch (e) {
        if (e instanceof SignInNeeded) throw e
        failed++
      }
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()])
  if (failed) throw new Error(failed > 1 ? `${failed} photos n'ont pas pu être téléchargées` : "Une photo n'a pas pu être téléchargée")
}

let running: Promise<void> | undefined

/** Met la copie à jour. `ask` : lancé par un appui, Google peut demander une connexion. La première fois, passe en mode consultation. */
export function refreshCopy(ask: boolean): Promise<void> {
  running ??= load(ask).finally(() => (running = undefined))
  return running
}

async function load(ask: boolean) {
  update({ step: 'Connexion à Google Drive…', error: undefined })
  try {
    await driveToken(ask)
    const files = await listFiles()
    const data = findData(files)
    if (!data) throw new Error("Aucune copie dans ce Google Drive : active d'abord la synchronisation dans l'appli du téléphone, avec le même compte Google")
    if (data.modifiedTime !== viewerState()?.modified) {
      update({ step: 'Téléchargement…' })
      const copy = await unpackCopy(await downloadFile(data.id))
      await writeCopy(copy)
      setViewerState({ modified: data.modifiedTime, sentAt: copy.sentAt })
      update({ sentAt: copy.sentAt })
      // Première fois, ou profil affiché supprimé sur le téléphone. Les photos suivent après le rechargement.
      if (!VIEWER || !copy.profiles.some((p) => p.profile.id === activeProfileId())) return reload()
    } else if (!VIEWER) return reload()
    await loadImages(files)
  } catch (e) {
    update({ error: (e as Error)?.message || 'Mise à jour impossible' })
  } finally {
    update({ step: undefined })
  }
}

function reload() {
  location.hash = '#/'
  location.reload()
}

/** Quitte la consultation et efface la copie de ce navigateur. Celle de Google Drive n'est pas touchée. */
export async function leaveCopy() {
  await running
  for (const p of copiedProfiles()) await Dexie.delete(viewerDbName(p.id))
  setViewerState(undefined)
  for (const key of [VIEWER_PROFILES_KEY, VIEWER_ACTIVE_KEY]) localStorage.removeItem(key)
  signOut()
  reload()
}

/** Mise à jour à l'ouverture, tant que la connexion à Google est valable (une heure). */
export function startDriveView() {
  void driveToken(false).then(
    () => refreshCopy(false),
    () => {},
  )
}
