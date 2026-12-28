import { describe, expect, it } from 'vitest'
import { lastLoads, programToCsv, programToText, setsSummary } from './program-export'
import type { Exercise, Routine, Workout } from './types'

const ex = (id: string, name: string, kind: Exercise['kind'] = 'weight_reps'): Exercise => ({ id, name, muscle: 'pectoraux', secondary: [], equipment: 'barre', kind })
const exMap = new Map([ex('bench', 'Développé couché'), ex('pull', 'Tractions', 'bodyweight'), ex('plank', 'Gainage', 'duration')].map((e) => [e.id, e]))
const n = (reps: number) => ({ type: 'normal' as const, reps })

const push: Routine = {
  id: 'p',
  name: 'Push',
  folder: 'PPL',
  createdAt: 1,
  updatedAt: 1,
  exercises: [
    { uid: 'a', exerciseId: 'bench', restSec: 120, repRange: { min: 8, max: 12 }, notes: 'prise\nserrée', supersetId: 's', sets: [{ type: 'warmup', reps: 10 }, n(8), n(8), n(8)] },
    { uid: 'b', exerciseId: 'pull', restSec: 0, supersetId: 's', sets: [n(8), n(8), n(6)] },
    { uid: 'c', exerciseId: 'plank', restSec: 60, sets: [{ type: 'normal', duration: 45 }] },
  ],
}
const loads = new Map([
  ['bench', 82.5],
  ['pull', 10],
])

describe('export du programme', () => {
  it('écrit le programme en texte', () => {
    expect(
      programToText({ routines: [push], exMap, loads })
        .split('\n')
        .slice(1),
    ).toEqual([
      '1. Développé couché : 1 × 10 reps (échauffement), 3 × 8–12 reps · repos 2:00 · dernière charge 82,5 kg · superset A',
      '   Note : prise serrée',
      '2. Tractions : 2 × 8 reps, 1 × 6 reps · dernière charge +10 kg · superset A',
      '3. Gainage : 1 × 45 s · repos 1:00',
    ])
    expect(programToText({ routines: [push], exMap })).not.toContain('charge')
    // Le dossier n'est écrit que s'il y en a plusieurs
    expect(programToText({ routines: [push], exMap })).not.toContain('PPL')
    expect(programToText({ routines: [push, { ...push, id: 'q', folder: undefined }], exMap })).toMatch(/^=== PPL ===[\s\S]+=== Mes routines ===/)
  })

  it('écrit un tableau qui s’ouvre dans Excel, sans formule cachée', () => {
    const csv = programToCsv({ routines: [{ ...push, name: '=1+1', exercises: [{ ...push.exercises[0], notes: 'dit "lent" ; pause' }] }], exMap, loads })
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    const [head, row] = csv.slice(1).split('\r\n')
    expect(head).toBe('Dossier;Routine;Ordre;Exercice;Muscle;Matériel;Séries;Repos (s);Superset;Dernière charge (kg);Notes')
    expect(row).toBe(`PPL;'=1+1;1;Développé couché;Pectoraux;Barre;1 × 10 reps (échauffement), 3 × 8–12 reps;120;A;82,5;"dit ""lent"" ; pause"`)
  })

  it('garde une série sans objectif', () => expect(setsSummary({ sets: [{ type: 'normal' }, { type: 'normal' }] }, 'weight_reps')).toBe('2 séries'))

  it('prend la charge de la dernière séance, hors échauffement, séries non faites et semaine allégée', () => {
    const w = (id: string, weight: number, extra = {}): Workout => ({
      id,
      name: 'Push',
      status: 'done',
      startedAt: 1,
      exercises: [
        {
          uid: id,
          exerciseId: 'bench',
          restSec: 0,
          sets: [
            { type: 'warmup', weight: 200, done: true },
            { type: 'normal', weight, done: true },
            { type: 'normal', weight: 300, done: false },
          ],
          ...extra,
        },
      ],
    })
    expect(lastLoads([w('allegee', 70, { deload: 70 }), w('derniere', 80), w('avant', 90)]).get('bench')).toBe(80)
  })
})
