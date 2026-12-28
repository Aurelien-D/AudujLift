import { useEffect, useState } from 'react'
import { alertDialog, choiceDialog, confirmDialog, toast } from '../lib/dialog'
import { googleClientId, isClientId, loadGoogle, setGoogleClientId } from '../lib/drive-auth'
import { disableDrive, enableDrive, sendNow, setDrivePhotos, useDriveSync } from '../lib/drive-sync'
import { leaveCopy, refreshCopy, useDriveView } from '../lib/drive-view'
import { formatShortDate } from '../lib/utils'
import { VIEWER } from '../lib/viewer'
import { Button, Field, inputClass, Toggle } from './ui'

const GUIDE = 'https://github.com/Aurelien-D/AudujLift/blob/main/docs/google-drive.md'

/** « le 3 janv. à 14:05 » */
export const sentLabel = (at: number) => `${formatShortDate(at)} à ${new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`

const Guide = () => (
  <a href={GUIDE} target="_blank" rel="noreferrer" className="text-accent underline">
    Guide de réglage
  </a>
)

/** Appli Android : envoi de la copie. */
export function DriveSendSettings() {
  const drive = useDriveSync()
  const [busy, setBusy] = useState(false)

  const attempt = async (work: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await work()
    } catch (e) {
      await alertDialog({ title: 'Google Drive', message: (e as Error)?.message || 'Google Drive ne répond pas' })
    } finally {
      setBusy(false)
    }
  }

  const enable = () =>
    attempt(async () => {
      const sent = await enableDrive(() =>
        confirmDialog({
          title: "Remplacer la copie d'un autre téléphone ?",
          message: "Ce Google Drive contient déjà une copie envoyée par un autre appareil, ou avant une réinstallation. Elle sera remplacée par les données d'ici.",
          confirm: 'Remplacer',
          danger: true,
        }),
      )
      if (sent) toast('Copie envoyée dans Google Drive ✓')
    })

  const disable = () =>
    attempt(async () => {
      const choice = await choiceDialog({
        title: 'Arrêter la synchronisation ?',
        message: 'Les données de ce téléphone ne changent pas. Veux-tu aussi effacer la copie de Google Drive ?',
        confirm: 'Arrêter et effacer la copie',
        cancel: 'Arrêter, garder la copie',
        danger: true,
      })
      if (choice) await disableDrive(choice === 'confirm')
    })

  if (!drive.on)
    return (
      <div className="space-y-3 text-sm">
        <p className="text-muted">
          Consulte tes séances, ta nutrition et tes progrès sur un PC. L'appli envoie une copie de tous les profils dans un dossier de ton Google Drive réservé à AudujLift.
        </p>
        <Button variant="secondary" className="w-full" disabled={busy} onClick={() => void enable()}>
          {busy ? (drive.step ?? 'Connexion…') : 'Synchroniser avec Google Drive'}
        </Button>
        {drive.error && <p className="text-xs text-danger">{drive.error}</p>}
        <p className="text-xs text-faint">
          Photos comprises (progression et aliments) ; tu pourras les retirer. Un réglage chez Google est nécessaire la première fois : <Guide />
        </p>
      </div>
    )

  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 text-muted">{drive.step ?? (drive.sentAt ? `Dernier envoi : ${sentLabel(drive.sentAt)}` : 'Pas encore envoyé')}</span>
        <Button variant="tertiary" size="sm" disabled={busy || !!drive.step} onClick={() => void disable()}>
          Arrêter
        </Button>
      </div>
      <Toggle checked={!drive.noPhotos} onChange={setDrivePhotos} label="Envoyer aussi les photos" hint="Photos de progression et photos des aliments." />
      <Button
        variant="secondary"
        size="sm"
        className="w-full"
        disabled={busy || !!drive.step}
        onClick={() => void attempt(async () => (await sendNow()) && toast('Copie envoyée ✓'))}
      >
        {drive.signIn ? 'Se reconnecter à Google' : 'Envoyer maintenant'}
      </Button>
      {drive.error && <p className="text-xs text-danger">{drive.error}</p>}
      <p className="text-xs text-faint">
        {drive.dirty && !drive.error ? 'Des modifications attendent : elles partiront bientôt, appli ouverte. ' : ''}
        Sur ton PC : ouvre le site AudujLift, puis Profil → Google Drive. Garde aussi la sauvegarde automatique : cette copie sert à consulter, pas à restaurer.
      </p>
    </div>
  )
}

/** Site : ouvrir la copie du téléphone, ou la mettre à jour et la quitter. */
export function DriveViewSettings() {
  const view = useDriveView()
  const [clientId, setClientId] = useState(googleClientId)
  const [editing, setEditing] = useState(!isClientId(clientId))

  // Prête d'avance : la fenêtre de Google doit s'ouvrir juste après l'appui
  useEffect(() => {
    if (!editing) void loadGoogle().catch(() => {})
  }, [editing])

  if (editing)
    return (
      <form
        className="space-y-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault()
          const id = clientId.trim()
          if (!isClientId(id)) return toast('Cet identifiant doit finir par .apps.googleusercontent.com')
          setGoogleClientId(id)
          setClientId(id)
          setEditing(false)
        }}
      >
        <p className="text-muted">
          Affiche ici les données de ton téléphone, en lecture seule. Colle l'identifiant client <b>Web</b> de ton projet Google. <Guide />
        </p>
        <Field label="Identifiant client Google">
          <input
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            placeholder="….apps.googleusercontent.com"
            autoComplete="off"
            spellCheck={false}
            className={inputClass}
          />
        </Field>
        <Button type="submit" variant="secondary" className="w-full">
          Continuer
        </Button>
      </form>
    )

  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted">
        {VIEWER
          ? view.sentAt && `Envoyée par le téléphone : ${sentLabel(view.sentAt)}.`
          : 'Affiche ici les données de ton téléphone, en lecture seule. Elles sont rangées à part : celles déjà dans ce navigateur ne changent pas. Sur un PC personnel uniquement.'}
      </p>
      <Button variant="secondary" className="w-full" disabled={!!view.step} onClick={() => void refreshCopy(true)}>
        {view.step ?? (VIEWER ? 'Actualiser' : 'Voir les données de mon téléphone')}
      </Button>
      {view.error && <p className="text-xs text-danger">{view.error}</p>}
      {VIEWER ? (
        <Button
          variant="danger"
          className="w-full"
          disabled={!!view.step}
          onClick={async () => {
            if (
              await confirmDialog({
                title: 'Quitter la consultation ?',
                message: 'La copie est effacée de ce navigateur. Ton téléphone et Google Drive ne changent pas.',
                confirm: 'Quitter',
              })
            )
              await leaveCopy()
          }}
        >
          Quitter et effacer la copie de ce PC
        </Button>
      ) : (
        <button className="text-xs text-accent underline" onClick={() => setEditing(true)}>
          Changer l'identifiant client Google
        </button>
      )}
    </div>
  )
}
