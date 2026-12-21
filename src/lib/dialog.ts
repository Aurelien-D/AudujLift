import { useSyncExternalStore } from 'react'

// Boîtes de dialogue et messages de l'appli, à la place de alert() / confirm() / prompt() du navigateur
// (fenêtres système au style brut, en rupture avec le reste de l'interface). Affichées par <Dialogs /> (App.tsx).

export interface DialogOptions {
  title: string
  message?: string
  /** Libellé du bouton principal (« OK » par défaut) */
  confirm?: string
  /** Libellé du bouton d'annulation (« Annuler » par défaut) */
  cancel?: string
  /** Action destructrice : bouton principal en rouge */
  danger?: boolean
}

type Request =
  | ({ kind: 'confirm'; resolve: (ok: boolean) => void } & DialogOptions)
  | ({ kind: 'choice'; resolve: (choice: 'confirm' | 'cancel' | null) => void } & DialogOptions)
  | ({ kind: 'alert'; copy?: string; resolve: () => void } & DialogOptions)
  | ({ kind: 'prompt'; initial?: string; placeholder?: string; numeric?: boolean; resolve: (value: string | null) => void } & DialogOptions)
export type DialogRequest = Request & { id: number }

interface State {
  /** Boîte affichée (les suivantes attendent leur tour) */
  dialog: DialogRequest | null
  toast: { id: number; message: string } | null
}

let state: State = { dialog: null, toast: null }
const queue: DialogRequest[] = []
const listeners = new Set<() => void>()
let toastTimer: ReturnType<typeof setTimeout> | undefined
let toastId = 0
let dialogId = 0

function emit(next: State) {
  state = next
  listeners.forEach((l) => l())
}

function open(request: Request) {
  const d = { ...request, id: ++dialogId }
  if (state.dialog) queue.push(d)
  else emit({ ...state, dialog: d })
}

/** Ferme la boîte affichée et passe à la suivante. Réservé à <Dialogs />. */
export function closeDialog() {
  emit({ ...state, dialog: queue.shift() ?? null })
}

/** Question à deux réponses : vrai si l'utilisateur confirme. */
export function confirmDialog(options: DialogOptions): Promise<boolean> {
  return new Promise((resolve) => open({ kind: 'confirm', ...options, resolve }))
}

/** Choix entre deux actions : null si l'utilisateur ferme la boîte sans choisir (le second bouton n'est pas une annulation). */
export function choiceDialog(options: DialogOptions): Promise<'confirm' | 'cancel' | null> {
  return new Promise((resolve) => open({ kind: 'choice', ...options, resolve }))
}

/** Confirmation d'une suppression (bouton rouge « Supprimer »). */
export function confirmDelete(title: string, message?: string): Promise<boolean> {
  return confirmDialog({ title, message, confirm: 'Supprimer', danger: true })
}

/** Message à lire (erreur…). `copy` : texte à copier, affiché dans un champ sélectionné. */
export function alertDialog(options: DialogOptions & { copy?: string }): Promise<void> {
  return new Promise((resolve) => open({ kind: 'alert', ...options, resolve }))
}

/** Demande un texte : null si l'utilisateur annule. */
export function promptDialog(options: DialogOptions & { initial?: string; placeholder?: string; numeric?: boolean }): Promise<string | null> {
  return new Promise((resolve) => open({ kind: 'prompt', ...options, resolve }))
}

/** Message bref qui s'efface tout seul (confirmation, information) : ne bloque rien. */
export function toast(message: string) {
  clearTimeout(toastTimer)
  emit({ ...state, toast: { id: ++toastId, message } })
  toastTimer = setTimeout(() => emit({ ...state, toast: null }), 3500)
}

export function useDialogState(): State {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
  )
}
