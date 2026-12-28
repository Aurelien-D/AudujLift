// Health Connect (appli Android) : pas, sommeil et pesées des autres applis du téléphone (montre, balance), en lecture seule.
import { registerPlugin } from '@capacitor/core'
import { useSyncExternalStore } from 'react'
import { db } from './db'
import type { HealthDay } from './types'
import { uid } from './utils'

export type HealthKind = 'steps' | 'sleep' | 'weight'

export interface HealthStatus {
  /** « install » : Health Connect est à installer ou à mettre à jour ; « none » : téléphone non compatible */
  availability: 'ok' | 'install' | 'none'
  granted: HealthKind[]
}

/** Valeurs par jour (AAAA-MM-JJ) : nombre de pas, minutes de sommeil, première pesée en kg. */
export interface HealthReading {
  granted: HealthKind[]
  steps: Record<string, number>
  sleep: Record<string, number>
  weight: Record<string, number>
}

interface HealthPlugin {
  status(): Promise<HealthStatus>
  connect(): Promise<HealthStatus>
  open(): Promise<void>
  read(o: { days: number }): Promise<HealthReading>
}

export const nativeHealth = registerPlugin<HealthPlugin>('Health')

/** Health Connect ne donne pas plus de 30 jours en arrière. On relit tout à chaque fois : une montre envoie parfois ses données en retard. */
const DAYS = 30
const EVERY = 15 * 60000
const KEY = 'audujlift.health'

export interface HealthState {
  /** Base du profil relié : les données de santé du téléphone sont celles d'une seule personne */
  profile?: string
  /** Dernière lecture réussie, et ce qui était autorisé */
  at?: number
  granted?: HealthKind[]
  error?: string
}

function load(): HealthState {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as HealthState | null) ?? {}
  } catch {
    return {}
  }
}

let state = load()
const listeners = new Set<() => void>()

function update(next: HealthState) {
  state = next
  localStorage.setItem(KEY, JSON.stringify(state))
  listeners.forEach((l) => l())
}

export const healthState = () => state
export const isHealthLinked = (s = state) => s.profile === db.name

export function useHealth(): HealthState {
  return useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, healthState)
}

/** Range une lecture dans la base du profil. Une valeur absente n'efface jamais ce qui est déjà enregistré. */
export async function saveReading(r: HealthReading) {
  await db.transaction('rw', db.health, db.bodyweights, async () => {
    const days = new Map((await db.health.toArray()).map((d) => [d.date, d]))
    const changed = new Map<string, HealthDay>()
    const set = (date: string, patch: Partial<HealthDay>) => {
      const next = { ...(changed.get(date) ?? days.get(date) ?? { date }), ...patch }
      changed.set(date, next)
    }
    for (const [date, steps] of Object.entries(r.steps)) if (steps > 0 && days.get(date)?.steps !== steps) set(date, { steps })
    for (const [date, sleepMin] of Object.entries(r.sleep)) if (sleepMin > 0 && days.get(date)?.sleepMin !== sleepMin) set(date, { sleepMin })
    if (changed.size) await db.health.bulkPut([...changed.values()])

    for (const [date, kg] of Object.entries(r.weight)) {
      const weight = Math.round(kg * 10) / 10
      if (weight < 20 || weight > 400 || days.get(date)?.weightIgnored) continue
      const existing = await db.bodyweights.where('date').equals(date).first()
      // Une pesée saisie à la main garde toujours la priorité
      if (existing && (existing.source !== 'health' || existing.weight === weight)) continue
      await db.bodyweights.put({ id: existing?.id ?? uid(), date, weight, source: 'health' })
    }
  })
}

/** Enregistre une pesée saisie à la main : une seule par jour, même en appuyant deux fois. Elle remplace celle de la balance. */
export async function saveWeight(date: string, weight: number) {
  await db.transaction('rw', db.bodyweights, async () => {
    const existing = await db.bodyweights.where('date').equals(date).first()
    await db.bodyweights.put({ id: existing?.id ?? uid(), date, weight })
  })
}

/** Supprime une pesée. Ce jour-là, celle de la balance ne doit pas revenir à la lecture suivante. */
export async function deleteWeight(id: string) {
  await db.transaction('rw', db.health, db.bodyweights, async () => {
    const entry = await db.bodyweights.get(id)
    if (!entry) return
    await db.bodyweights.delete(id)
    if (entry.source === 'health' || isHealthLinked()) await db.health.put({ ...(await db.health.get(entry.date)), date: entry.date, weightIgnored: true })
  })
}

let running: Promise<void> | undefined

/** Lit Health Connect si ce profil y est relié, au plus tous les quarts d'heure (`force` : tout de suite). */
export function syncHealth(force = false): Promise<void> {
  if (!isHealthLinked()) return Promise.resolve()
  const age = Date.now() - (state.at ?? 0)
  if (!force && age >= 0 && age < EVERY && !state.error) return Promise.resolve()
  running ??= read().finally(() => (running = undefined))
  return running
}

async function read() {
  try {
    const reading = await nativeHealth.read({ days: DAYS })
    await saveReading(reading)
    // Déconnecté pendant la lecture : on ne rétablit pas la liaison
    if (isHealthLinked()) update({ profile: db.name, at: Date.now(), granted: reading.granted })
  } catch (e) {
    if (isHealthLinked()) update({ ...state, error: (e as Error)?.message || 'Health Connect ne répond pas' })
  }
}

/** Demande l'accès à Android, puis relie Health Connect à ce profil si au moins une donnée est autorisée. */
export async function connectHealth(): Promise<HealthStatus> {
  const status = await nativeHealth.connect()
  if (status.granted.length) {
    update({ profile: db.name, granted: status.granted })
    await syncHealth(true)
  }
  return status
}

/** Ne lit plus rien. Ce qui est déjà enregistré est conservé. */
export const disconnectHealth = () => update({})

/** Lecture à l'ouverture de l'appli puis à chaque retour au premier plan. Renvoie de quoi arrêter. */
export function startHealthSync(): () => void {
  const run = () => void syncHealth()
  const timer = setTimeout(run, 1500)
  const onVisible = () => document.visibilityState === 'visible' && run()
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', onVisible)
  }
}

/** « 7 h 05 » */
export function formatSleep(minutes: number): string {
  const min = Math.round(minutes)
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`
}

/** Moyenne des jours renseignés ; undefined s'il n'y en a aucun. */
export function average(days: HealthDay[], key: 'steps' | 'sleepMin'): number | undefined {
  const xs = days.map((d) => d[key]).filter((x): x is number => x != null)
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined
}
