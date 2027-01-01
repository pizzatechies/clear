import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import type { Mpesa, PaymentResult } from '../server/mpesa.ts'
import { sweepPayments } from '../server/payments.ts'
import { type Client, startApp, type TestApp } from './helpers.ts'

/** Stands in for Safaricom: remembers what it was asked and answers what the test says. */
const safaricom = {
  asked: [] as { phone: string; amount: number; checkoutId: string }[],
  answer: { state: 'pending' } as PaymentResult,
  down: false,
}
const mpesa: Mpesa = {
  async push({ phone, amount }) {
    if (safaricom.down) throw new Error('503 from Safaricom')
    const checkoutId = `ws_CO_${crypto.randomUUID()}`
    safaricom.asked.push({ phone, amount, checkoutId })
    return { checkoutId }
  },
  query: async () => safaricom.answer,
}

const env = { MPESA_CONSUMER_KEY: 'k', MPESA_CONSUMER_SECRET: 's', MPESA_SHORTCODE: '174379', MPESA_PASSKEY: 'p' }
let t: TestApp
beforeAll(async () => void (t = await startApp({ env, mpesa })))
afterAll(() => t.close())
beforeEach(() => void Object.assign(safaricom, { asked: [], answer: { state: 'pending' }, down: false }))

let receipt = 1000
const code = () => `TAB1X2Y${receipt++}`.slice(0, 11)

function notify(checkoutId: string, over: { result?: number; amount?: number; secret?: string; receipt?: string } = {}) {
  const ok = (over.result ?? 0) === 0
  return t.guest.post(`/api/payments/notify/${over.secret ?? t.config.mpesa!.callbackSecret}`, {
    Body: {
      stkCallback: {
        MerchantRequestID: 'm-1',
        CheckoutRequestID: checkoutId,
        ResultCode: over.result ?? 0,
        ResultDesc: ok ? 'The service request is processed successfully.' : 'Request cancelled by user',
        ...(ok && {
          CallbackMetadata: {
            Item: [
              { Name: 'Amount', Value: over.amount ?? 50 },
              { Name: 'MpesaReceiptNumber', Value: over.receipt ?? code() },
              { Name: 'TransactionDate', Value: 20270101120000 },
              { Name: 'PhoneNumber', Value: 254712345678 },
            ],
          },
        }),
      },
    },
  })
}

async function start(buyer: Client, days = 1, phone = '0712345678') {
  const res = await buyer.post('/api/payments', { days, phone })
  if (res.status !== 200) throw new Error(JSON.stringify(res.body))
  return { id: res.body.id as string, checkoutId: safaricom.asked.at(-1)!.checkoutId }
}
const hoursLeft = async (buyer: Client) => {
  const until = (await buyer.get('/api/me')).body.user.accessUntil
  return until ? Math.round((new Date(until).getTime() - Date.now()) / 3_600_000) : 0
}
const age = (id: string, seconds: number) =>
  t.db.query(`update payments set created_at = now() - make_interval(secs => $2), checked_at = null where id = $1`, [id, seconds])

test('three days asks the phone for KSh 150 and unlocks for 72 hours once paid', async () => {
  const buyer = await t.signUp()
  const { id, checkoutId } = await start(buyer, 3, '0722 000 111')
  expect(safaricom.asked).toMatchObject([{ phone: '254722000111', amount: 150 }])
  expect((await buyer.get(`/api/payments/${id}`)).body.status).toBe('pending')
  expect(await hoursLeft(buyer)).toBe(0)

  await notify(checkoutId, { amount: 150 })
  expect((await buyer.get(`/api/payments/${id}`)).body).toMatchObject({ status: 'paid', days: 3, amount: 150 })
  expect(await hoursLeft(buyer)).toBe(72)
  expect((await buyer.get('/api/me')).body.user.hasAccess).toBe(true)
})

test.each([0, 31, 1.5, -2, '3', undefined])('%j days cannot be bought', async (days) => {
  const buyer = await t.signUp()
  expect((await buyer.post('/api/payments', { days, phone: '0712345678' })).body.field).toBe('days')
  expect(safaricom.asked).toHaveLength(0)
})

