import { rankInk } from '../../lib/stats'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, Sparkles, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { BarsChart, TrendChart } from '../../components/charts'
import { Measurements, ProgressPhotos } from './BodyExtras'
import { HealthHistory } from '../../components/HealthHistory'
import { MuscleMap } from '../../components/MuscleMap'
import { RankBadge, RankProgress } from '../../components/RankBadge'
import { Stagnations } from '../../components/Stagnations'
import { Button, Card, EmptyState, IconButton, List, NumberInput, Page, SectionTitle, Stat, Tabs } from '../../components/ui'
import { db } from '../../lib/db'
import { deleteWeight } from '../../lib/health'
import { MUSCLE_LABELS } from '../../lib/exercises-data'
import { useDoneWorkouts, useExerciseMap, useExercises, useRankBody, useSettings } from '../../lib/hooks'
import { muscleSets as countMuscleSets } from '../../lib/insights'
import { averageGoals, sumNutrients } from '../../lib/nutrition'
import { rankSnapshot } from '../../lib/rank-standards'
import { RANKS, workoutTotals } from '../../lib/stats'
import type { MuscleGroup } from '../../lib/types'
import { addDays, formatDuration, formatNumber, formatShortDate, fromISODate, startOfWeek, toISODate, uid } from '../../lib/utils'
import { confirmDelete } from '../../lib/dialog'

type Tab = 'body' | 'ranks' | 'stats'

export default function Progress() {
  const [params] = useSearchParams()
  const [tab, setTab] = useState<Tab>(params.get('tab') === 'ranks' ? 'ranks' : 'body')
  return (
    <Page wide title="Progrès">
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'body', label: 'Corps' },
          { value: 'ranks', label: 'Rangs' },
          { value: 'stats', label: 'Stats' },
        ]}
      />
      <div className="mt-4">
        {tab === 'body' && <BodyTab />}
        {tab === 'ranks' && <RanksTab />}
        {tab === 'stats' && <StatsTab />}
      </div>
    </Page>
  )
}

function BodyTab() {
  const entries = useLiveQuery(() => db.bodyweights.orderBy('date').toArray(), [])
  const [weight, setWeight] = useState<number>()
  const [date, setDate] = useState(toISODate())
  const [range, setRange] = useState<'30' | '90' | 'all'>('90')

  const add = async () => {
    if (!weight) return
    const existing = await db.bodyweights.where('date').equals(date).first()
    await db.bodyweights.put({ id: existing?.id ?? uid(), date, weight })
    setWeight(undefined)
  }

  // Une date effacée pouvait être enregistrée vide, et l'écran ne s'ouvrait plus
  const list = (entries ?? []).filter((e) => e.date)
  const from = range === 'all' ? '' : addDays(toISODate(), -Number(range))
  const data = list.filter((e) => e.date >= from).map((e) => ({ date: fromISODate(e.date).getTime(), value: e.weight }))
  const last = list.at(-1)
  const avg = (days: number, offset = 0) => {
    const end = addDays(toISODate(), -offset)
    const start = addDays(end, -days)
    const xs = list.filter((e) => e.date > start && e.date <= end).map((e) => e.weight)
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined
  }
  const avg7 = avg(7)
  const prev7 = avg(7, 7)
  const delta = avg7 != null && prev7 != null ? avg7 - prev7 : undefined

  return (
    <>
      {/* Écran large : poids à gauche, mensurations et photos à droite */}
      <div className="fold:grid fold:grid-cols-2 fold:items-start fold:gap-x-4">
        <div>
          <Card>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <div className="mb-1 text-xs text-muted">Nouvelle pesée (kg)</div>
                <NumberInput aria-label="Poids (kg)" value={weight} onChange={setWeight} placeholder={last ? String(last.weight).replace('.', ',') : '75,0'} />
              </div>
              <input
                type="date"
                aria-label="Date de la pesée"
                value={date}
                max={toISODate()}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                className="h-[46px] rounded-xl bg-raised px-2 text-sm text-fg"
              />
              <Button variant="primary" className="h-[46px]" disabled={!weight} onClick={add}>
                OK
              </Button>
            </div>
          </Card>

          <Card className="mt-3 grid grid-cols-3 gap-2">
            <Stat label="Actuel" value={last ? formatNumber(last.weight) : '—'} unit="kg" />
            <Stat label="Moy. 7 j" value={avg7 ? formatNumber(avg7) : '—'} unit="kg" />
            <Stat
              label="vs sem. préc."
              value={delta != null ? <span className={delta > 0 ? 'text-warn' : 'text-accent-soft'}>{`${delta > 0 ? '+' : ''}${formatNumber(delta)}`}</span> : '—'}
              unit="kg"
            />
          </Card>

          <Card className="mt-3 p-3">
            <Tabs
              value={range}
              onChange={setRange}
              tabs={[
                { value: '30', label: '30 j' },
                { value: '90', label: '3 mois' },
                { value: 'all', label: 'Tout' },
              ]}
            />
            <div className="mt-3">
              <TrendChart data={data} unit="kg" />
            </div>
          </Card>
          <HealthHistory />
        </div>
        <div className="fold:[&>*:first-child]:mt-0">
          <Measurements />
          <ProgressPhotos />
          <BodyAnalysisCard />
        </div>
      </div>

      {list.length > 0 && (
        <>
          <SectionTitle>Pesées</SectionTitle>
          <Card className="p-0">
            {[...list]
              .reverse()
              .slice(0, 30)
              .map((e) => (
                <div key={e.id} className="flex items-center border-b border-raised/60 px-4 py-2 last:border-0">
                  <span className="flex-1 text-sm text-fg-soft">
                    {formatShortDate(fromISODate(e.date))}
                    {e.source === 'health' && <span className="ml-2 text-xs text-muted">balance</span>}
                  </span>
                  <span className="font-semibold">{formatNumber(e.weight)} kg</span>
                  <IconButton
                    aria-label="Supprimer"
                    onClick={async () => (await confirmDelete(`Supprimer la pesée du ${formatShortDate(fromISODate(e.date))} ?`)) && void deleteWeight(e.id)}
                    className="ml-2 text-muted"
                  >
                    <Trash2 size={16} />
                  </IconButton>
                </div>
              ))}
          </Card>
        </>
      )}
    </>
  )
}

