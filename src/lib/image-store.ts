// Photos rangées à part (table `images`), pour que les listes ne chargent que des miniatures.
// Dans une sauvegarde, elles restent à leur place d'origine (`photos` d'un aliment, `dataUrl` d'une photo de progression) :
// le format du fichier ne change pas, et les anciennes sauvegardes se restaurent telles quelles.

/** `id` : « food:… » ou « photo:… » */
export interface StoredImage {
  id: string
  data: string[]
  /** Copie du téléphone : version déjà téléchargée depuis Drive */
  hash?: string
}

export type ImageTable = 'foods' | 'photos'
export const IMAGE_PREFIX: Record<ImageTable, string> = { foods: 'food:', photos: 'photo:' }
export const hasImages = (table: string): table is ImageTable => table === 'foods' || table === 'photos'

type Row = { id: string } & Record<string, unknown>

/** Sépare une ligne de ses photos. La miniature est retirée : elle sera refaite à partir des photos. */
export function splitImages(table: ImageTable, row: Row): { row: Row; image?: StoredImage } {
  const { photos, dataUrl, thumb: _thumb, ...light } = row
  const data = (table === 'foods' ? (Array.isArray(photos) ? photos : []) : [dataUrl]).map((x) => (typeof x === 'string' ? x : ''))
  return data.some(Boolean) ? { row: light as Row, image: { id: IMAGE_PREFIX[table] + row.id, data } } : { row: light as Row }
}

/** Photos encore dans la ligne elle-même : enregistrées avant la version 1.1.2 et pas encore déplacées. */
export const ownImages = (table: ImageTable, row: object | undefined): string[] | undefined => (row ? splitImages(table, row as Row).image?.data : undefined)

/** Remet les photos dans la ligne, comme dans les sauvegardes. */
export function joinImages(table: ImageTable, row: Row, image: StoredImage | undefined): Row {
  const { thumb: _thumb, ...light } = row
  if (!image) return light as Row
  return (table === 'foods' ? { ...light, photos: image.data } : { ...light, dataUrl: image.data[0] }) as Row
}
