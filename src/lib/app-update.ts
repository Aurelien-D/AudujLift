// Mises à jour de l'appli Android : l'APK embarque son code, il ne se met donc pas à jour tout seul comme le site.
// Le site publie le dernier APK et son numéro de version (public/android) ; l'appli les consulte et propose
// de télécharger le nouvel APK.

export const APP_VERSION = __APP_VERSION__
export const IS_NATIVE = __NATIVE__

const SITE = 'https://aurelien-d.github.io/AudujLift/android/'
const CACHE_KEY = 'audujlift.updateCheck'
const CHECK_EVERY_MS = 6 * 3600 * 1000

export interface AppUpdate {
  version: string
  /** Lien de téléchargement direct de l'APK */
  url: string
  /** Notes de version (texte libre), éventuellement vides */
  notes: string
}

/** « 1.10.0 » est plus récent que « 1.9.3 » ; tolère un « v » initial et des numéros manquants. */
export function isNewer(candidate: string, current: string): boolean {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('.')
      .map((n) => parseInt(n, 10) || 0)
  const a = parse(candidate)
  const b = parse(current)
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0)
  }
  return false
}

/** Lit le fichier version.json du site ; null s'il n'annonce pas de version plus récente. */
export function parseLatest(latest: unknown, current = APP_VERSION): AppUpdate | null {
  const l = latest as { version?: unknown; notes?: unknown } | null
  if (typeof l?.version !== 'string' || !isNewer(l.version, current)) return null
  const version = l.version.trim().replace(/^v/i, '')
  // Le numéro dans l'adresse évite qu'un ancien fichier gardé en cache soit resservi
  return { version, url: `${SITE}AudujLift.apk?v=${encodeURIComponent(version)}`, notes: typeof l.notes === 'string' ? l.notes.trim() : '' }
}

/** Cherche une version plus récente (appli Android seulement). `force` ignore le délai entre deux vérifications. */
export async function checkForUpdate(force = false): Promise<AppUpdate | null> {
  if (!IS_NATIVE) return null
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as { at: number; update: AppUpdate | null } | null
    if (!force && cached && Date.now() - cached.at < CHECK_EVERY_MS) return cached.update && isNewer(cached.update.version, APP_VERSION) ? cached.update : null
    const res = await fetch(`${SITE}version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return null
    const update = parseLatest(await res.json())
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), update }))
    return update
  } catch {
    // hors ligne ou service indisponible : on réessaiera au prochain lancement
    return null
  }
}
