import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./backup', () => ({ exportBackup: vi.fn(async () => new Blob(['{}'])), hasUserData: vi.fn(async () => true) }))
vi.mock('./native-file', () => ({ canWriteDocuments: vi.fn(async () => true), writeDocument: vi.fn(async () => {}), deleteDocument: vi.fn(async () => {}) }))

import { AUTO_BACKUP_KEEP, autoBackupDue, autoBackupHealthy, autoBackupState, runAutoBackup } from './auto-backup'
import { hasUserData } from './backup'
import { deleteDocument, writeDocument } from './native-file'

const DAY = 86400000
const now = Date.UTC(2026, 5, 1)

describe('autoBackupDue', () => {
  it('une fois par semaine', () => {
    expect(autoBackupDue({}, now)).toBe(true)
    expect(autoBackupDue({ at: now - 6 * DAY }, now)).toBe(false)
    expect(autoBackupDue({ at: now - 7 * DAY }, now)).toBe(true)
  })
  it('jamais si elle est coupée, et pas plus d’un essai par jour après un échec', () => {
    expect(autoBackupDue({ off: true }, now)).toBe(false)
    expect(autoBackupDue({ failedAt: now - DAY / 2 }, now)).toBe(false)
    expect(autoBackupDue({ failedAt: now - DAY }, now)).toBe(true)
  })
  it('repart si l’horloge du téléphone a reculé', () => {
    expect(autoBackupDue({ at: now + 90 * DAY }, now)).toBe(true)
  })
  it('n’est plus considérée comme fiable après deux semaines sans succès', () => {
    expect(autoBackupHealthy({ at: now - 8 * DAY }, now)).toBe(true)
    expect(autoBackupHealthy({ at: now - 15 * DAY }, now)).toBe(false)
    expect(autoBackupHealthy({ off: true, at: now }, now)).toBe(false)
  })
})

describe('runAutoBackup', () => {
  beforeEach(() => vi.clearAllMocks())

  it('n’écrit rien tant que l’appli est vide', async () => {
    vi.mocked(hasUserData).mockResolvedValueOnce(false)
    expect(await runAutoBackup()).toBe(false)
    expect(writeDocument).not.toHaveBeenCalled()
  })

  it('garde les dernières sauvegardes et n’efface rien quand l’écriture échoue', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    for (let i = 0; i <= AUTO_BACKUP_KEEP; i++) {
      vi.setSystemTime(now + i * 7 * DAY)
      expect(await runAutoBackup()).toBe(true)
    }
    const written = vi.mocked(writeDocument).mock.calls.map(([, path]) => path)
    expect(deleteDocument).toHaveBeenCalledExactlyOnceWith(written[0])
    expect(autoBackupState().files).toEqual(written.slice(1))

    vi.mocked(writeDocument).mockRejectedValueOnce(new Error('Plus de place'))
    expect(await runAutoBackup()).toBe(false)
    expect(deleteDocument).toHaveBeenCalledTimes(1)
    expect(autoBackupState()).toMatchObject({ error: 'Plus de place', files: written.slice(1) })
    vi.useRealTimers()
  })

  it('garde les semaines précédentes quand on appuie plusieurs fois sur « Maintenant »', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(now + 100 * DAY)
    await runAutoBackup()
    const weeks = autoBackupState().files!.slice(1)
    vi.mocked(deleteDocument).mockClear()
    for (let i = 0; i < 5; i++) {
      vi.setSystemTime(now + 107 * DAY + i * 60_000)
      await runAutoBackup(true)
    }
    expect(autoBackupState().files).toEqual([...weeks, vi.mocked(writeDocument).mock.lastCall![1]])
    expect(deleteDocument).toHaveBeenCalledTimes(1 + 4)
  })
})
