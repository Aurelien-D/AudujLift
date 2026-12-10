import { sigilSvg } from './sigil'
import type { PRHit, WorkoutTotals } from './stats'
import { formatDate, formatDuration, formatNumber } from './utils'

export interface RecapData {
  name: string
  startedAt: number
  totals: WorkoutTotals
  /** Une ligne par exercice : nom et meilleure série */
  exercises: { name: string; best: string }[]
  records: (PRHit & { exercise: string })[]
}

// Image de partage : toujours en sombre (palette du thème sombre)
const C = { ink: '#000000', surface: '#1C1C1E', line: '#3A3A3C', ivory: '#FFFFFF', silver: '#98989F', gold: '#0A84FF', amethyst: '#BF5AF2' }
const DISPLAY = '-apple-system, BlinkMacSystemFont, "Inter Variable", system-ui, sans-serif'
const TEXT = DISPLAY

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

/** Coupe un texte trop long avec « … » pour tenir dans `max` pixels. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text
  let t = text
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1)
  return `${t.trimEnd()}…`
}

/** Image récapitulative de la séance (1080 × 1350, format portrait des réseaux sociaux). */
export async function renderRecap(d: RecapData): Promise<Blob> {
  const W = 1080
  const H = 1350
  const P = 88
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  await Promise.allSettled([document.fonts?.load(`600 64px ${DISPLAY}`), document.fonts?.load(`400 32px ${TEXT}`)])

  // Fond noir avec un halo bleu très discret
  ctx.fillStyle = C.ink
  ctx.fillRect(0, 0, W, H)
  const halo = ctx.createRadialGradient(W - 140, 140, 0, W - 140, 140, 700)
  halo.addColorStop(0, 'rgba(10,132,255,0.12)')
  halo.addColorStop(1, 'rgba(10,132,255,0)')
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, W, H)

  const sigil = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(sigilSvg(C.gold, 256))}`).catch(() => null)
  if (sigil) {
    ctx.globalAlpha = 0.07
    ctx.drawImage(sigil, W - 420, -60, 520, 520)
    ctx.globalAlpha = 1
    ctx.drawImage(sigil, P, P - 6, 56, 56)
  }
  ctx.fillStyle = C.gold
  ctx.font = `600 28px ${DISPLAY}`
  ctx.letterSpacing = '6px'
  ctx.fillText('AUDUJLIFT', P + 76, P + 32)
  ctx.letterSpacing = '0px'

  let y = P + 150
  ctx.fillStyle = C.silver
  ctx.font = `400 30px ${TEXT}`
  ctx.fillText(formatDate(d.startedAt), P, y)
  y += 78
  ctx.fillStyle = C.ivory
  ctx.font = `600 72px ${DISPLAY}`
  ctx.fillText(fit(ctx, d.name, W - 2 * P), P, y)

  // Chiffres clés
  y += 70
  const stats = [
    ['Durée', formatDuration(d.totals.durationMs)],
    ['Volume', `${formatNumber(d.totals.volume, 0)} kg`],
    ['Séries', String(d.totals.sets)],
  ]
  const colW = (W - 2 * P) / 3
  ctx.strokeStyle = C.line
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(P, y)
  ctx.lineTo(W - P, y)
  ctx.stroke()
  stats.forEach(([label, value], i) => {
    const x = P + i * colW
    ctx.fillStyle = C.silver
    ctx.font = `600 22px ${TEXT}`
    ctx.letterSpacing = '3px'
    ctx.fillText(label.toUpperCase(), x, y + 56)
    ctx.letterSpacing = '0px'
    ctx.fillStyle = C.ivory
    ctx.font = `600 52px ${DISPLAY}`
    ctx.fillText(fit(ctx, value, colW - 16), x, y + 120)
  })
  y += 160
  ctx.beginPath()
  ctx.moveTo(P, y)
  ctx.lineTo(W - P, y)
  ctx.stroke()

  // Exercices
  y += 70
  const maxLines = d.records.length ? 5 : 8
  for (const e of d.exercises.slice(0, maxLines)) {
    ctx.fillStyle = C.gold
    ctx.font = `500 32px ${DISPLAY}`
    const right = e.best
    const rw = ctx.measureText(right).width
    ctx.fillText(right, W - P - rw, y)
    ctx.fillStyle = C.ivory
    ctx.font = `400 32px ${TEXT}`
    ctx.fillText(fit(ctx, e.name, W - 2 * P - rw - 32), P, y)
    y += 58
  }
  if (d.exercises.length > maxLines) {
    ctx.fillStyle = C.silver
    ctx.font = `400 26px ${TEXT}`
    ctx.fillText(`+ ${d.exercises.length - maxLines} autre${d.exercises.length - maxLines > 1 ? 's' : ''} exercice${d.exercises.length - maxLines > 1 ? 's' : ''}`, P, y)
    y += 50
  }

  // Records : l'améthyste est réservée à l'exceptionnel
  if (d.records.length) {
    y += 30
    ctx.fillStyle = C.amethyst
    ctx.font = `600 22px ${TEXT}`
    ctx.letterSpacing = '3px'
    ctx.fillText(`${d.records.length} RECORD${d.records.length > 1 ? 'S' : ''} PERSONNEL${d.records.length > 1 ? 'S' : ''}`, P, y)
    ctx.letterSpacing = '0px'
    y += 56
    for (const r of d.records.slice(0, 3)) {
      ctx.fillStyle = C.ivory
      ctx.font = `400 30px ${TEXT}`
      const value = r.previous ? `${r.previous} → ${r.value}` : r.value
      ctx.font = `600 30px ${DISPLAY}`
      const vw = ctx.measureText(value).width
      ctx.fillStyle = C.gold
      ctx.fillText(value, W - P - vw, y)
      ctx.fillStyle = C.ivory
      ctx.font = `400 30px ${TEXT}`
      ctx.fillText(fit(ctx, `${r.exercise} · ${r.label}`, W - 2 * P - vw - 32), P, y)
      y += 52
    }
  }

  // Signature
  ctx.fillStyle = C.gold
  ctx.fillRect(P, H - P - 2, 64, 2)
  ctx.fillStyle = C.silver
  ctx.font = `400 24px ${TEXT}`
  ctx.fillText('Musculation & nutrition', P + 84, H - P + 6)

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image impossible à créer'))), 'image/png'))
}

/** Partage l'image (feuille de partage iOS/Android) ou la télécharge à défaut. */
export async function shareRecap(blob: Blob, filename: string, title: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (__NATIVE__) {
    const { shareNativeFile } = await import('./native-file')
    return (await shareNativeFile(blob, filename, title)) ? 'shared' : 'cancelled'
  }
  const file = new File([blob], filename, { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return 'downloaded'
}

/** Image du bilan de la semaine (1080 × 1350). */
export async function renderWeekRecap(d: {
  title: string
  stats: [string, string][]
  lines: { label: string; value: string }[]
  records: { label: string; value: string }[]
  tip: string
}): Promise<Blob> {
  const W = 1080
  const H = 1350
  const P = 88
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  await Promise.allSettled([document.fonts?.load(`600 64px ${DISPLAY}`), document.fonts?.load(`400 32px ${TEXT}`)])
  ctx.fillStyle = C.ink
  ctx.fillRect(0, 0, W, H)
  const halo = ctx.createRadialGradient(W - 140, 140, 0, W - 140, 140, 700)
  halo.addColorStop(0, 'rgba(10,132,255,0.12)')
  halo.addColorStop(1, 'rgba(10,132,255,0)')
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, W, H)
  const sigil = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(sigilSvg(C.gold, 256))}`).catch(() => null)
  if (sigil) {
    ctx.globalAlpha = 0.07
    ctx.drawImage(sigil, W - 420, -60, 520, 520)
    ctx.globalAlpha = 1
    ctx.drawImage(sigil, P, P - 6, 56, 56)
  }
  ctx.fillStyle = C.gold
  ctx.font = `600 28px ${DISPLAY}`
  ctx.letterSpacing = '6px'
  ctx.fillText('BILAN DE LA SEMAINE', P + 76, P + 32)
  ctx.letterSpacing = '0px'

  let y = P + 160
  ctx.fillStyle = C.ivory
  ctx.font = `600 60px ${DISPLAY}`
  ctx.fillText(fit(ctx, d.title, W - 2 * P), P, y)

  y += 60
  ctx.strokeStyle = C.line
  ctx.lineWidth = 2
  const rule = (yy: number) => {
    ctx.beginPath()
    ctx.moveTo(P, yy)
    ctx.lineTo(W - P, yy)
    ctx.stroke()
  }
  rule(y)
  const colW = (W - 2 * P) / d.stats.length
  d.stats.forEach(([label, value], i) => {
    const x = P + i * colW
    ctx.fillStyle = C.silver
    ctx.font = `600 22px ${TEXT}`
    ctx.letterSpacing = '3px'
    ctx.fillText(label.toUpperCase(), x, y + 56)
    ctx.letterSpacing = '0px'
    ctx.fillStyle = C.ivory
    ctx.font = `600 48px ${DISPLAY}`
    ctx.fillText(fit(ctx, value, colW - 16), x, y + 116)
  })
  y += 156
  rule(y)

  y += 66
  for (const l of d.lines) {
    ctx.font = `500 32px ${DISPLAY}`
    const vw = ctx.measureText(l.value).width
    ctx.fillStyle = C.gold
    ctx.fillText(l.value, W - P - vw, y)
    ctx.fillStyle = C.ivory
    ctx.font = `400 32px ${TEXT}`
    ctx.fillText(fit(ctx, l.label, W - 2 * P - vw - 32), P, y)
    y += 58
  }

  if (d.records.length) {
    y += 24
    ctx.fillStyle = C.amethyst
    ctx.font = `600 22px ${TEXT}`
    ctx.letterSpacing = '3px'
    ctx.fillText(`${d.records.length} RECORD${d.records.length > 1 ? 'S' : ''}`, P, y)
    ctx.letterSpacing = '0px'
    y += 52
    for (const r of d.records.slice(0, 3)) {
      ctx.font = `600 30px ${DISPLAY}`
      const vw = ctx.measureText(r.value).width
      ctx.fillStyle = C.gold
      ctx.fillText(r.value, W - P - vw, y)
      ctx.fillStyle = C.ivory
      ctx.font = `400 30px ${TEXT}`
      ctx.fillText(fit(ctx, r.label, W - 2 * P - vw - 32), P, y)
      y += 50
    }
  }

  // Point à améliorer, sur plusieurs lignes
  y += 80
  ctx.fillStyle = C.gold
  ctx.font = `600 22px ${TEXT}`
  ctx.letterSpacing = '3px'
  ctx.fillText('SEMAINE PROCHAINE', P, y)
  ctx.letterSpacing = '0px'
  ctx.fillStyle = C.ivory
  ctx.font = `400 30px ${TEXT}`
  let line = ''
  y += 50
  for (const word of d.tip.split(' ')) {
    const test = line ? `${line} ${word}` : word
    if (ctx.measureText(test).width > W - 2 * P && line) {
      ctx.fillText(line, P, y)
      y += 42
      line = word
    } else line = test
  }
  if (line) ctx.fillText(line, P, y)

  ctx.fillStyle = C.gold
  ctx.fillRect(P, H - P - 2, 64, 2)
  ctx.fillStyle = C.silver
  ctx.font = `400 24px ${TEXT}`
  ctx.fillText('AudujLift', P + 84, H - P + 6)
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image impossible à créer'))), 'image/png'))
}
