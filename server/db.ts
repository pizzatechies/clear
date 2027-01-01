import { readFile, readdir } from 'node:fs/promises'
import pg from 'pg'

// Dates without a time stay as 'YYYY-MM-DD' instead of becoming midnight somewhere.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value)

export type Db = {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>
  tx<T>(work: (db: Db) => Promise<T>): Promise<T>
  close(): Promise<void>
}

export function createDb(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 10 })
  // A dropped idle connection is replaced by the pool; without a listener it would stop the server.
  pool.on('error', (error) => console.error('database connection lost:', error.message))
  return {
    async query(text, params) {
      return (await pool.query(text, params)).rows
    },
    async tx(work) {
      const client = await pool.connect()
      const inside: Db = {
        async query(text, params) {
          return (await client.query(text, params)).rows
        },
        tx: (nested) => nested(inside),
        close: async () => {},
      }
      try {
        await client.query('begin')
        const result = await work(inside)
        await client.query('commit')
        return result
      } catch (error) {
        await client.query('rollback').catch(() => {})
        throw error
      } finally {
        client.release()
      }
    },
    close: () => pool.end(),
  }
}

const MIGRATIONS = new URL('./migrations/', import.meta.url)

export async function migrate(db: Db): Promise<void> {
  const files = (await readdir(MIGRATIONS)).filter((name) => name.endsWith('.sql')).sort()
  await db.tx(async (tx) => {
    // Two copies of the server starting together must not both migrate.
    await tx.query('select pg_advisory_xact_lock(711250)')
    await tx.query('create table if not exists migrations (name text primary key, applied_at timestamptz not null default now())')
    const done = new Set((await tx.query<{ name: string }>('select name from migrations')).map((row) => row.name))
    for (const name of files) {
      if (done.has(name)) continue
      await tx.query(await readFile(new URL(name, MIGRATIONS), 'utf8'))
      await tx.query('insert into migrations (name) values ($1)', [name])
    }
  })
}

const NOT_UP_YET = new Set(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'EHOSTUNREACH', '57P03'])

/** Hosts often start the server and its database together, and the database takes longer. */
export async function waitForDb(db: Db, { forMs = 60_000, everyMs = 1000 } = {}): Promise<void> {
  const giveUpAt = Date.now() + forMs
  for (;;) {
    try {
      await db.query('select 1')
      return
    } catch (error) {
      if (!NOT_UP_YET.has((error as { code?: string }).code ?? '') || Date.now() >= giveUpAt) throw error
      await new Promise((done) => setTimeout(done, everyMs))
    }
  }
}
