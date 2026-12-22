// @vitest-environment jsdom
// Parcours complet à l'écran : séance → fin → mise à jour de la routine → séance suivante.
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import { db, saveSettings } from '../../lib/db'
import type { RepRange, Routine, SetData } from '../../lib/types'

// Absents de jsdom, sans effet sur le parcours
vi.stubGlobal('scrollTo', () => {})
vi.stubGlobal(
  'IntersectionObserver',
  class {
    observe() {}
    disconnect() {}
  },
)
Element.prototype.scrollIntoView = () => {}

const DAY = 86_400_000
const sets = (n: number, set: SetData = { type: 'normal', reps: 8 }): SetData[] => Array.from({ length: n }, () => ({ ...set }))

async function seedRoutine(exerciseId: string, s: SetData[], repRange?: RepRange): Promise<Routine> {
  const routine: Routine = { id: 'r', name: 'Push', exercises: [{ uid: 'e', exerciseId, sets: s, restSec: 0, repRange }], createdAt: 1, updatedAt: 1 }
  await db.routines.put(routine)
  return routine
}

const seedDone = (exerciseId: string, done: [weight: number, reps: number][]) =>
  db.workouts.put({
    id: 'avant',
    name: 'Push',
    status: 'done',
    startedAt: Date.now() - 3 * DAY,
    endedAt: Date.now() - 3 * DAY + 3_600_000,
    exercises: [{ uid: 'x', exerciseId, restSec: 0, sets: done.map(([weight, reps]) => ({ type: 'normal', weight, reps, done: true })) }],
  })

const open = (path: string) => {
  location.hash = `#${path}`
  render(<App />)
}
const goTo = (path: string) => {
  location.hash = `#${path}`
}
const start = async () => fireEvent.click(await screen.findByRole('button', { name: 'Démarrer' }))
const values = async (label: string) => (await screen.findAllByLabelText<HTMLInputElement>(label)).map((i) => i.value)
const validateAll = async () => {
  for (let n = (await screen.findAllByLabelText('Valider la série')).length; n > 0; n--) {
    fireEvent.click(screen.getAllByLabelText('Valider la série')[0])
    await waitFor(() => expect(screen.queryAllByLabelText('Valider la série')).toHaveLength(n - 1))
  }
}

beforeEach(async () => {
  await Promise.all([db.workouts.clear(), db.routines.clear(), db.settings.clear()])
  await saveSettings({ onboarded: true, askRpe: false })
})
afterEach(cleanup)

describe('parcours de séance', () => {
  it('augmente la charge à la séance suivante, même après « Mettre à jour la routine »', async () => {
    await seedRoutine('bench-press', sets(3))
    open('/workouts')
    await start()
    for (const input of await screen.findAllByLabelText('kg')) fireEvent.change(input, { target: { value: '80' } })
    await validateAll()
    fireEvent.click(screen.getByRole('button', { name: 'Terminer' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Mettre à jour la routine' }))
    await screen.findAllByRole('button', { name: 'Enregistré ✓' })

    goTo('/workouts')
    await start()
    expect(await values('kg')).toEqual(['82,5', '82,5', '82,5'])
    expect(await values('Reps')).toEqual(['8', '8', '8'])
    expect(await db.workouts.where('status').equals('done').count()).toBe(1)
  })

  it('ne valide pas une série vide et ignore les séries non faites', async () => {
    await seedRoutine('bench-press', sets(2))
    open('/workouts')
    await start()
    fireEvent.click((await screen.findAllByLabelText('Valider la série'))[0])
    await screen.findByText('Renseigne la charge et les reps avant de valider')
    fireEvent.change(screen.getAllByLabelText('kg')[0], { target: { value: '80' } })
    fireEvent.click(screen.getAllByLabelText('Valider la série')[0])
    await waitFor(() => expect(screen.getAllByLabelText('Valider la série')).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: 'Terminer' }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Terminer' }))
    await screen.findByText('Séance terminée')
    const [done] = await db.workouts.where('status').equals('done').toArray()
    expect(done.exercises[0].sets.map((s) => s.weight)).toEqual([80])
  })
})

describe('fourchette de reps', () => {
  const range = { min: 8, max: 12 }

  it("fait monter les reps avant la charge, d'un palier adapté à l'exercice", async () => {
    await seedRoutine('lateral-raise', sets(3), range)
    await seedDone('lateral-raise', [
      [10, 12],
      [10, 10],
      [10, 6],
    ])
    open('/workouts')
    await start()
    expect(await values('kg')).toEqual(['10', '10', '10'])
    expect(await values('Reps')).toEqual(['12', '11', '8'])
    screen.getByText('Objectif 8–12 reps')

    const reps = screen.getAllByLabelText('Reps')
    for (const input of reps) fireEvent.change(input, { target: { value: '12' } })
    await validateAll()
    fireEvent.click(screen.getByRole('button', { name: 'Terminer' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Mettre à jour la routine' }))
    await screen.findAllByRole('button', { name: 'Enregistré ✓' })

    goTo('/workouts')
    await start()
    expect(await values('kg')).toEqual(['11', '11', '11'])
    expect(await values('Reps')).toEqual(['8', '8', '8'])
    screen.getByText(/toutes tes séries à 12 reps la dernière fois, repars à 8/)
  })

  it("se règle et s'enlève dans la routine", async () => {
    await seedRoutine('lateral-raise', sets(2, { type: 'normal', reps: 10 }))
    open('/workouts/routine/r')
    fireEvent.click(await screen.findByRole('button', { name: 'Fourchette de reps' }))
    expect(await screen.findAllByText('8–12')).toHaveLength(2)
    fireEvent.change(screen.getByLabelText('Reps minimum'), { target: { value: '15' } })
    expect(screen.getAllByText('15–16')).toHaveLength(2)
    fireEvent.change(screen.getByLabelText('Reps maximum'), { target: { value: '20' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(async () => expect((await db.routines.get('r'))?.exercises[0]).toMatchObject({ repRange: { min: 15, max: 20 }, sets: [{ reps: 15 }, { reps: 15 }] }))

    await screen.findByRole('button', { name: 'Démarrer' }) // l'enregistrement ramène à la liste
    goTo('/workouts/routine/r')
    fireEvent.click(await screen.findByRole('button', { name: 'Revenir à un nombre de reps fixe' }))
    expect(await values('Reps')).toEqual(['15', '15'])
  })
})

describe("palier de charge de l'exercice", () => {
  it('se choisit sur la fiche et sert à la séance suivante', async () => {
    await seedRoutine('lateral-raise', sets(1))
    await seedDone('lateral-raise', [[10, 8]])
    open('/exercises/lateral-raise')
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier' }))
    fireEvent.change(await screen.findByLabelText(/Palier de charge/), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(async () => expect((await db.exercises.get('lateral-raise'))?.loadStep).toBe(2))
    goTo('/workouts')
    await start()
    expect(await values('kg')).toEqual(['12'])
    await db.exercises.update('lateral-raise', { loadStep: undefined })
  })
})
