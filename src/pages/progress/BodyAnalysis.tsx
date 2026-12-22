import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, ChevronRight, ImagePlus, Sparkles, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { SolarSigil } from '../../components/SolarSigil'
import { Button, Card, List, Page, SectionTitle, Sheet, Toggle } from '../../components/ui'
import { analyzeBody, POSE_CAPTION } from '../../lib/body-ai'
import { coachContext } from '../../lib/coach-context'
import { db } from '../../lib/db'
import { useLatestBodyweight, useSettings } from '../../lib/hooks'
import { goalsForDay } from '../../lib/nutrition'
import { compressImage } from '../../lib/image'
import { addProgressPhoto, progressPhotosOf } from '../../lib/photos'
import { aiKey } from '../../lib/plate-ai'
import { ageFromBirthYear } from '../../lib/stats'
import type { BodyAnalysis, ProgressPhoto } from '../../lib/types'
import { cn, formatNumber, formatShortDate, fromISODate, toISODate, uid } from '../../lib/utils'
import { AiKeySetup } from '../nutrition/PlatePhoto'
import { confirmDelete } from '../../lib/dialog'

const POSES: ProgressPhoto['pose'][] = ['front', 'side', 'back']
const POSE_SHORT: Record<ProgressPhoto['pose'], string> = { front: 'Face', side: 'Profil', back: 'Dos' }

/** Fourchette de masse grasse : « 14–17 % » */
const fatRange = (a: Pick<BodyAnalysis, 'bodyFatLow' | 'bodyFatHigh'>) => `${a.bodyFatLow}–${a.bodyFatHigh} %`

/** Détail d'une analyse (résultat du jour ou ancienne analyse). */
function AnalysisView({ analysis }: { analysis: BodyAnalysis }) {
  const bullets = (items: string[]) => (
    <ul className="space-y-1.5 text-[15px] text-fg-soft">
      {items.map((t) => (
        <li key={t} className="flex gap-2">
          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
          {t}
        </li>
      ))}
    </ul>
  )
  return (
    <div className="space-y-3">
      <Card>
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="label">Masse grasse estimée</div>
            <div className="font-display text-[34px] leading-tight font-bold">{fatRange(analysis)}</div>
          </div>
          {analysis.weight != null && (
            <div className="text-right">
              <div className="label">Poids</div>
              <div className="font-display text-xl font-semibold">{formatNumber(analysis.weight)} kg</div>
            </div>
          )}
        </div>
        <p className="mt-3 text-[15px] text-fg-soft">{analysis.summary}</p>
        <p className="mt-2 text-xs text-muted">Estimation visuelle par l'IA : un repère pour suivre ton évolution, pas une mesure ni un avis médical.</p>
      </Card>

      {analysis.progress && (
        <Card>
          <div className="label text-accent">Depuis la dernière analyse</div>
          <p className="mt-1 text-[15px] text-fg-soft">{analysis.progress}</p>
        </Card>
      )}

      <Card>
        <div className="mb-3 font-semibold">Développement par zone</div>
        <div className="space-y-3">
          {analysis.areas.map((a) => (
            <div key={a.area}>
              <div className="flex items-baseline justify-between text-[15px]">
                <span className="font-medium">{a.area}</span>
                <span className="text-muted">{a.score ? `${a.score}/5` : 'non visible'}</span>
              </div>
              <div className="mt-1 flex gap-1" aria-hidden>
                {[1, 2, 3, 4, 5].map((n) => (
                  <span key={n} className={cn('h-1.5 flex-1 rounded-full', n <= a.score ? 'bg-accent' : 'bg-raised')} />
                ))}
              </div>
              {a.comment && <p className="mt-1 text-[13px] text-muted">{a.comment}</p>}
            </div>
          ))}
        </div>
      </Card>

      {analysis.strengths.length > 0 && (
        <Card>
          <div className="mb-2 font-semibold">Points forts</div>
          {bullets(analysis.strengths)}
        </Card>
      )}
      {analysis.improvements.length > 0 && (
        <Card>
          <div className="mb-2 font-semibold">À travailler en priorité</div>
          {bullets(analysis.improvements)}
        </Card>
      )}
      {analysis.posture && (
        <Card>
          <div className="mb-1 font-semibold">Posture et symétrie</div>
          <p className="text-[15px] text-fg-soft">{analysis.posture}</p>
        </Card>
      )}
      {analysis.advice.length > 0 && (
        <Card>
          <div className="mb-2 font-semibold">Conseils</div>
          {bullets(analysis.advice)}
        </Card>
      )}
      {analysis.note && <p className="px-1 text-xs text-muted">Limites de cette analyse : {analysis.note}</p>}
    </div>
  )
}

