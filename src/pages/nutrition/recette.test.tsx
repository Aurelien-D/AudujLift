// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../../App'
import { db, saveSettings } from '../../lib/db'

// Absents de jsdom, sans effet sur le parcours
vi.stubGlobal('scrollTo', () => {})
Element.prototype.scrollIntoView = () => {}

beforeEach(async () => {
  await db.foods.clear()
  await saveSettings({ onboarded: true })
  await db.foods.put({ id: 'riz', source: 'custom', name: 'Riz maison', unit: 'g', per100: { kcal: 350, protein: 7, carbs: 78, fat: 1 }, createdAt: 1 })
})
afterEach(cleanup)

it("un double appui sur « Enregistrer » ne crée qu'une recette", async () => {
  location.hash = '#/nutrition/recipe/new'
  render(<App />)
  fireEvent.change(await screen.findByPlaceholderText('Ex. Bolognaise maison'), { target: { value: 'Riz au lait' } })
  fireEvent.click(screen.getByRole('button', { name: 'Ajouter un ingrédient' }))
  fireEvent.change(await screen.findByPlaceholderText('Rechercher un ingrédient'), { target: { value: 'riz maison' } })
  fireEvent.click(await screen.findByRole('button', { name: /Riz maison/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Ajouter' }))

  const [save] = await screen.findAllByRole('button', { name: /^Enregistrer/ })
  fireEvent.click(save)
  fireEvent.click(save)
  await waitFor(() => expect(location.hash).toMatch(/^#\/nutrition\/food\/recipe-/))
  await new Promise((r) => setTimeout(r, 100)) // le temps qu'un second enregistrement aboutisse
  expect((await db.foods.toArray()).filter((f) => f.recipe).map((f) => f.name)).toEqual(['Riz au lait'])
})
