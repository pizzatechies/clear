import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'org.dpdns.pizzatechnologies.clear',
  appName: 'Clear',
  webDir: 'dist/app',
  backgroundColor: '#26103a',
  android: { allowMixedContent: false },
  // White clock and battery icons on the dark header, which runs to the edges of the screen.
  plugins: { SystemBars: { style: 'DARK', initialViewportFitValueHint: 'cover' } },
}

export default config
