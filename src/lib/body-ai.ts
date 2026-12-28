// Analyse du physique sur photos par Gemini (vision) : estimation visuelle de la masse grasse, développement
// musculaire zone par zone, posture, conseils. Ce n'est ni une mesure ni un avis médical.
import { askVision, parseAiJson } from './plate-ai'
import type { BodyAnalysis, BodyAreaNote, Goal, ProgressPhoto, Sex } from './types'

export const BODY_AREAS = ['Épaules', 'Pectoraux', 'Bras', 'Dos', 'Abdominaux', 'Fessiers', 'Cuisses', 'Mollets'] as const

export const POSE_CAPTION: Record<ProgressPhoto['pose'], string> = { front: 'Vue de face', side: 'Vue de profil', back: 'Vue de dos' }

export type BodyResult = Omit<BodyAnalysis, 'id' | 'date' | 'createdAt' | 'photoIds' | 'weight'> & { usable: boolean }

export interface BodyContext {
  sex: Sex
  age?: number
  heightCm?: number
  weight?: number
  goal?: Goal
  /** Physique visé, décrit librement par l'utilisateur */
  physiqueGoal?: string
  /** Résumé de l'analyse précédente, pour décrire l'évolution */
  previous?: { date: string; bodyFatLow: number; bodyFatHigh: number; weight?: number; summary: string; areas: BodyAreaNote[] }
  /** Données de l'appli (séances, rangs, alimentation, mensurations) : voir coach-context.ts */
  appData?: string
}

const STR = { type: 'string' } as const
const NUM = { type: 'number' } as const
const LIST = { type: 'array', items: STR } as const

export const BODY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['usable', 'body_fat_low', 'body_fat_high', 'summary', 'areas', 'strengths', 'improvements', 'posture', 'advice', 'progress', 'note'],
  properties: {
    usable: { type: 'boolean' },
    body_fat_low: NUM,
    body_fat_high: NUM,
    summary: STR,
    areas: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['area', 'score', 'comment'],
        properties: { area: { type: 'string', enum: [...BODY_AREAS] }, score: { type: 'integer' }, comment: STR },
      },
    },
    strengths: LIST,
    improvements: LIST,
    posture: STR,
    advice: LIST,
    progress: STR,
    note: STR,
  },
}

const SYSTEM = `Tu es préparateur physique. L'utilisateur d'une appli française de musculation t'envoie des photos de son propre corps pour suivre sa progression. Il a demandé cette analyse : réponds avec franchise et bienveillance, en le tutoyant, sans jugement sur son apparence.

À partir des photos (et de son profil), donne une appréciation visuelle :
- body_fat_low, body_fat_high : fourchette plausible de masse grasse en %, large de 3 à 5 points. C'est une estimation à l'œil, pas une mesure.
- summary : 2 ou 3 phrases sur le physique actuel (gabarit, niveau de développement, sèche ou prise de masse apparente).
- areas : une entrée pour chacune de ces zones : ${BODY_AREAS.join(', ')}. score de 1 (peu développé) à 5 (très développé) par rapport à un pratiquant de musculation ; 0 si la zone n'est pas visible sur les photos. comment : une phrase précise sur ce que tu vois.
- strengths : 2 à 4 points forts visibles.
- improvements : 2 à 4 zones à travailler en priorité, pour l'équilibre du physique.
- posture : ce que les photos laissent voir de la posture et de la symétrie (épaules, bassin, différence gauche/droite), ou « Rien de notable ». Ne pose aucun diagnostic.
- advice : 3 à 5 conseils d'entraînement ou de nutrition concrets, adaptés à son objectif. Si les données de son appli sont jointes (séances récentes, niveau de force, alimentation, mensurations), appuie chaque conseil dessus et chiffre-le : séries par semaine d'un muscle en retard, exercice précis à ajouter ou à renforcer, écart entre ses apports moyens et ses objectifs. Relie ce que tu vois sur les photos à ce que montrent ces données (un muscle peu développé et peu travaillé, par exemple). N'invente aucune donnée absente.
- Si l'utilisateur indique un physique visé (une silhouette, un acteur, un athlète), sers-t'en comme cap : dis dans summary où il en est par rapport à ce type de physique (gabarit, masse musculaire, taux de gras), oriente improvements et advice vers ce qui l'en rapproche le plus, et reste réaliste sur le temps nécessaire et sur ce qui dépend de la morphologie.
- progress : si une analyse précédente est fournie, 1 à 3 phrases sur l'évolution depuis ; sinon chaîne vide.
- note : ce qui limite la fiabilité (lumière, vêtements, angle, une seule vue…), ou chaîne vide.

Si les photos ne montrent pas une personne de façon exploitable, mets usable à false et explique pourquoi dans note. Ne commente jamais le visage ni l'identité de la personne. Tout le texte est en français.`

