import { useSyncExternalStore } from 'react'
import { nativeRest } from './native-rest'

// Minuteur de repos global : survit aux changements de page et au rechargement.
// Dans l'appli Android, il est doublé par un minuteur natif (native-rest.ts) : Android met la page en pause dès que
// l'écran se verrouille, c'est donc lui qui affiche le compte à rebours sur l'écran verrouillé et sonne à la fin.
interface TimerState {
  endAt: number | null
  total: number
  /** Ce qui vient après le repos (« Série 3 · 80 kg × 8 ») */
  next?: string
}

const KEY = 'audujlift.restTimer'
const ASKED_KEY = 'audujlift.restNotifAsked'
let state: TimerState = load()
const listeners = new Set<() => void>()
let timeout: ReturnType<typeof setTimeout> | undefined

function load(): TimerState {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '') as TimerState
    if (s.endAt && s.endAt > Date.now()) return s
  } catch {
    /* rien */
  }
  return { endAt: null, total: 0 }
}

/** `fromNative` : le changement vient d'Android (bouton de la notification), inutile de le lui renvoyer. */
function set(next: TimerState, fromNative = false) {
  state = next
  localStorage.setItem(KEY, JSON.stringify(next))
  schedule()
  if (!fromNative) void pushNative()
  listeners.forEach((l) => l())
}

/** Aligne le minuteur d'Android sur celui de la page. */
async function pushNative() {
  if (!nativeRest) return
  try {
    if (state.endAt) await nativeRest.start({ endAt: state.endAt, total: state.total, next: state.next })
    else await nativeRest.stop()
  } catch {
    /* sans le minuteur natif, celui de la page continue seul */
  }
}

/** Reprend ce qui a été fait depuis la notification (« +15 s », « Passer ») pendant que la page dormait. */
function applyNative(n: { endAt: number; total: number }) {
  if (!state.endAt) return
  if (!n.endAt || n.endAt <= Date.now()) return set({ endAt: null, total: 0 }, true)
  if (n.endAt !== state.endAt) set({ ...state, endAt: n.endAt, total: n.total || state.total }, true)
}

async function syncFromNative() {
  if (!nativeRest) return
  try {
    const n = await nativeRest.getState()
    if (state.endAt) applyNative(n)
    else if (n.endAt) await nativeRest.stop()
  } catch {
    /* rien */
  }
}

if (nativeRest) {
  void nativeRest.addListener('change', applyNative).catch(() => {})
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncFromNative()
  })
  void syncFromNative()
}

function schedule() {
  clearTimeout(timeout)
  if (!state.endAt) return
  const endAt = state.endAt
  timeout = setTimeout(
    () => {
      const next = state.next
      // Dans l'appli Android, l'alarme native a déjà retiré la notification et effacé son état : rien à lui renvoyer
      set({ endAt: null, total: 0 }, !!nativeRest)
      void alertEnd(next, Date.now() - endAt)
    },
    Math.max(0, endAt - Date.now()),
  )
}
schedule()

let audioCtx: AudioContext | undefined
/** À appeler lors d'un geste utilisateur pour autoriser le son sur iOS. */
export function unlockAudio() {
  try {
    audioCtx ??= new AudioContext()
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {})
  } catch {
    /* pas de son disponible */
  }
}

function beep() {
  if (!audioCtx) return
  const t = audioCtx.currentTime
  for (const [i, f] of [880, 880, 1320].entries()) {
    const o = audioCtx.createOscillator()
    const g = audioCtx.createGain()
    o.frequency.value = f
    g.gain.setValueAtTime(0.0001, t + i * 0.25)
    g.gain.exponentialRampToValueAtTime(0.3, t + i * 0.25 + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.25 + 0.2)
    o.connect(g).connect(audioCtx.destination)
    o.start(t + i * 0.25)
    o.stop(t + i * 0.25 + 0.22)
  }
}

async function alertEnd(next: string | undefined, lateMs: number) {
  // Appli Android : écran verrouillé ou appli en arrière-plan, c'est la notification native qui sonne et vibre.
  // La page, réveillée en retard, ne doit pas biper une seconde fois au retour sur l'appli.
  if (nativeRest && (document.visibilityState !== 'visible' || lateMs > 2000)) return
  navigator.vibrate?.([300, 120, 300, 120, 500])
  beep()
  if (document.visibilityState === 'hidden' && 'Notification' in window && Notification.permission === 'granted') {
    const reg = await navigator.serviceWorker?.getRegistration()
    const opts = { body: next ? `À toi : ${next}` : "C'est reparti pour la série suivante", icon: 'pwa-192.png', tag: 'rest' }
    if (reg) await reg.showNotification('Repos terminé', opts)
    else new Notification('Repos terminé', opts)
  }
}

export const restTimer = {
  start(seconds: number, next?: string) {
    if (seconds <= 0) return
    unlockAudio()
    if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission()
    set({ endAt: Date.now() + seconds * 1000, total: seconds, next })
    // Appli Android : au premier repos, demande l'autorisation d'afficher la notification (écran verrouillé),
    // puis affiche celle du repos en cours. Une seule demande : ensuite, c'est dans Profil → Entraînement.
    if (nativeRest && !localStorage.getItem(ASKED_KEY)) {
      localStorage.setItem(ASKED_KEY, '1')
      void nativeRest
        .requestPermission()
        .then(pushNative)
        .catch(() => {})
    }
  },
  add(seconds: number) {
    if (!state.endAt) return
    const endAt = state.endAt + seconds * 1000
    if (endAt <= Date.now()) return set({ endAt: null, total: 0 })
    set({ ...state, endAt, total: Math.max(1, state.total + seconds) })
  },
  stop() {
    set({ endAt: null, total: 0 })
  },
}

export function useRestTimer() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
  )
}
