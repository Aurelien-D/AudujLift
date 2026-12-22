// Extraction des valeurs nutritionnelles depuis le texte OCR d'une étiquette (FR / EN).
import { SALT_PER_SODIUM } from './nutrition-quality'
import type { Nutrients } from './types'

export type ParsedLabel = Partial<Nutrients>

const NUM = '(\\d{1,4}(?:[.,]\\d{1,3})?)'

/** Normalise le texte OCR : minuscules, accents retirés, confusions courantes corrigées. */
function clean(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/(\d)\s*o(?=\s*g\b)/g, (_, d) => `${d}0`) // "1o g" -> "10 g"
      .replace(/(\d) ([.,]) ?(\d)/g, '$1$2$3')
      // « 1,2g » lu « 1,29 » : un « g » collé est souvent confondu avec un 9 en fin de ligne
      .replace(/(\d[.,]\d)9(?=[ \t]*$)/gm, '$1 g')
      .replace(/[|]/g, ' ')
  )
}

function toNum(s: string | undefined): number | undefined {
  if (!s) return undefined
  const n = Number(s.replace(',', '.'))
  return Number.isFinite(n) ? n : undefined
}

/** Premier nombre trouvé après le libellé, sur la même ligne. */
function after(lines: string[], label: RegExp, exclude?: RegExp): number | undefined {
  for (const line of lines) {
    const m = line.match(label)
    if (!m || (exclude && exclude.test(line))) continue
    const rest = line.slice((m.index ?? 0) + m[0].length)
    const n = rest.match(new RegExp(NUM))
    if (n) return toNum(n[1])
  }
  return undefined
}

export function parseNutritionLabel(raw: string): ParsedLabel {
  const text = clean(raw)
  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
  const out: ParsedLabel = {}

  // Énergie : on cherche explicitement la valeur en kcal
  // « kJ/kcal 1569 / 375 » ou « kJ 1569, kcal 375 » : deux nombres dans le rapport kJ/kcal (4,184), le second est le bon
  const pair =
    text.match(new RegExp(`kj\\s*[/(]?\\s*kcal\\D{0,6}${NUM}\\s*(?:kj)?\\s*[/(]?\\s*${NUM}`)) ?? text.match(new RegExp(`kj\\s*:?\\s*${NUM}\\s*[/(]?\\s*kcal\\s*:?\\s*${NUM}`))
  const ratio = pair ? toNum(pair[1])! / toNum(pair[2])! : 0
  const kcalMatch = text.match(new RegExp(`${NUM}\\s*kcal`)) ?? text.match(new RegExp(`kcal\\s*[:/]?\\s*${NUM}`))
  if (ratio > 3.8 && ratio < 4.6) out.kcal = toNum(pair![2])
  else if (kcalMatch) out.kcal = toNum(kcalMatch[1])
  // Même l'huile ne dépasse pas 900 kcal pour 100 g : au-delà, c'est la valeur en kJ
  if (out.kcal != null && out.kcal > 900) out.kcal = Math.round(out.kcal / 4.184)
  if (out.kcal == null) {
    const kj = text.match(new RegExp(`${NUM}\\s*kj`))
    if (kj) out.kcal = Math.round(toNum(kj[1])! / 4.184)
  }

  out.fat = after(lines, /(matieres? grasses|lipides|graisses|\bfat\b)/, /(saturés|satures|saturated|dont|of which)/)
  out.saturatedFat = after(lines, /(acides gras satures|satures|saturated)/)
  out.carbs = after(lines, /(glucides|carbohydrate|hydrates de carbone)/, /(dont|of which)\s*(sucres|sugars)/)
  out.sugar = after(lines, /(sucres|sugars)/)
  out.fiber = after(lines, /(fibres?( alimentaires)?|fibre)/)
  out.protein = after(lines, /(proteines|protein)/)
  out.salt = after(lines, /\b(sel|salt)\b/, /\bsels? mineraux\b/)
  // Étiquette qui n'indique que le sodium (anciennes étiquettes, produits importés) : converti en sel, jamais
  // recopié tel quel (sel = sodium × 2,5 ; « mg » ramené en grammes)
  if (out.salt == null) {
    const line = lines.find((l) => /\bsodium\b/.test(l))
    const sodium = line ? after([line], /\bsodium\b/) : undefined
    if (sodium != null) out.salt = Math.round((/\d\s*mg\b/.test(line!) ? sodium / 1000 : sodium) * SALT_PER_SODIUM * 100) / 100
  }

  for (const k of Object.keys(out) as (keyof ParsedLabel)[]) if (out[k] == null) delete out[k]
  return fixImplausible(out)
}

/**
 * Lectures possibles d'un nombre mal reconnu : « 1,2g » devient souvent « 129 » (virgule perdue, g lu 9).
 * On propose : sans le 9 final, puis avec une décimale.
 */
function candidates(v: number): number[] {
  const s = String(v)
  if (!/^\d+$/.test(s)) return []
  const out: number[] = []
  const t = s.endsWith('9') && s.length >= 2 ? s.slice(0, -1) : s
  if (t !== s) out.push(Number(t) / 10, Number(t))
  if (t === s && s.length >= 2) out.push(v / 10)
  return out
}

const G_KEYS = ['protein', 'carbs', 'fat', 'sugar', 'saturatedFat', 'fiber', 'salt'] as const
const PARENT: Partial<Record<(typeof G_KEYS)[number], 'carbs' | 'fat'>> = { sugar: 'carbs', saturatedFat: 'fat' }

/** Corrige les valeurs impossibles (> 100 g pour 100 g, sous-total > total, macros incohérentes avec les kcal). */
export function fixImplausible(v: ParsedLabel): ParsedLabel {
  const out = { ...v }
  const kcalError = (n: ParsedLabel) => (out.kcal ? Math.abs((n.protein ?? 0) * 4 + (n.carbs ?? 0) * 4 + (n.fat ?? 0) * 9 - out.kcal) : 0)
  // Totaux d'abord, puis sous-totaux (qui dépendent de leur parent)
  for (const k of ['protein', 'carbs', 'fat', 'fiber', 'salt', 'sugar', 'saturatedFat'] as const) {
    const val = out[k]
    if (val == null) continue
    const parent = PARENT[k]
    const max = parent && out[parent] != null ? out[parent]! : 100
    const ok = (x: number) => x <= max
    if (ok(val)) continue
    const valid = candidates(val).filter(ok)
    if (!valid.length) {
      delete out[k]
      continue
    }
    // Pour un macro principal, on garde la lecture la plus cohérente avec l'énergie
    out[k] = parent || !out.kcal ? valid[0] : valid.sort((a, b) => kcalError({ ...out, [k]: a }) - kcalError({ ...out, [k]: b }))[0]
  }
  return out
}
