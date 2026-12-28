import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, Columns2, ImagePlus, Plus, Ruler, Trash2 } from 'lucide-react'
import { useRef, useState, type ChangeEvent } from 'react'
import { TrendChart } from '../../components/charts'
import { Button, Card, Chip, EmptyState, Field, IconButton, NumberInput, SectionTitle, Sheet, Tabs } from '../../components/ui'
import { db } from '../../lib/db'
import { useSubmit } from '../../lib/hooks'
import { compressImage } from '../../lib/image'
import { photoDate } from '../../lib/photo-date'
import { addProgressPhoto, deleteProgressPhoto, useImages } from '../../lib/photos'
import type { Measurement, ProgressPhoto, StoredPhoto } from '../../lib/types'
import { cn, formatNumber, formatShortDate, fromISODate, toISODate, uid } from '../../lib/utils'
import { alertDialog, confirmDelete, toast } from '../../lib/dialog'

type MeasureKey = Exclude<keyof Measurement, 'id' | 'date'>

const MEASURES: { key: MeasureKey; label: string; unit: string }[] = [
  { key: 'waist', label: 'Tour de taille', unit: 'cm' },
  { key: 'chest', label: 'Poitrine', unit: 'cm' },
  { key: 'shoulders', label: 'Épaules', unit: 'cm' },
  { key: 'arm', label: 'Bras', unit: 'cm' },
  { key: 'thigh', label: 'Cuisse', unit: 'cm' },
  { key: 'hips', label: 'Hanches', unit: 'cm' },
  { key: 'calf', label: 'Mollet', unit: 'cm' },
  { key: 'neck', label: 'Cou', unit: 'cm' },
  { key: 'bodyFat', label: 'Masse grasse', unit: '%' },
]

/** Dernière valeur connue de chaque mesure, et son écart avec la première. */
function latestMeasures(list: Measurement[]) {
  const out = new Map<MeasureKey, { value: number; date: string; delta?: number }>()
  const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date))
  for (const m of MEASURES) {
    const xs = sorted.filter((x) => x[m.key] != null)
    if (!xs.length) continue
    const last = xs[xs.length - 1]
    out.set(m.key, { value: last[m.key]!, date: last.date, delta: xs.length > 1 ? last[m.key]! - xs[0][m.key]! : undefined })
  }
  return out
}

export function Measurements() {
  const list = useLiveQuery(() => db.measurements.orderBy('date').toArray(), [])
  const [form, setForm] = useState(false)
  const [chart, setChart] = useState<MeasureKey>('waist')
  const latest = latestMeasures(list ?? [])
  const data = (list ?? []).filter((m) => m[chart] != null).map((m) => ({ date: fromISODate(m.date).getTime(), value: m[chart]! }))
  const shown = MEASURES.filter((m) => latest.has(m.key))
  const unit = MEASURES.find((m) => m.key === chart)!.unit

  return (
    <>
      <SectionTitle
        action={
          <Button variant="tertiary" size="sm" onClick={() => setForm(true)}>
            <Plus size={16} /> Mesurer
          </Button>
        }
      >
        Mensurations
      </SectionTitle>
      {shown.length === 0 ? (
        <Card>
          <EmptyState icon={<Ruler size={36} className="text-accent/70" />} title="Aucune mensuration">
            Le tour de taille ou de bras révèle souvent la progression mieux que la balance.
          </EmptyState>
        </Card>
      ) : (
        <Card className="p-3">
          <div className="grid grid-cols-3 gap-2">
            {shown.map((m) => {
              const v = latest.get(m.key)!
              return (
                <button
                  key={m.key}
                  onClick={() => setChart(m.key)}
                  className={cn('press rounded-xl border p-2 text-left', chart === m.key ? 'border-accent/50 bg-accent/8' : 'border-line/70 bg-raised/40')}
                >
                  <div className="truncate text-[11px] text-muted">{m.label}</div>
                  <div className="font-display text-lg font-semibold text-fg">
                    {formatNumber(v.value)}
                    <span className="ml-0.5 text-xs font-normal text-muted">{m.unit}</span>
                  </div>
                  {v.delta != null && v.delta !== 0 && (
                    <div className="text-[11px] text-muted">
                      {v.delta > 0 ? '+' : '−'}
                      {formatNumber(Math.abs(v.delta))} {m.unit}
                    </div>
                  )}
                </button>
              )
            })}
          </div>
          {data.length >= 2 && (
            <div className="mt-3">
              <TrendChart data={data} unit={unit} height={150} />
            </div>
          )}
        </Card>
      )}
      {form && <MeasurementForm last={list?.at(-1)} onClose={() => setForm(false)} />}
    </>
  )
}

