// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, it } from 'vitest'
import { PlateCalculator } from './PlateCalculator'

afterEach(cleanup)

it('écrit les disques et le reste avec une virgule', async () => {
  // 41,5 kg par côté : 25 + 15 + 1,25, et il manque 0,25 de chaque côté
  render(<PlateCalculator open onClose={() => {}} initial={103} />)
  await screen.findByText('25 + 15 + 1,25 kg')
  screen.getByText('1,25')
  screen.getByText(/^0,5 kg ne peuvent pas être chargés/)
})
