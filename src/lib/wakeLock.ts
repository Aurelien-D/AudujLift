import { useEffect } from 'react'
import { nativeRest } from './native-rest'

/** Garde l'écran allumé tant que `enabled` est vrai (re-demandé au retour sur l'appli). */
export function useWakeLock(enabled: boolean) {
  // Appli Android : la fenêtre native garde l'écran allumé (l'API du navigateur n'y est pas garantie)
  useEffect(() => {
    if (!enabled || !nativeRest) return
    const native = nativeRest
    void native.keepAwake({ on: true }).catch(() => {})
    return () => void native.keepAwake({ on: false }).catch(() => {})
  }, [enabled])
  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let cancelled = false
    const acquire = async () => {
      if (cancelled || lock || document.visibilityState !== 'visible') return
      try {
        const l = await navigator.wakeLock.request('screen')
        if (cancelled) return void l.release()
        lock = l
        l.addEventListener('release', () => {
          if (lock === l) lock = null
        })
      } catch {
        /* refusé (économie d'énergie…) : sans conséquence */
      }
    }
    void acquire()
    const onVisible = () => void acquire()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      void lock?.release()
    }
  }, [enabled])
}
