import { Minus, Plus, Repeat, Timer, Trash2, X } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import type { Exercise, RepRange, SetType } from '../lib/types'
import { promptDialog, toast } from '../lib/dialog'
import { suggestedRange } from '../lib/progression'
import { cn, formatClock, formatNumber, parseDuration } from '../lib/utils'
import { SET_TYPE_LABELS } from '../lib/workout'
import { ActionList, inputClass, Sheet } from './ui'

export const REST_OPTIONS = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300]

const MAX_REST = 3600

/** Demande une durée de repos libre (« 100 » ou « 1:40 ») ; undefined si l'utilisateur annule. */
async function askRest(current: number): Promise<number | undefined> {
  const text = await promptDialog({
    title: 'Durée du repos',
    message: 'En secondes (100) ou en minutes:secondes (1:40).',
    initial: current ? formatClock(current) : '',
    placeholder: '1:40',
    confirm: 'Valider',
  })
  if (text == null) return undefined
  const v = parseDuration(text)
  if (v == null || v > MAX_REST) return void toast('Durée non comprise : écris par exemple 100 ou 1:40 (1 heure au plus)')
  return v
}

/**
 * Choix du temps de repos : durées courantes, ou « Autre durée… » pour une valeur libre.
 * `field` : présentation en champ de formulaire (réglages) ; sinon en pastille (séance, routine).
 */
export function RestSelect({ value, onChange, field }: { value: number; onChange: (v: number) => void; field?: boolean }) {
  const options = REST_OPTIONS.includes(value) ? REST_OPTIONS : [...REST_OPTIONS, value].sort((a, b) => a - b)
  const select = (
    <select
      value={value}
      aria-label={field ? undefined : 'Temps de repos'}
      onChange={async (e) => {
        if (e.target.value !== 'custom') return onChange(Number(e.target.value))
        const v = await askRest(value)
        if (v != null) onChange(v)
      }}
      className={field ? cn(inputClass, 'appearance-none') : 'min-h-9 appearance-none bg-transparent outline-none'}
    >
      {options.map((s) => (
        <option key={s} value={s}>
          {field ? (s === 0 ? 'Aucun' : formatClock(s)) : s === 0 ? 'Pas de repos' : `Repos ${formatClock(s)}`}
        </option>
      ))}
      <option value="custom">Autre durée…</option>
    </select>
  )
  if (field) return select
  return (
    <label className="inline-flex items-center gap-1.5 rounded-lg bg-raised/80 px-2.5 text-xs text-fg-soft">
      <Timer size={14} className="text-accent" />
      {select}
    </label>
  )
}

const countFrom = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

/** Objectif de reps d'un exercice : nombre fixe, ou fourchette « 8 à 12 » (les reps montent d'abord, puis la charge). */
export function RepRangeSelect({ value, reps, onChange }: { value: RepRange | undefined; reps: number | undefined; onChange: (v: RepRange | undefined) => void }) {
  const box = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-raised/80 px-2.5 text-xs text-fg-soft'
  if (!value)
    return (
      <button onClick={() => onChange(suggestedRange(reps))} className={cn(box, 'press')}>
        <Repeat size={14} className="text-accent" /> Fourchette de reps
      </button>
    )
  const pick = (label: string, current: number, options: number[], set: (n: number) => void) => (
    <select
      aria-label={label}
      value={current}
      onChange={(e) => set(Number(e.target.value))}
      className="min-h-9 min-w-8 appearance-none bg-transparent text-center font-semibold text-fg outline-none"
    >
      {options.map((n) => (
        <option key={n} value={n}>
          {n}
        </option>
      ))}
    </select>
  )
  return (
    <span className={cn(box, 'pr-0')}>
      <Repeat size={14} className="text-accent" />
      {pick('Reps minimum', value.min, countFrom(1, 30), (min) => onChange({ min, max: Math.max(value.max, min + 1) }))}à
      {pick('Reps maximum', value.max, countFrom(value.min + 1, 40), (max) => onChange({ ...value, max }))}
      reps
      <button aria-label="Revenir à un nombre de reps fixe" onClick={() => onChange(undefined)} className="press flex size-9 items-center justify-center text-muted">
        <X size={14} />
      </button>
    </span>
  )
}

