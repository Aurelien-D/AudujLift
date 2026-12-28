import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { db } from './db'
import { lookupBarcode } from './foods'

// 40 000 produits à charger, sans rapport avec ce qui est vérifié ici
vi.mock('./offline-products', () => ({ findPopularByBarcode: async () => null }))

beforeEach(() => db.foods.clear())
afterEach(() => vi.unstubAllGlobals())

const offline = async () => {
  throw new TypeError('Failed to fetch')
}

it('un produit américain déjà scanné (12 chiffres) est retrouvé sans connexion', async () => {
  const product = { code: '0036000291452', product_name: 'Peanut butter', nutriments: { 'energy-kcal_100g': 600, proteins_100g: 22, carbohydrates_100g: 22, fat_100g: 50 } }
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ status: 1, product })))
  expect(await lookupBarcode('036000291452')).toMatchObject({ status: 'found' })
  vi.stubGlobal('fetch', offline)
  expect(await lookupBarcode('036000291452')).toMatchObject({ status: 'found', food: { name: 'Peanut butter' } })
})

it('un aliment créé à la main avec un code à 12 chiffres reste retrouvé', async () => {
  await db.foods.put({ id: 'a', source: 'custom', barcode: '036000291452', name: 'Mon beurre', unit: 'g', per100: { kcal: 600, protein: 22, carbs: 22, fat: 50 }, createdAt: 1 })
  vi.stubGlobal('fetch', offline)
  expect(await lookupBarcode('036000291452')).toMatchObject({ status: 'found', food: { id: 'a' } })
  expect(await lookupBarcode('0036000291452')).toMatchObject({ status: 'found', food: { id: 'a' } })
})
