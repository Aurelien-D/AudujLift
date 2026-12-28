// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../../App'
import { db, saveSettings } from '../../lib/db'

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

const routine = (id: string, name: string, folder: string, exerciseId: string) =>
  db.routines.put({ id, name, folder, createdAt: 1, updatedAt: 1, exercises: [{ uid: id, exerciseId, restSec: 90, sets: [{ type: 'normal', reps: 8 }] }] })

beforeEach(async () => {
  await saveSettings({ onboarded: true })
  await routine('a', 'Push', 'PPL', 'bench-press')
  await routine('b', 'Jambes', 'Maison', 'squat')
})
afterEach(cleanup)

it('copie tout le programme, un dossier ou une seule routine', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }))
  location.hash = '#/workouts'
  render(<App />)
  const copy = async () => {
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: /^Copi/ }).disabled).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: /^Copi/ }))
    return writeText.mock.lastCall![0] as string
  }
  fireEvent.click(await screen.findByRole('button', { name: 'Exporter mon programme' }))
  expect(await copy()).toMatch(/PUSH[\s\S]*JAMBES|JAMBES[\s\S]*PUSH/)
  fireEvent.click(screen.getByRole('button', { name: 'Maison' }))
  expect(await copy()).toMatch(/^JAMBES/)
  fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))

  const card = (await screen.findByText('Push')).closest('div')!.parentElement!
  fireEvent.click(card.querySelector('[aria-label="Options"]')!)
  fireEvent.click(await screen.findByRole('button', { name: 'Exporter (texte, Excel)' }))
  const text = await copy()
  expect(text).toMatch(/^PUSH/)
  expect(text).not.toContain('JAMBES')
})
