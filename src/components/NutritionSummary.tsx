import { useLiveQuery } from 'dexie-react-hooks'
import { Dumbbell, Moon } from 'lucide-react'
import { db, updateDay } from '../lib/db'
import { useDayType, useSettings } from '../lib/hooks'
import { goalsForDay, sumNutrients } from '../lib/nutrition'
import { cn } from '../lib/utils'
import { Card, MacroBar, Ring } from './ui'

/** Calories et macros du jour face à l'objectif (accueil et journal). */
export function NutritionSummary({ date, compact }: { date: string; compact?: boolean }) {
  const settings = useSettings()
  const entries = useLiveQuery(() => db.entries.where('date').equals(date).toArray(), [date])
  const { training, manual } = useDayType(date)
  const total = sumNutrients((entries ?? []).map((e) => e.nutrients))
  const g = goalsForDay(settings, training)
  const remaining = g.kcal - total.kcal
  const toggleDayType = () => updateDay(date, () => ({ dayType: training ? 'rest' : 'training' }))
  return (
    <Card>
      {settings.splitGoals && (
        <button
          onClick={(e) => {
            if (compact) return
            e.stopPropagation()
            void toggleDayType()
          }}
          className={cn(
            'press mb-3 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium',
            training ? 'border-accent/40 text-accent' : 'border-line text-muted',
          )}
          aria-label={compact ? undefined : 'Changer le type de journée'}
        >
          {training ? <Dumbbell size={13} /> : <Moon size={13} />}
          {training ? "Jour d'entraînement" : 'Jour de repos'}
          {!compact && <span className="text-faint">· {manual ? 'choisi' : 'auto'}</span>}
        </button>
      )}
      <div className="flex items-center gap-4">
        <Ring value={total.kcal} max={g.kcal} size={compact ? 104 : 124} stroke={compact ? 8 : 10}>
          <span className={cn('font-display font-semibold', compact ? 'text-xl' : 'text-2xl', remaining < 0 && 'text-danger')}>{Math.abs(Math.round(remaining))}</span>
          <span className="text-[11px] text-muted">{remaining >= 0 ? 'kcal restantes' : 'kcal en trop'}</span>
        </Ring>
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex justify-between text-xs text-muted">
            <span>
              Mangé <span className="font-semibold text-fg">{Math.round(total.kcal)}</span>
            </span>
            <span>
              Objectif <span className="font-semibold text-fg">{g.kcal}</span>
            </span>
          </div>
          <MacroBar label="Protéines" value={total.protein} goal={g.protein} color="var(--color-protein)" />
          <MacroBar label="Glucides" value={total.carbs} goal={g.carbs} color="var(--color-carbs)" />
          <MacroBar label="Lipides" value={total.fat} goal={g.fat} color="var(--color-fat)" />
        </div>
      </div>
    </Card>
  )
}
