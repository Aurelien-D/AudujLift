// Accès personnels (clé Gemini, Strava, compte Open Food Facts).
// Sur le site : dans le navigateur. Dans l'appli Android : dans un dossier exclu de la sauvegarde Google, car le stockage
// de la page (localStorage) y part en entier, avec la liste des profils qu'il faut, elle, garder.
import { registerPlugin } from '@capacitor/core'

export interface SecretsPlugin {
  load(): Promise<{ value?: string }>
  save(o: { value: string }): Promise<void>
}

const isSecret = (key: string) => ['audujlift.geminiKey', 'audujlift.anthropicKey', 'audujlift.offAccount'].includes(key) || key.startsWith('audujlift.strava.')

/** Contenu du coffre Android ; null sur le site, ou si le coffre ne répond pas (on garde alors localStorage). */
let vault: Record<string, string> | null = null
let plugin: SecretsPlugin | undefined
let queue: Promise<unknown> = Promise.resolve()

/** À attendre avant d'afficher l'appli Android : ouvre le coffre et y déplace les accès encore dans localStorage. */
export async function initSecrets(p: SecretsPlugin = registerPlugin<SecretsPlugin>('Secrets'), timeoutMs = 2000) {
  const open = async () => {
    const read = async () => JSON.parse((await p.load()).value ?? '{}') as Record<string, string>
    const stored = await read()
    const old = Object.keys(localStorage).filter(isSecret)
    if (!old.length) return stored
    const merged = { ...stored }
    for (const key of old) merged[key] = localStorage.getItem(key)!
    await p.save({ value: JSON.stringify(merged) })
    // Relu avant d'effacer l'original : un accès ne doit jamais disparaître des deux côtés
    const saved = await read()
    return old.every((key) => saved[key] === merged[key]) ? saved : null
  }
  const opened = await Promise.race([open().catch(() => null), new Promise<null>((r) => setTimeout(r, timeoutMs, null))])
  if (!opened) return
  plugin = p
  vault = opened
  for (const key of Object.keys(localStorage).filter(isSecret)) localStorage.removeItem(key)
}

export function getSecret(key: string): string | null {
  return vault ? (vault[key] ?? null) : localStorage.getItem(key)
}

/** Enregistre un accès, ou l'efface avec `null`. */
export function setSecret(key: string, value: string | null) {
  if (!vault) {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    return
  }
  if (value === null) delete vault[key]
  else vault[key] = value
  const content = JSON.stringify(vault)
  // L'une après l'autre : la dernière valeur enregistrée est bien la dernière écrite
  queue = queue.then(() => plugin!.save({ value: content })).catch(() => {})
}
