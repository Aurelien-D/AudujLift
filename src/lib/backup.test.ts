import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// localStorage doit exister avant le chargement de profiles.ts et db.ts
const store = vi.hoisted(() => {
  const m = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) })
  return m
})

import { describeRestore, exportBackup, hasUserData, readBackup, restoreBackup } from './backup'
import { AudujLiftDB, db } from './db'
import { dbNameFor, listProfiles, type Profile } from './profiles'

const PAUL: Profile = { id: 'default', name: 'Paul', color: '#007AFF' }
const JULIE: Profile = { id: 'julie-1', name: 'Julie', color: '#FF2D55' }
const setProfiles = (list: Profile[]) => store.set('audujlift.profiles', JSON.stringify(list))
const weight = (w: number) => ({ id: 'p', date: '2026-06-01', weight: w })

async function julie<T>(fn: (d: AudujLiftDB) => Promise<T>): Promise<T> {
  const d = new AudujLiftDB(dbNameFor(JULIE.id))
  try {
    return await fn(d)
  } finally {
    d.close()
  }
}

beforeEach(async () => {
  store.clear()
  setProfiles([PAUL, JULIE])
  await db.bodyweights.clear()
  await julie((d) => d.bodyweights.clear())
})

describe('sauvegarde de tous les profils', () => {
  it('restaure chaque profil dans sa propre base, même sur un téléphone neuf', async () => {
    await db.bodyweights.put(weight(80))
    await julie((d) => d.bodyweights.put(weight(60)))
    const file = await exportBackup()

    // Téléphone neuf : un seul profil, vide
    store.clear()
    await db.bodyweights.clear()
    await julie((d) => d.delete())

    await restoreBackup(await readBackup(file))
    expect(listProfiles()).toEqual([PAUL, JULIE])
    expect((await db.bodyweights.toArray()).map((b) => b.weight)).toEqual([80])
    expect(await julie(async (d) => (await d.bodyweights.toArray()).map((b) => b.weight))).toEqual([60])
  })

  it('ne touche pas aux profils absents de la sauvegarde', async () => {
    setProfiles([PAUL])
    const file = await exportBackup()
    setProfiles([PAUL, JULIE])
    await julie((d) => d.bodyweights.put(weight(60)))
    await restoreBackup(await readBackup(file))
    expect(listProfiles()).toEqual([PAUL, JULIE])
    expect(await julie((d) => d.bodyweights.count())).toBe(1)
  })

  it("importe encore les anciennes sauvegardes d'un seul profil, dans le profil actif", async () => {
    const old = new Blob([JSON.stringify({ app: 'AudujLift', version: 1, exportedAt: '2026-06-01T10:00:00Z', data: { bodyweights: [weight(75)] } })])
    await restoreBackup(await readBackup(old))
    expect((await db.bodyweights.toArray()).map((b) => b.weight)).toEqual([75])
    expect(listProfiles()).toEqual([PAUL, JULIE])
  })

  it('refuse un fichier étranger, tronqué ou plus récent', async () => {
    const text = await (await exportBackup()).text()
    await expect(readBackup(new Blob(['{"app":"Autre"}']))).rejects.toThrow("n'est pas une sauvegarde")
    await expect(readBackup(new Blob([text.slice(0, -10)]))).rejects.toThrow("n'est pas une sauvegarde")
    await expect(readBackup(new Blob(['{"app":"AudujLift","version":2,"profiles":[{"data":{}}]}']))).rejects.toThrow('abîmée')
    await expect(readBackup(new Blob(['{"app":"AudujLift","version":3}']))).rejects.toThrow('plus récente')
  })

  it("annonce ce qui sera remplacé, y compris le profil d'une autre personne", () => {
    const b = {
      profiles: [
        { profile: PAUL, data: {} },
        { profile: JULIE, data: {} },
      ],
    }
    expect(describeRestore(b, [{ ...PAUL, name: 'Marc' }])).toBe('« Marc » sera remplacé par « Paul ».\n« Julie » sera ajouté.')
    expect(describeRestore({ profiles: [{ data: {} }] }, [PAUL])).toContain('profil actif')
  })

  it("repère des données dans n'importe quel profil", async () => {
    expect(await hasUserData()).toBe(false)
    await julie((d) => d.bodyweights.put(weight(60)))
    expect(await hasUserData()).toBe(true)
  })
})
