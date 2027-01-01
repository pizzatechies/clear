import { afterAll, beforeAll, expect, test } from 'vitest'
import { Client, SHOP, startApp, type TestApp } from './helpers.ts'

let t: TestApp
let admin: Client
beforeAll(async () => {
  t = await startApp({ env: { PAY_TILL: '123456', PAY_NAME: 'Clear Market' } })
  admin = await t.admin()
})
afterAll(() => t.close())

const tomorrow = () => new Date(Date.now() + 86_400_000 * 2).toISOString().slice(0, 10)
async function listing() {
  const seller = await t.signUp('Seller')
  await seller.put('/api/me/seller', SHOP)
  const res = await seller.post('/api/products', {
    title: 'School shoes', description: 'Black, sizes 30 to 38', category: 'shoes', condition: 'new', originalPrice: 1500, price: 900,
    unit: 'pair', quantity: 60, minOrder: 1, closesOn: tomorrow(), photos: [],
  })
  return { seller, id: res.body.id as string }
}
const pending = async () => (await admin.get('/api/admin/payments?status=pending')).body.items as { id: string; code: string }[]

test('without M-Pesa keys the app shows the till number', async () => {
  expect((await t.guest.get('/api/config')).body.payments).toEqual({ mode: 'manual', kind: 'till', number: '123456', account: null, name: 'Clear Market' })
  const buyer = await t.signUp()
  expect((await buyer.post('/api/payments', { days: 1, phone: '0712345678' })).status).toBe(409)
})

test('a typed M-Pesa code unlocks only after an admin approves it, and only once', async () => {
  const buyer = await t.signUp('Kamau')
  const sent = await buyer.post('/api/payments/manual', { days: 2, code: ' tab1x2y3z4 ' })
  expect(sent.body).toMatchObject({ status: 'pending', amount: 100 })
  expect((await buyer.get('/api/me')).body.user.hasAccess).toBe(false)

  expect(await pending()).toMatchObject([{ id: sent.body.id, code: 'TAB1X2Y3Z4', days: 2, amount: 100, name: 'Kamau' }])
  await Promise.all([1, 2, 3].map(() => admin.post(`/api/admin/payments/${sent.body.id}/approve`)))
  const { user } = (await buyer.get('/api/me')).body
  expect(Math.round((new Date(user.accessUntil).getTime() - Date.now()) / 3_600_000)).toBe(48)

  const other = await t.signUp()
  const again = await other.post('/api/payments/manual', { days: 1, code: 'TAB1X2Y3Z4' })
  expect(again.status).toBe(409)
  expect(again.body.field).toBe('code')
})

test('a rejected code says why and can be sent again', async () => {
  const buyer = await t.signUp()
  const first = await buyer.post('/api/payments/manual', { days: 1, code: 'REJECTED01' })
  await admin.post(`/api/admin/payments/${first.body.id}/reject`)
  expect((await buyer.get(`/api/payments/${first.body.id}`)).body).toMatchObject({ status: 'failed', reason: expect.stringContaining('REJECTED01') })
  expect((await buyer.post('/api/payments/manual', { days: 1, code: 'REJECTED01' })).status).toBe(200)
})

test('something that is not an M-Pesa code is refused', async () => {
  const buyer = await t.signUp()
  expect((await buyer.post('/api/payments/manual', { days: 1, code: 'hello' })).body.field).toBe('code')
})

test('an approved payment cannot then be rejected', async () => {
  const buyer = await t.signUp()
  const { id } = (await buyer.post('/api/payments/manual', { days: 1, code: 'APPROVED01' })).body
  await admin.post(`/api/admin/payments/${id}/approve`)
  expect((await admin.post(`/api/admin/payments/${id}/reject`)).status).toBe(409)
  expect((await buyer.get('/api/me')).body.user.hasAccess).toBe(true)
})

test('nobody else can use the admin tools', async () => {
  const { seller, id } = await listing()
  const routes: ['GET' | 'POST', string][] = [
    ['GET', '/api/admin/summary'], ['GET', '/api/admin/payments'], ['GET', '/api/admin/users'], ['GET', '/api/admin/reports'],
    ['POST', `/api/admin/payments/${id}/approve`], ['POST', `/api/admin/payments/${id}/reject`], ['POST', `/api/admin/users/${id}/block`],
    ['POST', `/api/admin/users/${id}/verify`], ['POST', `/api/admin/users/${id}/reset-code`], ['POST', `/api/admin/reports/${id}/resolve`],
    ['POST', `/api/admin/products/${id}/remove`], ['POST', `/api/admin/products/${id}/restore`],
  ]
  for (const [method, url] of routes) {
    expect([url, (await seller.send(method, url, method === 'POST' ? {} : undefined)).status]).toEqual([url, 403])
    expect([url, (await t.guest.send(method, url, method === 'POST' ? {} : undefined)).status]).toEqual([url, 401])
  }
})

