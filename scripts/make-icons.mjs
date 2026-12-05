// Génère favicon.svg et les icônes PWA (PNG) : haltère blanc sur fond bleu système, façon icône iOS.
// Usage : node scripts/make-icons.mjs  (nécessite Playwright/Chromium)
import { existsSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

// Haltère dessiné dans un repère 64 × 64, incliné comme un pictogramme de sport
const r = (x, y, w, h, rx) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`
const DUMBBELL = [r(20, 29.5, 24, 5, 2.5), r(9, 24, 5.5, 16, 2.75), r(15.5, 19, 7, 26, 3.5), r(41.5, 19, 7, 26, 3.5), r(49.5, 24, 5.5, 16, 2.75)].join('')

/** `pad` : marge autour du dessin ; `radius` : arrondi du fond (0 pour les icônes que le système découpe lui-même). */
const svg = (pad, radius = 0.22) => {
  const s = 64 + 2 * pad
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${s} ${s}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3fa2ff"/><stop offset="1" stop-color="#0066e6"/></linearGradient></defs><rect x="${-pad}" y="${-pad}" width="${s}" height="${s}" rx="${s * radius}" fill="url(#g)"/><g fill="#fff" transform="rotate(-45 32 32)">${DUMBBELL}</g></svg>`
}

writeFileSync('public/favicon.svg', svg(8))
const browser = await chromium.launch()
for (const [name, size, pad, radius] of [
  ['pwa-512.png', 512, 8, 0],
  ['pwa-192.png', 192, 8, 0],
  ['apple-touch-icon.png', 180, 8, 0],
]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<html><body style="margin:0;background:#0066e6">${svg(pad, radius).replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`)
  await page.screenshot({ path: `public/${name}` })
  await page.close()
}

// Appli Android : icône adaptative (haltère seul sur fond transparent, le dégradé vient de
// drawable/ic_launcher_gradient.xml) et icônes classiques pour les anciens lanceurs.
if (existsSync('android/app/src/main/res')) {
  const foreground = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-16 -16 96 96"><g fill="#fff" transform="rotate(-45 32 32)">${DUMBBELL}</g></svg>`
  for (const [density, dp] of [
    ['mdpi', 1],
    ['hdpi', 1.5],
    ['xhdpi', 2],
    ['xxhdpi', 3],
    ['xxxhdpi', 4],
  ]) {
    for (const [name, size, markup] of [
      ['ic_launcher_foreground.png', 108 * dp, foreground],
      ['ic_launcher.png', 48 * dp, svg(8, 0.22)],
      ['ic_launcher_round.png', 48 * dp, svg(8, 0.5)],
    ]) {
      const page = await browser.newPage({ viewport: { width: size, height: size } })
      await page.setContent(`<html><body style="margin:0;background:transparent">${markup.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`)
      await page.screenshot({ path: `android/app/src/main/res/mipmap-${density}/${name}`, omitBackground: true })
      await page.close()
    }
  }
}
await browser.close()
console.log('icônes générées')