function MeasurementForm({ last, onClose }: { last?: Measurement; onClose: () => void }) {
  const [date, setDate] = useState(toISODate())
  const [values, setValues] = useState<Partial<Record<MeasureKey, number>>>({})
  const [saving, submit] = useSubmit()
  const filled = Object.values(values).some((v) => v != null)
  const save = async () => {
    const existing = await db.measurements.where('date').equals(date).first()
    await db.measurements.put({ ...existing, ...values, id: existing?.id ?? uid(), date })
    onClose()
  }
  return (
    <Sheet open onClose={onClose} title="Nouvelles mensurations">
      <div className="space-y-3">
        <Field label="Date">
          <input type="date" value={date} max={toISODate()} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-12 w-full rounded-xl bg-raised px-3 text-fg" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          {MEASURES.map((m) => (
            <Field key={m.key} label={`${m.label} (${m.unit})`}>
              <NumberInput
                value={values[m.key]}
                onChange={(v) => setValues((s) => ({ ...s, [m.key]: v }))}
                placeholder={last?.[m.key] != null ? String(last[m.key]).replace('.', ',') : ''}
              />
            </Field>
          ))}
        </div>
        <p className="text-xs text-muted">Mesure au même moment de la journée (idéalement le matin), ruban à plat, sans serrer.</p>
        <Button variant="primary" size="lg" className="w-full" disabled={!filled || saving} onClick={() => void submit(save)}>
          Enregistrer
        </Button>
      </div>
    </Sheet>
  )
}

const POSE_LABELS: Record<ProgressPhoto['pose'], string> = { front: 'Face', side: 'Profil', back: 'Dos' }

/** Photo en pleine taille ; la miniature occupe la place le temps du chargement. */
function FullPhoto({ photo, className }: { photo: StoredPhoto; className: string }) {
  const src = useImages('photos', photo.id)?.[0] ?? photo.thumb
  return src ? <img src={src} alt="" className={className} /> : <div className={cn(className, 'aspect-[3/4] bg-raised')} />
}

