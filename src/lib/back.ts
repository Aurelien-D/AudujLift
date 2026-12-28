// Touche ou geste « Retour » d'Android (voir MainActivity.java). Sans cela, il quitterait l'appli depuis n'importe quel écran.

/** Ferme la fenêtre ouverte, sinon revient à l'écran précédent. Renvoie false s'il n'y a plus rien derrière : Android quitte alors l'appli. */
export function goBack(): boolean {
  if (document.querySelector('[role=dialog], [role=alertdialog]')) {
    // Même chemin que la touche Échap, que chaque fenêtre écoute déjà
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    return true
  }
  // Rang de l'écran dans l'historique, tenu par le routeur : 0 pour le premier écran ouvert
  const { idx } = (history.state ?? {}) as { idx?: number }
  if (!idx) return false
  history.back()
  return true
}

/** Rend `goBack` accessible à Android. */
export function listenToAndroidBack() {
  ;(window as unknown as { audujliftBack: () => boolean }).audujliftBack = goBack
}
