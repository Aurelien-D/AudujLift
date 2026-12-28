// Fichiers du dossier caché de l'appli dans Google Drive (« appDataFolder »).
import { driveToken, dropToken, SignInNeeded } from './drive-auth'

const API = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'

export interface DriveFile {
  id: string
  name: string
  modifiedTime: string
  appProperties?: Record<string, string>
}

async function explain(res: Response): Promise<string> {
  const text = await res.text().catch(() => '')
  if (/accessNotConfigured|SERVICE_DISABLED/.test(text)) return "L'API Google Drive n'est pas activée dans ton projet Google"
  if (/storageQuotaExceeded/.test(text)) return 'Ton Google Drive est plein'
  if (/insufficientPermissions|insufficientScopes|ACCESS_TOKEN_SCOPE_INSUFFICIENT/.test(text)) return "L'accès à Google Drive n'a pas été accordé"
  return `Google Drive ne répond pas (erreur ${res.status})`
}

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const token = await driveToken(false)
    let res: Response
    try {
      res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } })
    } catch (e) {
      throw new Error('Pas de connexion à Google Drive', { cause: e })
    }
    if (res.ok) return res
    if (res.status === 401) {
      await dropToken(token)
      if (attempt === 0) continue
      throw new SignInNeeded()
    }
    if (init.method === 'DELETE' && res.status === 404) return res
    throw new Error(await explain(res))
  }
}

export async function listFiles(): Promise<DriveFile[]> {
  const files: DriveFile[] = []
  let page: string | undefined
  do {
    const q = new URLSearchParams({ spaces: 'appDataFolder', pageSize: '1000', fields: 'nextPageToken,files(id,name,modifiedTime,appProperties)' })
    if (page) q.set('pageToken', page)
    const body = (await (await call(`${API}?${q}`)).json()) as { files?: DriveFile[]; nextPageToken?: string }
    files.push(...(body.files ?? []))
    page = body.nextPageToken
  } while (page)
  return files
}

/** Crée un fichier, ou remplace le contenu de `id`. */
export async function uploadFile(name: string, content: Blob, { id, appProperties }: { id?: string; appProperties?: Record<string, string> } = {}) {
  const boundary = `audujlift-${crypto.randomUUID()}`
  const meta = id ? { name, appProperties } : { name, appProperties, parents: ['appDataFolder'] }
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`,
    content,
    `\r\n--${boundary}--`,
  ])
  await call(`${UPLOAD}${id ? `/${id}` : ''}?uploadType=multipart`, {
    method: id ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  })
}

export const downloadFile = async (id: string): Promise<Blob> => (await call(`${API}/${id}?alt=media`)).blob()

export const deleteFile = async (id: string): Promise<void> => void (await call(`${API}/${id}`, { method: 'DELETE' }))
