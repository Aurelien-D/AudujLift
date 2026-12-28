// Analyse d'une photo d'assiette par Gemini (vision) : aliments visibles + poids estimés.
// Les calories et macros sont ensuite calculées par l'appli à partir de la table Ciqual.
import { getSecret, setSecret } from './secrets'
import { timeoutSignal } from './utils'

/** Modèle Gemini du palier gratuit ; le second prend le relais si le quota du premier est atteint. */
export const PLATE_MODEL = 'gemini-helium'
const FALLBACK_MODEL = 'gemini-3.5-flash-lite'
const API = 'https://generativelanguage.googleapis.com/v1beta/models'

const KEY = 'audujlift.geminiKey'
/** Ancienne clé Anthropic : plus utilisée, effacée de l'appareil dès qu'on enregistre ou efface une clé. */
const OLD_KEY = 'audujlift.anthropicKey'
const USAGE_KEY = 'audujlift.aiUsage'

// ---------- Clé d'API (sur l'appareil uniquement, hors sauvegardes) ----------

export function aiKey(): string | null {
  try {
    return getSecret(KEY) || null
  } catch {
    return null
  }
}
/** Une clé Google AI Studio : une suite de lettres, chiffres, tirets, sans espace (le format a changé en 2026, on ne vérifie pas le préfixe). */
export const looksLikeAiKey = (k: string) => /^[\w.-]{20,}$/.test(k.trim())
export const saveAiKey = (k: string) => {
  setSecret(KEY, k.trim())
  setSecret(OLD_KEY, null)
}
export const forgetAiKey = () => {
  setSecret(KEY, null)
  setSecret(OLD_KEY, null)
}
/** « AIza…a1b2 » */
export const maskKey = (k: string) => (k.length > 12 ? `${k.slice(0, 4)}…${k.slice(-4)}` : '…')

// ---------- Suivi de l'usage (le palier gratuit ne facture rien : on compte seulement les analyses) ----------

export interface AiUsage {
  month: string
  photos: number
}

const thisMonth = () => new Date().toISOString().slice(0, 7)

export function aiUsage(): AiUsage {
  try {
    const u = JSON.parse(localStorage.getItem(USAGE_KEY) ?? 'null') as AiUsage | null
    if (u && u.month === thisMonth()) return { month: u.month, photos: u.photos }
  } catch {
    /* rien */
  }
  return { month: thisMonth(), photos: 0 }
}

function recordUsage() {
  const u = aiUsage()
  localStorage.setItem(USAGE_KEY, JSON.stringify({ month: u.month, photos: u.photos + 1 }))
}

// ---------- Réponse structurée ----------

export interface PlateItem {
  /** Nom court affiché (« Riz blanc ») */
  name: string
  /** Nom générique façon table Ciqual, pour retrouver les valeurs officielles */
  query: string
  /** Poids estimé dans l'assiette (g, tel que servi) */
  grams: number
  confidence: 'high' | 'medium' | 'low'
  /** Estimation de l'IA pour 100 g, utilisée si aucun aliment Ciqual ne correspond */
  per100: { kcal: number; protein: number; carbs: number; fat: number }
}

export interface PlateAnalysis {
  items: PlateItem[]
  note: string
}

const NUM = { type: 'number' } as const

export const PLATE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items', 'note'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'query', 'grams', 'confidence', 'kcal_per_100g', 'protein_per_100g', 'carbs_per_100g', 'fat_per_100g'],
        properties: {
          name: { type: 'string' },
          query: { type: 'string' },
          grams: NUM,
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          kcal_per_100g: NUM,
          protein_per_100g: NUM,
          carbs_per_100g: NUM,
          fat_per_100g: NUM,
        },
      },
    },
    note: { type: 'string' },
  },
}

const SYSTEM = `Tu es diététicien. On te montre la photo d'un repas prise par l'utilisateur d'une appli de suivi nutritionnel française.

Identifie chaque aliment distinct visible dans l'assiette ou le bol, et estime le poids réellement présent en grammes, cuit et tel que servi. Appuie-toi sur les repères d'échelle (assiette plate d'environ 26 cm, bol, couverts, main, emballage). Ajoute les matières grasses ou sauces probables (huile, beurre, vinaigrette, mayonnaise) comme éléments séparés quand elles sont visibles ou très vraisemblables, avec une confiance « low » si tu les déduis.

Pour chaque aliment :
- name : nom court en français (« Riz blanc », « Blanc de poulet »).
- query : nom générique tel qu'il figure dans la table Ciqual de l'ANSES, sans marque (« Riz blanc, cuit », « Poulet, filet, sans peau, cuit », « Haricot vert, cuit », « Huile d'olive vierge extra »).
- grams : poids estimé.
- confidence : high, medium ou low selon ta certitude sur l'aliment et la portion.
- kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g : valeurs typiques pour 100 g de cet aliment tel que servi.

note : une phrase courte en français qui signale ce qui est incertain (sauce cachée, portion difficile à juger…). Si l'image ne montre pas de nourriture ou est inexploitable, renvoie une liste vide et explique pourquoi dans note.`

