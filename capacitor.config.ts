import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'org.dpdns.pizzatechnologies.clear',
  appName: 'Clear',
  webDir: 'dist/app',
  backgroundColor: '#26103a',
  // Older than this cannot run the app at all, so those phones are told what to update instead of seeing a blank screen.
  android: { allowMixedContent: false, minWebViewVersion: 80 },
  server: { errorPath: 'update-needed.html' },
  // White clock and battery icons on the dark header, which runs to the edges of the screen.
  plugins: { SystemBars: { style: 'DARK', initialViewportFitValueHint: 'cover' } },
}

export default config
