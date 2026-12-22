import { describe, expect, it } from 'vitest'
import { allPRs, detectPRs } from './stats'
import type { Exercise, Workout } from './types'

const ex = (id: string, kind: Exercise['kind']): Exercise => ({ id, name: id, muscle: 'dos', secondary: [], equipment: 'barre', kind })
const map = new Map([ex('a', 'weight_reps'), ex('b', 'weight_reps'), ex('tractions', 'bodyweight'), ex('gainage', 'duration')].map((e) => [e.id, e]))

// Suite pseudo-aléatoire fixe : le test est reproductible
let seed = 7
const rnd = (n: number) => {
  seed = (seed * 48271) % 2147483647
  return Math.floor((seed / 2147483647) * n)
}

describe('allPRs', () => {
  it('donne les mêmes records que detectPRs séance par séance', () => {
    const workouts = Array.from({ length: 60 }, (_, i): Workout => ({
      id: `w${i}`,
      name: '',
      status: i === 30 ? 'active' : 'done',
      startedAt: 1e12 + ((i * 37) % 60) * 1e8, // dans le désordre
      bodyweight: 75 + rnd(5),
      exercises: [...map.keys(), 'inconnu']
        .filter(() => rnd(3) > 0)
        .map((id) => ({
          uid: id,
          exerciseId: id,
          restSec: 0,
          sets: Array.from({ length: 3 }, () => ({ type: rnd(4) ? 'normal' : 'warmup', weight: rnd(60), reps: rnd(12), done: rnd(5) > 0 })),
        })),
    }))
    const all = allPRs(workouts, map)
    const done = workouts.filter((w) => w.status === 'done')
    expect(all.size).toBeGreaterThan(5)
    for (const w of done) expect(all.get(w.id) ?? []).toEqual(detectPRs(w, workouts, map, w.bodyweight))
  })
})
