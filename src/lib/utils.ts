export const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))

/**
 * Adresse publique de l'appli, pour ce qui part vers l'extérieur (liens de partage, retour de Strava).
 * L'appli Android tourne sur https://localhost : cette adresse n'ouvre rien chez les autres.
 */
export const appUrl = () => (__NATIVE__ ? 'https://aurelien-d.github.io/AudujLift/' : `${location.origin}${location.pathname}`)

/** Date locale au format YYYY-MM-DD */
export function toISODate(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function fromISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(iso: string, n: number): string {
  const d = fromISODate(iso)
  d.setDate(d.getDate() + n)
  return toISODate(d)
}

/** Lundi (00:00) de la semaine contenant la date */
export function startOfWeek(d: Date): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const day = (r.getDay() + 6) % 7
  r.setDate(r.getDate() - day)
  return r
}

const dayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
const shortFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })
const timeFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })

export function formatDayLabel(iso: string): string {
  const today = toISODate()
  if (iso === today) return "Aujourd'hui"
  if (iso === addDays(today, -1)) return 'Hier'
  if (iso === addDays(today, 1)) return 'Demain'
  return capitalize(dayFmt.format(fromISODate(iso)))
}

export const formatDate = (ts: number) => capitalize(dayFmt.format(new Date(ts)))
export const formatShortDate = (ts: number | Date) => shortFmt.format(ts)
export const formatTime = (ts: number) => timeFmt.format(ts)

export function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** 3725 s -> "1:02:05" ; 125 -> "2:05" */
export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const mm = h ? String(m).padStart(2, '0') : String(m)
  return `${h ? h + ':' : ''}${mm}:${String(sec).padStart(2, '0')}`
}

/** Durée lisible : "1 h 05" / "45 min" */
export function formatDuration(ms: number): string {
  const min = Math.round(ms / 60000)
  if (min < 60) return `${min} min`
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`
}

export function round(n: number, decimals = 1): number {
  const f = 10 ** decimals
  return Math.round(n * f) / f
}

const numberFmt = new Intl.NumberFormat('fr-FR')

export function formatNumber(n: number, decimals = 1): string {
  return numberFmt.format(round(n, decimals))
}

/** Parse un nombre saisi en français ("72,5") */
export function parseNum(v: string): number | undefined {
  if (v.trim() === '') return undefined
  const n = Number(v.replace(',', '.').replace(/\s/g, ''))
  return Number.isFinite(n) ? n : undefined
}

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
}

/** Garde le résultat d'un chargement ; un échec (réseau coupé) n'est pas retenu : le prochain appel réessaie. */
export function loadOnce<T>(load: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | undefined
  return () =>
    (cached ??= load().catch((e: unknown) => {
      cached = undefined
      throw e
    }))
}

/** Signal qui s'annule après `ms`, ou avec `signal` (AbortSignal.any n'existe pas sur les anciens téléphones). */
export function timeoutSignal(ms: number, signal?: AbortSignal): AbortSignal {
  const c = new AbortController()
  const timer = setTimeout(() => c.abort(new DOMException('Délai dépassé', 'TimeoutError')), ms)
  const cancel = () => {
    clearTimeout(timer)
    c.abort(signal?.reason)
  }
  if (signal?.aborted) cancel()
  else signal?.addEventListener('abort', cancel, { once: true })
  return c.signal
}

export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(' ')
}

/** « 1 série validée », « 3 séries validées » */
export const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`

/** Durée saisie librement : « 100 » (secondes) ou « 1:40 » (minutes:secondes). Renvoie des secondes, ou undefined si illisible. */
export function parseDuration(text: string): number | undefined {
  const t = text.trim().replace(/\s+/g, '')
  const m = /^(\d{1,2})[:hm'](\d{1,2})?$/.exec(t)
  if (m) return Number(m[1]) * 60 + Number(m[2] ?? 0)
  return /^\d{1,4}$/.test(t) ? Number(t) : undefined
}
