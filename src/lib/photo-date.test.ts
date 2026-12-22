import { describe, expect, it } from 'vitest'
import { photoDate } from './photo-date'

/** Début d'un JPEG d'appareil photo : bloc JFIF, puis EXIF avec la date de prise de vue. */
export function jpegWithDate(date: string, little = true): Blob {
  const v = new DataView(new ArrayBuffer(100))
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)))
  v.setUint16(0, 0xffd8)
  v.setUint16(2, 0xffe0) // JFIF, 4 octets
  v.setUint16(4, 4)
  v.setUint16(8, 0xffe1)
  v.setUint16(10, 90)
  text(12, 'Exif\0\0')
  const t = 18
  text(t, little ? 'II' : 'MM')
  v.setUint16(t + 2, 42, little)
  v.setUint32(t + 4, 8, little)
  const entry = (dir: number, tag: number, value: number) => {
    v.setUint16(t + dir, 1, little)
    v.setUint16(t + dir + 2, tag, little)
    v.setUint32(t + dir + 10, value, little)
  }
  entry(8, 0x8769, 26)
  entry(26, 0x9003, 44)
  text(t + 44, `${date} 08:30:00\0`)
  return new Blob([v.buffer], { type: 'image/jpeg' })
}

describe('photoDate', () => {
  it('lit la date de prise de vue, dans les deux ordres d’octets', async () => {
    expect(await photoDate(jpegWithDate('2025:03:09'))).toBe('2025-03-09')
    expect(await photoDate(jpegWithDate('2025:03:09', false))).toBe('2025-03-09')
  })
  it('ignore une date impossible, future ou absente', async () => {
    for (const d of ['0000:00:00', '2025:02:31', '2999:01:01', '1980:01:01', 'inconnue!!']) expect(await photoDate(jpegWithDate(d))).toBeNull()
    for (const b of [new Blob([]), new Blob(['PNG…']), jpegWithDate('2025:03:09').slice(0, 40), new Blob([new Uint8Array([255, 216, 255, 218, 0, 4, 0, 0])])])
      expect(await photoDate(b)).toBeNull()
  })
})
