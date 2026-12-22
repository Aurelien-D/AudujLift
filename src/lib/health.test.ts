import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => {
  const m = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) })
  return { status: vi.fn(), connect: vi.fn(), open: vi.fn(), read: vi.fn() }
})
vi.mock('@capacitor/core', () => ({ registerPlugin: () => native }))

import { exportBackup, readBackup, restoreBackup } from './backup'
import { db } from './db'
import { average, connectHealth, deleteWeight, disconnectHealth, formatSleep, healthState, isHealthLinked, saveReading, syncHealth, type HealthReading } from './health'

const reading = (r: Partial<HealthReading> = {}): HealthReading => ({ granted: ['steps', 'sleep', 'weight'], steps: {}, sleep: {}, weight: {}, ...r })
const weights = async () => (await db.bodyweights.orderBy('date').toArray()).map((w) => [w.date, w.weight, w.source])

beforeEach(async () => {
  vi.clearAllMocks()
  disconnectHealth()
  await Promise.all([db.health.clear(), db.bodyweights.clear()])
  native.connect.mockResolvedValue({ availability: 'ok', granted: ['steps', 'sleep', 'weight'] })
  native.read.mockResolvedValue(reading())
})

describe('données reçues de Health Connect', () => {
  it('range pas et sommeil par jour, sans effacer ce qui manque ensuite', async () => {
    await saveReading(reading({ steps: { '2026-06-01': 8000, '2026-06-02': 100 }, sleep: { '2026-06-01': 420, '2026-06-02': 0 } }))
    await saveReading(reading({ steps: { '2026-06-02': 9000 } }))
    expect(await db.health.toArray()).toEqual([
      { date: '2026-06-01', steps: 8000, sleepMin: 420 },
      { date: '2026-06-02', steps: 9000 },
    ])
  })

  it('ajoute les pesées de la balance sans toucher à celles saisies à la main', async () => {
    await db.bodyweights.add({ id: 'm', date: '2026-06-01', weight: 80 })
    await saveReading(reading({ weight: { '2026-06-01': 81.2, '2026-06-02': 79.8499, '2026-06-03': 5 } }))
    expect(await weights()).toEqual([
      ['2026-06-01', 80, undefined],
      ['2026-06-02', 79.8, 'health'],
    ])
    await saveReading(reading({ weight: { '2026-06-02': 79.6 } }))
    expect((await weights())[1]).toEqual(['2026-06-02', 79.6, 'health'])
  })

  it('ne fait pas revenir une pesée supprimée, même après une nouvelle lecture ou une restauration', async () => {
    const r = reading({ steps: { '2026-06-02': 9000 }, weight: { '2026-06-02': 79.8 } })
    await saveReading(r)
    await deleteWeight((await db.bodyweights.toArray())[0].id)
    await saveReading(reading({ ...r, steps: { '2026-06-02': 9500 } }))
    expect(await weights()).toEqual([])
    const file = await exportBackup()
    await db.health.clear()
    await restoreBackup(await readBackup(file))
    await saveReading(r)
    expect(await weights()).toEqual([])
    expect((await db.health.get('2026-06-02'))?.weightIgnored).toBe(true)
  })
})

describe('liaison', () => {
  it('ne lit rien tant que le profil n’est pas relié, puis au plus tous les quarts d’heure', async () => {
    await syncHealth(true)
    expect(native.read).not.toHaveBeenCalled()
    await connectHealth()
    expect(isHealthLinked()).toBe(true)
    await syncHealth()
    expect(native.read).toHaveBeenCalledTimes(1)
    await syncHealth(true)
    expect(native.read).toHaveBeenCalledTimes(2)
  })

  it('reste déconnecté si tout est refusé, et signale une lecture en échec sans perdre la liaison', async () => {
    native.connect.mockResolvedValueOnce({ availability: 'ok', granted: [] })
    await connectHealth()
    expect(isHealthLinked()).toBe(false)
    native.read.mockRejectedValueOnce(new Error('occupé'))
    await connectHealth()
    expect(healthState()).toMatchObject({ profile: 'audujlift', error: 'occupé' })
    await syncHealth()
    expect(healthState().error).toBeUndefined()
  })

  it('ne se rétablit pas si on déconnecte pendant une lecture', async () => {
    await connectHealth()
    native.read.mockImplementationOnce(async () => (disconnectHealth(), reading()))
    await syncHealth(true)
    expect(isHealthLinked()).toBe(false)
  })
})

it('moyennes et durées', () => {
  expect(average([{ date: 'a', steps: 10 }, { date: 'b' }, { date: 'c', steps: 20 }], 'steps')).toBe(15)
  expect(average([{ date: 'b' }], 'sleepMin')).toBeUndefined()
  expect([formatSleep(425), formatSleep(59.8), formatSleep(479.6)]).toEqual(['7 h 05', '1 h 00', '8 h 00'])
})
