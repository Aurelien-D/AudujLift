// Sauvegarde automatique (appli Android) : une fois par semaine, tous les profils sont écrits dans Documents/AudujLift.
// Ce dossier public survit à la désinstallation de l'appli. Un site web n'a pas le droit d'écrire seul un fichier :
// là, seul le rappel de sauvegarde manuelle existe.
import { useSyncExternalStore } from 'react'
import { exportBackup, hasUserData } from './backup'
import { canWriteDocuments, deleteDocument, writeDocument } from './native-file'
import { toISODate } from './utils'
import { getActiveWorkout } from './workout'

const DAY = 86400000
const HOUR = 3600000
const KEY = 'audujlift.autoBackup'
export const AUTO_BACKUP_DAYS = 7
export const AUTO_BACKUP_KEEP = 3
export const AUTO_BACKUP_FOLDER = 'AudujLift'

export interface AutoBackupState {
  off?: boolean
  /** Dernière sauvegarde réussie */
  at?: number
  /** Dernier essai manqué, et sa raison */
  failedAt?: number
  error?: string
  /** Fichiers écrits, du plus ancien au plus récent : seuls ceux-là sont effacés par la rotation */
  files?: string[]
}

function load(): AutoBackupState {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as AutoBackupState | null) ?? {}
  } catch {
    return {}
  }
}

let state = load()
const listeners = new Set<() => void>()

function update(patch: Partial<AutoBackupState>) {
  state = { ...state, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // stockage indisponible : l'état vaut pour cette session
  }
  listeners.forEach((l) => l())
}

export const autoBackupState = () => state

export function useAutoBackup(): AutoBackupState {
  return useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, autoBackupState)
}

/** Une sauvegarde est-elle à faire ? Après un échec, on réessaie le lendemain. */
export function autoBackupDue(s: AutoBackupState, now = Date.now()): boolean {
  if (s.off) return false
  if (s.failedAt && now >= s.failedAt && now - s.failedAt < DAY) return false
  return !s.at || s.at > now || now - s.at >= AUTO_BACKUP_DAYS * DAY
}

/** Les sauvegardes automatiques fonctionnent-elles en ce moment ? (le rappel manuel peut alors s'espacer) */
export function autoBackupHealthy(s: AutoBackupState, now = Date.now()): boolean {
  return !s.off && !!s.at && now - s.at < 2 * AUTO_BACKUP_DAYS * DAY
}

let running: Promise<boolean> | undefined

/** Écrit une sauvegarde maintenant. `ask` : lancée par l'utilisateur, l'autorisation d'écrire peut être demandée. */
export function runAutoBackup(ask = false): Promise<boolean> {
  running ??= write(ask).finally(() => (running = undefined))
  return running
}

async function write(ask: boolean): Promise<boolean> {
  try {
    if (!(await hasUserData())) return false
    if (!(await canWriteDocuments(ask))) throw new Error("L'accès au stockage n'est pas autorisé")
    const now = new Date()
    const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map((n) => String(n).padStart(2, '0')).join('')
    const path = `${AUTO_BACKUP_FOLDER}/audujlift-auto-${toISODate(now)}-${time}.json`
    await writeDocument(await exportBackup(), path)
    // Les anciennes ne sont effacées qu'une fois la nouvelle entièrement écrite
    // Une seule par jour : plusieurs appuis sur « Maintenant » ne chassent pas celles des semaines précédentes
    const today = path.slice(0, path.length - '-hhmmss.json'.length)
    const sameDay = (f: string) => f.startsWith(today)
    const files = [...(state.files ?? []).filter((f) => !sameDay(f)), path]
    const old = [...(state.files ?? []).filter(sameDay), ...files.splice(0, Math.max(0, files.length - AUTO_BACKUP_KEEP))]
    update({ at: now.getTime(), files, error: undefined, failedAt: undefined })
    for (const f of old) if (f !== path) await deleteDocument(f)
    return true
  } catch (e) {
    update({ failedAt: Date.now(), error: (e as Error)?.message || 'Erreur inconnue' })
    return false
  }
}

export function setAutoBackup(on: boolean) {
  update({ off: on ? undefined : true, error: undefined, failedAt: undefined })
  if (on && autoBackupDue(state)) void runAutoBackup(true)
}

async function check() {
  if (!autoBackupDue(state)) return
  // Pas pendant une séance : lire toutes les données pourrait ralentir la saisie
  const active = await getActiveWorkout()
  if (active && Date.now() - active.startedAt < 4 * HOUR) return
  await runAutoBackup()
}

/** Vérifie à l'ouverture de l'appli puis à chaque retour au premier plan. Renvoie de quoi arrêter. */
export function startAutoBackup(): () => void {
  const run = () => void check().catch(() => {})
  const timer = setTimeout(run, 5000)
  const onVisible = () => document.visibilityState === 'visible' && run()
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
