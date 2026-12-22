// Photos d'exercices hors connexion : celles des routines et des fiches ouvertes sont gardées sur l'appareil
// (Cache API, disponible aussi dans l'appli Android, qui n'a pas de service worker). Les autres viennent d'internet.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { db } from './db'
import { exerciseImages } from './exercises-data'

const CACHE = 'audujlift-photos'
/** ~70 Ko par photo : au-delà, les plus anciennes sont effacées */
const MAX_PHOTOS = 600

/** Adresses gardées sur l'appareil (undefined : pas encore lues) */
let kept: Set<string> | undefined
const objectUrls = new Map<string, Promise<string | undefined>>()
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

const available = () => typeof caches !== 'undefined'
const remote = (url: string) => url.startsWith('https:')

async function loadKept(): Promise<Set<string>> {
  if (kept) return kept
  const keys = await (await caches.open(CACHE)).keys()
  kept ??= new Set(keys.map((r) => r.url))
  listeners.forEach((l) => l())
  return kept
}
if (available()) void loadKept().catch(() => (kept = new Set()))

function localUrl(url: string): Promise<string | undefined> {
  let p = objectUrls.get(url)
  if (!p) {
    p = caches
      .open(CACHE)
      .then((c) => c.match(url))
      .then(async (r) => (r ? URL.createObjectURL(await r.blob()) : undefined))
      .catch(() => undefined)
    objectUrls.set(url, p)
  }
  return p
}

/** Adresse à afficher : la photo gardée sur l'appareil si elle existe, sinon l'adresse d'origine. */
export function usePhoto(url: string | undefined): string | undefined {
  const isKept = useSyncExternalStore(subscribe, () => !!url && !!kept?.has(url))
  const [local, setLocal] = useState<{ url: string; src: string | undefined }>()
  useEffect(() => {
    if (!url || !isKept) return
    let cancelled = false
    void localUrl(url).then((src) => !cancelled && setLocal({ url, src }))
    return () => {
      cancelled = true
    }
  }, [url, isKept])
  if (!url || !isKept) return url
  // Le temps de la lire (quelques ms), rien : inutile de la redemander à internet
  return local?.url === url ? (local.src ?? url) : undefined
}

/** Garde ces photos sur l'appareil. S'arrête au premier échec (hors connexion) : le reste viendra une autre fois. */
export async function keepPhotos(urls: string[]): Promise<void> {
  if (!available()) return
  try {
    const have = await loadKept()
    const cache = await caches.open(CACHE)
    for (const url of new Set(urls)) {
      if (!remote(url) || have.has(url)) continue
      const res = await fetch(url)
      if (res.status === 404) continue
      if (!res.ok) return
      await cache.put(url, res)
      have.add(url)
      objectUrls.delete(url)
      listeners.forEach((l) => l())
    }
    const keys = await cache.keys()
    for (const old of keys.slice(0, Math.max(0, keys.length - MAX_PHOTOS))) {
      await cache.delete(old)
      have.delete(old.url)
    }
  } catch {
    /* hors connexion ou stockage plein : les photos restent chargées depuis internet */
  }
}

/** Économiseur de données ou réseau mobile : on attend le Wi-Fi pour télécharger d'avance. */
const saveData = () => {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; type?: string } }).connection
  return !!c?.saveData || c?.type === 'cellular'
}

/** Télécharge d'avance les photos des exercices de toutes les routines, pour la salle sans réseau. */
export async function keepRoutinePhotos(): Promise<void> {
  if (!available() || saveData()) return
  const routines = await db.routines.toArray()
  const exercises = await db.exercises.bulkGet([...new Set(routines.flatMap((r) => r.exercises.map((e) => e.exerciseId)))])
  await keepPhotos(exercises.flatMap((e) => (e ? exerciseImages(e) : [])))
}
