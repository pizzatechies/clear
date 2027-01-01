/**
 * Builds the Android app: CLEAR_SERVER=https://your-address npm run android
 * The address of the running web app goes inside the APK, so it has to be known first.
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync } from 'node:fs'

const server = (process.env.CLEAR_SERVER ?? '').replace(/\/+$/, '')
if (!/^https:\/\/[^/\s]+$/.test(server)) {
  console.error('Set CLEAR_SERVER to the address of the running web app, for example:\n  CLEAR_SERVER=https://clear.example.com npm run android')
  process.exit(1)
}

const run = (command, args, options = {}) => execFileSync(command, args, { stdio: 'inherit', shell: process.platform === 'win32', ...options })
run('npx', ['vite', 'build', '--outDir', '../dist/app'], { env: { ...process.env, VITE_API_URL: server } })
run('npx', ['cap', 'sync', 'android'])
// The APK is installed directly; the AAB is what Google Play takes.
run(process.platform === 'win32' ? 'gradlew.bat' : './gradlew', ['assembleRelease', 'bundleRelease'], { cwd: 'android' })

mkdirSync('dist/android', { recursive: true })
copyFileSync('android/app/build/outputs/apk/release/app-release.apk', 'dist/android/clear.apk')
copyFileSync('android/app/build/outputs/bundle/release/app-release.aab', 'dist/android/clear.aab')
const signed = process.env.CLEAR_KEYSTORE_FILE ? 'signed with your key' : 'signed with your key if android/keystore.properties exists, otherwise for testing only'
console.log(`\nBuilt dist/android/clear.apk and clear.aab for ${server} (${signed}).`)
