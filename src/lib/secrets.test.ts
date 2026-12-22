import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SecretsPlugin } from './secrets'

const GEMINI = 'audujlift.geminiKey'
const STRAVA = 'audujlift.strava.audujlift'
let page: Record<string, string>
let file: string | undefined

/** Faux coffre Android ; `broken` : méthode en panne. */
const phone = (broken: Partial<SecretsPlugin> = {}): SecretsPlugin => ({
  load: async () => ({ value: file }),
  save: async ({ value }) => void (file = value),
  ...broken,
})
/** Nouveau démarrage de l'appli : module rechargé. */
const launch = async (plugin?: SecretsPlugin) => {
  vi.resetModules()
  const m = await import('./secrets')
  if (plugin) await m.initSecrets(plugin, 50)
  return m
}

beforeEach(() => {
  file = undefined
  page = Object.create(
    {},
    Object.fromEntries(
      Object.entries({
        getItem: (k: string) => page[k] ?? null,
        setItem: (k: string, v: string) => void (page[k] = v),
        removeItem: (k: string) => void delete page[k],
      }).map(([k, value]) => [k, { value, enumerable: false }]),
    ),
  )
  vi.stubGlobal('localStorage', page)
  Object.assign(page, { [GEMINI]: 'cle', [STRAVA]: '{"refreshToken":"x"}', 'audujlift.profiles': '[]' })
})

describe('accès hors de la sauvegarde Google', () => {
  it('déplace les accès dans le coffre Android et laisse la liste des profils', async () => {
    const s = await launch(phone())
    expect(Object.keys(page)).toEqual(['audujlift.profiles'])
    expect([s.getSecret(GEMINI), s.getSecret(STRAVA)]).toEqual(['cle', '{"refreshToken":"x"}'])
    s.setSecret(GEMINI, null)
    s.setSecret(STRAVA, 'a')
    s.setSecret(STRAVA, 'b')
    await vi.waitFor(() => expect(JSON.parse(file!)).toEqual({ [STRAVA]: 'b' }))
    const again = await launch(phone())
    expect([again.getSecret(GEMINI), again.getSecret(STRAVA)]).toEqual([null, 'b'])
    expect(Object.keys(page)).toEqual(['audujlift.profiles'])
  })

  it("ne perd aucun accès si le coffre est en panne, ne répond pas ou n'enregistre rien", async () => {
    for (const broken of [{ load: () => Promise.reject(new Error('absent')) }, { load: () => new Promise<never>(() => {}) }, { save: async () => {} }]) {
      const s = await launch(phone(broken))
      expect(s.getSecret(GEMINI)).toBe('cle')
      expect(page[GEMINI]).toBe('cle')
    }
  })

  it('garde le fonctionnement actuel sur le site', async () => {
    const s = await launch()
    s.setSecret(GEMINI, 'autre')
    expect(page[GEMINI]).toBe('autre')
    s.setSecret(GEMINI, null)
    expect(s.getSecret(GEMINI)).toBeNull()
  })
})
