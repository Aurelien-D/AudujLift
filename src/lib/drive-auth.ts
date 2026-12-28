// Accès à Google Drive, limité au dossier caché de l'appli : elle ne voit aucun autre fichier.
// Appli Android : Google Play Services (DriveAuthPlugin.java). Site : fenêtre de connexion de Google, valable une heure.
import { registerPlugin } from '@capacitor/core'

const SCOPE = 'https://www.googleapis.com/auth/drive.appdata'

/** La connexion doit être faite ou refaite par l'utilisateur, sur appui d'un bouton. */
export class SignInNeeded extends Error {
  constructor() {
    super('Connexion à Google à refaire')
  }
}

// ---------- Appli Android ----------

interface DriveAuthPlugin {
  authorize(o: { ask: boolean }): Promise<{ token: string }>
  forget(o: { token: string }): Promise<void>
}
const native = registerPlugin<DriveAuthPlugin>('DriveAuth')

const NATIVE_ERRORS: Record<string, string> = {
  CANCELED: 'Connexion à Google annulée',
  NETWORK: 'Pas de connexion internet',
  SETUP: "Google ne reconnaît pas l'appli : vérifie le client Android de ton projet Google (nom du package et empreinte SHA-1)",
}

async function nativeToken(ask: boolean): Promise<string> {
  try {
    return (await native.authorize({ ask })).token
  } catch (e) {
    const { code, message } = e as { code?: string; message?: string }
    if (code === 'SIGN_IN') throw new SignInNeeded()
    throw new Error(NATIVE_ERRORS[code ?? ''] ?? (message || 'Connexion à Google impossible'), { cause: e })
  }
}

// ---------- Site ----------

const CLIENT_KEY = 'audujlift.googleClientId'
const TOKEN_KEY = 'audujlift.googleToken'

export const googleClientId = () => localStorage.getItem(CLIENT_KEY) ?? ''
export const isClientId = (v: string) => /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(v)
export function setGoogleClientId(v: string) {
  localStorage.setItem(CLIENT_KEY, v)
  sessionStorage.removeItem(TOKEN_KEY)
}

interface TokenResponse {
  access_token?: string
  expires_in?: number | string
  scope?: string
  error?: string
}
interface GoogleAccounts {
  oauth2: {
    initTokenClient(o: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback: (e: { type?: string }) => void }): {
      requestAccessToken(o?: { prompt?: string }): void
    }
  }
}
declare global {
  interface Window {
    google?: { accounts?: GoogleAccounts }
  }
}

let script: Promise<GoogleAccounts> | undefined

/** Charge la connexion de Google. À appeler d'avance : la fenêtre doit s'ouvrir juste après l'appui, sinon le navigateur la bloque. */
export function loadGoogle(): Promise<GoogleAccounts> {
  script ??= new Promise<GoogleAccounts>((resolve, reject) => {
    const el = document.createElement('script')
    el.src = 'https://accounts.google.com/gsi/client'
    el.onload = () => (window.google?.accounts ? resolve(window.google.accounts) : reject(new Error('Connexion à Google impossible')))
    el.onerror = () => reject(new Error('Connexion à Google impossible : vérifie ta connexion internet ou ton bloqueur de publicités'))
    document.head.append(el)
  }).catch((e) => {
    script = undefined
    throw e
  })
  return script
}

function savedToken(): string | undefined {
  try {
    const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null') as { token: string; until: number } | null
    return t && t.until > Date.now() ? t.token : undefined
  } catch {
    return undefined
  }
}

async function webToken(ask: boolean): Promise<string> {
  const saved = savedToken()
  if (saved) return saved
  if (!ask) throw new SignInNeeded()
  const accounts = await loadGoogle()
  return new Promise((resolve, reject) => {
    accounts.oauth2
      .initTokenClient({
        client_id: googleClientId(),
        scope: SCOPE,
        callback: (r) => {
          if (r.error || !r.access_token) return reject(new Error(r.error === 'access_denied' ? 'Accès à Google Drive refusé' : 'Connexion à Google impossible'))
          if (!r.scope?.split(' ').includes(SCOPE)) return reject(new Error("L'accès à Google Drive n'a pas été coché : recommence et accepte-le"))
          // Une minute de marge avant l'expiration
          sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: r.access_token, until: Date.now() + (Number(r.expires_in) || 3600) * 1000 - 60_000 }))
          resolve(r.access_token)
        },
        error_callback: (e) =>
          reject(new Error(e.type === 'popup_failed_to_open' ? 'Le navigateur a bloqué la fenêtre de Google : autorise-la, puis réessaie' : 'Connexion à Google annulée')),
      })
      .requestAccessToken({ prompt: '' })
  })
}

/** `ask` : lancé par un appui, Google peut demander l'autorisation. Sinon, échoue avec `SignInNeeded`. */
export const driveToken = (ask: boolean): Promise<string> => (__NATIVE__ ? nativeToken(ask) : webToken(ask))

/** Accès refusé par Google : il ne doit plus être réutilisé. */
export async function dropToken(token: string) {
  if (__NATIVE__) await native.forget({ token }).catch(() => {})
  else sessionStorage.removeItem(TOKEN_KEY)
}

/** Oublie la connexion de ce navigateur. */
export const signOut = () => sessionStorage.removeItem(TOKEN_KEY)
