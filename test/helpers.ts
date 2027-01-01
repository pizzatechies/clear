import { randomBytes } from 'node:crypto'
import pg from 'pg'
import { buildApp } from '../server/app.ts'
import { loadConfig } from '../server/config.ts'
import { createDb, migrate } from '../server/db.ts'
import type { Mpesa } from '../server/mpesa.ts'

const ADMIN_URL = process.env.TEST_DATABASE_URL ?? 'postgres://clear:clear@localhost:5432/clear_test'

export const ADMIN = { phone: '0700000001', password: 'admin-password-1' }

/** A real server on its own throwaway database. */
export async function startApp(opts: { env?: Record<string, string>; mpesa?: Mpesa; webDir?: string } = {}) {
  const name = `clear_t_${randomBytes(6).toString('hex')}`
  const root = new pg.Client({ connectionString: ADMIN_URL })
  await root.connect()
  await root.query(`create database ${name}`)
  const url = new URL(ADMIN_URL)
  url.pathname = `/${name}`

  const config = loadConfig({
    DATABASE_URL: url.toString(),
    PUBLIC_URL: 'https://clear.test',
    ADMIN_PHONE: ADMIN.phone,
    ADMIN_PASSWORD: ADMIN.password,
    ...opts.env,
  })
  const db = createDb(config.databaseUrl)
  await migrate(db)
  const app = await buildApp({ config, db, mpesa: opts.mpesa, webDir: opts.webDir, logger: false })
  await app.ready()

  let nextPhone = 712_000_000
  const ctx = {
    app,
    db,
    config,
    guest: new Client(app),
    /** A signed-up account using the Android app's bearer token. */
    async signUp(name = 'Achieng', phone = `0${nextPhone++}`) {
      const client = new Client(app)
      const res = await client.post('/api/register', { name, phone, password: 'password-123' })
      if (res.status !== 200) throw new Error(`sign up failed: ${JSON.stringify(res.body)}`)
      client.token = res.body.token
      client.phone = phone
      client.id = res.body.user.id
      return client
    },
    async admin() {
      const client = new Client(app)
      const res = await client.post('/api/login', ADMIN)
      client.token = res.body.token
      client.id = res.body.user.id
      return client
    },
    async subscribe(client: Client, days = 1) {
      await db.query(`update users set access_until = now() + make_interval(days => $2) where id = $1`, [client.id, days])
    },
    async close() {
      app.server.closeAllConnections()
      await app.close()
      await db.close()
      await root.query(`drop database ${name} with (force)`)
      await root.end()
    },
  }
  return ctx
}

export type TestApp = Awaited<ReturnType<typeof startApp>>
type App = Awaited<ReturnType<typeof buildApp>>

export class Client {
  app: App
  token = ''
  phone = ''
  id = ''
  constructor(app: App) {
    this.app = app
  }
  async send(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown, headers: Record<string, string> = {}) {
    const res = await this.app.inject({
      method,
      url,
      payload: payload as object | undefined,
      headers: { 'x-clear-app': '1', ...(this.token ? { authorization: `Bearer ${this.token}` } : {}), ...headers },
    })
    const json = res.headers['content-type']?.toString().includes('application/json')
    return { status: res.statusCode, body: json ? res.json() : res.body, headers: res.headers, raw: res.rawPayload }
  }
  get(url: string, headers?: Record<string, string>) {
    return this.send('GET', url, undefined, headers)
  }
  post(url: string, payload: unknown = {}, headers?: Record<string, string>) {
    return this.send('POST', url, payload, headers)
  }
  put(url: string, payload: unknown) {
    return this.send('PUT', url, payload)
  }
  patch(url: string, payload: unknown) {
    return this.send('PATCH', url, payload)
  }
  delete(url: string, payload?: unknown) {
    return this.send('DELETE', url, payload)
  }
}

export const SHOP = {
  kind: 'wholesaler',
  name: 'Mama Njeri Wholesalers',
  phone: '0722 111 222',
  whatsapp: '0733 444 555',
  county: 'Nairobi',
  area: 'Kamukunji, stall 14',
}