const GOAL_TEXT: Record<Goal, string> = { cut: 'perdre du gras', maintain: 'se maintenir', bulk: 'prendre du muscle' }

/** Texte envoyé avec les photos : profil et, s'il y en a une, analyse précédente. */
export function bodyPrompt(ctx: BodyContext): string {
  const who = [
    ctx.sex === 'female' ? 'Femme' : 'Homme',
    ctx.age ? `${ctx.age} ans` : '',
    ctx.heightCm ? `${ctx.heightCm} cm` : '',
    ctx.weight ? `${String(ctx.weight).replace('.', ',')} kg` : '',
    ctx.goal ? `objectif : ${GOAL_TEXT[ctx.goal] ?? ctx.goal}` : '',
  ].filter(Boolean)
  const lines = [`Profil : ${who.join(', ')}.`]
  const target = ctx.physiqueGoal?.replace(/\s+/g, ' ').trim()
  if (target) lines.push(`Physique que je vise : ${target}.`)
  const p = ctx.previous
  if (p) {
    lines.push(
      `Analyse précédente du ${p.date} : masse grasse estimée ${p.bodyFatLow}–${p.bodyFatHigh} %${p.weight ? `, ${String(p.weight).replace('.', ',')} kg` : ''}. ${p.summary}`,
      // 0 veut dire « non visible », pas « très faible »
      `Notes par zone : ${p.areas.map((a) => `${a.area} ${a.score ? `${a.score}/5` : 'non visible'}`).join(', ')}.`,
    )
  }
  if (ctx.appData) lines.push('', 'Données de mon appli de suivi :', ctx.appData, '')
  lines.push('Analyse mon physique.')
  return lines.join('\n')
}

const text = (s: unknown) => (typeof s === 'string' ? s.trim() : '')
const list = (xs: unknown) => (Array.isArray(xs) ? xs.map(text).filter(Boolean).slice(0, 6) : [])
const num = (n: unknown, min: number, max: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min)

/** Valide et borne la réponse JSON du modèle. */
export function parseBodyResponse(json: string): BodyResult {
  const raw = parseAiJson<Record<string, unknown>>(json)
  let low = Math.round(num(raw.body_fat_low, 3, 60))
  let high = Math.round(num(raw.body_fat_high, 3, 60))
  if (low > high) [low, high] = [high, low]
  const areas = (Array.isArray(raw.areas) ? (raw.areas as Record<string, unknown>[]) : [])
    .filter((a) => (BODY_AREAS as readonly string[]).includes(text(a.area)))
    .map((a) => ({ area: text(a.area), score: Math.round(num(a.score, 0, 5)), comment: text(a.comment) }))
  return {
    usable: raw.usable === true && areas.some((a) => a.score > 0),
    bodyFatLow: low,
    bodyFatHigh: high,
    summary: text(raw.summary),
    areas,
    strengths: list(raw.strengths),
    improvements: list(raw.improvements),
    posture: text(raw.posture),
    advice: list(raw.advice),
    progress: text(raw.progress),
    note: text(raw.note),
  }
}

/** Envoie les photos (une par vue) à Gemini et renvoie l'analyse. */
export async function analyzeBody(photos: Pick<ProgressPhoto, 'pose' | 'dataUrl'>[], ctx: BodyContext, apiKey: string, signal?: AbortSignal): Promise<BodyResult> {
  const images = photos.map((p) => ({ dataUrl: p.dataUrl, label: POSE_CAPTION[p.pose] }))
  return parseBodyResponse(await askVision(images, apiKey, { system: SYSTEM, schema: BODY_SCHEMA, prompt: bodyPrompt(ctx), effort: 'medium' }, signal))
}
