import { useState } from 'react'
import { DriveViewSettings } from '../components/DriveSettings'
import { ProfileAvatar, ProfileSwitcher } from '../components/ProfileSwitcher'
import { Card, Page, SectionTitle, Tabs } from '../components/ui'
import { activeProfile, listProfiles } from '../lib/profiles'
import { setThemePref, themePref, type ThemePref } from '../lib/theme'

/** Profil en mode consultation : les réglages se changent sur le téléphone. */
export default function ViewerProfile() {
  const [switcher, setSwitcher] = useState(false)
  const [theme, setTheme] = useState<ThemePref>(themePref)
  const profile = activeProfile()
  const several = listProfiles().length > 1
  return (
    <Page title="Profil">
      <Card className="flex items-center gap-3" onClick={several ? () => setSwitcher(true) : undefined}>
        <ProfileAvatar profile={profile} />
        <div className="min-w-0 flex-1">
          <div className="text-xs text-muted">Profil affiché</div>
          <div className="truncate font-bold">{profile.name}</div>
        </div>
        {several && <span className="text-sm font-medium text-accent">Changer</span>}
      </Card>
      <ProfileSwitcher open={switcher} onClose={() => setSwitcher(false)} />
      <SectionTitle>Copie de ton téléphone</SectionTitle>
      <Card>
        <DriveViewSettings />
      </Card>
      <SectionTitle>Apparence</SectionTitle>
      <Card>
        <Tabs
          value={theme}
          onChange={(t) => {
            setTheme(t)
            setThemePref(t)
          }}
          tabs={[
            { value: 'auto', label: 'Automatique' },
            { value: 'light', label: 'Clair' },
            { value: 'dark', label: 'Sombre' },
          ]}
        />
      </Card>
    </Page>
  )
}
