// Le téléphone envoie sa copie dans un faux Google Drive, puis un navigateur la relit.
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

interface Stored {
  id: string
  name: string
  modifiedTime: string
  appProperties?: Record<string, string>
  content: Blob
}
let files: Stored[] = []
let clock = Date.UTC(2027, 0, 1)
let requests: string[] = []
/** Réponse imposée à la prochaine requête */
let next: Response | undefined

const storage = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() }
}
const reload = vi.fn()
vi.stubGlobal('localStorage', storage())
vi.stubGlobal('sessionStorage', storage())
vi.stubGlobal('location', { hash: '', reload })
const page = { visibilityState: 'visible', addEventListener: (_: string, l: () => void) => void (onVisibility = l), removeEventListener() {} }
let onVisibility = () => {}
vi.stubGlobal('document', page)
vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} })

const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))

async function drive(input: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(input)
  const method = init.method ?? 'GET'
  requests.push(method)
  if ((init.headers as Record<string, string>).Authorization !== 'Bearer jeton') return new Response('', { status: 401 })
  if (next) {
    const r = next
    next = undefined
    return r
  }
  const id = /files\/(.+)$/.exec(url.pathname)?.[1]
  if (url.pathname.startsWith('/upload/')) {
    const body = init.body as Blob
    const boundary = /boundary=(.+)$/.exec((init.headers as Record<string, string>)['Content-Type'])![1]
    const text = Array.from(new Uint8Array(await body.arrayBuffer()), (b) => String.fromCharCode(b)).join('')
    const [, meta, media] = text.split(`--${boundary}`)
    const { parents, ...props } = JSON.parse(new TextDecoder().decode(bytes(meta.split('\r\n\r\n')[1]))) as Record<string, unknown>
    expect(parents).toEqual(id ? undefined : ['appDataFolder'])
    const start = media.indexOf('\r\n\r\n') + 4
    const content = new Blob([bytes(media.slice(start, -2))])
    const file = { ...files.find((f) => f.id === id), ...props, id: id ?? `f${++clock}`, content, modifiedTime: new Date((clock += 1000)).toISOString() } as Stored
    files = [...files.filter((f) => f.id !== id), file]
    return Response.json({ id: file.id })
  }
  if (method === 'DELETE') {
    files = files.filter((f) => f.id !== id)
    return new Response(null, { status: 204 })
  }
  if (id) return new Response(files.find((f) => f.id === id)!.content)
  // Par pages de 2, pour vérifier que toutes sont lues
  const from = Number(url.searchParams.get('pageToken') ?? 0)
  return Response.json({ files: files.slice(from, from + 2).map(({ content: _c, ...f }) => f), ...(from + 2 < files.length && { nextPageToken: String(from + 2) }) })
}
vi.stubGlobal('fetch', vi.fn(drive))

const signIn = () => sessionStorage.setItem('audujlift.googleToken', JSON.stringify({ token: 'jeton', until: Date.now() + 3_600_000 }))
/** Recharge l'appli, comme après une fermeture */
async function boot() {
  vi.resetModules()
  const [{ db }, sync, view, profiles, copy] = await Promise.all([import('./db'), import('./drive-sync'), import('./drive-view'), import('./profiles'), import('./drive-copy')])
  return { db, sync, view, profiles, copy }
}
const photo = (n: number) => ({ id: `photo:p${n}`, data: [`data:image/jpeg;base64,AAAA${n}`] })
const names = () => files.map((f) => f.name).sort()
const workout = (id: string, status: 'active' | 'done' = 'done') => ({ id, name: `Séance ${id}`, status, startedAt: Date.now(), exercises: [] })

async function phoneWithData() {
  const app = await boot()
  await app.db.workouts.bulkPut([workout('w1')])
  await app.db.photos.put({ id: 'p1', date: '2027-01-01', thumb: 'mini' } as never)
  await app.db.images.put(photo(1))
  return app
}

