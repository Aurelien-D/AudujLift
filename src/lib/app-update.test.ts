import { describe, expect, it } from 'vitest'
import { isNewer, parseLatest } from './app-update'

describe('isNewer', () => {
  it('compare les numéros de version, pas les textes', () => {
    expect(isNewer('1.10.0', '1.9.3')).toBe(true)
    expect(isNewer('v1.0.1', '1.0.0')).toBe(true)
    expect(isNewer('1.0.0', '1.0.0')).toBe(false)
    expect(isNewer('1.0', '1.0.0')).toBe(false)
    expect(isNewer('0.9.9', '1.0.0')).toBe(false)
    expect(isNewer('2', '1.9.9')).toBe(true)
  })
})

describe('parseLatest', () => {
  it('propose la mise à jour quand le site annonce une version plus récente', () => {
    expect(parseLatest({ version: 'v1.2.0', notes: ' Corrections. ' }, '1.1.0')).toEqual({
      version: '1.2.0',
      url: 'https://aurelien-d.github.io/AudujLift/android/AudujLift.apk?v=1.2.0',
      notes: 'Corrections.',
    })
  })

  it('ne propose rien si la version n’est pas plus récente ou si le fichier est invalide', () => {
    expect(parseLatest({ version: '1.1.0' }, '1.1.0')).toBeNull()
    expect(parseLatest({ notes: 'sans version' }, '1.1.0')).toBeNull()
    expect(parseLatest(null, '1.1.0')).toBeNull()
  })
})
