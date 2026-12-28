// Résumé des données de l'appli (séances, rangs, alimentation, poids, mensurations) joint aux demandes d'analyse
// par l'IA, pour que ses conseils s'appuient sur ce que l'utilisateur fait réellement.
import { workoutsToMarkdown, type ExportProfile } from './ai-export'
import { MUSCLE_LABELS } from './exercises-data'
import { sumNutrients, type MacroGoals } from './nutrition'
import { rankSnapshot } from './rank-standards'
import type { BodyProfile } from './stats'
import type { BodyWeight, Exercise, FoodEntry, Measurement, Workout } from './types'
import { formatNumber, toISODate } from './utils'

const DAY = 86_400_000
/** Fenêtres envoyées : assez pour juger d'une habitude, sans gonfler la demande */
export const TRAINING_DAYS = 28
export const NUTRITION_DAYS = 14
const MAX_WORKOUTS = 16

const MEASURE_LABELS: [keyof Measurement, string, string][] = [
  ['waist', 'tour de taille', 'cm'],
  ['chest', 'poitrine', 'cm'],
  ['shoulders', 'épaules', 'cm'],
  ['arm', 'bras', 'cm'],
  ['thigh', 'cuisse', 'cm'],
  ['hips', 'hanches', 'cm'],
  ['calf', 'mollet', 'cm'],
  ['neck', 'cou', 'cm'],
  ['bodyFat', 'masse grasse mesurée', '%'],
]

export interface CoachData {
  workouts: Workout[]
  exercises: Exercise[]
  profile: ExportProfile
  /** Gabarit pour les rangs ; absent sans pesée */
  body?: BodyProfile | null
  entries: FoodEntry[]
  goals: MacroGoals
  bodyweights: BodyWeight[]
  measurements: Measurement[]
  now?: number
}

/** Alimentation des derniers jours : moyenne des jours renseignés face aux objectifs, puis le détail par jour. */
function nutritionSection(entries: FoodEntry[], goals: MacroGoals, now: number): string[] {
  const from = toISODate(new Date(now - (NUTRITION_DAYS - 1) * DAY))
  const byDay = new Map<string, FoodEntry[]>()
  for (const e of entries) if (e.date >= from && e.date <= toISODate(new Date(now))) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e])
  if (!byDay.size) return ['## Alimentation', `Aucun repas enregistré sur les ${NUTRITION_DAYS} derniers jours.`]
  const days = [...byDay].sort((a, b) => a[0].localeCompare(b[0])).map(([date, list]) => ({ date, total: sumNutrients(list.map((e) => e.nutrients)) }))
  // La journée en cours n'est pas finie : elle ferait baisser la moyenne
  const today = toISODate(new Date(now))
  const finished = days.filter((d) => d.date !== today)
  const counted = finished.length ? finished : days
  const avg = (k: 'kcal' | 'protein' | 'carbs' | 'fat') => counted.reduce((n, d) => n + d.total[k], 0) / counted.length
  const r = (n: number) => formatNumber(n, 0)
  return [
    `## Alimentation (${NUTRITION_DAYS} derniers jours, ${days.length} jour${days.length > 1 ? 's' : ''} renseigné${days.length > 1 ? 's' : ''})`,
    `Objectifs par jour : ${r(goals.kcal)} kcal, protéines ${r(goals.protein)} g, glucides ${r(goals.carbs)} g, lipides ${r(goals.fat)} g.`,
    `Moyenne des jours renseignés : ${r(avg('kcal'))} kcal, protéines ${r(avg('protein'))} g, glucides ${r(avg('carbs'))} g, lipides ${r(avg('fat'))} g.`,
    'Un jour très en dessous de l’objectif est souvent un jour mal renseigné plutôt qu’un jour de restriction.',
    ...days.map(
      (d) => `- ${d.date}${d.date === today ? ' (journée en cours)' : ''} : ${r(d.total.kcal)} kcal, P ${r(d.total.protein)} g, G ${r(d.total.carbs)} g, L ${r(d.total.fat)} g`,
    ),
  ]
}

function bodySection(bodyweights: BodyWeight[], measurements: Measurement[], now: number): string[] {
  const lines: string[] = []
  const bw = [...bodyweights].sort((a, b) => a.date.localeCompare(b.date))
  const last = bw.at(-1)
  if (last) {
    const monthAgo = toISODate(new Date(now - 30 * DAY))
    const ref = bw.filter((b) => b.date <= monthAgo).at(-1) ?? bw[0]
    let line = `Poids : ${formatNumber(last.weight)} kg le ${last.date}`
    if (ref !== last) line += ` (${formatNumber(ref.weight)} kg le ${ref.date}, soit ${last.weight >= ref.weight ? '+' : ''}${formatNumber(last.weight - ref.weight)} kg)`
    lines.push(`${line}.`)
  }
  const ms = [...measurements].sort((a, b) => a.date.localeCompare(b.date))
  const parts: string[] = []
  for (const [key, label, unit] of MEASURE_LABELS) {
    const xs = ms.filter((m) => m[key] != null)
    const cur = xs.at(-1)
    if (!cur) continue
    const first = xs[0]
    const delta = xs.length > 1 ? (cur[key] as number) - (first[key] as number) : 0
    parts.push(`${label} ${formatNumber(cur[key] as number)} ${unit}${xs.length > 1 ? ` (${delta >= 0 ? '+' : ''}${formatNumber(delta)} depuis le ${first.date})` : ''}`)
  }
  if (parts.length) lines.push(`Mensurations : ${parts.join(', ')}.`)
  return lines.length ? ['## Poids et mensurations', ...lines] : []
}

/** Texte complet joint à une analyse : séances récentes, niveau de force, alimentation, poids et mensurations. */
export function coachContext(d: CoachData): string {
  const now = d.now ?? Date.now()
  const exMap = new Map(d.exercises.map((e) => [e.id, e]))
  const done = d.workouts.filter((w) => w.status === 'done')
  const recent = done
    .filter((w) => w.startedAt >= now - TRAINING_DAYS * DAY)
    .sort((a, b) => a.startedAt - b.startedAt)
    .slice(-MAX_WORKOUTS)
  const out: string[] = []

  if (recent.length) {
    out.push(workoutsToMarkdown({ workouts: recent, exMap, profile: d.profile, periodLabel: `${TRAINING_DAYS} derniers jours`, periodDays: TRAINING_DAYS, withPrompt: false, now }))
  } else {
    out.push('# Séances', `Aucune séance enregistrée sur les ${TRAINING_DAYS} derniers jours.`)
  }

  if (d.body) {
    const snap = rankSnapshot(d.exercises, done, d.body)
    const ranked = [...snap.byExercise.values()].sort((a, b) => b.rank.score - a.rank.score).slice(0, 20)
    if (ranked.length) {
      out.push(
        '',
        '## Niveau de force (rangs de l’appli, de Bronze à Challenger, corrigés du sexe, du poids, de la taille et de l’âge)',
        ...(snap.overall ? [`Rang global : ${snap.overall.label}.`] : []),
        ...ranked.map((r) => `- ${r.ex.name} [${MUSCLE_LABELS[r.ex.muscle].toLowerCase()}] : ${r.rank.label}, 1RM estimé ${formatNumber(r.e1rm, 0)} kg`),
      )
    }
  }

  out.push('', ...nutritionSection(d.entries, d.goals, now))
  const body = bodySection(d.bodyweights, d.measurements, now)
  if (body.length) out.push('', ...body)
  return out.join('\n')
}
