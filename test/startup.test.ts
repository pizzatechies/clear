import { connect, createServer } from 'node:net'
import { expect, test } from 'vitest'
import { createDb, waitForDb } from '../server/db.ts'

const real = new URL(process.env.TEST_DATABASE_URL ?? 'postgres://clear:clear@localhost:5432/clear_test')

test('the server waits for a database that is still starting', async () => {
  // A door to the real database that only opens after a moment.
  const door = createServer((socket) => {
    const through = connect(Number(real.port || 5432), real.hostname)
    socket.pipe(through).pipe(socket)
    for (const end of [socket, through]) end.on('error', () => {})
  })
  await new Promise<void>((done) => door.listen(0, done))
  const { port } = door.address() as { port: number }
  await new Promise((done) => door.close(done))
  setTimeout(() => door.listen(port), 400)

  const url = new URL(real)
  url.hostname = 'localhost'
  url.port = String(port)
  const db = createDb(url.href)
  await waitForDb(db, { forMs: 10_000, everyMs: 50 })
  expect(await db.query('select 1 as one')).toEqual([{ one: 1 }])
  await db.close()
  door.close()
})

test('it gives up when the database never starts', async () => {
  const db = createDb('postgres://clear:clear@localhost:1/clear')
  await expect(waitForDb(db, { forMs: 200, everyMs: 50 })).rejects.toThrow()
  await db.close()
})

test('a wrong database name is reported at once, without waiting', async () => {
  const url = new URL(real)
  url.pathname = '/no_such_database'
  const db = createDb(url.href)
  const started = Date.now()
  await expect(waitForDb(db, { forMs: 10_000, everyMs: 50 })).rejects.toThrow(/does not exist/)
  expect(Date.now() - started).toBeLessThan(3000)
  await db.close()
})
