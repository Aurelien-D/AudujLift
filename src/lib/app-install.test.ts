import { beforeEach, expect, it, vi } from 'vitest'

const HOUR = 3600_000
const { install, files } = vi.hoisted(() => ({ install: vi.fn(), files: new Map<string, number>() }))
vi.mock('@capacitor/core', () => ({ registerPlugin: () => ({ install }) }))
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: {
    readdir: async () => ({ files: [...files].map(([name, mtime]) => ({ name, mtime, type: 'file' })) }),
    writeFile: async ({ path }: { path: string }) => void files.set(path, Date.now()),
    deleteFile: async ({ path }: { path: string }) => void files.delete(path),
  },
}))
vi.mock('./native-file', async (original) => ({ ...(await original<typeof import('./native-file')>()), blobToBase64: async () => 'QQ==' }))
import { downloadAndInstall } from './app-install'

const update = (version: string) => ({ version, url: 'https://exemple.test/a.apk', notes: '' })
const download = vi.fn(async () => new Response('apk'))
beforeEach(() => {
  vi.stubGlobal('fetch', download)
  vi.clearAllMocks()
  files.clear()
})

it("ne retélécharge pas la mise à jour après l'autorisation d'installer", async () => {
  const steps: string[] = []
  install.mockResolvedValueOnce({ status: 'permission' }).mockResolvedValue({ status: 'installer' })
  await downloadAndInstall(update('2.0.0'), (s) => steps.push(s.step))
  await downloadAndInstall(update('2.0.0'), (s) => steps.push(s.step))
  expect(download).toHaveBeenCalledTimes(1)
  expect(steps.at(-1)).toBe('installer')
})

it('retélécharge si Android a vidé le cache entre-temps', async () => {
  install.mockResolvedValueOnce({ status: 'permission' }).mockRejectedValueOnce(new Error('introuvable')).mockResolvedValue({ status: 'installer' })
  await downloadAndInstall(update('2.1.0'), () => {})
  await downloadAndInstall(update('2.1.0'), () => {})
  expect(download).toHaveBeenCalledTimes(2)
})

it("efface les anciens fichiers de l'appli, pas les récents ni ceux des autres", async () => {
  files.set('AudujLift-1.2.0.apk', Date.now() - 48 * HOUR)
  files.set('programme-audujlift-2026-12-01.csv', Date.now() - 2 * HOUR)
  files.set('audujlift-2026-12-28.json', Date.now() - 1000)
  files.set('autre.tmp', 0)
  install.mockResolvedValue({ status: 'installer' })
  await downloadAndInstall(update('2.2.0'), () => {})
  expect([...files.keys()].sort()).toEqual(['AudujLift-2.2.0.apk', 'audujlift-2026-12-28.json', 'autre.tmp'])
})