function RanksTab() {
  const navigate = useNavigate()
  const exercises = useExercises()
  const workouts = useDoneWorkouts()
  const body = useRankBody()
  const settings = useSettings()

  const snapshot = useMemo(() => (exercises && workouts && body ? rankSnapshot(exercises, workouts, body) : undefined), [exercises, workouts, body])
  const ranked = useMemo(() => [...(snapshot?.byExercise.values() ?? [])].sort((a, b) => b.rank.score - a.rank.score), [snapshot])
  const byMuscle = snapshot?.byMuscle ?? new Map()

  if (!body)
    return (
      <EmptyState title="Ajoute ton poids de corps">
        Les rangs comparent ta force (1RM estimé) en tenant compte de ton sexe, de ton poids et de ta taille. Renseigne une pesée dans l'onglet « Corps ».
      </EmptyState>
    )
  if (!ranked.length || !snapshot?.overall)
    return (
      <EmptyState title="Pas encore de rang">
        Termine une séance avec des exercices de musculation (développé couché, squat, tractions, curl, machines…) pour débloquer tes rangs.
      </EmptyState>
    )

  const overall = snapshot.overall

  return (
    <>
      <Card className="flex items-center gap-4">
        <RankBadge result={overall} size="lg" />
        <div className="flex-1">
          <div className="text-xs text-muted">Rang global</div>
          <div className="font-display text-2xl font-semibold" style={{ color: rankInk(overall.rank.color) }}>
            {overall.label}
          </div>
          <div className="mt-1">
            <RankProgress result={overall} />
          </div>
        </div>
      </Card>

      <SectionTitle>Par groupe musculaire</SectionTitle>
      <div className="grid grid-cols-2 gap-2 fold:grid-cols-4">
        {(Object.keys(MUSCLE_LABELS) as MuscleGroup[])
          .filter((m) => m !== 'cardio')
          .map((m) => {
            const r = byMuscle.get(m)
            return (
              <Card key={m} className="flex items-center gap-2 p-3">
                {r ? <RankBadge result={r.rank} size="sm" /> : <div className="size-8 rounded-lg border border-dashed border-line" />}
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{MUSCLE_LABELS[m]}</div>
                  <div className="text-xs" style={{ color: r ? rankInk(r.rank.rank.color) : 'var(--color-faint)' }}>
                    {r?.rank.label ?? 'Non classé'}
                  </div>
                </div>
              </Card>
            )
          })}
      </div>

      <SectionTitle>Par exercice</SectionTitle>
      <List inset="4.5rem">
        {ranked.map(({ ex, rank, e1rm, estimated }) => (
          <button key={ex.id} className="flex w-full items-center gap-3 px-3 py-3 text-left active:bg-raised/60" onClick={() => navigate(`/exercises/${ex.id}`)}>
            <RankBadge result={rank} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{ex.name}</div>
              <div className="text-xs text-muted">
                1RM ~{formatNumber(e1rm, 0)} kg · {formatNumber(rank.ratio, 2)}× ton poids{estimated && ' · barème estimé'}
              </div>
              <div className="mt-1.5">
                <RankProgress result={rank} />
              </div>
            </div>
            <ChevronRight size={18} className="shrink-0 text-faint" />
          </button>
        ))}
      </List>
      <RanksExplainer heightKnown={!!settings.heightCm} />
    </>
  )
}

