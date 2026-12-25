import { useNavigate } from 'react-router-dom'
import { confirmDialog } from './dialog'
import { useActiveWorkout } from './hooks'
import type { Routine } from './types'
import { startWorkout } from './workout'

/** Démarre une séance et l'ouvre, ou propose de reprendre celle en cours. */
export function useStartWorkout() {
  const navigate = useNavigate()
  const active = useActiveWorkout()
  return async (routine?: Routine) => {
    // Une seule séance à la fois : on ne peut que reprendre celle qui est ouverte (la terminer ou l'annuler d'abord)
    if (active) {
      const resume = await confirmDialog({
        title: 'Une séance est déjà en cours',
        message: `Termine ou annule « ${active.name} » avant d'en démarrer une autre.`,
        confirm: 'Reprendre la séance',
        cancel: 'Fermer',
      })
      if (resume) navigate('/workout/active')
      return
    }
    await startWorkout(routine)
    navigate('/workout/active')
  }
}
