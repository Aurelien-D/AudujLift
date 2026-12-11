// Minuteur de repos côté Android (plugin natif RestTimer) : la page est mise en pause dès que l'écran se
// verrouille, donc c'est Android qui affiche le compte à rebours sur l'écran verrouillé et sonne à la fin.
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { IS_NATIVE } from './app-update'

export interface NativeRestState {
  /** Heure de fin du repos (ms) ; 0 si aucun repos n'est en cours côté Android */
  endAt: number
  total: number
}

export interface NativeRestStatus {
  /** Les notifications d'AudujLift sont autorisées */
  notifications: boolean
  /** La fin du repos sonnera à la seconde près */
  exactAlarms: boolean
}

interface RestTimerPlugin {
  start(options: { endAt: number; total: number; next?: string }): Promise<void>
  stop(): Promise<void>
  getState(): Promise<NativeRestState>
  status(): Promise<NativeRestStatus>
  requestPermission(): Promise<NativeRestStatus>
  openSettings(): Promise<void>
  keepAwake(options: { on: boolean }): Promise<void>
  addListener(event: 'change', listener: (state: NativeRestState) => void): Promise<PluginListenerHandle>
}

/** Plugin natif, ou null sur le site (navigateur, appli installée depuis le navigateur). */
export const nativeRest = IS_NATIVE ? registerPlugin<RestTimerPlugin>('RestTimer') : null