/** Échelle des rangs et méthode de calcul, repliée sous la liste. */
function RanksExplainer({ heightKnown }: { heightKnown: boolean }) {
  const navigate = useNavigate()
  return (
    <details className="mt-5 rounded-2xl bg-surface p-4 text-sm text-muted">
      <summary className="cursor-pointer font-medium text-fg-soft">Comment sont calculés les rangs ?</summary>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {RANKS.map((r) => (
          <span key={r.key} className="rounded-full border px-2 py-0.5 text-xs" style={{ color: rankInk(r.color), borderColor: `${r.color}66` }}>
            {r.name}
          </span>
        ))}
      </div>
      <p className="mt-3">
        Du Bronze au Diamant, chaque rang a 4 divisions (IV → I). Maître, Grand Maître et Challenger n'en ont pas : Challenger correspond au niveau des meilleurs athlètes de force.
      </p>
      <p className="mt-2">
        Ton 1RM estimé (meilleure série) est ramené à celui d'un homme de 80 kg et 1,76 m, âgé de 23 à 40 ans, de même niveau, puis comparé au standard de l'exercice :
      </p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        <li>
          <span className="text-fg-soft">Sexe et poids</span> : formule DOTS, utilisée en compétition de force athlétique. Les plus lourds ne sont pas pénalisés comme avec un
          simple « × ton poids ».
        </li>
        <li>
          <span className="text-fg-soft">Haut / bas du corps</span> : pour les femmes, l'écart est plus marqué sur le haut du corps ; les standards en tiennent compte.
        </li>
        <li>
          <span className="text-fg-soft">Âge</span> : coefficients officiels de la force athlétique (Foster avant 23 ans, McCulloch après 40 ans), calculés avec ton année de
          naissance. Entre 23 et 40 ans, aucune correction ; à 50 ans, une charge compte 13 % de plus, à 60 ans 34 %.
        </li>
        <li>
          <span className="text-fg-soft">Taille</span> : à poids égal, une personne plus grande a des leviers plus longs ; correction modérée, au plus ±8 %.
        </li>
      </ul>
      {!heightKnown && (
        <button onClick={() => navigate('/profile')} className="mt-3 text-accent underline-offset-2 active:underline">
          Renseigne ta taille dans le profil pour un rang plus juste
        </button>
      )}
      <p className="mt-2">
        Les exercices de la grande bibliothèque et ceux que tu crées reçoivent un <span className="text-fg-soft">barème estimé</span> d'après les exercices comparables (même
        muscle, même matériel, poly- ou mono-articulaire). Pas de rang pour le gainage, le cardio, les étirements, les élastiques ni les exercices au poids du corps en longues
        séries (pompes, abdos) : un 1RM n'y a pas de sens.
      </p>
      <p className="mt-3 text-xs text-faint">Standards indicatifs : ils servent à se situer et à progresser, pas à se juger.</p>
    </details>
  )
}

