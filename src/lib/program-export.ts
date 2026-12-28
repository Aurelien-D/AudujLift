// Export du programme (les routines) : texte lisible à envoyer ou à imprimer, et tableau pour Excel ou Google Sheets.
import { EQUIPMENT_LABELS, MUSCLE_LABELS } from './exercises-data'
import { estimateDurationMin, formatRange } from './progression'
import type { Exercise, Routine, RoutineExercise, SetData, Workout } from './types'
import { formatClock, formatNumber } from './utils'

export const DEFAULT_FOLDER = 'Mes routines'
export const folderOf = (r: Pick<Routine, 'folder'>) => r.folder?.trim() || DEFAULT_FOLDER

/** Charge de travail la plus lourde de la dernière séance de chaque exercice (hors échauffement et semaine allégée). `workouts` : la plus récente d'abord. */
export function lastLoads(workouts: Workout[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const w of workouts)
    for (const e of w.exercises) {
      if (out.has(e.exerciseId) || e.deload) continue
      const best = Math.max(0, ...e.sets.filter((s) => s.done && s.type !== 'warmup').map((s) => s.weight ?? 0))
      if (best > 0) out.set(e.exerciseId, best)
    }
  return out
}

function setGoal(s: SetData, kind: Exercise['kind'], range: RoutineExercise['repRange']): string {
  if (kind === 'duration') return s.duration ? `${s.duration} s` : ''
  if (kind === 'cardio') return [s.distance ? `${formatNumber(s.distance, 2)} km` : '', s.duration ? `${Math.round(s.duration / 60)} min` : ''].filter(Boolean).join(' en ')
  if (range && s.type === 'normal') return `${formatRange(range)} reps`
  return s.reps ? `${s.reps} reps` : ''
}

const SET_NOTE: Record<SetData['type'], string> = { warmup: ' (échauffement)', normal: '', drop: ' (dégressive)', failure: " (jusqu'à l'échec)" }

/** « 1 × 10 reps (échauffement), 3 × 8–12 reps » : les séries identiques qui se suivent sont regroupées. */
export function setsSummary(e: Pick<RoutineExercise, 'sets' | 'repRange'>, kind: Exercise['kind']): string {
  const groups: { n: number; goal: string; type: SetData['type'] }[] = []
  for (const s of e.sets) {
    const goal = setGoal(s, kind, e.repRange)
    const last = groups.at(-1)
    if (last?.goal === goal && last.type === s.type) last.n++
    else groups.push({ n: 1, goal, type: s.type })
  }
  return groups.map((g) => `${g.goal ? `${g.n} × ${g.goal}` : `${g.n} série${g.n > 1 ? 's' : ''}`}${SET_NOTE[g.type]}`).join(', ')
}

const oneLine = (s: string | undefined) => s?.replace(/\s+/g, ' ').trim() ?? ''

/** Lettre du superset (A, B…) de chaque exercice qui en fait partie, dans l'ordre de la routine. */
function supersetLetters(r: Routine): Map<string, string> {
  const letters = new Map<string, string>()
  for (const { supersetId: id } of r.exercises) if (id && !letters.has(id)) letters.set(id, String.fromCharCode(65 + letters.size))
  return letters
}

interface ProgramExport {
  routines: Routine[]
  exMap: Map<string, Exercise>
  /** Dernières charges à indiquer ; absent : programme sans les charges */
  loads?: Map<string, number>
}

export function programToText({ routines, exMap, loads }: ProgramExport): string {
  const blocks: string[] = []
  const folders = new Set(routines.map(folderOf))
  let folder = ''
  for (const r of routines) {
    const lines: string[] = []
    if (folders.size > 1 && folderOf(r) !== folder) lines.push(`=== ${folderOf(r)} ===`, '')
    folder = folderOf(r)
    lines.push(`${r.name.toUpperCase()} (environ ${estimateDurationMin(r.exercises)} min)`)
    const letters = supersetLetters(r)
    r.exercises.forEach((e, i) => {
      const ex = exMap.get(e.exerciseId)
      const load = loads?.get(e.exerciseId)
      const details = [
        setsSummary(e, ex?.kind ?? 'weight_reps'),
        e.restSec ? `repos ${formatClock(e.restSec)}` : '',
        load ? `dernière charge ${ex?.kind === 'bodyweight' ? '+' : ''}${formatNumber(load, 2)} kg` : '',
        e.supersetId ? `superset ${letters.get(e.supersetId)}` : '',
      ]
      lines.push(`${i + 1}. ${ex?.name ?? 'Exercice supprimé'} : ${details.filter(Boolean).join(' · ')}`)
      if (oneLine(e.notes)) lines.push(`   Note : ${oneLine(e.notes)}`)
    })
    blocks.push(lines.join('\n'))
  }
  return blocks.join('\n\n')
}

/** Cellule de tableau : guillemets si besoin, et jamais lue comme une formule (un nom peut venir d'une routine partagée). */
function cell(v: string | number | undefined): string {
  if (v == null) return ''
  if (typeof v === 'number') return String(v).replace('.', ',')
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return /[";\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

/** Une ligne par exercice. Points-virgules, virgule décimale et marque d'encodage : s'ouvre tel quel dans Excel en français. */
export function programToCsv({ routines, exMap, loads }: ProgramExport): string {
  const head = ['Dossier', 'Routine', 'Ordre', 'Exercice', 'Muscle', 'Matériel', 'Séries', 'Repos (s)', 'Superset', ...(loads ? ['Dernière charge (kg)'] : []), 'Notes']
  const rows = routines.flatMap((r) => {
    const letters = supersetLetters(r)
    return r.exercises.map((e, i) => {
      const ex = exMap.get(e.exerciseId)
      return [
        folderOf(r),
        r.name,
        i + 1,
        ex?.name ?? 'Exercice supprimé',
        ex && MUSCLE_LABELS[ex.muscle],
        ex && EQUIPMENT_LABELS[ex.equipment],
        setsSummary(e, ex?.kind ?? 'weight_reps'),
        e.restSec,
        e.supersetId && letters.get(e.supersetId),
        ...(loads ? [loads.get(e.exerciseId)] : []),
        oneLine(e.notes),
      ]
    })
  })
  return `\uFEFF${[head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`
}