test('a repeated or simultaneous confirmation counts once', async () => {
  const buyer = await t.signUp()
  const { checkoutId } = await start(buyer)
  await Promise.all([1, 2, 3, 4].map(() => notify(checkoutId, { receipt: 'SAMECODE01' })))
  await notify(checkoutId, { receipt: 'SAMECODE01' })
  expect(await hoursLeft(buyer)).toBe(24)
})

test('paying while still subscribed adds to the time left', async () => {
  const buyer = await t.signUp()
  await notify((await start(buyer, 2)).checkoutId, { amount: 100 })
  await t.db.query(`update payments set created_at = now() - interval '5 minutes' where user_id = $1`, [buyer.id])
  await notify((await start(buyer, 1)).checkoutId)
  expect(await hoursLeft(buyer)).toBe(72)
})

test('a confirmation from anyone but Safaricom is ignored', async () => {
  const buyer = await t.signUp()
  const { checkoutId } = await start(buyer)
  expect((await notify(checkoutId, { secret: 'guess' })).status).toBe(404)
  expect(await hoursLeft(buyer)).toBe(0)
})

test('a confirmation for less money than was asked does not unlock anything', async () => {
  const buyer = await t.signUp()
  const { checkoutId } = await start(buyer, 10)
  await notify(checkoutId, { amount: 50 })
  expect(await hoursLeft(buyer)).toBe(0)
})

test('a confirmation nobody is waiting for, or that makes no sense, is accepted quietly', async () => {
  expect((await notify('ws_CO_unknown')).status).toBe(200)
  expect((await t.guest.post(`/api/payments/notify/${t.config.mpesa!.callbackSecret}`, { hello: 1 })).status).toBe(200)
})

test('cancelling on the phone says so and charges nothing', async () => {
  const buyer = await t.signUp()
  const { id, checkoutId } = await start(buyer)
  await notify(checkoutId, { result: 1032 })
  const { body } = await buyer.get(`/api/payments/${id}`)
  expect(body).toMatchObject({ status: 'failed', reason: 'You cancelled the request on your phone.' })
  expect(await hoursLeft(buyer)).toBe(0)
})

test('when the confirmation never arrives, waiting on the page still unlocks', async () => {
  const buyer = await t.signUp()
  const { id } = await start(buyer)
  safaricom.answer = { state: 'paid' }
  expect((await buyer.get(`/api/payments/${id}`)).body.status).toBe('pending')
  await age(id, 30)
  expect((await buyer.get(`/api/payments/${id}`)).body.status).toBe('paid')
  expect(await hoursLeft(buyer)).toBe(24)
})

test('when the confirmation never arrives and the page was closed, the server finds out by itself', async () => {
  const buyer = await t.signUp()
  const { id } = await start(buyer)
  await age(id, 120)
  safaricom.answer = { state: 'paid' }
  await sweepPayments(t.db, mpesa)
  expect(await hoursLeft(buyer)).toBe(24)
})

test('a late confirmation still counts after the request looked failed', async () => {
  const buyer = await t.signUp()
  const { id, checkoutId } = await start(buyer)
  await age(id, 30)
  safaricom.answer = { state: 'failed', reason: 'The phone could not be reached.' }
  expect((await buyer.get(`/api/payments/${id}`)).body.status).toBe('failed')
  await notify(checkoutId)
  expect(await hoursLeft(buyer)).toBe(24)
})

test('a double tap sends one request to the phone', async () => {
  const buyer = await t.signUp()
  const first = await start(buyer)
  const second = await start(buyer)
  expect(second.id).toBe(first.id)
  expect(safaricom.asked).toHaveLength(1)
})

test('when Safaricom is down the buyer is told nothing was charged', async () => {
  const buyer = await t.signUp()
  safaricom.down = true
  const res = await buyer.post('/api/payments', { days: 1, phone: '0712345678' })
  expect(res.status).toBe(502)
  expect(res.body.error).toMatch(/not been charged/)
})

test('one person cannot look at another person’s payment', async () => {
  const { id } = await start(await t.signUp())
  expect((await (await t.signUp()).get(`/api/payments/${id}`)).status).toBe(404)
  expect((await t.guest.get(`/api/payments/${id}`)).status).toBe(401)
})
