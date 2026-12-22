import { db, getSettings } from './db'
import { matchPrevious, nextReps, progressedWeight, supportsRepRange, withRange } from './progression'
import { exerciseHistory } from './stats'
import type { Exercise, RepRange, Routine, RoutineExercise, SetData, Settings, Workout, WorkoutExercise } from './types'
import { uid } from './utils'

export const SET_TYPE_LABELS: Record<SetData['type'], { short: string; label: string; color: string }> = {
  warmup: { short: 'É', label: 'Échauffement', color: 'text-warn' },
  normal: { short: '', label: 'Normale', color: 'text-fg-soft' },
  drop: { short: 'D', label: 'Dégressive (drop set)', color: 'text-record-soft' },
  failure: { short: 'F', label: "Jusqu'à l'échec", color: 'text-danger' },
}

export async function getActiveWorkout() {
  return db.workouts.where('status').equals('active').first()
}

async function latestBodyweight() {
  const last = await db.bodyweights.orderBy('date').last()
  return last?.weight
}

/** Séances terminées et réglages : lus une seule fois par démarrage de séance, pas à chaque exercice. */
async function loadContext(): Promise<PrefillContext> {
  const [done, settings] = await Promise.all([db.workouts.where('status').equals('done').toArray(), getSettings()])
  return { done, settings }
}

interface PrefillContext {
  done: Workout[]
  settings: Settings
}

/**
 * Séries préremplies avec les valeurs de la dernière séance pour cet exercice,
 * avec un palier de charge en plus si toutes les reps visées avaient été réussies.
 * Avec une fourchette (8 à 12), les reps montent d'abord ; la charge suit quand toutes les séries ont atteint le haut,
 * et les reps repartent du bas.
 */
async function prefillFromHistory(
  { done, settings }: PrefillContext,
  exerciseId: string,
  template: SetData[],
  repRange?: RepRange,
): Promise<Pick<WorkoutExercise, 'sets' | 'progression' | 'deload' | 'repRange'>> {
  const ex = await db.exercises.get(exerciseId)
  const history = ex ? exerciseHistory(ex, done) : []
  // Après une semaine allégée, on repart de la dernière vraie séance
  const last = history.find((s) => !s.deload) ?? history[0]
  const plan = settings.deloads?.[exerciseId]
  const deload = plan && plan.until > Date.now() ? plan.weight : undefined
  const range = ex && supportsRepRange(ex.kind) ? repRange : undefined
  const auto = !deload && settings.autoProgression
  const goal = range ? withRange(template, { min: range.max, max: range.max }) : template
  const progression = auto && ex?.kind === 'weight_reps' ? progressedWeight(goal, last?.sets, ex) : undefined
  const sets = template.map((s, i) => {
    // Une série de plus que la dernière fois reprend la dernière série de travail
    const prev = matchPrevious(template, i, last?.sets) ?? (s.type === 'normal' || s.type === 'failure' ? last?.sets.filter((p) => p.type !== 'drop').at(-1) : undefined)
    let weight = s.weight ?? prev?.weight
    if (progression && s.type === 'normal' && weight === progression.from) weight = progression.to
    if (deload != null && s.type !== 'warmup' && weight != null && weight > deload) weight = deload
    let reps = s.reps ?? prev?.reps
    if (range && s.type === 'normal') reps = progression || deload != null ? range.min : nextReps(range, prev?.reps, auto ? 1 : 0)
    return {
      type: s.type,
      weight,
      reps,
      duration: s.duration ?? prev?.duration,
      distance: s.distance ?? prev?.distance,
      done: false,
    }
  })
  return { sets, progression, deload, repRange: range }
}

export async function startWorkout(routine?: Routine): Promise<string> {
  const existing = await getActiveWorkout()
  if (existing) return existing.id
  const exercises: WorkoutExercise[] = []
  const context = await loadContext()
  for (const re of routine?.exercises ?? []) {
    const prefill = await prefillFromHistory(context, re.exerciseId, re.sets.length ? re.sets : [{ type: 'normal' }], re.repRange)
    exercises.push({ uid: uid(), exerciseId: re.exerciseId, restSec: re.restSec, notes: re.notes, supersetId: re.supersetId, ...prefill })
  }
  const now = new Date()
  const hour = now.getHours()
  const fallbackName = hour < 11 ? 'Séance du matin' : hour < 17 ? "Séance de l'après-midi" : 'Séance du soir'
  const w: Workout = {
    id: uid(),
    name: routine?.name ?? fallbackName,
    routineId: routine?.id,
    status: 'active',
    startedAt: Date.now(),
    exercises,
    bodyweight: await latestBodyweight(),
  }
  // Vérifié à nouveau au moment d'enregistrer : un double appui créerait deux séances en cours
  const id = await db.transaction('rw', db.workouts, async () => {
    const other = await getActiveWorkout()
    return other ? other.id : db.workouts.add(w)
  })
  if (routine) await db.routines.update(routine.id, { lastUsedAt: Date.now() })
  return id
}

