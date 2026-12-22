import { ChevronUp } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useActiveWorkout, useNow } from '../lib/hooks'
import type { Workout } from '../lib/types'
import { formatClock } from '../lib/utils'
import { SolarSigil } from './SolarSigil'

/** Bandeau « séance en cours » visible partout tant qu'une séance est ouverte : verre flottant au-dessus de la barre d'onglets. */
export function ActiveWorkoutBar() {
  const workout = useActiveWorkout()
  return workout ? <Bar workout={workout} /> : null
}

function Bar({ workout }: { workout: Workout }) {
  const now = useNow()
  const navigate = useNavigate()
  const done = workout.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0)
  const total = workout.exercises.reduce((n, e) => n + e.sets.length, 0)
  return (
    <button
      onClick={() => navigate('/workout/active')}
      className="glass glass-interactive glass-materialize fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+80px)] z-40 mx-auto flex max-w-[calc(28rem-2rem)] items-center gap-3 overflow-hidden rounded-[22px] px-4 py-3 text-left"
    >
      <SolarSigil size={22} className="text-accent" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-fg">{workout.name}</div>
        <div className="text-xs text-muted">
          <span className="text-accent">{formatClock((now - workout.startedAt) / 1000)}</span> · {done}/{total} série{total > 1 ? 's' : ''}
        </div>
      </div>
      <span className="text-xs font-medium text-accent">Reprendre</span>
      <ChevronUp size={18} className="text-accent" />
      {total > 0 && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-accent/80 transition-[width]" style={{ width: `${(done / total) * 100}%` }} />}
    </button>
  )
}