test('removing a reported listing takes it down, closes its reports, and the seller cannot put it back', async () => {
  const { seller, id } = await listing()
  const buyer = await t.signUp('Reporter')
  await buyer.post(`/api/products/${id}/report`, { reason: 'fake', details: 'Wants a deposit' })
  const open = async () => (await admin.get('/api/admin/reports')).body.items.filter((r: { productId: string }) => r.productId === id)
  expect(await open()).toMatchObject([{ reason: 'fake', details: 'Wants a deposit', title: 'School shoes', reporter: 'Reporter' }])

  await admin.post(`/api/admin/products/${id}/remove`)
  expect(await open()).toEqual([])
  expect((await t.guest.get(`/api/products/${id}`)).status).toBe(404)
  expect((await seller.post(`/api/products/${id}/status`, { status: 'active' })).status).toBe(403)

  await admin.post(`/api/admin/products/${id}/restore`)
  expect((await t.guest.get(`/api/products/${id}`)).status).toBe(200)
})

test('a report can be dismissed', async () => {
  const { id } = await listing()
  await (await t.signUp()).post(`/api/products/${id}/report`, { reason: 'wrong' })
  const report = (await admin.get('/api/admin/reports')).body.items.find((r: { productId: string }) => r.productId === id)
  await admin.post(`/api/admin/reports/${report.id}/resolve`)
  expect((await admin.get('/api/admin/reports')).body.items.some((r: { productId: string }) => r.productId === id)).toBe(false)
  expect((await t.guest.get(`/api/products/${id}`)).status).toBe(200)
})

test('blocking signs a person out and hides their stock; unblocking brings it back', async () => {
  const { seller, id } = await listing()
  await admin.post(`/api/admin/users/${seller.id}/block`, { blocked: true })
  expect((await seller.get('/api/me')).body.user).toBeNull()
  expect((await t.guest.post('/api/login', { phone: seller.phone, password: 'password-123' })).status).toBe(403)
  expect((await t.guest.get(`/api/products/${id}`)).status).toBe(404)
  await admin.post(`/api/admin/users/${seller.id}/block`, { blocked: false })
  expect((await t.guest.get(`/api/products/${id}`)).status).toBe(200)
})

test('an admin cannot be blocked', async () => {
  expect((await admin.post(`/api/admin/users/${admin.id}/block`, { blocked: true })).status).toBe(400)
})

test('a verified badge shows on the listing, and is lost when the shop changes its name', async () => {
  const { seller, id } = await listing()
  await admin.post(`/api/admin/users/${seller.id}/verify`, { verified: true })
  expect((await t.guest.get(`/api/products/${id}`)).body.verified).toBe(true)
  await seller.put('/api/me/seller', { ...SHOP, name: 'Another shop' })
  expect((await t.guest.get(`/api/products/${id}`)).body.verified).toBe(false)
})

test('a reset code lets someone back in once', async () => {
  const user = await t.signUp()
  const { code } = (await admin.post(`/api/admin/users/${user.id}/reset-code`)).body
  const reset = (password: string) => t.guest.post('/api/password-reset', { phone: user.phone, code: code.toLowerCase(), password })
  expect((await reset('brand-new-pass')).status).toBe(200)
  expect((await user.get('/api/me')).body.user).toBeNull()
  expect((await t.guest.post('/api/login', { phone: user.phone, password: 'brand-new-pass' })).status).toBe(200)
  expect((await reset('another-pass-1')).status).toBe(400)
})

test('people can be found by name or phone, and the summary counts them', async () => {
  const user = await t.signUp('Zuhura Findme', '0745 999 888')
  const find = async (q: string) => (await admin.get(`/api/admin/users?q=${encodeURIComponent(q)}`)).body.items.map((u: { id: string }) => u.id)
  expect(await find('findme')).toEqual([user.id])
  expect(await find('0745 999 888')).toEqual([user.id])
  const { body } = await admin.get('/api/admin/summary')
  expect(body).toMatchObject({ people: expect.any(Number), sellers: expect.any(Number), listings: expect.any(Number), subscribers: expect.any(Number), openReports: expect.any(Number) })
  expect(body.earned).toBeGreaterThanOrEqual(150)
})

test('putting back a listing that was never taken down does not reopen a sold one', async () => {
  const { seller, id } = await listing()
  await seller.post(`/api/products/${id}/status`, { status: 'sold' })
  expect((await admin.post(`/api/admin/products/${id}/restore`)).status).toBe(409)
  expect((await t.guest.get(`/api/products/${id}`)).status).toBe(404)
})