beforeEach(async () => {
  files = []
  requests = []
  next = undefined
  localStorage.clear()
  sessionStorage.clear()
  reload.mockClear()
  const { default: Dexie } = await import('dexie')
  for (const name of await Dexie.getDatabaseNames()) await Dexie.delete(name)
  signIn()
})

describe('envoi depuis le téléphone', () => {
  it('envoie les données et chaque photo une seule fois', async () => {
    const { db, sync } = await phoneWithData()
    expect(await sync.enableDrive(async () => false)).toBe(true)
    expect(names()).toHaveLength(2)
    expect(sync.driveState()).toMatchObject({ on: true, dirty: false })

    requests = []
    await db.workouts.put(workout('w2'))
    expect(sync.driveState().dirty).toBe(true)
    expect(await sync.sendNow()).toBe(true)
    // La liste, puis les données : la photo n'est pas renvoyée
    expect(requests).toEqual(['GET', 'PATCH'])

    await db.images.bulkPut([{ ...photo(1), data: ['data:nouvelle'] }, photo(2)])
    await sync.sendNow()
    // L'ancienne version de la photo est retirée
    expect(names().filter((n) => n.startsWith('image/'))).toHaveLength(2)
    await db.images.clear()
    await sync.sendNow()
    expect(names()).toEqual(['audujlift-donnees.json.gz'])
  })

  it('sans les photos, rien de visible ne part, miniatures comprises', async () => {
    const { db, sync, copy } = await phoneWithData()
    await db.foods.put({ id: 'a', name: 'Riz', thumb: 'mini', photos: ['data:x'] } as never)
    await sync.enableDrive(async () => false)
    sync.setDrivePhotos(false)
    await sync.sendNow()
    expect(names()).toEqual(['audujlift-donnees.json.gz'])
    const { data } = (await copy.unpackCopy(files[0].content)).profiles[0]
    expect(data.photos).toEqual([])
    expect(data.foods).toEqual([{ id: 'a', name: 'Riz' }])
  })

  it("n'envoie rien de lui-même pendant une séance, puis l'envoie en quittant l'appli une fois finie", async () => {
    const { db, sync, copy } = await phoneWithData()
    await sync.enableDrive(async () => false)
    const stop = sync.startDriveSync()
    const sent = async () => (await copy.unpackCopy(files.find((f) => f.name.startsWith('audujlift'))!.content)).profiles[0].data.workouts!.length
    const leave = async () => {
      page.visibilityState = 'hidden'
      onVisibility()
      await new Promise((r) => setTimeout(r, 150))
      page.visibilityState = 'visible'
    }
    await db.workouts.put(workout('w2', 'active'))
    requests = []
    await leave()
    expect(requests).toEqual([])
    // Envoi demandé à la main : la séance en cours n'en fait pas partie
    await sync.sendNow()
    expect(await sent()).toBe(1)

    await db.workouts.put(workout('w2'))
    await leave()
    expect(await sent()).toBe(2)
    stop()
  })

  it("ne remplace pas la copie d'un autre téléphone sans accord", async () => {
    const first = await phoneWithData()
    await first.sync.enableDrive(async () => false)
    const before = files.find((f) => f.name.startsWith('audujlift'))!.modifiedTime

    localStorage.clear()
    const second = await boot()
    const ask = vi.fn(async () => false)
    expect(await second.sync.enableDrive(ask)).toBe(false)
    expect(ask).toHaveBeenCalledOnce()
    expect(files.find((f) => f.name.startsWith('audujlift'))!.modifiedTime).toBe(before)

    // Avec accord, il prend la main, et le premier s'arrête au lieu de l'écraser
    expect(await second.sync.enableDrive(async () => true)).toBe(true)
    expect(await first.sync.sendNow()).toBe(false)
    expect(first.sync.driveState()).toMatchObject({ on: false })
    expect(first.sync.driveState().error).toMatch(/autre téléphone/)
  })

  it('garde ce qui attend quand Google refuse, et dit pourquoi', async () => {
    const { db, sync } = await phoneWithData()
    await sync.enableDrive(async () => false)
    await db.workouts.put(workout('w2'))
    next = new Response('{"error":{"errors":[{"reason":"storageQuotaExceeded"}]}}', { status: 403 })
    expect(await sync.sendNow()).toBe(false)
    expect(sync.driveState()).toMatchObject({ dirty: true, error: 'Ton Google Drive est plein' })
    expect(await sync.sendNow()).toBe(true)
    expect(sync.driveState()).toMatchObject({ dirty: false, error: undefined })
  })

  it('efface la copie de Drive à la demande', async () => {
    const { sync } = await phoneWithData()
    await sync.enableDrive(async () => false)
    await sync.disableDrive(true)
    expect(files).toEqual([])
    expect(sync.driveState().on).toBeUndefined()
  })
})

