import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { closeDialog, useDialogState, type DialogRequest } from '../lib/dialog'
import { cn } from '../lib/utils'
import { inputClass } from './ui'

/** Boîte de dialogue centrée (confirmation, message, saisie), au style de l'appli. */
function DialogCard({ dialog }: { dialog: DialogRequest }) {
  const [text, setText] = useState(dialog.kind === 'prompt' ? (dialog.initial ?? '') : '')
  const input = useRef<HTMLInputElement>(null)

  /** Fermeture sans répondre (Échap, appui à côté) */
  const dismiss = () => {
    if (dialog.kind === 'confirm') dialog.resolve(false)
    else if (dialog.kind === 'choice') dialog.resolve(null)
    else if (dialog.kind === 'prompt') dialog.resolve(null)
    else dialog.resolve()
    closeDialog()
  }
  const cancel = () => {
    if (dialog.kind !== 'choice') return dismiss()
    dialog.resolve('cancel')
    closeDialog()
  }
  const confirm = () => {
    if (dialog.kind === 'confirm') dialog.resolve(true)
    else if (dialog.kind === 'choice') dialog.resolve('confirm')
    else if (dialog.kind === 'prompt') dialog.resolve(text)
    else dialog.resolve()
    closeDialog()
  }

  useEffect(() => {
    input.current?.select()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // En capture : la touche ne doit pas aussi fermer la feuille ouverte derrière
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      dismiss()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const button = 'press h-12 flex-1 rounded-[14px] px-3 text-[15px]'
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center px-6">
      <div className="animate-fade absolute inset-0 bg-black/45" onClick={dismiss} />
      <form
        role="alertdialog"
        aria-modal="true"
        aria-label={dialog.title}
        onSubmit={(e) => {
          e.preventDefault()
          confirm()
        }}
        className="elevated glass glass-thick animate-pop relative w-full max-w-[21rem] rounded-[28px] p-5 text-fg"
      >
        <h2 className="text-center text-[17px] leading-snug font-semibold">{dialog.title}</h2>
        {dialog.message && <p className="mt-1.5 text-center text-sm leading-snug whitespace-pre-line text-muted">{dialog.message}</p>}
        {dialog.kind === 'prompt' && (
          <input
            ref={input}
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={dialog.placeholder}
            inputMode={dialog.numeric ? 'numeric' : undefined}
            enterKeyHint="done"
            aria-label={dialog.title}
            className={cn(inputClass, 'mt-3')}
          />
        )}
        {dialog.kind === 'alert' && dialog.copy && (
          <input ref={input} readOnly value={dialog.copy} aria-label="Texte à copier" onFocus={(e) => e.currentTarget.select()} className={cn(inputClass, 'mt-3 text-sm')} />
        )}
        <div className="mt-4 flex gap-2">
          {dialog.kind !== 'alert' && (
            <button type="button" onClick={cancel} className={cn(button, 'bg-raised font-medium text-fg active:bg-line')}>
              {dialog.cancel ?? 'Annuler'}
            </button>
          )}
          <button
            type="submit"
            autoFocus={dialog.kind !== 'prompt'}
            className={cn(button, 'font-semibold', dialog.danger ? 'bg-danger text-white active:opacity-80' : 'bg-accent text-on-accent active:bg-accent-soft')}
          >
            {dialog.confirm ?? (dialog.kind === 'alert' ? 'OK' : 'Confirmer')}
          </button>
        </div>
      </form>
    </div>
  )
}

/** Hôte unique des boîtes de dialogue et des messages brefs (voir lib/dialog.ts). */
export function Dialogs() {
  const { dialog, toast } = useDialogState()
  return createPortal(
    <>
      {dialog && <DialogCard key={dialog.id} dialog={dialog} />}
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+12px)] z-[70] flex justify-center px-4" role="status">
          <div key={toast.id} className="elevated glass glass-materialize-pop max-w-sm rounded-[22px] px-4 py-3 text-center text-sm font-medium text-fg">
            {toast.message}
          </div>
        </div>
      )}
    </>,
    document.body,
  )
}
