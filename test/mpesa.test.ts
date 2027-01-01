import { createServer, type Server } from 'node:http'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import type { MpesaConfig } from '../server/config.ts'
import { createMpesa } from '../server/mpesa.ts'

// Speaks Safaricom's Daraja format over real HTTP.
let server: Server
let config: MpesaConfig
let calls: { path: string; auth: string; body: Record<string, unknown> }[] = []
let reply: { status: number; body: unknown } = { status: 200, body: {} }

beforeAll(async () => {
  server = createServer(async (req, res) => {
    let text = ''
    for await (const chunk of req) text += chunk
    calls.push({ path: req.url!, auth: req.headers.authorization ?? '', body: text ? JSON.parse(text) : {} })
    const answer = req.url!.startsWith('/oauth') ? { status: 200, body: { access_token: 'tok', expires_in: '3599' } } : reply
    res.writeHead(answer.status, { 'content-type': 'application/json' }).end(JSON.stringify(answer.body))
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  config = {
    baseUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    consumerKey: 'key', consumerSecret: 'secret', shortcode: '174379', partyB: '555666', passkey: 'pass',
    transactionType: 'CustomerBuyGoodsOnline', callbackSecret: 'abc',
  }
})
afterAll(() => void server.close())
beforeEach(() => void (calls = []))

test('a payment request is signed and addressed the way Daraja expects', async () => {
  reply = { status: 200, body: { MerchantRequestID: 'm', CheckoutRequestID: 'ws_CO_1', ResponseCode: '0' } }
  const mpesa = createMpesa(config, 'https://clear.test')
  expect(await mpesa.push({ phone: '254712345678', amount: 150, reference: 'Clear 3 days' })).toEqual({ checkoutId: 'ws_CO_1' })
  const [auth, push] = calls
  expect(auth!.auth).toBe(`Basic ${Buffer.from('key:secret').toString('base64')}`)
  expect(push!.path).toBe('/mpesa/stkpush/v1/processrequest')
  expect(push!.auth).toBe('Bearer tok')
  const { Timestamp, Password, ...rest } = push!.body as Record<string, string>
  expect(Timestamp).toMatch(/^\d{14}$/)
  expect(Buffer.from(Password!, 'base64').toString()).toBe(`174379pass${Timestamp}`)
  expect(rest).toEqual({
    BusinessShortCode: '174379', TransactionType: 'CustomerBuyGoodsOnline', Amount: 150, PartyA: '254712345678', PartyB: '555666',
    PhoneNumber: '254712345678', CallBackURL: 'https://clear.test/api/payments/notify/abc', AccountReference: 'Clear 3 days', TransactionDesc: 'Clear access',
  })
})

test('the access token is reused', async () => {
  reply = { status: 200, body: { CheckoutRequestID: 'x', ResponseCode: '0' } }
  const mpesa = createMpesa(config, 'https://clear.test')
  await mpesa.push({ phone: '254712345678', amount: 50, reference: 'Clear' })
  await mpesa.push({ phone: '254712345678', amount: 50, reference: 'Clear' })
  expect(calls.filter((call) => call.path.startsWith('/oauth'))).toHaveLength(1)
})

test('a refused request is an error', async () => {
  reply = { status: 400, body: { errorCode: '400.002.02', errorMessage: 'Bad Request - Invalid PhoneNumber' } }
  await expect(createMpesa(config, 'https://clear.test').push({ phone: '1', amount: 50, reference: 'Clear' })).rejects.toThrow(/Invalid PhoneNumber/)
})

test.each([
  [{ status: 200, body: { ResponseCode: '0', ResultCode: '0' } }, { state: 'paid' }],
  [{ status: 200, body: { ResponseCode: '0', ResultCode: '1032' } }, { state: 'failed', reason: 'You cancelled the request on your phone.' }],
  [{ status: 200, body: { ResponseCode: '0', ResultCode: '1' } }, { state: 'failed', reason: 'There is not enough money in that M-Pesa account.' }],
  [{ status: 200, body: { ResponseCode: '0', ResultCode: '4999' } }, { state: 'pending' }],
  [{ status: 500, body: { errorCode: '500.001.1001', errorMessage: 'The transaction is being processed' } }, { state: 'pending' }],
  [{ status: 503, body: {} }, { state: 'pending' }],
] as const)('status answer %j means %j', async (answer, expected) => {
  reply = answer
  expect(await createMpesa(config, 'https://clear.test').query('ws_CO_1')).toEqual(expected)
})
