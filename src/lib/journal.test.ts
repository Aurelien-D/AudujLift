import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { searchCiqual } from './ciqual'
import { db, updateDay } from './db'
import { averageGoalKcal } from './nutrition'
import { productExists } from './off'
import { loadOnce, normalize, timeoutSignal } from './utils'

beforeEach(() => db.days.clear())
afterEach(() => vi.unstubAllGlobals())

describe('journal', () => {
  it('compte chaque verre, même en appuyant vite', async () => {
    await Promise.all([1, 2, 3, 4].map(() => updateDay('2026-01-05', (d) => ({ waterMl: d.waterMl + 250 }))))
    await updateDay('2026-01-05', () => ({ dayType: 'rest' }))
    expect(await db.days.get('2026-01-05')).toMatchObject({ waterMl: 1000, dayType: 'rest' })
  })

  it('compare la dépense à la moyenne des deux objectifs', () => {
    const goal = (kcal: number) => ({ kcal, protein: 150, carbs: 200, fat: 70, waterMl: 2000 })
    const s = { goals: goal(2700), restGoals: goal(2000), weeklyWorkoutGoal: 3 }
    expect(averageGoalKcal({ ...s, splitGoals: false })).toBe(2700)
    expect(averageGoalKcal({ ...s, splitGoals: true })).toBe(2300)
  })
})

describe("recherche d'aliments", () => {
  it('trouve « œuf » et les pluriels', async () => {
    expect(normalize('Œuf')).toBe('oeuf')
    for (const [q, name] of [
      ['œufs', /^oeuf/],
      ['bananes', /^banane/],
      ['pâtes', /^pate/],
    ] as const)
      expect(normalize((await searchCiqual(q))[0]?.name ?? ''), q).toMatch(name)
    expect((await searchCiqual('haricots verts')).some((f) => f.name.startsWith('Haricot vert'))).toBe(true)
  })
})

describe('réseau', () => {
  it('réessaie un chargement qui a échoué, puis garde le résultat', async () => {
    const load = vi.fn<() => Promise<number>>().mockRejectedValueOnce(new Error('hors ligne')).mockResolvedValue(7)
    const get = loadOnce(load)
    await expect(get()).rejects.toThrow('hors ligne')
    expect([await get(), await get()]).toEqual([7, 7])
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('abandonne après le délai ou quand on annule', async () => {
    const s = timeoutSignal(5)
    await new Promise((r) => setTimeout(r, 30))
    expect((s.reason as Error).name).toBe('TimeoutError')
    const c = new AbortController()
    const linked = timeoutSignal(60_000, c.signal)
    c.abort()
    expect(linked.aborted).toBe(true)
  })

  it('reconnaît une fiche Open Food Facts existante mais incomplète', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ status: 1, product: { code: '3017620422003' } })))
    expect(await productExists('3017620422003')).toBe(true)
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ status: 0 }), { status: 404 }))
    expect(await productExists('3017620422003')).toBe(false)
  })
})
