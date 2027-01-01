import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { buildApp } from './app.ts'
import { loadConfig } from './config.ts'
import { createDb, migrate, waitForDb } from './db.ts'
import { createMpesa } from './mpesa.ts'
import { sweepPayments } from './payments.ts'

const config = loadConfig(process.env)
const db = createDb(config.databaseUrl)
await waitForDb(db)
await migrate(db)

const webDir = fileURLToPath(new URL('../dist/web', import.meta.url))
if (!existsSync(webDir)) console.warn('The web app has not been built. Run "npm run build" to serve it from here.')

const mpesa = config.mpesa ? createMpesa(config.mpesa, config.publicUrl) : undefined
const app = await buildApp({ config, db, mpesa, webDir: existsSync(webDir) ? webDir : undefined })

if (mpesa) {
  let busy = false
  setInterval(async () => {
    if (busy) return
    busy = true
    await sweepPayments(db, mpesa).catch((error) => app.log.error(error))
    busy = false
  }, 60_000).unref()
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    // Requests in progress get a moment to finish. Browsers also hold spare connections open, and those would keep us here for good.
    setTimeout(() => app.server.closeAllConnections(), 5000).unref()
    await app.close()
    await db.close()
    process.exit(0)
  })
}

await app.listen({ port: config.port, host: '0.0.0.0' })
if (!config.adminPhone) app.log.warn('ADMIN_PHONE is not set, so nobody can use the admin page')
if (!mpesa && !config.manual) app.log.warn('Payments are off: set the M-Pesa keys, or PAY_TILL / PAY_PAYBILL to approve codes by hand')
