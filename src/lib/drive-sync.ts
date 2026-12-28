// Appli Android : envoie une copie des données dans Google Drive, pour les consulter sur un PC (drive-view.ts).
// Dans un seul sens : rien n'est jamais relu depuis Drive, les données du téléphone ne peuvent donc pas être abîmées.
import { useSyncExternalStore } from 'react'
import { withProfileDb } from './backup'
import { onChange } from './changes'
import { deleteFile, listFiles, uploadFile } from './drive-api'
import { driveToken, SignInNeeded } from './drive-auth'
import { DATA_FILE, findData, hashImage, imageName, pack, packCopy, parseImageName, readCopy, type ImageRef } from './drive-copy'
import { listProfiles } from './profiles'
import { uid } from './utils'
import { getActiveWorkout } from './workout'

const KEY = 'audujlift.drive'
const HASHES_KEY = 'audujlift.drive.hashes'
const HOUR = 3600000
/** Attente après la dernière modification, puis délai minimal entre deux envois */
const QUIET = 20_000
const EVERY = 2 * 60_000
const RETRY = 10 * 60_000

export interface DriveState {
  on?: boolean
  noPhotos?: boolean
  /** Identifie ce téléphone : un autre ne doit pas écraser sa copie sans prévenir */
  device?: string
  /** Modifications pas encore envoyées */
  dirty?: boolean
  sentAt?: number
  error?: string
  signIn?: boolean
}

function load(): DriveState {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as DriveState | null) ?? {}
  } catch {
    return {}
  }
}

let state = load()
/** Étape de l'envoi en cours, affichée dans les réglages */
let step: string | undefined
let view = { ...state, step }
const listeners = new Set<() => void>()

function emit() {
  view = { ...state, step }
  listeners.forEach((l) => l())
}
function update(patch: Partial<DriveState>) {
  state = { ...state, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // stockage indisponible : l'état vaut pour cette session
  }
  emit()
}
function setStep(s: string | undefined) {
  step = s
  emit()
}

export const driveState = () => view
export function useDriveSync() {
  return useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, driveState)
}

// ---------- Suivi des modifications ----------

let changes = 0
let imageChanges = 0
let timer: ReturnType<typeof setTimeout> | undefined

function schedule(delay = QUIET) {
  clearTimeout(timer)
  if (!state.on || !state.dirty || state.signIn) return
  timer = setTimeout(() => void autoSend(), Math.max(delay, Math.min(EVERY, (state.sentAt ?? 0) + EVERY - Date.now())))
}

onChange((table) => {
  changes++
  if (table === 'images') {
    imageChanges++
    localStorage.removeItem(HASHES_KEY)
  }
  if (!state.on) return
  if (!state.dirty) update({ dirty: true })
  schedule()
})

// ---------- Envoi ----------

/** Empreinte de chaque photo. Gardées d'une fois sur l'autre : relire toutes les photos à chaque envoi serait long. */
async function imageRefs(): Promise<ImageRef[]> {
  let known: Record<string, string> = {}
  try {
    known = JSON.parse(localStorage.getItem(HASHES_KEY) ?? '{}') as Record<string, string>
  } catch {
    // relues
  }
  const before = imageChanges
  const refs: ImageRef[] = []
  for (const { id: profileId } of listProfiles())
    await withProfileDb(profileId, async (d) => {
      for (const id of await d.images.toCollection().primaryKeys()) {
        const key = `${profileId}/${id}`
        if (!known[key]) {
          const image = await d.images.get(id)
          if (!image) continue
          known[key] = await hashImage(image.data)
        }
        refs.push({ profileId, id, hash: known[key] })
      }
    })
  if (before === imageChanges)
    try {
      localStorage.setItem(HASHES_KEY, JSON.stringify(Object.fromEntries(refs.map((r) => [`${r.profileId}/${r.id}`, r.hash]))))
    } catch {
      // stockage plein : elles seront recalculées
    }
  return refs
}

class OtherDevice extends Error {
  constructor() {
    super("Un autre téléphone envoie maintenant ses données. Réactive l'envoi ici pour reprendre la main.")
  }
}

