// @vitest-environment jsdom
// Écrans qui se fermaient sur une erreur ou enregistraient deux fois.
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { db, saveSettings } from '../lib/db'
import type { Food, StoredPhoto } from '../lib/types'
import { addDays, toISODate } from '../lib/utils'

vi.mock('../lib/image', async (original) => ({
  ...(await original<typeof import('../lib/image')>()),
  compressImage: async (f: File) => {
    if (f.name === 'abimee.jpg') throw new Error('illisible')
    return 'data:image/png;base64,AA=='
  },
}))
vi.mock('../lib/photo-date', () => ({ photoDate: async (f: File) => (f.name === 'ancienne.jpg' ? '2025-03-09' : null) }))

vi.stubGlobal('scrollTo', () => {})
class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', Observer)
vi.stubGlobal('IntersectionObserver', Observer)

const open = (path: string) => {
  location.hash = `#${path}`
  render(<App />)
}
const banane: Food = { id: 'b', source: 'custom', name: 'Banane test', per100: { kcal: 90, protein: 1, carbs: 20, fat: 0 }, unit: 'g', createdAt: 1 }

beforeEach(async () => {
  await Promise.all([db.entries.clear(), db.foods.clear(), db.photos.clear(), db.bodyweights.clear()])
  await saveSettings({ onboarded: true })
})
afterEach(cleanup)

describe('écrans', () => {
  it("n'ajoute l'aliment qu'une fois, même en appuyant deux fois", async () => {
    await db.foods.put(banane)
    open('/nutrition/food/b?meal=lunch')
    const add = await screen.findByRole<HTMLButtonElement>('button', { name: /^Ajouter au/ })
    await waitFor(() => expect(add.disabled).toBe(false)) // la quantité proposée est remplie juste après l'affichage
    fireEvent.click(add)
    fireEvent.click(add)
    await screen.findByText('Hydratation')
    expect(await db.entries.count()).toBe(1)
  })

  it("ouvre une entrée du journal dont l'aliment a été supprimé", async () => {
    await db.entries.put({ id: 'e', date: toISODate(), meal: 'lunch', foodId: 'disparu', name: 'Ancien aliment', quantity: 100, unit: 'g', nutrients: banane.per100, createdAt: 1 })
    open('/nutrition')
    fireEvent.click(await screen.findByText('Ancien aliment'))
    await screen.findByRole('dialog', { name: "Modifier l'aliment" })
  })

  it('ouvre Progrès malgré une ancienne pesée sans date', async () => {
    await db.bodyweights.bulkPut([
      { id: 'vide', date: '', weight: 80 },
      { id: 'ok', date: toISODate(), weight: 79 },
    ])
    open('/progress')
    expect((await screen.findAllByLabelText('Supprimer')).length).toBe(1)
    fireEvent.change(screen.getByLabelText('Date de la pesée'), { target: { value: '' } })
    expect(screen.getByLabelText<HTMLInputElement>('Date de la pesée').value).toBe(toISODate())
  })

  it('change de vue pendant une comparaison de photos', async () => {
    const photo = (id: string, pose: StoredPhoto['pose']): StoredPhoto => ({ id, pose, date: '2026-01-05', thumb: 'data:image/png;base64,AA==', createdAt: 1 })
    await db.photos.bulkPut([photo('1', 'front'), photo('2', 'front'), photo('3', 'side'), photo('4', 'side')])
    open('/progress')
    fireEvent.click(await screen.findByRole('button', { name: /Comparer/ }))
    fireEvent.click(screen.getAllByAltText(/^Face du/)[0])
    fireEvent.click(screen.getByText('Profil', { selector: 'button, button *' }))
    fireEvent.click((await screen.findAllByAltText(/^Profil du/))[0])
    await waitFor(() => expect(screen.getByText(/Choisis deux photos/).textContent).toContain('(1/2)'))
    fireEvent.click(screen.getAllByAltText(/^Profil du/)[1])
    await screen.findByRole('dialog', { name: 'Avant / après' })
  })

  it('affiche les pas, le sommeil et les pesées reçus de Health Connect', async () => {
    await db.health.bulkPut([
      { date: toISODate(), steps: 3240, sleepMin: 425 },
      { date: addDays(toISODate(), -1), steps: 9000 },
    ])
    await db.bodyweights.put({ id: 'h', date: toISODate(), weight: 80, source: 'health' })
    open('/progress')
    await screen.findByText('Activité et sommeil')
    expect(screen.getByText('balance')).toBeTruthy()
    // La journée en cours ne compte pas dans la moyenne des pas
    expect(screen.getAllByText(/^9.000$/).length).toBe(2)
    fireEvent.click(screen.getByText('Sommeil', { selector: 'button, button *' }))
    expect(screen.getAllByText('7 h 05').length).toBe(3)
    await db.health.clear()
    await waitFor(() => expect(screen.queryByText('Activité et sommeil')).toBeNull())
  })

  it('ajoute plusieurs photos de la galerie, à leur date de prise', async () => {
    open('/progress')
    const files = ['ancienne.jpg', 'capture.png', 'abimee.jpg'].map((n) => new File(['x'], n))
    fireEvent.change(await screen.findByLabelText('Photos de la galerie'), { target: { files } })
    await screen.findByText('1 photo sur 3 impossible à lire')
    expect((await db.photos.orderBy('date').toArray()).map((p) => [p.date, p.pose])).toEqual([
      ['2025-03-09', 'front'],
      [toISODate(), 'front'],
    ])
  })
})
