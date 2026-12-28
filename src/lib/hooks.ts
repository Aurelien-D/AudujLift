import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DEFAULT_SETTINGS, db, getSettings } from './db'
import { ageFromBirthYear, type BodyProfile } from './stats'
import type { Exercise, Settings } from './types'
import { toast } from './dialog'
import { addDays, fromISODate, toISODate } from './utils'

export function useSettings(): Settings {
  return useLiveQuery(() => getSettings(), [], DEFAULT_SETTINGS)
}

export function useExercises(): Exercise[] | undefined {
  return useLiveQuery(() => db.exercises.orderBy('name').toArray(), [])
}

export function useExerciseMap(): Map<string, Exercise> {
  const list = useExercises()
  return useMemo(() => new Map((list ?? []).map((e) => [e.id, e])), [list])
}

export function useDoneWorkouts() {
  return useLiveQuery(() => db.workouts.where('status').equals('done').reverse().sortBy('startedAt'), [])
}

export function useActiveWorkout() {
  return useLiveQuery(() => db.workouts.where('status').equals('active').first(), [])
}

export function useLatestBodyweight(): number | undefined {
  return useLiveQuery(async () => (await db.bodyweights.orderBy('date').last())?.weight, [])
}

/** Gabarit utilisé pour les rangs (sexe, dernière pesée, taille, âge) ; null sans pesée, undefined pendant le chargement. */
export function useRankBody(): BodyProfile | null | undefined {
  const settings = useSettings()
  const bw = useLiveQuery(async () => (await db.bodyweights.orderBy('date').last())?.weight ?? null, [])
  return useMemo(
    () => (bw === undefined ? undefined : bw ? { sex: settings.sex, bodyweight: bw, heightCm: settings.heightCm, age: ageFromBirthYear(settings.birthYear) } : null),
    [bw, settings.sex, settings.heightCm, settings.birthYear],
  )
}

/** Jour d'entraînement ? Choix manuel s'il existe, sinon vrai si une séance a eu lieu ce jour-là. */
export function useDayType(date: string): { training: boolean; manual: boolean } {
  const start = fromISODate(date).getTime()
  const end = fromISODate(addDays(date, 1)).getTime() // et non + 24 h : un jour de changement d'heure en compte 23 ou 25
  const count = useLiveQuery(() => db.workouts.where('startedAt').between(start, end).count(), [start, end], 0)
  const day = useLiveQuery(() => db.days.get(date), [date])
  if (day?.dayType) return { training: day.dayType === 'training', manual: true }
  return { training: count > 0, manual: false }
}

/** Ferme une fenêtre avec la touche Échap, ou le « Retour » d'Android (voir lib/back.ts). */
export function useEscape(active: boolean, onClose: () => void) {
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])
}

/** Re-render chaque seconde (chronos). */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}

/** Date du jour, remise à jour à minuit et au retour dans l'appli (elle peut rester ouverte plusieurs jours). */
export function useToday(): string {
  const [today, setToday] = useState(() => toISODate())
  useEffect(() => {
    const refresh = () => setToday(toISODate())
    const t = setInterval(refresh, 30_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return today
}

/** Enregistrement qui quitte l'écran : un second appui est ignoré. Le bouton n'est rendu qu'en cas d'échec. */
export function useSubmit(): [busy: boolean, submit: (save: () => Promise<unknown>) => Promise<void>] {
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const submit = useCallback(async (save: () => Promise<unknown>) => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    try {
      await save()
    } catch (e) {
      lock.current = false
      setBusy(false)
      toast(`Enregistrement impossible : ${(e as Error).message}`)
    }
  }, [])
  return [busy, submit]
}
