import { Check, Copy, Share2, Table } from 'lucide-react'
import { useMemo, useState } from 'react'
import { downloadBlob } from '../lib/backup'
import { alertDialog } from '../lib/dialog'
import { useDoneWorkouts, useExerciseMap } from '../lib/hooks'
import { folderOf, lastLoads, programToCsv, programToText } from '../lib/program-export'
import type { Routine } from '../lib/types'
import { toISODate } from '../lib/utils'
import { Button, Chip, Sheet, Toggle } from './ui'

const isCancel = (e: unknown) => (e as Error)?.name === 'AbortError' || /cancel/i.test((e as Error)?.message ?? '')

/** Feuille « Exporter mon programme » : toutes les routines, un dossier ou une seule, en texte ou en tableau. */
export function ProgramExportSheet({ routines, routine, onClose }: { routines: Routine[]; routine?: Routine; onClose: () => void }) {
  const exMap = useExerciseMap()
  const workouts = useDoneWorkouts()
  /** « * » : tout ; « r » : la routine choisie ; sinon « d: » et le nom du dossier */
  const [scope, setScope] = useState(routine ? 'r' : '*')
  const [withLoads, setWithLoads] = useState(true)
  const [copied, setCopied] = useState(false)
  const folders = [...new Set(routines.map(folderOf))]

  const { text, csv } = useMemo(() => {
    const picked = scope === 'r' && routine ? [routine] : scope === '*' ? routines : routines.filter((r) => `d:${folderOf(r)}` === scope)
    // Les routines d'un même dossier se suivent, comme à l'écran
    const order = [...new Set(picked.map(folderOf))]
    const list = order.flatMap((f) => picked.filter((r) => folderOf(r) === f))
    const data = { routines: list, exMap, loads: withLoads ? lastLoads(workouts ?? []) : undefined }
    return { text: programToText(data), csv: programToCsv(data) }
  }, [scope, routine, routines, exMap, withLoads, workouts])
  const ready = exMap.size > 0 && !!workouts

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      void alertDialog({ title: 'Copie ton programme', copy: text, confirm: 'Fermer' })
    }
  }
  const share = async () => {
    try {
      if (__NATIVE__) {
        const { Share } = await import('@capacitor/share')
        await Share.share({ title: 'Mon programme', text, dialogTitle: 'Mon programme' })
      } else if (navigator.share) await navigator.share({ title: 'Mon programme', text })
      else await copy()
    } catch (e) {
      if (!isCancel(e)) await copy()
    }
  }
  const table = async () => {
    try {
      await downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `programme-audujlift-${toISODate()}.csv`, 'Mon programme')
    } catch (e) {
      void alertDialog({ title: 'Export impossible', message: (e as Error).message })
    }
  }

  return (
    <Sheet open onClose={onClose} title="Exporter mon programme">
      <div className="space-y-3">
        {(routine || folders.length > 1) && (
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
            {routine && (
              <Chip active={scope === 'r'} onClick={() => setScope('r')}>
                {routine.name}
              </Chip>
            )}
            <Chip active={scope === '*'} onClick={() => setScope('*')}>
              Tout le programme
            </Chip>
            {folders.length > 1 &&
              folders.map((f) => (
                <Chip key={f} active={scope === `d:${f}`} onClick={() => setScope(`d:${f}`)}>
                  {f}
                </Chip>
              ))}
          </div>
        )}
        <Toggle checked={withLoads} onChange={setWithLoads} label="Avec mes dernières charges" hint="La plus lourde de ta dernière séance, pour chaque exercice." />
        <pre aria-label="Aperçu" className="max-h-64 overflow-auto rounded-xl bg-raised p-3 font-sans text-xs leading-relaxed whitespace-pre-wrap text-fg-soft">
          {text}
        </pre>
        <Button variant="primary" size="lg" className="w-full" disabled={!ready} onClick={share}>
          <Share2 size={18} /> Envoyer
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" disabled={!ready} onClick={copy}>
            {copied ? <Check size={18} className="text-accent" /> : <Copy size={18} />} {copied ? 'Copié' : 'Copier'}
          </Button>
          <Button variant="secondary" disabled={!ready} onClick={table}>
            <Table size={18} /> Excel
          </Button>
        </div>
        <p className="text-xs text-muted">Pour qu'un ami ajoute une routine dans son appli, utilise plutôt « Partager avec un ami » dans le menu de la routine.</p>
      </div>
    </Sheet>
  )
}
