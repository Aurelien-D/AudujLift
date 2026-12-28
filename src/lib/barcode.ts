/** Un code américain (UPC-A, 12 chiffres) s'écrit avec un 0 devant dans Open Food Facts : c'est le même code. */
export const normalizeBarcode = (code: string) => (/^\d{12}$/.test(code) ? `0${code}` : code)

/** Écritures possibles d'un même code, la forme d'Open Food Facts d'abord (des aliments ont pu être enregistrés sous l'autre). */
export function barcodeForms(code: string): string[] {
  const full = normalizeBarcode(code)
  return /^0\d{12}$/.test(full) ? [full, full.slice(1)] : [full]
}

/** Le dernier chiffre d'un code-barres se calcule à partir des autres : un chiffre mal lu se voit presque toujours. */
export function hasValidCheckDigit(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false
  const digits = [...code].map(Number).reverse()
  return digits.reduce((sum, d, i) => sum + d * (i % 2 ? 3 : 1), 0) % 10 === 0
}
