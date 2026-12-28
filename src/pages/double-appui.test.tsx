// @vitest-environment jsdom
// Deux appuis rapides sur le même bouton : le second arrive avant que l'écran ait pu se fermer.
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../App'
import { db, saveSettings } from '../lib/db'
import { Measurements } from './progress/BodyExtras'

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

const open = (path: string) => {
  location.hash = `#${path}`
  render(<App />)
}
const doubleTap = (button: HTMLElement) => {
  fireEvent.click(button)
  fireEvent.click(button)
}
/** Le temps qu'un second enregistrement aboutisse */
const settle = () => new Promise((r) => setTimeout(r, 150))

beforeEach(async () => {
  await Promise.all([db.workouts.clear(), db.routines.clear(), db.measurements.clear(), db.bodyweights.clear(), db.settings.clear()])
  await saveSettings({ onboarded: true })
})
afterEach(cleanup)

it('crée un seul exercice', async () => {
  open('/exercises')
  fireEvent.click(await screen.findByRole('button', { name: 'Créer' }))
  fireEvent.change(await screen.findByLabelText('Nom'), { target: { value: 'Presse de la salle' } })
  doubleTap(screen.getByRole('button', { name: 'Enregistrer' }))
  await waitFor(() => expect(location.hash).toMatch(/^#\/exercises\/custom-/))
  await settle()
  expect((await db.exercises.toArray()).filter((e) => e.name === 'Presse de la salle')).toHaveLength(1)
})

it('crée une seule routine depuis une séance', async () => {
  const startedAt = Date.now() - 86_400_000
  await db.workouts.put({
    id: 'w',
    name: 'Push',
    status: 'done',
    startedAt,
    endedAt: startedAt + 3_600_000,
    exercises: [{ uid: 'x', exerciseId: 'squat', restSec: 0, sets: [{ type: 'normal', weight: 60, reps: 10, done: true }] }],
  })
  open('/workouts/history/w')
  doubleTap(await screen.findByRole('button', { name: 'Créer une routine' }))
  await screen.findByRole('button', { name: 'Enregistré ✓' })
  await settle()
  expect(await db.routines.count()).toBe(1)
})

it('enregistre une seule fois les mensurations', async () => {
  render(<Measurements />)
  fireEvent.click(await screen.findByRole('button', { name: 'Mesurer' }))
  fireEvent.change((await screen.findAllByLabelText(/\(cm\)/))[0], { target: { value: '80' } })
  doubleTap(screen.getByRole('button', { name: 'Enregistrer' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull())
  await settle()
  expect(await db.measurements.count()).toBe(1)
})

it("n'enregistre qu'une pesée par jour, et laisse saisir la suivante", async () => {
  open('/progress')
  const weigh = async (kg: string) => {
    fireEvent.change(await screen.findByLabelText('Poids (kg)'), { target: { value: kg } })
    doubleTap(screen.getByRole('button', { name: 'OK' }))
    await settle()
  }
  await weigh('80')
  expect((await db.bodyweights.toArray()).map((e) => e.weight)).toEqual([80])
  await weigh('79,5')
  expect((await db.bodyweights.toArray()).map((e) => e.weight)).toEqual([79.5])
})

it("n'enregistre l'aliment qu'une fois, et ne recule que d'un écran", async () => {
  await db.foods.put({ id: 'riz', source: 'custom', name: 'Riz maison', unit: 'g', per100: { kcal: 350, protein: 7, carbs: 78, fat: 1 }, createdAt: 1 })
  open('/progress')
  await act(async () => void (location.hash = '#/nutrition'))
  await act(async () => void (location.hash = '#/nutrition/food/riz/edit'))
  await screen.findByDisplayValue('Riz maison')
  doubleTap(screen.getByRole('button', { name: "Enregistrer l'aliment" }))
  await settle()
  await settle()
  expect(location.hash).toBe('#/nutrition')
})