function StatsTab() {
  const navigate = useNavigate()
  const workouts = useDoneWorkouts()
  const exMap = useExerciseMap()
  const settings = useSettings()
  const since7 = addDays(toISODate(), -6)
  const [week, setWeek] = useState<'0' | '1'>('0')
  const weekSets = useMemo(() => {
    const monday = startOfWeek(new Date())
    monday.setDate(monday.getDate() - Number(week) * 7)
    const end = new Date(monday)
    end.setDate(end.getDate() + 7)
    return countMuscleSets(workouts ?? [], exMap, monday.getTime(), end.getTime())
  }, [workouts, exMap, week])
  const entries = useLiveQuery(() => db.entries.where('date').aboveOrEqual(since7).toArray(), [since7])

  const totals = useMemo(() => {
    let volume = 0
    let duration = 0
    for (const w of workouts ?? []) {
      const t = workoutTotals(w, exMap)
      volume += t.volume
      duration += t.durationMs
    }
    return { count: workouts?.length ?? 0, volume, duration }
  }, [workouts, exMap])

  const perWeek = useMemo(() => {
    const monday = startOfWeek(new Date())
    return Array.from({ length: 12 }, (_, i) => {
      const start = new Date(monday)
      start.setDate(start.getDate() - (11 - i) * 7)
      const end = new Date(start)
      end.setDate(end.getDate() + 7)
      const n = (workouts ?? []).filter((w) => w.startedAt >= start.getTime() && w.startedAt < end.getTime()).length
      return { label: formatShortDate(start), n }
    })
  }, [workouts])

  const muscleSets = useMemo(() => {
    const since = Date.now() - 30 * 86400000
    const m = new Map<MuscleGroup, number>()
    for (const w of workouts ?? []) {
      if (w.startedAt < since) continue
      for (const e of w.exercises) {
        const ex = exMap.get(e.exerciseId)
        if (!ex) continue
        const n = e.sets.filter((s) => s.done && s.type !== 'warmup').length
        m.set(ex.muscle, (m.get(ex.muscle) ?? 0) + n)
      }
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [workouts, exMap])
  const maxSets = Math.max(1, ...muscleSets.map(([, n]) => n))

  const nutrition = useMemo(() => {
    const days = new Map<string, number>()
    for (const e of entries ?? []) days.set(e.date, (days.get(e.date) ?? 0) + e.nutrients.kcal)
    const tracked = [...days.values()]
    const all = sumNutrients((entries ?? []).map((e) => e.nutrients))
    const n = days.size || 1
    return { days: days.size, kcal: tracked.reduce((a, b) => a + b, 0) / n, protein: all.protein / n }
  }, [entries])
  const goals = averageGoals(settings)

  return (
    <>
      <SectionTitle
        action={
          <button onClick={() => navigate('/recap')} className="text-sm font-medium text-accent">
            Bilan de la semaine
          </button>
        }
      >
        Muscles travaillés
      </SectionTitle>
      <Card>
        <Tabs
          value={week}
          onChange={setWeek}
          tabs={[
            { value: '0', label: 'Cette semaine' },
            { value: '1', label: 'Semaine dernière' },
          ]}
        />
        <div className="mt-3">
          <MuscleMap sets={weekSets} />
        </div>
      </Card>

      <div className="mt-3">
        <Stagnations limit={5} />
      </div>

      <SectionTitle>Depuis le début</SectionTitle>
      <Card className="grid grid-cols-3 gap-2">
        <Stat label="Séances" value={totals.count} />
        <Stat label="Volume total" value={formatNumber(totals.volume / 1000, 1)} unit="t" />
        <Stat label="Temps" value={formatDuration(totals.duration)} />
      </Card>

      <SectionTitle>Séances par semaine</SectionTitle>
      <Card className="p-3">
        <BarsChart data={perWeek} dataKey="n" labelKey="label" format={(v) => `${v} séance${v > 1 ? 's' : ''}`} />
      </Card>

      <SectionTitle>Séries par muscle (30 jours)</SectionTitle>
      <Card className="space-y-2">
        {muscleSets.length === 0 && <p className="text-sm text-muted">Aucune séance ces 30 derniers jours.</p>}
        {muscleSets.map(([m, n]) => (
          <div key={m} className="flex items-center gap-2 text-sm">
            <span className="w-24 shrink-0 truncate text-fg-soft">{MUSCLE_LABELS[m]}</span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-raised">
              <div className="h-full rounded-full bg-accent" style={{ width: `${(n / maxSets) * 100}%` }} />
            </div>
            <span className="w-8 text-right font-semibold">{n}</span>
          </div>
        ))}
      </Card>

      <SectionTitle>Nutrition (7 derniers jours)</SectionTitle>
      <Card className="grid grid-cols-3 gap-2">
        <Stat label="Jours suivis" value={`${nutrition.days}/7`} />
        <Stat label="Moy. kcal" value={nutrition.days ? Math.round(nutrition.kcal) : '—'} />
        <Stat label="Moy. protéines" value={nutrition.days ? Math.round(nutrition.protein) : '—'} unit="g" />
      </Card>
      {nutrition.days > 0 && (
        <p className="mt-2 text-xs text-muted">
          Objectif : {goals.kcal} kcal et {goals.protein} g de protéines par jour{settings.splitGoals && ', en moyenne'}.
        </p>
      )}
    </>
  )
}

/** Entrée vers l'analyse du physique par l'IA, avec le rappel de la dernière analyse. */
function BodyAnalysisCard() {
  const navigate = useNavigate()
  const last = useLiveQuery(() => db.bodyAnalyses.orderBy('date').last(), [])
  return (
    <>
      <SectionTitle>Analyse du physique</SectionTitle>
      <Card onClick={() => navigate('/progress/body-analysis')} className="flex items-center gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent/12 text-accent">
          <Sparkles size={22} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-medium">Analyser mon physique par IA</div>
          <div className="text-sm text-muted">
            {last
              ? `Dernière analyse le ${formatShortDate(fromISODate(last.date))} · masse grasse ${last.bodyFatLow}–${last.bodyFatHigh} %`
              : 'Masse grasse estimée, points forts, zones à travailler, conseils.'}
          </div>
        </div>
        <ChevronRight size={18} className="shrink-0 text-faint" />
      </Card>
    </>
  )
}
