import { toISODate } from './utils'

/** Date de prise de vue écrite par l'appareil dans un JPEG (EXIF), au format AAAA-MM-JJ ; null si elle est absente ou impossible. */
export async function photoDate(file: Blob): Promise<string | null> {
  try {
    // Ces informations sont toujours au début du fichier (64 Ko au plus par bloc)
    const v = new DataView(await file.slice(0, 256 * 1024).arrayBuffer())
    if (v.getUint16(0) !== 0xffd8) return null
    for (let at = 2; at + 4 <= v.byteLength; at += 2 + v.getUint16(at + 2)) {
      const marker = v.getUint16(at)
      if (marker === 0xffe1 && v.getUint32(at + 4) === 0x45786966) return readExifDate(new DataView(v.buffer, at + 10))
      // Début de l'image ou fichier abîmé : plus rien à lire
      if (marker === 0xffda || marker >> 8 !== 0xff) return null
    }
  } catch {
    /* fichier tronqué */
  }
  return null
}

function readExifDate(tiff: DataView): string | null {
  const little = tiff.getUint16(0) === 0x4949
  /** Position de la valeur d'un champ dans un répertoire. */
  const find = (dir: number, tag: number): number | null => {
    const count = tiff.getUint16(dir, little)
    for (let i = 0; i < count; i++) if (tiff.getUint16(dir + 2 + i * 12, little) === tag) return tiff.getUint32(dir + 2 + i * 12 + 8, little)
    return null
  }
  const exif = find(tiff.getUint32(4, little), 0x8769)
  const at = exif === null ? null : find(exif, 0x9003)
  if (at === null) return null
  const text = Array.from({ length: 10 }, (_, i) => String.fromCharCode(tiff.getUint8(at + i))).join('')
  const m = /^(\d{4}):(\d\d):(\d\d)$/.exec(text)
  if (!m) return null
  const iso = `${m[1]}-${m[2]}-${m[3]}`
  // Horloge de l'appareil jamais réglée, date inexistante ou dans le futur
  const real = toISODate(new Date(+m[1], +m[2] - 1, +m[3])) === iso
  return real && iso >= '1990-01-01' && iso <= toISODate() ? iso : null
}