/** Libellé de la série : numéro pour les séries de travail, « É » pour l'échauffement, D/F pour dégressive/échec. */
export function setLabels(types: SetType[]): string[] {
  let n = 0
  return types.map((t) => {
    if (t === 'warmup') return SET_TYPE_LABELS.warmup.short
    n++
    return t === 'normal' ? String(n) : SET_TYPE_LABELS[t].short
  })
}

export function SetTypeSheet({ open, onClose, onPick, onDelete }: { open: boolean; onClose: () => void; onPick: (t: SetType) => void; onDelete: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Type de série">
      <ActionList
        items={[
          ...(Object.keys(SET_TYPE_LABELS) as SetType[]).map((t) => ({
            icon: <span className={cn('inline-block w-5 text-center font-bold', SET_TYPE_LABELS[t].color)}>{SET_TYPE_LABELS[t].short || '1'}</span>,
            label: SET_TYPE_LABELS[t].label,
            onClick: () => onPick(t),
          })),
          { label: 'Supprimer la série', onClick: onDelete, danger: true, icon: <span className="inline-block w-5 text-center">✕</span> },
        ]}
      />
    </Sheet>
  )
}

const SUPERSET_COLORS = ['#AF52DE', '#FF2D55', '#32ADE6', '#FF9500', '#34C759']
export function supersetColor(supersetId: string | undefined, all: (string | undefined)[]) {
  if (!supersetId) return undefined
  const ids = [...new Set(all.filter(Boolean))]
  return SUPERSET_COLORS[ids.indexOf(supersetId) % SUPERSET_COLORS.length]
}

export interface Column {
  key: 'weight' | 'reps' | 'duration' | 'distance'
  label: string
  /** Facteur d'affichage (durée cardio saisie en minutes, stockée en secondes) */
  scale?: number
  decimals: boolean
  /** Pas des boutons −/+ (dans l'unité affichée) */
  step: number
}

/** Colonnes affichées selon le type d'exercice (`loadStep` : pas des boutons −/+ de la charge) */
export function columnsFor(kind: Exercise['kind'], loadStep = 2.5): [Column, Column] {
  switch (kind) {
    case 'bodyweight':
      return [
        { key: 'weight', label: '+kg', decimals: true, step: loadStep },
        { key: 'reps', label: 'Reps', decimals: false, step: 1 },
      ]
    case 'duration':
      return [
        { key: 'weight', label: '+kg', decimals: true, step: loadStep },
        { key: 'duration', label: 'Sec', decimals: false, step: 5 },
      ]
    case 'cardio':
      return [
        { key: 'distance', label: 'Km', decimals: true, step: 0.5 },
        { key: 'duration', label: 'Min', scale: 60, decimals: true, step: 1 },
      ]
    default:
      return [
        { key: 'weight', label: 'kg', decimals: true, step: loadStep },
        { key: 'reps', label: 'Reps', decimals: false, step: 1 },
      ]
  }
}

export function readCol(set: Partial<Record<Column['key'], number>>, col: Column): number | undefined {
  const v = set[col.key]
  return v == null ? undefined : col.scale ? Math.round((v / col.scale) * 100) / 100 : v
}

export function writeCol(v: number | undefined, col: Column): number | undefined {
  return v == null ? undefined : col.scale ? Math.round(v * col.scale) : v
}

/** Résumé d'une série : "80 kg × 8", "+10 kg × 12", "45 s", "5 km · 25 min" */
export function formatSet(s: Partial<Record<Column['key'], number>>, kind: Exercise['kind']): string {
  switch (kind) {
    case 'bodyweight':
      return `${s.weight ? `+${formatNumber(s.weight, 2)} kg × ` : ''}${s.reps ?? 0} reps`
    case 'duration':
      return `${s.weight ? `+${formatNumber(s.weight, 2)} kg · ` : ''}${s.duration ?? 0} s`
    case 'cardio':
      return [s.distance ? `${formatNumber(s.distance, 2)} km` : '', s.duration ? `${Math.round(s.duration / 60)} min` : ''].filter(Boolean).join(' · ') || '—'
    default:
      return `${formatNumber(s.weight ?? 0, 2)} kg × ${s.reps ?? 0}`
  }
}

