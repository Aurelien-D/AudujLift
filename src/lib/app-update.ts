// Mises à jour de l'appli Android : l'APK embarque son code, il ne se met donc pas à jour tout seul comme le site.
// L'appli regarde la dernière version publiée (GitHub Releases) et propose de télécharger le nouvel APK.

export const APP_VERSION = __APP_VERSION__
export const IS_NATIVE = __NATIVE__

const LATEST_URL = 'https://api.github.com/repos/Aurelien-D/AudujLift/releases/latest'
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

/** Extrait la mise à jour d'une réponse « dernière version » de GitHub ; null s'il n'y a pas d'APK plus récent. */
export function parseRelease(release: unknown, current = APP_VERSION): AppUpdate | null {
  const r = release as { tag_name?: string; body?: string; assets?: { name?: string; browser_download_url?: string }[] } | null
  const apk = r?.assets?.find((a) => a.name?.toLowerCase().endsWith('.apk') && a.browser_download_url)
  if (!r?.tag_name || !apk || !isNewer(r.tag_name, current)) return null
  return { version: r.tag_name.replace(/^v/i, ''), url: apk.browser_download_url!, notes: (r.body ?? '').trim() }
}

/** Cherche une version plus récente (appli Android seulement). `force` ignore le délai entre deux vérifications. */
export async function checkForUpdate(force = false): Promise<AppUpdate | null> {
  if (!IS_NATIVE) return null
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as { at: number; update: AppUpdate | null } | null
    if (!force && cached && Date.now() - cached.at < CHECK_EVERY_MS) return cached.update && isNewer(cached.update.version, APP_VERSION) ? cached.update : null
    const res = await fetch(LATEST_URL, { headers: { Accept: 'application/vnd.github+json' } })
    if (!res.ok) return null
    const update = parseRelease(await res.json())
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), update }))
    return update
  } catch {
    // hors ligne ou service indisponible : on réessaiera au prochain lancement
    return null
  }
}