async function upload(takeOver: boolean) {
  const files = await listFiles()
  const data = findData(files)
  if (!takeOver && data?.appProperties?.device && data.appProperties.device !== state.device) throw new OtherDevice()

  // Les photos d'abord : les données ne doivent jamais annoncer une photo absente
  const refs = state.noPhotos ? [] : await imageRefs()
  const present = new Set(files.map((f) => f.name))
  const missing = refs.filter((r) => !present.has(imageName(r)))
  for (const [i, ref] of missing.entries()) {
    setStep(`Envoi des photos : ${i + 1} sur ${missing.length}`)
    const image = await withProfileDb(ref.profileId, (d) => d.images.get(ref.id))
    if (image) await uploadFile(imageName({ ...ref, hash: await hashImage(image.data) }), await pack(image.data))
  }

  setStep('Envoi des données…')
  const copy = await readCopy(!state.noPhotos)
  await uploadFile(DATA_FILE, await packCopy(copy), { id: data?.id, appProperties: { device: state.device! } })

  const wanted = new Set(refs.map(imageName))
  for (const f of files) if ((parseImageName(f.name) && !wanted.has(f.name)) || (f.name === DATA_FILE && f.id !== data?.id)) await deleteFile(f.id)
}

let running: Promise<boolean> | undefined

function send(takeOver = false): Promise<boolean> {
  running ??= (async () => {
    clearTimeout(timer)
    const before = changes
    try {
      setStep('Connexion à Google Drive…')
      await upload(takeOver)
      update({ sentAt: Date.now(), dirty: changes !== before, error: undefined, signIn: undefined })
      schedule()
      return true
    } catch (e) {
      const signIn = e instanceof SignInNeeded
      update({ dirty: true, error: (e as Error)?.message || 'Envoi impossible', signIn: signIn || undefined, ...(e instanceof OtherDevice && { on: false }) })
      schedule(RETRY)
      return false
    } finally {
      setStep(undefined)
    }
  })().finally(() => (running = undefined))
  return running
}

async function autoSend() {
  if (!state.on || !state.dirty || state.signIn) return
  // Pas pendant une séance : lire toutes les données pourrait ralentir la saisie. Elle partira une fois terminée.
  const active = await getActiveWorkout()
  if (active && Date.now() - active.startedAt < 4 * HOUR) return
  await send()
}

/** « Envoyer maintenant » : redemande l'autorisation à Google si elle a expiré. */
export async function sendNow(): Promise<boolean> {
  try {
    await driveToken(true)
  } catch (e) {
    update({ error: (e as Error).message })
    return false
  }
  return send()
}

/** Active l'envoi. `confirmTakeOver` : la copie d'un autre téléphone serait remplacée. */
export async function enableDrive(confirmTakeOver: () => Promise<boolean>): Promise<boolean> {
  await driveToken(true)
  const device = state.device ?? uid()
  const other = findData(await listFiles())?.appProperties?.device
  if (other && other !== device && !(await confirmTakeOver())) return false
  update({ on: true, device, dirty: true, error: undefined, signIn: undefined })
  return send(true)
}

/** Arrête l'envoi. `erase` : la copie est aussi effacée de Drive. */
export async function disableDrive(erase: boolean) {
  clearTimeout(timer)
  await running
  if (erase) {
    await driveToken(true)
    for (const f of await listFiles()) await deleteFile(f.id)
  }
  clearTimeout(timer)
  update({ on: undefined, dirty: undefined, error: undefined, signIn: undefined, ...(erase && { sentAt: undefined }) })
}

export function setDrivePhotos(on: boolean) {
  update({ noPhotos: on ? undefined : true, dirty: true })
  schedule(0)
}

/** Envoie ce qui attend : à l'ouverture, au retour du réseau, et en quittant l'appli. Renvoie de quoi arrêter. */
export function startDriveSync(): () => void {
  schedule()
  const now = () => void autoSend().catch(() => {})
  const onVisibility = () => (document.visibilityState === 'hidden' ? now() : schedule())
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('online', now)
  return () => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('online', now)
  }
}