/** Boutons −/+ pour ajuster la série en cours d'une main (± un palier de charge, ±1 rep…). */
export function SetStepper({
  set,
  cols,
  onChange,
}: {
  set: Partial<Record<Column['key'], number>>
  cols: Column[]
  onChange: (key: Column['key'], value: number | undefined) => void
}) {
  return (
    <div className="animate-fade mt-1.5 grid grid-cols-2 gap-2">
      {cols.map((col) => {
        const v = readCol(set, col) ?? 0
        const bump = (d: number) => {
          navigator.vibrate?.(8)
          const next = Math.max(0, Math.round((v + d) * 100) / 100)
          onChange(col.key, writeCol(next, col))
        }
        const stepLabel = String(col.step).replace('.', ',')
        return (
          <div key={col.key} className="flex items-center gap-1 rounded-xl bg-raised p-1">
            <button
              aria-label={`${col.label} −${stepLabel}`}
              onClick={() => bump(-col.step)}
              className="press flex h-10 flex-1 items-center justify-center rounded-lg bg-raised text-fg active:bg-line"
            >
              <Minus size={16} />
            </button>
            <span className="w-11 text-center text-[11px] leading-tight text-muted">
              {col.label}
              <br />
              <span className="text-accent">±{stepLabel}</span>
            </span>
            <button
              aria-label={`${col.label} +${stepLabel}`}
              onClick={() => bump(col.step)}
              className="press flex h-10 flex-1 items-center justify-center rounded-lg bg-raised text-fg active:bg-line"
            >
              <Plus size={16} />
            </button>
          </div>
        )
      })}
    </div>
  )
}

/** Sélecteur d'effort ressenti (RPE 6 à 10 ; RIR = 10 − RPE). */
export function RpePicker({ value, onPick, onClose }: { value?: number; onPick: (v: number | undefined) => void; onClose: () => void }) {
  return (
    <div className="animate-fade mt-1.5 flex items-center gap-1.5 rounded-xl bg-raised px-2 py-1.5">
      <span className="mr-auto text-[11px] leading-tight text-muted">
        Effort
        <br />
        (RPE)
      </span>
      {[6, 7, 8, 9, 10].map((r) => (
        <button
          key={r}
          aria-label={`RPE ${r} — ${10 - r} rep${10 - r > 1 ? 's' : ''} en réserve`}
          onClick={() => onPick(value === r ? undefined : r)}
          className={cn('press size-9 rounded-lg text-sm font-semibold', value === r ? 'bg-accent text-on-accent' : 'bg-raised text-fg-soft active:bg-line')}
        >
          {r}
        </button>
      ))}
      <button aria-label="Fermer" onClick={onClose} className="press ml-0.5 size-9 rounded-lg text-muted active:bg-raised">
        ✕
      </button>
    </div>
  )
}

/** Ligne glissable vers la gauche pour supprimer (le geste vertical reste libre pour défiler). */
export function SwipeRow({ children, onDelete, className }: { children: ReactNode; onDelete: () => void; className?: string }) {
  const [dx, setDx] = useState(0)
  const [dragging, setDragging] = useState(false)
  const start = useRef<{ x: number; y: number; swiping: boolean } | null>(null)
  const THRESHOLD = 96
  return (
    <div className={cn('relative overflow-hidden rounded-xl', className)}>
      <div
        className={cn(
          'absolute inset-0 flex items-center justify-end rounded-xl px-4 text-sm font-medium transition-colors',
          dx < -THRESHOLD ? 'bg-danger text-on-accent' : 'bg-danger/25 text-danger',
        )}
        aria-hidden
      >
        <Trash2 size={18} />
      </div>
      <div
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, touchAction: 'pan-y' }}
        className={cn('relative bg-surface', !dragging && 'transition-transform duration-200')}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse') return
          start.current = { x: e.clientX, y: e.clientY, swiping: false }
        }}
        onPointerMove={(e) => {
          const s = start.current
          if (!s) return
          const mx = e.clientX - s.x
          const my = e.clientY - s.y
          if (!s.swiping) {
            if (Math.abs(my) > 10) return void (start.current = null)
            if (mx < -12 && Math.abs(mx) > Math.abs(my) * 1.5) {
              s.swiping = true
              setDragging(true)
              e.currentTarget.setPointerCapture(e.pointerId)
            } else return
          }
          setDx(Math.min(0, mx))
        }}
        onPointerUp={() => {
          const swiped = start.current?.swiping && dx < -THRESHOLD
          start.current = null
          setDragging(false)
          setDx(0)
          if (swiped) {
            navigator.vibrate?.(20)
            onDelete()
          }
        }}
        onPointerCancel={() => {
          start.current = null
          setDragging(false)
          setDx(0)
        }}
      >
        {children}
      </div>
    </div>
  )
}
