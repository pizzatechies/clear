import { afterAll, beforeAll, expect, test } from 'vitest'
import { migrate } from '../server/db.ts'
import { normalizePhone } from '../server/phone.ts'
import { startApp, type TestApp } from './helpers.ts'

let t: TestApp
beforeAll(async () => void (t = await startApp()))
afterAll(() => t.close())

test('the health check answers', async () => {
  expect((await t.guest.get('/api/health')).status).toBe(200)
})

test('migrating a second time changes nothing', async () => {
  await migrate(t.db)
  expect((await t.guest.get('/api/health')).status).toBe(200)
})

test('access costs KSh 50 a day and payments are off until they are set up', async () => {
  const { body } = await t.guest.get('/api/config')
  expect(body.pricePerDay).toBe(50)
  expect(body.payments).toEqual({ mode: 'off' })
})

test('an unknown API address is a JSON 404', async () => {
  const res = await t.guest.get('/api/nope')
  expect(res.status).toBe(404)
  expect(res.body.error).toBeTypeOf('string')
})

test.each([
  ['0712 345 678', '254712345678'],
  ['+254 712-345-678', '254712345678'],
  ['254712345678', '254712345678'],
  ['712345678', '254712345678'],
  ['0112345678', '254112345678'],
  ['(0712) 345678', '254712345678'],
  ['+2540712345678', '254712345678'],
])('phone %s is stored as %s', (input, expected) => {
  expect(normalizePhone(input)).toBe(expected)
})

test.each(['', '12345', '0212345678', '07123456789', '+447911123456', '0712 34S 678'])('phone %j is refused', (input) => {
  expect(normalizePhone(input)).toBeNull()
})
