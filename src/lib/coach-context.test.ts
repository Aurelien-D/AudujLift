import { describe, expect, it } from 'vitest'
import { coachContext } from './coach-context'
import type { Exercise, FoodEntry, Workout } from './types'

const NOW = new Date('2026-12-01T12:00:00').getTime()
const DAY = 86_400_000
const bench = { id: 'bench-press', name: 'Développé couché (barre)', muscle: 'pectoraux', equipment: 'barre', kind: 'weight_reps', secondary: [] } as unknown as Exercise
const workout = (id: string, daysAgo: number): Workout =>
  ({
    id,
    name: 'Push',
    status: 'done',
    startedAt: NOW - daysAgo * DAY,
    endedAt: NOW - daysAgo * DAY + 3_600_000,
    exercises: [{ uid: id, exerciseId: bench.id, restSec: 120, sets: [{ type: 'normal', weight: 80, reps: 8, done: true }] }],
  }) as Workout
const entry = (date: string, kcal: number, protein: number): FoodEntry =>
  ({ id: date + kcal, date, meal: 'lunch', name: 'Repas', quantity: 100, unit: 'g', nutrients: { kcal, protein, carbs: 50, fat: 10 }, createdAt: 0 }) as FoodEntry

const base = {
  exercises: [bench],
  profile: { sex: 'male' as const, age: 30, heightCm: 180, bodyweight: 82, goal: 'bulk' as const, weeklyGoal: 4 },
  body: { sex: 'male' as const, bodyweight: 82, heightCm: 180, age: 30 },
  goals: { kcal: 2800, protein: 160, carbs: 330, fat: 85 },
  now: NOW,
}

describe('coachContext', () => {
  it('ne garde que les séances récentes et donne le niveau de force', () => {
    const txt = coachContext({ ...base, workouts: [workout('vieux', 60), workout('recent', 3)], entries: [], bodyweights: [], measurements: [] })
    expect(txt).toContain('28 derniers jours — 1 séance.')
    expect(txt).toContain('80×8')
    expect(txt).toMatch(/Développé couché \(barre\) \[pectoraux\] : .+, 1RM estimé 101 kg/)
    expect(txt).toContain('Aucun repas enregistré sur les 14 derniers jours.')
  })

  it('moyenne l’alimentation sur les jours renseignés et ignore les jours trop anciens', () => {
    const txt = coachContext({
      ...base,
      workouts: [],
      entries: [entry('2026-11-30', 2000, 100), entry('2026-11-30', 600, 40), entry('2026-11-29', 2400, 160), entry('2026-10-01', 9000, 900)],
      bodyweights: [],
      measurements: [],
    })
    expect(txt).toContain('Aucune séance enregistrée sur les 28 derniers jours.')
    expect(txt).toContain('2 jours renseignés')
    expect(txt).toMatch(/Moyenne des jours renseignés : 2[\s ]?500 kcal, protéines 150 g/)
    expect(txt).not.toContain('2026-10-01')
  })

  it('la journée en cours, pas finie, ne fait pas baisser la moyenne', () => {
    const txt = coachContext({ ...base, workouts: [], entries: [entry('2026-11-30', 2600, 150), entry('2026-12-01', 400, 20)], bodyweights: [], measurements: [] })
    expect(txt).toMatch(/Moyenne des jours renseignés : 2[\s\u202f\u00a0]?600 kcal, protéines 150 g/)
    expect(txt).toMatch(/2026-12-01 \(journée en cours\) : 400 kcal/)
  })

  it('résume le poids sur un mois et les mensurations', () => {
    const txt = coachContext({
      ...base,
      workouts: [],
      entries: [],
      bodyweights: [
        { id: 'a', date: '2026-10-20', weight: 80 },
        { id: 'b', date: '2026-11-30', weight: 82.5 },
      ],
      measurements: [
        { id: 'm1', date: '2026-10-01', waist: 86 },
        { id: 'm2', date: '2026-11-28', waist: 84, arm: 38 },
      ],
    })
    expect(txt).toContain('Poids : 82,5 kg le 2026-11-30 (80 kg le 2026-10-20, soit +2,5 kg).')
    expect(txt).toContain('tour de taille 84 cm (-2 depuis le 2026-10-01), bras 38 cm')
  })
})
