import type { CapacitorConfig } from '@capacitor/cli'

// Appli Android native : le site compilé (dist-native) est embarqué dans l'APK.
const config: CapacitorConfig = {
  appId: 'app.audujlift',
  appName: 'AudujLift',
  webDir: 'dist-native',
  backgroundColor: '#000000',
}

export default config
