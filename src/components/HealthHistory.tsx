import { useLiveQuery } from 'dexie-react-hooks'
import { Footprints, Moon } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db } from '../lib/db'
import { average, formatSleep, isHealthLinked, useHealth } from '../lib/health'
import { useToday } from '../lib/hooks'
import type { HealthDay } from '../lib/types'
import { addDays, formatNumber, formatShortDate, fromISODate } from '../lib/utils'
import { BarsChart } from './charts'
import { Card, SectionTitle, Stat, Tabs } from './ui'

const formatSteps = (n: number) => formatNumber(n, 0)

/** Accueil : pas du jour et dernière nuit, si Health Connect est relié à ce profil. */
export function HealthToday({ date }: { date: string }) {
  const navigate = useNavigate()
  const linked = isHealthLinked(useHealth())
  const day = useLiveQuery(() => db.health.get(date), [date])
  if (!linked) return null
  return (
    <div className="mt-3 grid grid-cols-2 gap-3">
      <Card onClick={() => navigate('/progress')} className="p-3.5">
        <div className="label flex items-center gap-1">
          <Footprints size={11} /> Pas
        </div>
        <div className="font-display mt-1 text-xl font-semibold">{day?.steps != null ? formatSteps(day.steps) : '—'}</div>
        <div className="text-xs text-muted">aujourd'hui</div>
      </Card>
      <Card onClick={() => navigate('/progress')} className="p-3.5">
        <div className="label flex items-center gap-1">
          <Moon size={11} /> Sommeil
        </div>
        <div className="font-display mt-1 text-xl font-semibold">{day?.sleepMin != null ? formatSleep(day.sleepMin) : '—'}</div>
        <div className="text-xs text-muted">cette nuit</div>
      </Card>
    </div>
  )
}

/** Progrès → Corps : moyennes et graphique des pas et du sommeil. Rien tant qu'aucune donnée n'a été reçue. */
export function HealthHistory() {
  const today = useToday()
  const all = useLiveQuery(() => db.health.where('date').between(addDays(today, -29), today, true, true).toArray(), [today])
  const [picked, setPicked] = useState<'steps' | 'sleepMin'>()
  const has = (key: 'steps' | 'sleepMin') => !!all?.some((d) => d[key] != null)
  if (!all || (!has('steps') && !has('sleepMin'))) return null

  const view = picked ?? (has('steps') ? 'steps' : 'sleepMin')
  const format = view === 'steps' ? formatSteps : formatSleep
  const byDate = new Map(all.map((d) => [d.date, d]))
  const bars = Array.from({ length: 14 }, (_, i) => {
    const date = addDays(today, i - 13)
    return { label: formatShortDate(fromISODate(date)), value: byDate.get(date)?.[view] ?? 0 }
  })
  // La journée en cours n'est pas finie : elle ferait baisser la moyenne des pas
  const complete = view === 'steps' ? all.filter((d) => d.date !== today) : all
  const last = view === 'steps' ? addDays(today, -1) : today
  const since = (n: number): HealthDay[] => complete.filter((d) => d.date > addDays(last, -n))
  const show = (n: number | undefined) => (n == null ? '—' : format(n))

  return (
    <>
      <SectionTitle>Activité et sommeil</SectionTitle>
      <Card className="p-3">
        <Tabs
          value={view}
          onChange={setPicked}
          tabs={[
            { value: 'steps', label: 'Pas' },
            { value: 'sleepMin', label: 'Sommeil' },
          ]}
        />
        <div className="mt-3 grid grid-cols-3 gap-2 px-1">
          <Stat label={view === 'steps' ? "Aujourd'hui" : 'Cette nuit'} value={show(byDate.get(today)?.[view])} />
          <Stat label="Moy. 7 j" value={show(average(since(7), view))} />
          <Stat label="Moy. 30 j" value={show(average(since(30), view))} />
        </div>
        <div className="mt-3">
          {has(view) ? (
            <BarsChart data={bars} dataKey="value" labelKey="label" format={(v) => (view === 'steps' ? `${formatSteps(v)} pas` : formatSleep(v))} />
          ) : (
            <p className="py-8 text-center text-sm text-muted">Aucune donnée reçue de Health Connect ces 30 derniers jours.</p>
          )}
        </div>
      </Card>
    </>
  )
}