export function ProgressPhotos() {
  const photos = useLiveQuery(() => db.photos.orderBy('date').reverse().toArray(), [])
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const [pose, setPose] = useState<ProgressPhoto['pose']>('front')
  const [busy, setBusy] = useState(false)
  const [viewing, setViewing] = useState<StoredPhoto | null>(null)
  const [compare, setCompare] = useState<string[] | null>(null)
  const list = (photos ?? []).filter((p) => p.pose === pose)

  /** Une photo prise à l'instant est datée du jour ; une photo de la galerie, du jour où elle a été prise. */
  const add = async (files: File[], fromGallery: boolean) => {
    setBusy(true)
    let added = 0
    let undated = 0
    for (const file of files) {
      try {
        const taken = fromGallery ? await photoDate(file) : toISODate()
        const dataUrl = await compressImage(file, 1080, 0.78)
        await addProgressPhoto({ id: uid(), date: taken ?? toISODate(), pose, dataUrl, createdAt: Date.now() })
        added++
        if (!taken) undated++
      } catch {
        /* photo suivante : le bilan est affiché à la fin */
      }
    }
    setBusy(false)
    const failed = files.length - added
    const many = undated > 1
    const dateHelp =
      undated > 0 && `${many ? `${undated} photos sans date sont rangées` : 'Une photo sans date est rangée'} à aujourd'hui. Pour corriger, touche la photo et change sa date.`
    if (failed) {
      const title = files.length === 1 ? 'Impossible de lire cette photo' : `${failed} photo${failed > 1 ? 's' : ''} sur ${files.length} impossible${failed > 1 ? 's' : ''} à lire`
      void alertDialog({ title, message: ['Essaie avec une autre image (JPEG ou PNG).', dateHelp].filter(Boolean).join(' ') })
    } else if (dateHelp) void alertDialog({ title: 'Date à vérifier', message: dateHelp })
    else if (fromGallery) toast(added > 1 ? `${added} photos ajoutées à leur date de prise ✓` : 'Photo ajoutée à sa date de prise ✓')
  }
  const onPick = (fromGallery: boolean) => (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    if (files.length) void add(files, fromGallery)
  }

  const pickForCompare = (p: StoredPhoto) => {
    if (!compare) return setViewing(p)
    const next = compare.includes(p.id) ? compare.filter((id) => id !== p.id) : [...compare, p.id].slice(-2)
    setCompare(next)
  }
  const chosen = list.filter((p) => compare?.includes(p.id)).sort((a, b) => a.date.localeCompare(b.date))
  const pair = chosen.length === 2 ? chosen : null

  return (
    <>
      <SectionTitle
        action={
          list.length >= 2 && (
            <Button variant="tertiary" size="sm" onClick={() => setCompare(compare ? null : [])}>
              <Columns2 size={16} /> {compare ? 'Annuler' : 'Comparer'}
            </Button>
          )
        }
      >
        Photos de progression
      </SectionTitle>
      <Card className="p-3">
        <Tabs
          value={pose}
          onChange={(p) => (setPose(p), setCompare(compare && []))}
          tabs={(Object.keys(POSE_LABELS) as ProgressPhoto['pose'][]).map((value) => ({ value, label: POSE_LABELS[value] }))}
        />
        {compare && <p className="mt-2 text-xs text-accent-soft">Choisis deux photos à comparer ({compare.length}/2).</p>}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="grid aspect-[3/4] grid-rows-2 gap-2">
            {[
              { label: 'Prendre', name: 'Prendre une photo', Icon: Camera, input: camera },
              { label: 'Galerie', name: 'Choisir dans la galerie', Icon: ImagePlus, input: gallery },
            ].map(({ label, name, Icon, input }) => (
              <button
                key={label}
                aria-label={name}
                onClick={() => input.current?.click()}
                disabled={busy}
                className="press flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-accent/40 text-xs text-accent active:bg-accent/10 disabled:opacity-50"
              >
                <Icon size={20} />
                {busy ? 'Ajout…' : label}
              </button>
            ))}
          </div>
          {list.map((p) => (
            <button
              key={p.id}
              onClick={() => pickForCompare(p)}
              className={cn('press relative aspect-[3/4] overflow-hidden rounded-xl border', compare?.includes(p.id) ? 'border-accent ring-2 ring-accent/50' : 'border-line/70')}
            >
              {p.thumb ? (
                <img src={p.thumb} alt={`${POSE_LABELS[p.pose]} du ${formatShortDate(fromISODate(p.date))}`} className="size-full object-cover" loading="lazy" />
              ) : (
                // Miniature en préparation (juste après la mise à jour ou une restauration)
                <span
                  role="img"
                  aria-label={`${POSE_LABELS[p.pose]} du ${formatShortDate(fromISODate(p.date))}`}
                  className="flex size-full items-center justify-center bg-raised text-muted"
                >
                  <Camera size={22} />
                </span>
              )}
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-canvas/90 to-transparent px-1.5 pt-4 pb-1 text-left text-[11px] text-fg">
                {formatShortDate(fromISODate(p.date))}
              </span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-faint">
          Les photos restent sur ton téléphone, sauf si tu actives la copie Google Drive. Même lumière, même distance, même pose : la comparaison n'en sera que plus parlante.
        </p>
        <input ref={camera} type="file" accept="image/*" capture="user" className="hidden" onChange={onPick(false)} />
        <input ref={gallery} type="file" accept="image/*" multiple aria-label="Photos de la galerie" className="hidden" onChange={onPick(true)} />
      </Card>

      <Sheet open={!!viewing} onClose={() => setViewing(null)} title={viewing ? `${POSE_LABELS[viewing.pose]} · ${formatShortDate(fromISODate(viewing.date))}` : ''}>
        {viewing && (
          <>
            <FullPhoto photo={viewing} className="w-full rounded-xl" />
            <div className="mt-3 flex items-center gap-2">
              <input
                type="date"
                aria-label="Date de la photo"
                value={viewing.date}
                max={toISODate()}
                onChange={async (e) => {
                  if (!e.target.value) return
                  await db.photos.update(viewing.id, { date: e.target.value })
                  setViewing({ ...viewing, date: e.target.value })
                }}
                className="h-11 flex-1 rounded-xl bg-raised px-3 text-fg"
              />
              <IconButton
                aria-label="Supprimer la photo"
                className="text-danger"
                onClick={async () => {
                  if (!(await confirmDelete('Supprimer cette photo ?'))) return
                  await deleteProgressPhoto(viewing.id)
                  setViewing(null)
                }}
              >
                <Trash2 size={20} />
              </IconButton>
            </div>
          </>
        )}
      </Sheet>

      <Sheet open={!!pair} onClose={() => setCompare(null)} title="Avant / après" full>
        {pair && (
          <div className="grid grid-cols-2 gap-2">
            {pair.map((p, i) => (
              <figure key={p.id}>
                <FullPhoto photo={p} className="aspect-[3/4] w-full rounded-xl object-cover" />
                <figcaption className="mt-1.5 text-center text-sm">
                  <span className={i ? 'text-accent' : 'text-muted'}>{i ? 'Après' : 'Avant'}</span> · {formatShortDate(fromISODate(p.date))}
                </figcaption>
              </figure>
            ))}
            <div className="col-span-2 mt-1 flex justify-center">
              <Chip>{Math.round((fromISODate(pair[1].date).getTime() - fromISODate(pair[0].date).getTime()) / 86400000)} jours d'écart</Chip>
            </div>
          </div>
        )}
      </Sheet>
    </>
  )
}
