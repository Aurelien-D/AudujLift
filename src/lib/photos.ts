// Lecture et écriture des photos (aliments créés, progression) : la ligne garde une miniature, l'original est dans `images`.
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { compressImage, dataUrlToBlob } from './image'
import { IMAGE_PREFIX, ownImages, splitImages, type ImageTable } from './image-store'
import type { Food, ProgressPhoto } from './types'

/** Côté le plus long, en pixels : net sur un écran de téléphone à la taille affichée dans les listes. */
const THUMB_SIZE: Record<ImageTable, number> = { foods: 192, photos: 480 }

/** Miniature, ou '' si l'image est illisible (on ne réessaiera pas à chaque démarrage). */
async function makeThumb(table: ImageTable, data: string[]): Promise<string> {
  const source = data.find(Boolean)
  if (!source) return ''
  try {
    return await compressImage(dataUrlToBlob(source), THUMB_SIZE[table], 0.72)
  } catch {
    return ''
  }
}

export async function loadFood(id: string): Promise<Food | undefined> {
  const [food, image] = await Promise.all([db.foods.get(id), db.images.get(IMAGE_PREFIX.foods + id)])
  return food && { ...food, photos: image?.data ?? food.photos }
}

/** Enregistre un aliment avec ses photos (`photos` absent ou vide : elles sont effacées). */
export async function saveFood({ photos, thumb: _thumb, ...food }: Food) {
  const data = photos?.some(Boolean) ? photos : undefined
  const thumb = data && (await makeThumb('foods', data))
  const id = IMAGE_PREFIX.foods + food.id
  await db.transaction('rw', db.foods, db.images, async () => {
    await db.foods.put(data ? { ...food, thumb } : food)
    if (data) await db.images.put({ id, data })
    else await db.images.delete(id)
  })
}

export async function deleteFood(id: string) {
  await db.transaction('rw', db.foods, db.images, async () => {
    await db.foods.delete(id)
    await db.images.delete(IMAGE_PREFIX.foods + id)
  })
}

export async function addProgressPhoto({ dataUrl, ...photo }: ProgressPhoto) {
  const thumb = await makeThumb('photos', [dataUrl])
  await db.transaction('rw', db.photos, db.images, async () => {
    await db.photos.add({ ...photo, thumb })
    await db.images.add({ id: IMAGE_PREFIX.photos + photo.id, data: [dataUrl] })
  })
}

export async function deleteProgressPhoto(id: string) {
  await db.transaction('rw', db.photos, db.images, async () => {
    await db.photos.delete(id)
    await db.images.delete(IMAGE_PREFIX.photos + id)
  })
}

/** Photos de progression d'un jour, en pleine taille. */
export async function progressPhotosOf(date: string): Promise<ProgressPhoto[]> {
  const rows = await db.photos.where('date').equals(date).toArray()
  const images = await db.images.bulkGet(rows.map((p) => IMAGE_PREFIX.photos + p.id))
  return rows.flatMap(({ thumb: _thumb, ...p }, i) => {
    const dataUrl = (images[i]?.data ?? ownImages('photos', p))?.[0]
    return dataUrl ? [{ ...p, dataUrl }] : []
  })
}

/** Photos en pleine taille d'une ligne ; undefined pendant le chargement. */
export function useImages(table: ImageTable, id: string | undefined): string[] | undefined {
  return useLiveQuery(async () => {
    if (!id) return []
    return (await db.images.get(IMAGE_PREFIX[table] + id))?.data ?? ownImages(table, await db.table(table).get(id)) ?? []
  }, [table, id])
}

const movedKey = (dbName: string) => `audujlift.photosMoved.${dbName}`

/**
 * Range à part les photos enregistrées avant la version 1.1.2 (une seule fois), puis crée les miniatures manquantes,
 * aussi après une restauration. Une photo à la fois, chacune dans sa transaction : si l'appli est fermée ou le téléphone
 * plein, ce qui reste est toujours lisible à son ancienne place et sera repris au prochain démarrage.
 */
export async function tidyPhotos() {
  const moved = localStorage.getItem(movedKey(db.name)) === '1'
  for (const table of ['foods', 'photos'] as const) {
    const prefix = IMAGE_PREFIX[table]
    const rows = db.table<{ id: string; thumb?: string }, string>(table)
    const ids = moved ? (await db.images.where('id').startsWith(prefix).primaryKeys()).map((k) => k.slice(prefix.length)) : await rows.toCollection().primaryKeys()
    for (const id of ids) {
      const row = await rows.get(id)
      if (!row) continue
      const own = ownImages(table, row)
      if (!own && row.thumb !== undefined) continue
      const data = own ?? (await db.images.get(prefix + id))?.data
      if (!data) continue
      const thumb = await makeThumb(table, data)
      await db.transaction('rw', rows, db.images, async () => {
        // Relu : la photo a pu être remplacée ou supprimée pendant ce temps
        const now = await rows.get(id)
        if (!now || now.thumb !== undefined) return
        const { row: light, image } = splitImages(table, now as { id: string })
        if (image) await db.images.put(image)
        await rows.put({ ...light, thumb })
      })
    }
  }
  if (!moved) localStorage.setItem(movedKey(db.name), '1')
}
