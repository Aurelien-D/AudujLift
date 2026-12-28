/** Redimensionne et compresse une photo en JPEG (data URL) pour la stocker localement. */
export async function compressImage(file: Blob, maxSize = 1280, quality = 0.8): Promise<string> {
  const bitmap = await createImageBitmap(file).catch((e: unknown) => {
    throw new Error('Impossible de lire cette photo. Essaie avec une autre image (JPEG ou PNG).', { cause: e })
  })
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * scale)
  const h = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', quality)
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, b64] = dataUrl.split(',')
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'image/jpeg'
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}
