// Plusieurs profils sur le même appareil : chaque profil a sa propre base IndexedDB,
// les données des uns ne peuvent donc jamais écraser celles des autres.
import { noteChange } from './changes'
import { setSecret } from './secrets'
import Dexie from 'dexie'
import { uid } from './utils'
import { VIEWER, VIEWER_ACTIVE_KEY, VIEWER_PROFILES_KEY, viewerDbName } from './viewer'

export interface Profile {
  id: string
  name: string
  color: string
}

const LIST_KEY = VIEWER ? VIEWER_PROFILES_KEY : 'audujlift.profiles'
const ACTIVE_KEY = VIEWER ? VIEWER_ACTIVE_KEY : 'audujlift.activeProfile'
/** Le premier profil réutilise la base d'origine, pour conserver les données existantes. */
export const DEFAULT_PROFILE_ID = 'default'

/** Couleurs système d'iOS (lisibles avec des initiales blanches, en clair comme en sombre) */
export const PROFILE_COLORS = ['#007AFF', '#FF2D55', '#34C759', '#FF9500', '#AF52DE', '#5AC8FA']

/** Couleurs des anciennes chartes → palette actuelle (profils déjà créés) */
const LEGACY_COLORS: Record<string, string> = {
  '#a3e635': '#007AFF',
  '#f472b6': '#FF2D55',
  '#38bdf8': '#5AC8FA',
  '#fbbf24': '#FF9500',
  '#a78bfa': '#AF52DE',
  '#fb7185': '#FF2D55',
  '#D6B56E': '#007AFF',
  '#D98FA8': '#FF2D55',
  '#6FAFC9': '#5AC8FA',
  '#E0A458': '#FF9500',
  '#A58AD0': '#AF52DE',
  '#E06B62': '#FF3B30',
}

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key)
    return v ? (JSON.parse(v) as T) : fallback
  } catch {
    return fallback
  }
}

export function listProfiles(): Profile[] {
  const list = read<Profile[]>(LIST_KEY, [])
  return list.length ? list.map((p) => ({ ...p, color: LEGACY_COLORS[p.color] ?? p.color })) : [{ id: DEFAULT_PROFILE_ID, name: 'Moi', color: PROFILE_COLORS[0] }]
}

function saveProfiles(list: Profile[]) {
  localStorage.setItem(LIST_KEY, JSON.stringify(list))
  noteChange()
}

// Lu une seule fois : la page garde la même base ouverte jusqu'à son rechargement. Relu à chaque appel, il désignerait
// un autre profil dès qu'un second onglet en change, et un import écraserait alors les données de la mauvaise personne.
const openedId = (() => {
  const id = read<string>(ACTIVE_KEY, DEFAULT_PROFILE_ID)
  return listProfiles().some((p) => p.id === id) ? id : listProfiles()[0].id
})()

export function activeProfileId(): string {
  return openedId
}

export function activeProfile(): Profile {
  return listProfiles().find((p) => p.id === openedId) ?? listProfiles()[0]
}

export function dbNameFor(profileId: string): string {
  if (VIEWER) return viewerDbName(profileId)
  return profileId === DEFAULT_PROFILE_ID ? 'audujlift' : `audujlift-${profileId}`
}

/** Change de profil : la page est rechargée pour ouvrir la base du profil choisi. */
export function switchProfile(id: string) {
  localStorage.setItem(ACTIVE_KEY, JSON.stringify(id))
  localStorage.removeItem('audujlift.restTimer')
  location.hash = '#/'
  location.reload()
}

export function createProfile(name: string): Profile {
  const list = listProfiles()
  const profile: Profile = { id: uid().slice(0, 12), name: name.trim(), color: PROFILE_COLORS[list.length % PROFILE_COLORS.length] }
  saveProfiles([...list, profile])
  return profile
}

/** Ajoute un profil restauré d'une sauvegarde, ou met à jour celui qui a le même identifiant. */
export function putProfile(profile: Profile) {
  const p: Profile = { id: profile.id, name: profile.name, color: profile.color }
  const list = listProfiles()
  saveProfiles(list.some((x) => x.id === p.id) ? list.map((x) => (x.id === p.id ? p : x)) : [...list, p])
}

export function renameProfile(id: string, name: string) {
  if (!name.trim()) return
  saveProfiles(listProfiles().map((p) => (p.id === id ? { ...p, name: name.trim() } : p)))
}

/** Supprime un profil et toutes ses données (impossible pour le profil actif ou le dernier profil). */
export async function deleteProfile(id: string) {
  const list = listProfiles()
  if (id === activeProfileId() || list.length <= 1) throw new Error('Impossible de supprimer ce profil')
  const name = dbNameFor(id)
  await Dexie.delete(name)
  // Accès Strava et repères de mise à jour : hors de la base, mais propres au profil
  setSecret(`audujlift.strava.${name}`, null)
  for (const key of ['exerciseLibrary', 'photosMoved']) localStorage.removeItem(`audujlift.${key}.${name}`)
  saveProfiles(list.filter((p) => p.id !== id))
}
