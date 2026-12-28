// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../App'
import { goBack } from './back'
import { db, saveSettings } from './db'
import { restTimer } from './restTimer'

vi.stubGlobal('scrollTo', () => {})
Element.prototype.scrollIntoView = () => {}
const back = () => {
  let handled = false
  act(() => void (handled = goBack()))
  return handled
}

beforeEach(async () => {
  await db.foods.clear()
  await saveSettings({ onboarded: true })
})
afterEach(() => {
  act(() => restTimer.stop())
  cleanup()
})

it('ferme la fenêtre ouverte, puis revient en arrière, puis laisse Android quitter', async () => {
  history.replaceState(null, '', '#/exercises')
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: 'Créer' }))
  await screen.findByRole('dialog')
  expect(back()).toBe(true)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(location.hash).toBe('#/exercises')

  fireEvent.click((await screen.findAllByRole('button', { name: /Développé couché/ }))[0])
  await waitFor(() => expect(location.hash).not.toBe('#/exercises'))
  expect(back()).toBe(true)
  await waitFor(() => expect(location.hash).toBe('#/exercises'))
  expect(back()).toBe(false)
})

it('réduit le minuteur de repos plein écran', async () => {
  history.replaceState(null, '', '#/exercises')
  render(<App />)
  act(() => restTimer.start(90))
  fireEvent.click(await screen.findByRole('button', { name: /plein écran|Agrandir/i }))
  await screen.findByRole('dialog', { name: 'Repos' })
  expect(back()).toBe(true)
  expect(screen.queryByRole('dialog')).toBeNull()
})
