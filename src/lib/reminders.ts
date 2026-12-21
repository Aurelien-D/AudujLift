const DAY = 86400000
export const BACKUP_EVERY_DAYS = 14
/** Avec la sauvegarde automatique, il ne reste qu'à copier un fichier hors du téléphone de temps en temps. */
export const COPY_EVERY_DAYS = 30

/** Rappel de sauvegarde : des données plus anciennes que le délai, et aucun export pendant ce délai. */
export function needsBackup(lastBackupAt: number | undefined, oldestData: number | undefined, now = Date.now(), everyDays = BACKUP_EVERY_DAYS): boolean {
  if (!oldestData || now - oldestData < everyDays * DAY) return false
  return !lastBackupAt || now - lastBackupAt > everyDays * DAY
}
