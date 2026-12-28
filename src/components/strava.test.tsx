// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { StravaSettings } from './StravaSettings'

beforeEach(() => localStorage.clear())
afterEach(cleanup)

it("appli Android : après l'autorisation dans le navigateur, le champ du code est affiché", async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {}) // jsdom ne sait pas changer de page
  render(
    <MemoryRouter>
      <StravaSettings />
    </MemoryRouter>,
  )
  fireEvent.change(screen.getByPlaceholderText('123456'), { target: { value: '123456' } })
  fireEvent.change(screen.getByPlaceholderText('40 caractères'), { target: { value: 'a'.repeat(40) } })
  fireEvent.click(screen.getByRole('button', { name: /Connecter Strava/ }))
  expect(await screen.findByPlaceholderText('Code Strava')).toBeTruthy()
})
