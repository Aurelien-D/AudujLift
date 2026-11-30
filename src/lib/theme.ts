// Apparence : automatique (suit le réglage du téléphone), claire ou sombre. Préférence propre à l'appareil.
export type ThemePref = 'auto' | 'light' | 'dark'

const KEY = 'audujlift.theme'
const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)')

export function themePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'auto'
  } catch {
    return 'auto'
  }
}

/** Applique le thème à la page (même logique que le petit script d'index.html, qui évite un flash au démarrage). */
export function applyTheme(pref: ThemePref = themePref()) {
  const dark = pref === 'dark' || (pref === 'auto' && systemDark().matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#f2f2f7')
}

export function setThemePref(pref: ThemePref) {
  try {
    if (pref === 'auto') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, pref)
  } catch {
    // stockage indisponible : le choix vaut pour cette session
  }
  applyTheme(pref)
}

/** À appeler une fois au démarrage : applique le thème et suit les changements clair/sombre du téléphone. */
export function initTheme() {
  applyTheme()
  systemDark().addEventListener('change', () => applyTheme())
}
