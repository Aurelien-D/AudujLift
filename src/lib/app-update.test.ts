import { describe, expect, it } from 'vitest'
import { isNewer, parseRelease } from './app-update'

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

describe('parseRelease', () => {
  const release = (tag: string, assets = [{ name: 'AudujLift.apk', browser_download_url: 'https://exemple.test/AudujLift.apk' }]) => ({
    tag_name: tag,
    body: ' Corrections. ',
    assets,
  })

  it('propose la mise à jour quand un APK plus récent est publié', () => {
    expect(parseRelease(release('v1.2.0'), '1.1.0')).toEqual({ version: '1.2.0', url: 'https://exemple.test/AudujLift.apk', notes: 'Corrections.' })
  })

  it('ne propose rien si la version n’est pas plus récente, ou sans APK', () => {
    expect(parseRelease(release('v1.1.0'), '1.1.0')).toBeNull()
    expect(parseRelease(release('v1.2.0', []), '1.1.0')).toBeNull()
    expect(parseRelease(release('v1.2.0', [{ name: 'notes.txt', browser_download_url: 'https://exemple.test/notes.txt' }]), '1.1.0')).toBeNull()
    expect(parseRelease(null, '1.1.0')).toBeNull()
  })
})
