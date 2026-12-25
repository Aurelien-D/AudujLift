import { useLiveQuery } from 'dexie-react-hooks'
import { Clock, Flame, Loader2, Pencil, Repeat, Save, Share2, Sparkles, Trash2, Trophy } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ExerciseThumb } from '../../components/ExercisePicker'
import { AiExportSheet } from '../../components/AiExportSheet'
import { RankReveal } from '../../components/RankReveal'
import { StravaPublish } from '../../components/StravaPublish'
import { SolarSigil } from '../../components/SolarSigil'
import { Button, Card, IconButton, NumberInput, Page, Stat } from '../../components/ui'
import { columnsFor, formatSet, readCol, setLabels, writeCol } from '../../components/workout-parts'
import { db } from '../../lib/db'
import { useDoneWorkouts, useExerciseMap, useSettings, useSubmit } from '../../lib/hooks'
import { renderRecap, shareRecap } from '../../lib/recap'
import { detectPRs, e1rm, weeklyStreak, workoutTotals } from '../../lib/stats'
import type { Exercise, Workout, WorkoutSet } from '../../lib/types'
import { cn, formatDate, formatDuration, formatNumber, formatTime, uid } from '../../lib/utils'
import { SET_TYPE_LABELS, workoutToRoutineExercises } from '../../lib/workout'
import { alertDialog, confirmDelete } from '../../lib/dialog'

/** Meilleure série d'un exercice (1RM estimé le plus haut, sinon la plus longue / la plus lointaine). */
function bestSet(sets: WorkoutSet[], kind: Exercise['kind']): WorkoutSet | undefined {
  const work = sets.filter((s) => s.type !== 'warmup')
  const list = work.length ? work : sets
  const score = (s: WorkoutSet) =>
    kind === 'cardio' ? (s.distance ?? 0) * 1000 + (s.duration ?? 0) : kind === 'duration' ? (s.duration ?? 0) : e1rm(s.weight || 1, s.reps ?? 0) + (s.reps ?? 0) / 1000
  return list.reduce<WorkoutSet | undefined>((best, s) => (!best || score(s) > score(best) ? s : best), undefined)
}

