import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  const m = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) })
})
vi.mock('./image', async (original) => ({ ...(await original<typeof import('./image')>()), compressImage: vi.fn(async () => 'data:mini') }))

import { exportBackup, readBackup, restoreBackup } from './backup'
import { AudujLiftDB, db } from './db'
import { compressImage } from './image'
import { addProgressPhoto, deleteFood, deleteProgressPhoto, loadFood, progressPhotosOf, saveFood, tidyPhotos } from './photos'
import type { Food, ProgressPhoto } from './types'

const A = 'data:image/jpeg;base64,QUFB'
const B = 'data:image/jpeg;base64,QkJC'
const food = (id: string, photos?: string[]): Food => ({ id, source: 'custom', name: id, per100: { kcal: 1, protein: 0, carbs: 0, fat: 0 }, unit: 'g', photos, createdAt: 1 })
const photo = (id: string, dataUrl = A): ProgressPhoto => ({ id, date: '2026-01-05', pose: 'front', dataUrl, createdAt: 1 })
/** Lignes enregistrées par une version antérieure : photos dans la ligne. */
const seedOld = async () => {
  await db.table('foods').bulkPut([food('skyr', [A, B]), food('étiquette seule', ['', B]), food('sans photo')])
  await db.table('photos').bulkPut([photo('p1'), photo('p2', B)])
}
const profile = async () => (await readBackup(await exportBackup())).profiles[0].data

beforeEach(async () => {
  vi.mocked(compressImage)
    .mockReset()
    .mockImplementation(async () => 'data:mini')
  localStorage.removeItem('audujlift.photosMoved.audujlift')
  await Promise.all([db.foods.clear(), db.photos.clear(), db.images.clear()])
})

describe('photos rangées à part', () => {
  it('ouvre une base de la version précédente sans rien perdre', async () => {
    const old = new Dexie('ancienne')
    old.version(5).stores({ foods: 'id, barcode, name, source, favorite, lastUsedAt', photos: 'id, date' })
    await old.table('foods').put(food('skyr', [A]))
    old.close()
    const now = new AudujLiftDB('ancienne')
    expect(await now.table('foods').get('skyr')).toEqual(food('skyr', [A]))
    expect(await now.images.count()).toBe(0)
    now.close()
  })

  it('déplace les anciennes photos : les listes ne chargent plus que des miniatures', async () => {
    await seedOld()
    await tidyPhotos()
    expect(JSON.stringify([await db.foods.toArray(), await db.photos.toArray()])).not.toContain('base64')
    expect((await db.foods.toArray()).map((f) => [f.id, f.thumb])).toEqual([
      ['sans photo', undefined],
      ['skyr', 'data:mini'],
      ['étiquette seule', 'data:mini'],
    ])
    expect((await loadFood('skyr'))?.photos).toEqual([A, B])
    expect((await loadFood('étiquette seule'))?.photos).toEqual(['', B])
    expect(await progressPhotosOf('2026-01-05')).toEqual([photo('p1'), photo('p2', B)])
    vi.mocked(compressImage).mockClear()
    await tidyPhotos()
    expect(compressImage).not.toHaveBeenCalled()
  })

  it('reste lisible avant le déplacement, et le reprend après une interruption', async () => {
    await seedOld()
    expect((await loadFood('skyr'))?.photos).toEqual([A, B])
    expect(await progressPhotosOf('2026-01-05')).toEqual([photo('p1'), photo('p2', B)])
    const put = vi.spyOn(db.images, 'put').mockRejectedValueOnce(new Error('téléphone plein'))
    await expect(tidyPhotos()).rejects.toThrow()
    put.mockRestore()
    expect((await loadFood('skyr'))?.photos).toEqual([A, B])
    await tidyPhotos()
    expect(await db.images.count()).toBe(4)
  })

  it('garde le même contenu de sauvegarde avant et après le déplacement', async () => {
    await seedOld()
    const before = await profile()
    await tidyPhotos()
    const after = await profile()
    expect(after.foods).toEqual(before.foods)
    expect(after.photos).toEqual(before.photos)
    expect(after).not.toHaveProperty('images')
  })

  it('restaure une sauvegarde sur des photos existantes', async () => {
    await saveFood(food('skyr', [A, B]))
    await addProgressPhoto(photo('p1'))
    const file = await exportBackup()
    await saveFood(food('skyr', [B]))
    await saveFood(food('ajouté depuis', [B]))
    await deleteProgressPhoto('p1')
    await restoreBackup(await readBackup(file))
    expect((await loadFood('skyr'))?.photos).toEqual([A, B])
    expect(await progressPhotosOf('2026-01-05')).toEqual([photo('p1')])
    expect(await db.images.count()).toBe(2)
    await tidyPhotos()
    expect((await db.foods.get('skyr'))?.thumb).toBe('data:mini')
  })

  it('efface la photo avec sa ligne, et ne réessaie pas une image illisible', async () => {
    vi.mocked(compressImage).mockRejectedValue(new Error('illisible'))
    await saveFood(food('skyr', [A]))
    expect((await db.foods.get('skyr'))?.thumb).toBe('')
    await saveFood(food('skyr', ['', '']))
    expect(await db.images.count()).toBe(0)
    await saveFood(food('skyr', [A]))
    await deleteFood('skyr')
    expect(await db.images.count()).toBe(0)
  })
})
