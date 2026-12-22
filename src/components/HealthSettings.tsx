import { useEffect, useState } from 'react'
import { confirmDialog, toast } from '../lib/dialog'
import { db } from '../lib/db'
import { connectHealth, disconnectHealth, nativeHealth, syncHealth, useHealth, type HealthKind, type HealthStatus } from '../lib/health'
import { dbNameFor, listProfiles } from '../lib/profiles'
import { formatShortDate } from '../lib/utils'
import { Button } from './ui'

const KINDS: Record<HealthKind, string> = { steps: 'Pas', sleep: 'Sommeil', weight: 'Poids' }

/** Réglage de Health Connect (appli Android seulement). */
export function HealthSettings() {
  const health = useHealth()
  const [status, setStatus] = useState<HealthStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const linked = health.profile === db.name

  // L'autorisation peut avoir changé dans les réglages d'Android pendant que l'appli était en arrière-plan
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible')
        nativeHealth
          .status()
          .then(setStatus)
          .catch(() => setStatus({ availability: 'none', granted: [] }))
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [])

  const attempt = async (work: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (e) {
      setError((e as Error)?.message || 'Health Connect ne répond pas')
    } finally {
      setBusy(false)
    }
  }

  const connect = () =>
    attempt(async () => {
      const other = health.profile && health.profile !== db.name && listProfiles().find((p) => dbNameFor(p.id) === health.profile)
      if (
        other &&
        !(await confirmDialog({
          title: `Relier Health Connect à ce profil ?`,
          message: `Il est relié au profil « ${other.name} ». Les données de santé de ce téléphone sont celles d'une seule personne : « ${other.name} » ne les recevra plus.`,
          confirm: 'Relier',
        }))
      )
        return
      const next = await connectHealth()
      setStatus(next)
      if (next.granted.length) toast('Health Connect relié ✓')
      else setError("Aucun accès n'a été donné. Si Android n'affiche plus la demande, ouvre Health Connect et autorise AudujLift.")
    })

  const open = () => attempt(() => nativeHealth.open())

  if (!status) return null
  if (status.availability === 'none') return <p className="text-sm text-muted">Health Connect n'est pas disponible sur ce téléphone.</p>
  if (status.availability === 'install')
    return (
      <div className="space-y-3 text-sm">
        <p className="text-muted">Pour récupérer tes pas, ton sommeil et ton poids, installe ou mets à jour Health Connect (Google), puis reviens ici.</p>
        <Button variant="secondary" className="w-full" onClick={open}>
          Ouvrir le Play Store
        </Button>
        {error && <p className="text-xs text-danger">{error}</p>}
      </div>
    )

  const missing = (Object.keys(KINDS) as HealthKind[]).filter((k) => !status.granted.includes(k))
  const problem = error ?? (linked ? health.error : undefined)
  return (
    <div className="space-y-3 text-sm">
      {linked ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted">
              Relié{status.granted.length > 0 && ' : '}
              <span className="text-fg-soft">{status.granted.map((k) => KINDS[k]).join(', ')}</span>
            </span>
            <Button
              variant="tertiary"
              size="sm"
              onClick={async () => {
                if (
                  await confirmDialog({
                    title: 'Déconnecter Health Connect ?',
                    message: "L'appli ne lira plus rien. Les pas, nuits et pesées déjà récupérés sont conservés.",
                    confirm: 'Déconnecter',
                    danger: true,
                  })
                )
                  disconnectHealth()
              }}
            >
              Déconnecter
            </Button>
          </div>
          {missing.length > 0 && (
            <p className="text-xs text-muted">
              Accès non donné : {missing.map((k) => KINDS[k].toLowerCase()).join(', ')}.{' '}
              <button onClick={connect} disabled={busy} className="text-accent underline">
                Autoriser
              </button>
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => attempt(() => syncHealth(true))}>
              {busy ? 'Lecture…' : 'Actualiser'}
            </Button>
            <Button variant="secondary" size="sm" onClick={open}>
              Réglages
            </Button>
          </div>
          {health.at && (
            <p className="text-xs text-faint">
              Dernière lecture : {formatShortDate(health.at)} à {new Date(health.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}. Elle se refait toute
              seule à l'ouverture de l'appli.
            </p>
          )}
        </>
      ) : (
        <>
          <p className="text-muted">
            Récupère tes pas, ton sommeil et les pesées de ta balance depuis tes autres applis (montre, balance connectée). Elles doivent être reliées à Health Connect de leur
            côté.
          </p>
          <Button variant="secondary" className="w-full" disabled={busy} onClick={connect}>
            {busy ? 'Connexion…' : 'Relier Health Connect'}
          </Button>
          <p className="text-xs text-faint">Lecture seule : AudujLift n'y écrit rien. Les 30 derniers jours sont récupérés, sans remplacer les pesées que tu as saisies.</p>
        </>
      )}
      {problem && (
        <p className="text-xs text-danger">
          {problem}{' '}
          {!linked && (
            <button onClick={open} className="text-accent underline">
              Ouvrir Health Connect
            </button>
          )}
        </p>
      )}
    </div>
  )
}
