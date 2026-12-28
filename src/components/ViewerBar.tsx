import { useEffect } from 'react'
import { loadGoogle } from '../lib/drive-auth'
import { refreshCopy, startDriveView, useDriveView } from '../lib/drive-view'
import { sentLabel } from './DriveSettings'

/** Mode consultation : rappelle que ce sont les données du téléphone, et de quand elles datent. */
export default function ViewerBar() {
  const view = useDriveView()
  useEffect(() => {
    void loadGoogle().catch(() => {})
    startDriveView()
  }, [])
  return (
    <div className="mx-auto flex max-w-xl items-center gap-3 px-4 pt-3 text-xs fold:max-w-5xl">
      <p className={view.error ? 'min-w-0 flex-1 text-danger' : 'min-w-0 flex-1 text-muted'}>
        {view.step ?? view.error ?? `Copie de ton téléphone, en lecture seule${view.sentAt ? ` · ${sentLabel(view.sentAt)}` : ''}`}
      </p>
      <button className="shrink-0 font-medium text-accent disabled:opacity-50" disabled={!!view.step} onClick={() => void refreshCopy(true)}>
        Actualiser
      </button>
    </div>
  )
}
