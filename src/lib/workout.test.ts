import { afterEach, describe, expect, it, vi } from 'vitest'
import { db } from './db'
import { progressedWeight } from './progression'
import type { Workout, WorkoutSet } from './types'
import { finishWorkout, forgottenEnd, workoutToRoutineExercises } from './workout'

const MIN = 60_000
const START = new Date(2026, 0, 5, 18).getTime()

const set = (patch: Partial<WorkoutSet> = {}): WorkoutSet => ({ type: 'normal', weight: 80, reps: 8, done: true, ...patch })
const workout = (sets: WorkoutSet[]): Workout => ({
  id: 'w',
  name: 'Push',
  status: 'active',
  startedAt: START,
  exercises: [{ uid: 'a', exerciseId: 'bench-press', restSec: 120, sets }],
})

afterEach(() => vi.restoreAllMocks())

describe('workoutToRoutineExercises', () => {
  it('laisse la progression automatique fonctionner après la mise à jour de la routine', () => {
    const w = workout([set(), set(), set()])
    const [routine] = workoutToRoutineExercises(w)
    expect(routine.sets.map((s) => s.reps)).toEqual([8, 8, 8])
    expect(progressedWeight(routine.sets, w.exercises[0].sets)).toEqual({ from: 80, to: 82.5 })
  })

  it("garde la charge de l'échauffement, absente de l'historique", () => {
    const [routine] = workoutToRoutineExercises(workout([set({ type: 'warmup', weight: 40 }), set()]))
    expect(routine.sets.map((s) => s.weight)).toEqual([40, undefined])
  })

  it('ne reprend que les séries validées', () => {
    const [routine] = workoutToRoutineExercises(workout([set(), set({ done: false })]))
    expect(routine.sets).toHaveLength(1)
  })
})

describe('forgottenEnd', () => {
  const w = workout([set({ completedAt: START + 50 * MIN }), set({ completedAt: START + 40 * MIN }), set({ done: false })])

  it("propose l'heure de la dernière série validée quand elle est ancienne", () => {
    expect(forgottenEnd(w, START + 14 * 60 * MIN)).toBe(START + 50 * MIN)
  })

  it("ne propose rien si la séance vient de s'achever, ou sans série validée", () => {
    expect(forgottenEnd(w, START + 60 * MIN)).toBeUndefined()
    expect(forgottenEnd(workout([set({ done: false })]), START + 14 * 60 * MIN)).toBeUndefined()
  })
})

describe('finishWorkout', () => {
  it("clôt la séance à l'heure demandée", async () => {
    const put = vi.spyOn(db.workouts, 'put').mockResolvedValue('w')
    const done = await finishWorkout(workout([set(), set({ done: false })]), START + 50 * MIN)
    expect(done).toMatchObject({ status: 'done', endedAt: START + 50 * MIN })
    expect(done.exercises[0].sets).toHaveLength(1)
    expect(put).toHaveBeenCalledWith(done)
  })
})