/** « Analyse du physique » : une à trois photos (face, profil, dos) analysées par l'IA, résultat conservé. */
export default function BodyAnalysisPage() {
  const settings = useSettings()
  const weight = useLatestBodyweight()
  const history = useLiveQuery(() => db.bodyAnalyses.orderBy('date').reverse().toArray(), [])
  const todays = useLiveQuery(() => progressPhotosOf(toISODate()), [])
  const [picked, setPicked] = useState<Partial<Record<ProgressPhoto['pose'], ProgressPhoto>>>({})
  const [prefilled, setPrefilled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needKey, setNeedKey] = useState(false)
  const [result, setResult] = useState<BodyAnalysis | null>(null)
  const [viewing, setViewing] = useState<BodyAnalysis | null>(null)
  const [withData, setWithData] = useState(true)
  const [target, setTarget] = useState<ProgressPhoto['pose']>('front')
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const ctrl = useRef<AbortController | null>(null)

  useEffect(() => () => ctrl.current?.abort(), [])

  // Reprend les photos de progression déjà prises aujourd'hui (la plus récente de chaque vue)
  if (!prefilled && todays) {
    setPrefilled(true)
    const latest: typeof picked = {}
    for (const p of [...todays].sort((a, b) => a.createdAt - b.createdAt)) latest[p.pose] = p
    setPicked(latest)
  }

  const photos = POSES.map((p) => picked[p]).filter((p): p is ProgressPhoto => !!p)

  const addPhoto = async (file: File) => {
    setError(null)
    try {
      const photo: ProgressPhoto = { id: uid(), date: toISODate(), pose: target, dataUrl: await compressImage(file, 1080, 0.8), createdAt: Date.now() }
      // Rangée avec les photos de progression : elle servira aux comparaisons futures
      await addProgressPhoto(photo)
      setPicked((prev) => ({ ...prev, [target]: photo }))
    } catch {
      setError('Impossible de lire cette photo. Essaie avec une autre image (JPEG ou PNG).')
    }
  }
  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (f) void addPhoto(f)
  }

  const analyze = async () => {
    const key = aiKey()
    if (!key) return setNeedKey(true)
    setError(null)
    setBusy(true)
    ctrl.current?.abort()
    const c = (ctrl.current = new AbortController())
    try {
      const prev = history?.[0]
      const age = ageFromBirthYear(settings.birthYear)
      // Séances, rangs, alimentation et mensurations : pour des conseils fondés sur ce que tu fais vraiment
      const appData = withData
        ? coachContext({
            workouts: await db.workouts.toArray(),
            exercises: await db.exercises.toArray(),
            profile: { sex: settings.sex, age, heightCm: settings.heightCm, bodyweight: weight, goal: settings.goal, weeklyGoal: settings.weeklyWorkoutGoal },
            body: weight ? { sex: settings.sex, bodyweight: weight, heightCm: settings.heightCm, age } : null,
            entries: await db.entries.toArray(),
            goals: goalsForDay(settings, true),
            bodyweights: await db.bodyweights.toArray(),
            measurements: await db.measurements.toArray(),
          })
        : undefined
      const res = await analyzeBody(
        photos,
        {
          sex: settings.sex,
          age,
          appData,
          heightCm: settings.heightCm,
          weight,
          goal: settings.goal,
          physiqueGoal: settings.physiqueGoal,
          previous: prev && { date: prev.date, bodyFatLow: prev.bodyFatLow, bodyFatHigh: prev.bodyFatHigh, weight: prev.weight, summary: prev.summary, areas: prev.areas },
        },
        key,
        c.signal,
      )
      if (c.signal.aborted) return
      if (!res.usable) throw new Error(res.note || 'Photos inexploitables : prends-toi en entier, debout, avec une bonne lumière.')
      const { usable: _usable, ...fields } = res
      const saved: BodyAnalysis = { id: uid(), date: toISODate(), createdAt: Date.now(), photoIds: photos.map((p) => p.id), weight, ...fields }
      await db.bodyAnalyses.add(saved)
      setResult(saved)
      window.scrollTo({ top: 0 })
    } catch (e) {
      if (!c.signal.aborted) setError((e as Error).message || 'Analyse impossible.')
    } finally {
      if (!c.signal.aborted) setBusy(false)
    }
  }

  const remove = async (a: BodyAnalysis) => {
    if (!(await confirmDelete(`Supprimer l'analyse du ${formatShortDate(fromISODate(a.date))} ?`, 'Les photos sont conservées.'))) return
    await db.bodyAnalyses.delete(a.id)
    setViewing(null)
    if (result?.id === a.id) setResult(null)
  }

  const past = (history ?? []).filter((a) => a.id !== result?.id)

  return (
    <Page back title="Analyse du physique" subtitle="Par l'IA, sur photos">
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPick} />
      <input ref={gallery} type="file" accept="image/*" className="hidden" onChange={onPick} />

      {result ? (
        <>
          <AnalysisView analysis={result} />
          <Button variant="secondary" className="mt-3 w-full" onClick={() => setResult(null)}>
            <Camera size={18} /> Nouvelle analyse
          </Button>
        </>
      ) : (
        <>
          <Card>
            <div className="font-semibold">Tes photos du jour</div>
            <p className="mt-1 text-sm text-muted">
              Une à trois vues, en entier, debout, bras légèrement écartés, avec une bonne lumière. Reprends les mêmes conditions à chaque fois pour que l'évolution soit
              comparable.
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {POSES.map((pose) => {
                const p = picked[pose]
                return (
                  <div key={pose}>
                    <div className="relative">
                      <button
                        aria-label={p ? `Changer la photo ${POSE_CAPTION[pose].toLowerCase()}` : `Ajouter la photo ${POSE_CAPTION[pose].toLowerCase()}`}
                        disabled={busy}
                        onClick={() => {
                          setTarget(pose)
                          camera.current?.click()
                        }}
                        className="press flex aspect-[3/4] w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-xl bg-raised text-xs text-accent"
                      >
                        {p ? (
                          <img src={p.dataUrl} alt={POSE_CAPTION[pose]} className={cn('size-full object-cover', busy && 'opacity-50')} />
                        ) : (
                          <>
                            <Camera size={22} />
                            Prendre
                          </>
                        )}
                      </button>
                      {p && !busy && (
                        <button
                          aria-label={`Retirer la photo ${POSE_CAPTION[pose].toLowerCase()}`}
                          onClick={() => setPicked((prev) => ({ ...prev, [pose]: undefined }))}
                          className="absolute top-1 right-1 rounded-full bg-black/60 p-1 text-white"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs">
                      <span className="text-fg-soft">{POSE_SHORT[pose]}</span>
                      <button
                        aria-label={`Choisir dans la galerie : ${POSE_CAPTION[pose].toLowerCase()}`}
                        disabled={busy}
                        onClick={() => {
                          setTarget(pose)
                          gallery.current?.click()
                        }}
                        className="-m-1.5 p-1.5 text-accent"
                      >
                        <ImagePlus size={16} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>

          {busy ? (
            <Card className="mt-3 flex flex-col items-center gap-3 py-6 text-center">
              <SolarSigil size={36} className="animate-spin text-accent [animation-duration:2.4s]" />
              <p className="text-sm text-fg-soft">Analyse en cours… 20 à 60 secondes</p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  ctrl.current?.abort()
                  setBusy(false)
                }}
              >
                Annuler
              </Button>
            </Card>
          ) : needKey ? (
            <Card className="mt-3">
              <div className="mb-3 flex items-center gap-2 text-accent">
                <Sparkles size={18} />
                <span className="font-semibold">Activer l'analyse par IA</span>
              </div>
              <AiKeySetup
                onSaved={() => {
                  setNeedKey(false)
                  void analyze()
                }}
              />
            </Card>
          ) : (
            <>
              <Card className="mt-3">
                <Toggle
                  checked={withData}
                  onChange={setWithData}
                  label="Joindre mes données de l'appli"
                  hint="Séances du dernier mois, rangs, alimentation des 14 derniers jours, poids et mensurations : les conseils s'appuient dessus."
                />
              </Card>
              <Button variant="primary" size="lg" className="mt-3 w-full" disabled={!photos.length} onClick={analyze}>
                <Sparkles size={20} /> Analyser mon physique
              </Button>
              <p className="mt-2 px-1 text-xs text-muted">
                Tes photos{withData ? ' et ces données' : ''} sont envoyées à l'IA (Google Gemini) avec ta clé d'API pour être analysées. Les photos sont enregistrées dans tes
                photos de progression, sur ce téléphone.
              </p>
            </>
          )}

          {error && (
            <Card className="mt-3">
              <p className="text-sm text-danger">{error}</p>
            </Card>
          )}
        </>
      )}

      {past.length > 0 && (
        <>
          <SectionTitle>Analyses précédentes</SectionTitle>
          <List>
            {past.map((a) => (
              <button key={a.id} onClick={() => setViewing(a)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-raised">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{formatShortDate(fromISODate(a.date))}</div>
                  <div className="truncate text-sm text-muted">
                    Masse grasse {fatRange(a)}
                    {a.weight != null && ` · ${formatNumber(a.weight)} kg`}
                  </div>
                </div>
                <ChevronRight size={18} className="shrink-0 text-faint" />
              </button>
            ))}
          </List>
        </>
      )}

      <Sheet open={!!viewing} onClose={() => setViewing(null)} title={viewing ? `Analyse du ${formatShortDate(fromISODate(viewing.date))}` : ''} full>
        {viewing && (
          <>
            <AnalysisView analysis={viewing} />
            <Button variant="danger" className="mt-3 w-full" onClick={() => remove(viewing)}>
              <Trash2 size={18} /> Supprimer cette analyse
            </Button>
          </>
        )}
      </Sheet>
    </Page>
  )
}