/** Lit le JSON renvoyé par le modèle ; il peut être coupé ou mal formé. */
export function parseAiJson<T>(text: string): T {
  try {
    return JSON.parse(text) as T
  } catch (e) {
    throw new Error('Réponse illisible de l’IA : réessaie.', { cause: e })
  }
}

/** Valide et borne la réponse JSON du modèle. */
export function parsePlateResponse(text: string): PlateAnalysis {
  const raw = parseAiJson<{
    items?: {
      name?: string
      query?: string
      grams?: number
      confidence?: string
      kcal_per_100g?: number
      protein_per_100g?: number
      carbs_per_100g?: number
      fat_per_100g?: number
    }[]
    note?: string
  }>(text)
  const clamp = (n: unknown, max: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0)
  const items: PlateItem[] = (raw.items ?? [])
    .filter((i) => i.name?.trim() && clamp(i.grams, 3000) > 0)
    .map((i) => ({
      name: i.name!.trim(),
      query: (i.query || i.name)!.trim(),
      grams: Math.round(clamp(i.grams, 3000)),
      confidence: i.confidence === 'high' || i.confidence === 'low' ? i.confidence : 'medium',
      per100: { kcal: clamp(i.kcal_per_100g, 950), protein: clamp(i.protein_per_100g, 100), carbs: clamp(i.carbs_per_100g, 100), fat: clamp(i.fat_per_100g, 100) },
    }))
  return { items, note: raw.note?.trim() ?? '' }
}

// ---------- Appel de l'API Gemini ----------

interface GeminiError {
  code?: number
  message?: string
  status?: string
  details?: { reason?: string }[]
}

/** Message affiché pour une réponse d'erreur de l'API (corps JSON `{ error }`, parfois enveloppé dans un tableau). */
export function geminiErrorMessage(httpStatus: number, body: unknown): string {
  const first = Array.isArray(body) ? (body[0] as unknown) : body
  const err = ((first as { error?: GeminiError } | null)?.error ?? {}) as GeminiError
  const reasons = (err.details ?? []).map((d) => d.reason)
  if (httpStatus === 401 || reasons.includes('API_KEY_INVALID')) return 'Clé d’API refusée : vérifie-la dans Profil.'
  if (httpStatus === 429) return 'Quota gratuit atteint : réessaie dans une minute, ou demain si la limite du jour est dépassée.'
  if (httpStatus === 402) return 'Le crédit prépayé de ce compte Google est épuisé.'
  if (httpStatus === 403) return 'Cette clé n’a pas accès à Gemini (clé bloquée ou restreinte, ou compte à vérifier). Regarde sur aistudio.google.com.'
  if (httpStatus === 404) return 'Modèle d’IA introuvable : mets l’appli à jour.'
  if (httpStatus === 400 && err.status === 'FAILED_PRECONDITION')
    return 'Le palier gratuit de Gemini n’est pas disponible pour ce compte : active la facturation sur aistudio.google.com.'
  if (httpStatus >= 400 && httpStatus < 500) return `Demande refusée par l’API : ${err.message ?? httpStatus}`
  return `Service d’IA indisponible (${httpStatus}). Réessaie plus tard.`
}