export default function WorkoutDetail() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const summary = params.get('summary') === '1'
  const navigate = useNavigate()
  const exMap = useExerciseMap()
  const settings = useSettings()
  const all = useDoneWorkouts()
  const workout = useLiveQuery(() => (id ? db.workouts.get(id).then((w) => w ?? null) : null), [id])
  const routine = useLiveQuery(() => (workout?.routineId ? db.routines.get(workout.routineId) : undefined), [workout?.routineId])
  const [edit, setEdit] = useState<Workout | null>(null)
  const [routineSaved, setRoutineSaved] = useState(false)
  const [savingRoutine, submitRoutine] = useSubmit()
  const [sharing, setSharing] = useState(false)
  const [aiExport, setAiExport] = useState(false)
  // Fenêtre des rangs : une seule fois par séance terminée (pas à chaque retour sur le récap)
  const revealKey = `audujlift.rankReveal.${id}`
  const [reveal, setReveal] = useState(() => {
    try {
      return summary && !sessionStorage.getItem(revealKey)
    } catch {
      return summary
    }
  })
  const closeReveal = () => {
    try {
      sessionStorage.setItem(revealKey, '1')
    } catch {
      // stockage indisponible (navigation privée) : la fenêtre se fermera simplement
    }
    setReveal(false)
  }

  const prs = useMemo(() => (workout && all ? detectPRs(workout, all, exMap, workout.bodyweight) : []), [workout, all, exMap])
  // Une ligne par exercice : 1RM, charge max et volume battus ensemble ne remplissent plus tout l'écran
  const prsByExercise = useMemo(() => {
    const m = new Map<string, typeof prs>()
    for (const p of prs) m.set(p.exerciseId, [...(m.get(p.exerciseId) ?? []), p])
    return [...m]
  }, [prs])
  const streak = useMemo(
    () =>
      weeklyStreak(
        (all ?? []).map((w) => w.startedAt),
        settings.weeklyWorkoutGoal,
      ),
    [all, settings.weeklyWorkoutGoal],
  )

  if (workout === undefined)
    return (
      <Page back title="Séance">
        {null}
      </Page>
    )
  if (workout === null)
    return (
      <Page back title="Séance introuvable">
        {null}
      </Page>
    )

  const w = edit ?? workout
  const totals = workoutTotals(w, exMap)
  const number = (all ?? []).filter((x) => x.startedAt <= workout.startedAt).length

  const remove = async () => {
    if (!(await confirmDelete('Supprimer définitivement cette séance ?'))) return
    await db.workouts.delete(workout.id)
    navigate('/workouts/history', { replace: true })
  }
  const saveAsRoutine = async () => {
    const now = Date.now()
    // La mise à jour n'est proposée qu'en fin de séance ; depuis l'historique, « Créer une routine » n'écrase rien
    if (routine && summary) {
      await db.routines.update(routine.id, { exercises: workoutToRoutineExercises(workout), updatedAt: now })
    } else {
      await db.routines.add({ id: uid(), name: workout.name, exercises: workoutToRoutineExercises(workout), createdAt: now, updatedAt: now })
    }
    setRoutineSaved(true)
  }
  const share = async () => {
    setSharing(true)
    try {
      const blob = await renderRecap({
        name: workout.name,
        startedAt: workout.startedAt,
        totals: workoutTotals(workout, exMap),
        exercises: workout.exercises.map((we) => {
          const kind = exMap.get(we.exerciseId)?.kind ?? 'weight_reps'
          const b = bestSet(we.sets, kind)
          return { name: exMap.get(we.exerciseId)?.name ?? 'Exercice', best: b ? formatSet(b, kind) : '' }
        }),
        records: prs.map((p) => ({ ...p, exercise: exMap.get(p.exerciseId)?.name ?? '' })),
      })
      await shareRecap(blob, `audujlift-${new Date(workout.startedAt).toISOString().slice(0, 10)}.png`, workout.name)
    } catch (e) {
      void alertDialog({ title: 'Partage impossible', message: (e as Error).message })
    } finally {
      setSharing(false)
    }
  }
  const saveEdit = async () => {
    if (edit) await db.workouts.put(edit)
    setEdit(null)
  }

  return (
    <Page
      back={summary ? '/' : true}
      title={summary ? 'Séance terminée' : w.name}
      actions={
        !summary &&
        (edit ? (
          <Button variant="primary" size="sm" onClick={saveEdit}>
            Enregistrer
          </Button>
        ) : (
          <IconButton aria-label="Modifier" onClick={() => setEdit(structuredClone(workout))}>
            <Pencil size={20} />
          </IconButton>
        ))
      }
    >
      {reveal && <RankReveal workout={workout} onClose={closeReveal} />}
      {summary && (
        <Card glow className="animate-rise relative mb-4 overflow-hidden p-5">
          <SolarSigil size={36} className="animate-sun text-accent" />
          <h2 className="mt-3 text-2xl font-semibold">Bravo{settings.name ? ` ${settings.name}` : ''}.</h2>
          <p className="mt-1 text-sm text-muted">
            C'est ta {number}
            <sup>{number === 1 ? 're' : 'e'}</sup> séance
            {streak > 0 && (
              <>
                {' '}
                ·{' '}
                <span className="text-accent">
                  {streak} semaine{streak > 1 ? 's' : ''}
                </span>{' '}
                d'affilée à l'objectif
              </>
            )}
          </p>
        </Card>
      )}

      {edit ? (
        <input
          value={edit.name}
          onChange={(e) => setEdit({ ...edit, name: e.target.value })}
          className="font-display mb-2 w-full rounded-lg bg-surface px-2 py-1 text-xl font-semibold outline-none"
        />
      ) : (
        summary && <h2 className="text-xl font-semibold">{w.name}</h2>
      )}
      <p className="text-sm text-muted">
        {formatDate(w.startedAt)} · {formatTime(w.startedAt)}
      </p>

      <Card className="mt-3 grid grid-cols-3 gap-2">
        <Stat label="Durée" value={formatDuration(totals.durationMs)} />
        <Stat label="Volume" value={formatNumber(totals.volume, 0)} unit="kg" />
        <Stat label="Séries" value={totals.sets} />
      </Card>

      {prs.length > 0 && (
        <div className={cn('mt-3 rounded-2xl border border-record/50 bg-surface p-4', summary && 'animate-record')}>
          <div className="mb-3 flex items-center gap-2">
            <Trophy size={18} className="text-record-soft" />
            <span className="font-display font-semibold text-fg">
              {prs.length} record{prs.length > 1 ? 's' : ''} personnel{prs.length > 1 ? 's' : ''}
            </span>
          </div>
          <ul className="space-y-3 text-sm">
            {prsByExercise.map(([exerciseId, list]) => (
              <li key={exerciseId}>
                <div className="truncate text-fg">{exMap.get(exerciseId)?.name}</div>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                  {list.map((p) => (
                    <span key={p.label} className="text-xs text-muted">
                      {p.label} <span className="font-display text-sm font-semibold text-accent">{p.value}</span>
                      {p.previous && <span className="ml-1 line-through decoration-faint">{p.previous}</span>}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {summary && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => void submitRoutine(saveAsRoutine)} disabled={savingRoutine || routineSaved}>
              {routine ? <Repeat size={18} /> : <Save size={18} />}
              {routineSaved ? 'Enregistré ✓' : routine ? 'Mettre à jour la routine' : 'Créer une routine'}
            </Button>
            <Button variant="primary" onClick={() => navigate('/')}>
              Terminer
            </Button>
          </div>
          <StravaPublish workout={workout} exMap={exMap} prs={prs} summary />
          <div className="mt-1 grid grid-cols-2 gap-2">
            <Button variant="tertiary" onClick={share} disabled={sharing}>
              {sharing ? <Loader2 size={18} className="animate-spin" /> : <Share2 size={18} />} Partager le récap
            </Button>
            <Button variant="tertiary" onClick={() => setAiExport(true)}>
              <Sparkles size={18} /> Analyser avec une IA
            </Button>
          </div>
        </>
      )}

      <div className="mt-4 space-y-3">
        {w.exercises.map((we, ei) => {
          const ex = exMap.get(we.exerciseId)
          const kind = ex?.kind ?? 'weight_reps'
          const labels = setLabels(we.sets.map((s) => s.type))
          return (
            <Card key={we.uid} className="p-3">
              <button onClick={() => navigate(`/exercises/${we.exerciseId}`)} className="flex items-center gap-3 text-left">
                {ex && <ExerciseThumb exercise={ex} />}
                <span className="font-display font-semibold text-fg">{ex?.name ?? 'Exercice supprimé'}</span>
              </button>
              {we.notes && <p className="mt-1 text-sm text-accent-soft/80">{we.notes}</p>}
              <div className="mt-2 space-y-1">
                {we.sets.map((s, si) => (
                  <div key={si} className="flex items-center gap-3 text-sm">
                    <span className={cn('w-6 text-center font-semibold', SET_TYPE_LABELS[s.type].color)}>{labels[si]}</span>
                    {edit ? (
                      columnsFor(kind).map((col) => (
                        <NumberInput
                          key={col.key}
                          aria-label={col.label}
                          value={readCol(s, col)}
                          decimals={col.decimals}
                          onChange={(v) => {
                            const next = structuredClone(edit)
                            next.exercises[ei].sets[si] = { ...s, [col.key]: writeCol(v, col) }
                            setEdit(next)
                          }}
                          className="h-8 w-20 py-1 text-center"
                        />
                      ))
                    ) : (
                      <span className="text-fg">
                        {formatSet(s, kind)}
                        {s.rpe != null && <span className="ml-2 text-xs text-accent">@{s.rpe}</span>}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )
        })}
      </div>

      {edit && (
        <textarea
          value={edit.notes ?? ''}
          onChange={(e) => setEdit({ ...edit, notes: e.target.value })}
          placeholder="Notes de séance"
          className="mt-3 w-full rounded-xl bg-raised p-3 text-sm outline-none"
        />
      )}
      {!edit && w.notes && <p className="mt-3 text-sm text-muted">{w.notes}</p>}

      {!summary && !edit && <StravaPublish workout={workout} exMap={exMap} prs={prs} summary={false} />}
      {!summary && !edit && (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="tertiary" onClick={share} disabled={sharing}>
            {sharing ? <Loader2 size={18} className="animate-spin" /> : <Share2 size={18} />} Partager le récap
          </Button>
          <Button variant="tertiary" onClick={() => setAiExport(true)}>
            <Sparkles size={18} /> Analyser avec une IA
          </Button>
        </div>
      )}
      {aiExport && <AiExportSheet workout={workout} onClose={() => setAiExport(false)} />}
      {!summary && (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => void submitRoutine(saveAsRoutine)} disabled={savingRoutine || routineSaved}>
            <Save size={18} /> {routineSaved ? 'Enregistré ✓' : 'Créer une routine'}
          </Button>
          <Button variant="danger" onClick={remove}>
            <Trash2 size={18} /> Supprimer
          </Button>
        </div>
      )}
      {summary && (
        <p className="mt-6 flex items-center justify-center gap-1 text-xs text-muted">
          <Clock size={12} /> Repos bien mérité · <Flame size={12} /> pense à tes protéines
        </p>
      )}
    </Page>
  )
}