describe('consultation sur PC', () => {
  /** Envoie depuis un téléphone, puis ouvre un navigateur qui a déjà ses propres données. */
  async function pc() {
    const phone = await phoneWithData()
    await phone.sync.enableDrive(async () => false)
    localStorage.clear()
    await phone.db.workouts.put(workout('propre-au-pc'))
    const web = await boot()
    await web.view.refreshCopy(true)
    return { web, app: await boot() }
  }

  it('affiche la copie sans toucher aux données déjà dans ce navigateur, en lecture seule', async () => {
    const { app } = await pc()
    expect(reload).toHaveBeenCalledOnce()
    expect(app.db.name).toBe('audujlift.copie.default')
    expect(await app.db.workouts.toArray()).toMatchObject([{ id: 'w1' }])
    for (const write of [() => app.db.workouts.put(workout('x')), () => app.db.workouts.delete('w1'), () => app.db.workouts.clear()])
      await expect(write()).rejects.toThrow('Lecture seule')
    expect(await app.db.workouts.count()).toBe(1)

    // Les photos suivent après le rechargement
    await app.view.refreshCopy(false)
    expect((await app.db.images.get('photo:p1'))?.data).toEqual(photo(1).data)

    await app.view.leaveCopy()
    const back = await boot()
    expect(back.db.name).toBe('audujlift')
    expect((await back.db.workouts.toArray()).map((w) => w.id).sort()).toEqual(['propre-au-pc', 'w1'])
    const { default: Dexie } = await import('dexie')
    expect((await Dexie.getDatabaseNames()).filter((n) => n.includes('copie'))).toEqual([])
  })

  it('reprend ce qui a changé ou disparu, sans retélécharger le reste', async () => {
    const { app } = await pc()
    await app.view.refreshCopy(false)
    requests = []
    await app.view.refreshCopy(false)
    // Rien de neuf : seulement la liste
    expect(requests).toEqual(['GET'])

    const copy = await app.copy.unpackCopy(files.find((f) => f.name.startsWith('audujlift'))!.content)
    copy.profiles[0].data.workouts = [workout('w9')]
    copy.profiles.push({ profile: { id: 'autre', name: 'Autre', color: '#007AFF' }, data: { workouts: [workout('b')] } })
    const file = files.find((f) => f.name.startsWith('audujlift'))!
    files = [{ ...file, content: await app.copy.packCopy(copy), modifiedTime: new Date((clock += 1000)).toISOString() }]
    await app.view.refreshCopy(false)
    expect(await app.db.workouts.toArray()).toMatchObject([{ id: 'w9' }])
    expect(await app.db.images.count()).toBe(0)
    expect(app.profiles.listProfiles().map((p) => p.name)).toEqual(['Moi', 'Autre'])
  })

  it('laisse la copie en place si le fichier est abîmé ou absent', async () => {
    const { app } = await pc()
    const file = files.find((f) => f.name.startsWith('audujlift'))!
    files = [{ ...file, content: new Blob(['abîmé']), modifiedTime: new Date((clock += 1000)).toISOString() }]
    await app.view.refreshCopy(false)
    expect(await app.db.workouts.count()).toBe(1)
    files = []
    await app.view.refreshCopy(false)
    expect(await app.db.workouts.count()).toBe(1)
  })
})