export async function newWorkoutExercise(exercise: Exercise, count = 3): Promise<WorkoutExercise> {
  const context = await loadContext()
  const { sets, deload } = await prefillFromHistory(
    context,
    exercise.id,
    Array.from({ length: count }, () => ({ type: 'normal' as const })),
  )
  return { uid: uid(), exerciseId: exercise.id, restSec: context.settings.defaultRestSec, sets, deload }
}

export function newRoutineExercise(exercise: Exercise, restSec: number): RoutineExercise {
  const base: SetData = exercise.kind === 'duration' ? { type: 'normal', duration: 60 } : exercise.kind === 'cardio' ? { type: 'normal' } : { type: 'normal', reps: 10 }
  return {
    uid: uid(),
    exerciseId: exercise.id,
    restSec: exercise.kind === 'cardio' ? 0 : restSec,
    sets: exercise.kind === 'cardio' ? [base] : [{ ...base }, { ...base }, { ...base }],
  }
}

/**
 * Convertit une séance terminée en routine (séries réalisées comme cibles).
 * Les charges de travail ne sont pas reprises : une charge fixée dans la routine bloque la progression automatique,
 * et la prochaine séance les retrouve de toute façon dans l'historique. Celles de l'échauffement sont gardées,
 * car l'historique ne les contient pas.
 */
export function workoutToRoutineExercises(w: Workout): RoutineExercise[] {
  return w.exercises.map((e) => ({
    uid: uid(),
    exerciseId: e.exerciseId,
    restSec: e.restSec,
    notes: e.notes,
    supersetId: e.supersetId,
    repRange: e.repRange,
    sets: (e.sets.some((s) => s.done) ? e.sets.filter((s) => s.done) : e.sets).map(({ type, weight, reps, duration, distance }) => ({
      type,
      weight: type === 'warmup' ? weight : undefined,
      reps: e.repRange && type === 'normal' ? e.repRange.min : reps,
      duration,
      distance,
    })),
  }))
}

/** Au-delà de ce délai sans série validée, la séance a sans doute été oubliée. */
const FORGOTTEN_AFTER_MS = 30 * 60_000

/** Heure de la dernière série validée si elle est ancienne (« Terminer » oublié), sinon undefined. */
export function forgottenEnd(w: Workout, now = Date.now()): number | undefined {
  const last = Math.max(0, ...w.exercises.flatMap((e) => e.sets.map((s) => (s.done ? (s.completedAt ?? 0) : 0))))
  return last > w.startedAt && now - last > FORGOTTEN_AFTER_MS ? last : undefined
}

/** Supprime les séries non validées et les exercices vides, puis clôt la séance. */
export async function finishWorkout(w: Workout, endedAt = Date.now()): Promise<Workout> {
  const exercises = w.exercises.map((e) => ({ ...e, sets: e.sets.filter((s) => s.done) })).filter((e) => e.sets.length)
  const done: Workout = { ...w, exercises: normalizeSupersets(exercises), status: 'done', endedAt }
  await db.workouts.put(done)
  return done
}

/** Après un changement d'ordre, un superset ne réunit que des exercices voisins : un exercice resté seul perd
 *  son lien, et deux groupes séparés qui partageaient le même identifiant en reçoivent chacun un. */
export function normalizeSupersets<T extends { supersetId?: string }>(list: T[], newId: () => string = uid): T[] {
  const seen = new Set<string>()
  const out = [...list]
  for (let i = 0; i < out.length;) {
    const sid = out[i].supersetId
    let j = i + 1
    while (sid && j < out.length && out[j].supersetId === sid) j++
    if (sid) {
      const id = j - i < 2 ? undefined : seen.has(sid) ? newId() : sid
      seen.add(sid)
      for (let k = i; k < j; k++) if (out[k].supersetId !== id) out[k] = { ...out[k], supersetId: id }
    }
    i = j
  }
  return out
}
