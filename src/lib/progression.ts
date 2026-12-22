import type { Exercise, ExerciseKind, RepRange, RoutineExercise, SetData } from './types'

/** Paliers de charge proposés sur la fiche d'un exercice (kg) */
export const LOAD_STEPS = [0.5, 1, 1.25, 2, 2.5, 5, 10]

/**
 * Palier de charge d'un exercice : celui choisi sur sa fiche, sinon 2,5 kg — ou 1 kg pour une charge légère sans barre
 * (+2,5 kg sur des élévations latérales à 10 kg, c'est +25 %).
 */
export function loadStep(e: Pick<Exercise, 'equipment' | 'kind' | 'loadStep'> | undefined, kg: number): number {
  if (e?.loadStep) return e.loadStep
  return e?.kind === 'weight_reps' && !usesBar(e) && kg < 20 ? 1 : 2.5
}

/** Arrondi à la charge réalisable la plus proche (multiples de 2,5 kg par défaut). */
export function roundLoad(kg: number, step = 2.5): number {
  return Math.round(kg / step) * step
}

/**
 * Surcharge progressive : si toutes les séries de travail de la dernière séance ont atteint l'objectif
 * de répétitions à la même charge, on propose la charge + un palier (voir `loadStep`).
 * Ne s'applique que si la routine fixe un objectif de reps sans imposer de charge.
 */
export function progressedWeight(
  template: SetData[],
  last: SetData[] | undefined,
  exercise?: Pick<Exercise, 'equipment' | 'kind' | 'loadStep'>,
): { from: number; to: number } | undefined {
  if (!last) return undefined
  const work = template.filter((s) => s.type === 'normal')
  // Une série menée à l'échec compte aussi, après les séries normales
  const prev = [...last.filter((s) => s.type === 'normal'), ...last.filter((s) => s.type === 'failure')]
  if (!work.length || prev.length < work.length) return undefined
  if (work.some((s) => s.weight != null || !s.reps)) return undefined
  const done = prev.slice(0, work.length)
  const top = done[0].weight ?? 0
  if (top <= 0 || done.some((s) => (s.weight ?? 0) !== top)) return undefined
  const allReps = work.every((s, i) => (done[i].reps ?? 0) >= (s.reps ?? 0))
  return allReps ? { from: top, to: top + loadStep(exercise, top) } : undefined
}

/**
 * Série de la dernière séance qui correspond à la série `i` : même rang parmi les séries de travail, ou parmi celles du même
 * type pour l'échauffement et les dégressives. L'historique ne contient pas l'échauffement : l'indice seul serait décalé.
 */
export function matchPrevious<T extends Pick<SetData, 'type'>>(sets: Pick<SetData, 'type'>[], i: number, previous: T[] | undefined): T | undefined {
  const straight = (t: SetData['type']) => t === 'normal' || t === 'failure'
  const { type } = sets[i]
  const same = (s: Pick<SetData, 'type'>) => (straight(type) ? straight(s.type) : s.type === type)
  return previous?.filter(same)[sets.slice(0, i).filter(same).length]
}

// ---------- Fourchettes de reps ----------

export const supportsRepRange = (kind: ExerciseKind) => kind === 'weight_reps' || kind === 'bodyweight'

export const isValidRange = (r: RepRange) => Number.isInteger(r.min) && Number.isInteger(r.max) && r.min >= 1 && r.max > r.min

export const formatRange = (r: RepRange) => `${r.min}–${r.max}`

/** Fourchette usuelle proposée à partir d'un nombre de reps fixe. */
export function suggestedRange(reps = 10): RepRange {
  if (reps <= 6) return { min: Math.max(1, reps), max: Math.max(1, reps) + 2 }
  if (reps <= 11) return { min: 8, max: 12 }
  return reps <= 13 ? { min: 10, max: 15 } : { min: 12, max: 20 }
}

/** Séries d'une routine en accord avec sa fourchette : `reps` des séries normales = bas de la fourchette. */
export const withRange = (sets: SetData[], range: RepRange | undefined): SetData[] => (range ? sets.map((s) => (s.type === 'normal' ? { ...s, reps: range.min } : s)) : sets)

/** Reps à viser à charge égale : une de plus que la dernière fois, sans sortir de la fourchette. */
export const nextReps = (range: RepRange, previous: number | undefined, bonus = 1): number => Math.min(range.max, Math.max(range.min, (previous ?? 0) + bonus))

/**
 * Séries d'échauffement pour une charge de travail : barre à vide, puis 50 %, 70 % et 85 %.
 * Les paliers trop proches (ou sous la barre) sont fusionnés.
 */
export function warmupSets(workWeight: number, bar: number, withBar: boolean): SetData[] {
  if (!workWeight || workWeight <= 0) return []
  const out: SetData[] = []
  if (withBar && workWeight > bar) out.push({ type: 'warmup', weight: bar, reps: 10 })
  for (const [pct, reps] of [
    [0.5, 8],
    [0.7, 5],
    [0.85, 3],
  ] as const) {
    const w = roundLoad(workWeight * pct)
    const floor = withBar ? bar : 0
    if (w <= floor || w >= workWeight) continue
    if (out.some((s) => Math.abs((s.weight ?? 0) - w) < 2.5)) continue
    out.push({ type: 'warmup', weight: w, reps })
  }
  return out
}

/** Le matériel utilise-t-il une barre (échauffement « barre à vide ») ? */
export const usesBar = (e: Pick<Exercise, 'equipment'>) => e.equipment === 'barre' || e.equipment === 'smith' || e.equipment === 'barre-ez'

/** Durée estimée d'une séance : ~40 s d'effort par série + le repos prévu entre les séries. */
export function estimateDurationMin(exercises: Pick<RoutineExercise, 'sets' | 'restSec'>[]): number {
  let sec = 0
  for (const e of exercises) {
    const n = Math.max(1, e.sets.length)
    sec += n * 40 + Math.max(0, n - 1) * e.restSec + 60 // + mise en place
  }
  return Math.max(5, Math.round(sec / 300) * 5)
}
