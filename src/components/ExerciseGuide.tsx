import { ChevronDown } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CATEGORY_LABELS, exerciseImages, LEVEL_LABELS } from '../lib/exercises-data'
import { keepPhotos, usePhoto } from '../lib/exercise-photos'
import type { Exercise } from '../lib/types'
import { Card, SectionTitle } from './ui'

let guides: Promise<Record<string, string[]>> | undefined
const loadGuides = () => (guides ??= import('../data/exercise-guides.json').then((m) => m.default as Record<string, string[]>))

function GuidePhoto({ url, alt, visible, onError }: { url: string; alt: string; visible: boolean; onError: () => void }) {
  const src = usePhoto(url)
  if (!src) return null
  return <img src={src} alt={alt} onError={onError} className="absolute inset-0 size-full object-contain transition-opacity duration-300" style={{ opacity: visible ? 1 : 0 }} />
}

/** Photos de l'exercice (alternance départ / arrivée pour suggérer le mouvement) et consignes d'exécution. */
export function ExerciseGuide({ exercise, collapsed }: { exercise: Exercise; collapsed?: boolean }) {
  const images = exerciseImages(exercise)
  const [frame, setFrame] = useState(0)
  const [failed, setFailed] = useState(false)
  const [steps, setSteps] = useState<string[] | null>(null)

  useEffect(() => {
    if (images.length < 2) return
    const t = setInterval(() => setFrame((f) => (f + 1) % 2), 1100)
    return () => clearInterval(t)
  }, [images.length])

  // Fiche consultée : ses photos resteront disponibles hors connexion
  const urls = images.join(' ')
  useEffect(() => void keepPhotos(urls.split(' ')), [urls])

  useEffect(() => {
    let cancelled = false
    loadGuides().then((g) => !cancelled && setSteps(g[exercise.guideId ?? exercise.id] ?? null))
    return () => {
      cancelled = true
    }
  }, [exercise.id, exercise.guideId])

  if (!images.length && !steps) return null
  return (
    <>
      {images.length > 0 && !failed && (
        <div className="relative mt-4 aspect-[4/3] overflow-hidden rounded-2xl bg-white">
          {images.map((src, i) => (
            <GuidePhoto
              key={src}
              url={src}
              alt={i === 0 ? `${exercise.name} : position de départ` : `${exercise.name} : position d'arrivée`}
              visible={frame === i}
              onError={() => setFailed(true)}
            />
          ))}
        </div>
      )}
      {(exercise.category || exercise.level) && (
        <div className="mt-2 flex gap-1.5 text-xs">
          {exercise.category && <span className="rounded-full bg-raised px-2.5 py-1 text-fg-soft">{CATEGORY_LABELS[exercise.category]}</span>}
          {exercise.level && <span className="rounded-full bg-raised px-2.5 py-1 text-fg-soft">Niveau {LEVEL_LABELS[exercise.level].toLowerCase()}</span>}
        </div>
      )}
      {steps && steps.length > 0 && (
        <>
          {!collapsed && <SectionTitle>Comment faire</SectionTitle>}
          <Card className={collapsed ? 'mt-3 p-0' : undefined}>
            {/* Exercice déjà pratiqué : les consignes se déplient à la demande, la progression passe devant */}
            <details open={!collapsed} className="group">
              <summary className={collapsed ? 'flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium text-fg-soft' : 'hidden'}>
                Comment faire ({steps.length} étapes)
                <ChevronDown size={18} className="text-muted transition-transform group-open:rotate-180" />
              </summary>
              <div className={collapsed ? 'px-4 pb-4' : undefined}>
                <ol className="space-y-2.5 text-sm text-fg-soft">
                  {steps.map((s, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-bold text-accent-soft">{i + 1}</span>
                      <span>{s}</span>
                    </li>
                  ))}
                </ol>
                <p className="mt-3 text-[11px] text-muted">Illustrations et consignes : Free Exercise DB (domaine public).</p>
              </div>
            </details>
          </Card>
        </>
      )}
    </>
  )
}
