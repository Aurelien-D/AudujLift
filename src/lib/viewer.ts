// Mode consultation (site seulement) : l'appli affiche la copie envoyée par le téléphone dans Google Drive.
// Cette copie a ses propres bases et sa propre liste de profils : les données déjà présentes dans ce navigateur ne sont pas touchées.
const KEY = 'audujlift.viewer'

export interface ViewerState {
  /** Date de la copie dans Drive : inutile de la relire si elle n'a pas changé */
  modified: string
  /** Envoi par le téléphone */
  sentAt: number
}

export function viewerState(): ViewerState | undefined {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as ViewerState | null) ?? undefined
  } catch {
    return undefined
  }
}

export function setViewerState(state: ViewerState | undefined) {
  if (state) localStorage.setItem(KEY, JSON.stringify(state))
  else localStorage.removeItem(KEY)
}

/** Lu une seule fois : entrer dans ce mode ou en sortir recharge la page. */
export const VIEWER = !__NATIVE__ && !!viewerState()

export const VIEWER_PROFILES_KEY = 'audujlift.viewer.profiles'
export const VIEWER_ACTIVE_KEY = 'audujlift.viewer.activeProfile'
export const viewerDbName = (profileId: string) => `audujlift.copie.${profileId}`

export const READ_ONLY = 'Lecture seule : fais cette modification sur ton téléphone'
