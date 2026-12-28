// Signale toute modification des données, pour la copie envoyée dans Google Drive (drive-sync.ts).
// Sans dépendance : utilisé par les bases (db.ts) et par la liste des profils (profiles.ts).
type Listener = (table?: string) => void
const listeners = new Set<Listener>()

/** `table` : celle qui a changé ; absente quand c'est la liste des profils. */
export const noteChange: Listener = (table) => listeners.forEach((l) => l(table))

export function onChange(l: Listener): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}