/** Texte de la réponse de `generateContent` (hors réflexion du modèle) ; lève une erreur lisible si elle est bloquée, tronquée ou vide. */
export function readGeminiResponse(body: unknown): string {
  const res = (body ?? {}) as {
    promptFeedback?: { blockReason?: string }
    candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[]
  }
  const cand = res.candidates?.[0]
  const reason = cand?.finishReason
  if (res.promptFeedback?.blockReason || (reason && reason !== 'STOP' && reason !== 'MAX_TOKENS'))
    throw new Error('L’IA n’a pas pu analyser cette photo. Essaie avec une autre photo.')
  if (reason === 'MAX_TOKENS') throw new Error('Réponse incomplète : réessaie.')
  const text = (cand?.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
  if (!text.trim()) throw new Error('Réponse vide : réessaie.')
  return text
}

/** Envoie une ou plusieurs photos (data URL) à Gemini avec une consigne et un schéma JSON ; renvoie le JSON de
 *  la réponse. Partagé par l'analyse d'assiette, la reconnaissance de produit et l'analyse du physique.
 *  Avec plusieurs photos, chacune peut porter une légende (« Vue de face »). */
export async function askVision(
  images: string | { dataUrl: string; label?: string }[],
  apiKey: string,
  opts: { system: string; schema: Record<string, unknown>; prompt: string; effort: 'low' | 'medium' },
  signal?: AbortSignal,
): Promise<string> {
  const parts = (typeof images === 'string' ? [{ dataUrl: images }] : images).flatMap((img: { dataUrl: string; label?: string }) => {
    const [head, data] = img.dataUrl.split(',')
    const mime_type = /image\/(png|webp|heic|heif)/.exec(head)?.[0] ?? 'image/jpeg'
    const image = { inline_data: { mime_type, data } }
    return img.label ? [{ text: img.label }, image] : [image]
  })
  const request = JSON.stringify({
    system_instruction: { parts: [{ text: opts.system }] },
    contents: [{ role: 'user', parts: [...parts, { text: opts.prompt }] }],
    generationConfig: {
      thinkingConfig: { thinkingLevel: opts.effort },
      responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: opts.schema } },
    },
  })

  // Appel direct depuis le navigateur : la clé appartient à l'utilisateur et reste sur son appareil.
  // Chaque modèle a son propre quota gratuit : si le premier est saturé ou indisponible, on tente le second.
  const models = [PLATE_MODEL, FALLBACK_MODEL]
  for (const [i, model] of models.entries()) {
    let res: Response
    try {
      res = await fetch(`${API}/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: request,
        signal: timeoutSignal(60_000, signal),
      })
    } catch (e) {
      if (signal?.aborted) throw e
      if ((e as Error).name === 'TimeoutError') {
        if (i < models.length - 1) continue
        throw new Error('L’IA met trop de temps à répondre. Réessaie dans un moment.', { cause: e })
      }
      throw new Error('Pas de connexion : l’analyse de photo nécessite Internet.', { cause: e })
    }
    const body: unknown = await res.json().catch(() => null)
    if (!res.ok) {
      const retry = res.status === 429 || res.status === 404 || res.status >= 500
      if (retry && i < models.length - 1) continue
      throw new Error(geminiErrorMessage(res.status, body))
    }
    recordUsage()
    return readGeminiResponse(body)
  }
  throw new Error('Service d’IA indisponible. Réessaie plus tard.')
}

/** Envoie la photo (data URL JPEG) à Gemini et renvoie les aliments reconnus. */
export async function analyzePlate(dataUrl: string, apiKey: string, signal?: AbortSignal): Promise<PlateAnalysis> {
  return parsePlateResponse(await askVision(dataUrl, apiKey, { system: SYSTEM, schema: PLATE_SCHEMA, prompt: 'Analyse ce repas.', effort: 'medium' }, signal))
}

/**
 * Choisit l'aliment Ciqual le plus cohérent avec l'estimation de l'IA parmi les candidats de la recherche
 * (évite par exemple « jambon de poulet » pour un filet de poulet rôti). Renvoie -1 si aucun ne colle :
 * l'estimation de l'IA est alors utilisée.
 */
export function pickCandidate(candidates: { per100: { kcal: number; protein: number; carbs: number; fat: number } }[], ai: PlateItem['per100']): number {
  let best = -1
  let bestScore = Infinity
  candidates.forEach((c, rank) => {
    const kcalGap = Math.abs(c.per100.kcal - ai.kcal)
    if (kcalGap > Math.max(40, ai.kcal * 0.35)) return
    const macroGap = Math.abs(c.per100.protein - ai.protein) + Math.abs(c.per100.carbs - ai.carbs) + Math.abs(c.per100.fat - ai.fat)
    const score = kcalGap / Math.max(ai.kcal, 50) + (0.5 * macroGap) / Math.max(ai.protein + ai.carbs + ai.fat, 10) + rank * 0.05
    if (score < bestScore) {
      bestScore = score
      best = rank
    }
  })
  return best
}
