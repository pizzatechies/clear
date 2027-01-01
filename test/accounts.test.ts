import { afterAll, beforeAll, expect, test } from 'vitest'
import { ensureAdmin } from '../server/auth.ts'
import { ADMIN, Client, SHOP, startApp, type TestApp } from './helpers.ts'

let t: TestApp
beforeAll(async () => void (t = await startApp()))
afterAll(() => t.close())

test('a new account can sign in with any form of its phone number', async () => {
  await t.signUp('Wanjiru', '0712 345 678')
  const res = await t.guest.post('/api/login', { phone: '+254712345678', password: 'password-123' })
  expect(res.status).toBe(200)
  expect(res.body.user).toMatchObject({ name: 'Wanjiru', phone: '254712345678', isAdmin: false, hasAccess: false, seller: null })
})

test('the same phone cannot register twice', async () => {
  await t.signUp('One', '0799000111')
  const res = await t.guest.post('/api/register', { name: 'Two', phone: '+254799000111', password: 'password-123' })
  expect(res.status).toBe(409)
  expect(res.body.field).toBe('phone')
})

test.each([
  [{ name: '', phone: '0711111111', password: 'password-123' }, 'name'],
  [{ name: 'A', phone: '12', password: 'password-123' }, 'phone'],
  [{ name: 'A', phone: '0711111111', password: 'short' }, 'password'],
  [{ name: 'A', phone: '0711111111' }, 'password'],
])('registration points at the field that is wrong: %j', async (body, field) => {
  const res = await t.guest.post('/api/register', body)
  expect(res.status).toBe(400)
  expect(res.body.field).toBe(field)
})

test('a wrong password and an unknown phone get the same answer', async () => {
  const user = await t.signUp()
  const wrong = await t.guest.post('/api/login', { phone: user.phone, password: 'not-the-password' })
  const unknown = await t.guest.post('/api/login', { phone: '0788888888', password: 'not-the-password' })
  expect(wrong.status).toBe(401)
  expect(unknown.status).toBe(401)
  expect(wrong.body).toEqual(unknown.body)
})

test('guessing passwords for one phone is cut off', async () => {
  const user = await t.signUp()
  let last = 0
  for (let i = 0; i < 25; i++) last = (await t.guest.post('/api/login', { phone: user.phone, password: 'wrong-password' })).status
  expect(last).toBe(429)
})

test('the website gets a cookie that scripts cannot read, and no token in the page', async () => {
  const user = await t.signUp()
  const res = await t.app.inject({ method: 'POST', url: '/api/login', payload: { phone: user.phone, password: 'password-123' } })
  expect(res.json().token).toBeUndefined()
  const cookie = res.cookies.find((c) => c.name === 'clear_session')!
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax' })
  const me = await t.app.inject({ method: 'GET', url: '/api/me', cookies: { clear_session: cookie.value } })
  expect(me.json().user.id).toBe(user.id)
})

test('another website cannot act through a signed-in cookie', async () => {
  const user = await t.signUp()
  const put = (origin: string) =>
    t.app.inject({ method: 'PUT', url: '/api/me/seller', payload: SHOP, cookies: { clear_session: user.token }, headers: { origin } })
  expect((await put('https://evil.example')).statusCode).toBe(403)
  expect((await put('https://clear.test')).statusCode).toBe(200)
})

test('signing out ends the session', async () => {
  const user = await t.signUp()
  expect((await user.post('/api/logout')).status).toBe(200)
  expect((await user.get('/api/me')).body.user).toBeNull()
})

test('a retailer, wholesaler or individual sets up a free seller profile', async () => {
  for (const kind of ['retailer', 'wholesaler', 'individual']) {
    const user = await t.signUp()
    const res = await user.put('/api/me/seller', { ...SHOP, kind })
    expect(res.status).toBe(200)
    expect((await user.get('/api/me')).body.user.seller).toEqual({
      kind,
      name: 'Mama Njeri Wholesalers',
      phone: '254722111222',
      whatsapp: '254733444555',
      county: 'Nairobi',
      area: 'Kamukunji, stall 14',
      verified: false,
    })
  }
})

test('a seller profile needs a real county, kind and phone; WhatsApp is optional', async () => {
  const user = await t.signUp()
  expect((await user.put('/api/me/seller', { ...SHOP, county: 'Atlantis' })).body.field).toBe('county')
  expect((await user.put('/api/me/seller', { ...SHOP, kind: 'broker' })).body.field).toBe('kind')
  expect((await user.put('/api/me/seller', { ...SHOP, phone: '1' })).body.field).toBe('phone')
  const res = await user.put('/api/me/seller', { ...SHOP, whatsapp: '' })
  expect(res.body.user.seller.whatsapp).toBeNull()
})

test('a visitor has to sign in first', async () => {
  const res = await t.guest.put('/api/me/seller', SHOP)
  expect(res.status).toBe(401)
})

test('a password can be changed, which signs out other devices', async () => {
  const user = await t.signUp()
  const other = new Client(t.app)
  other.token = (await other.post('/api/login', { phone: user.phone, password: 'password-123' })).body.token
  expect((await user.post('/api/me/password', { current: 'wrong', password: 'new-password-1' })).body.field).toBe('current')
  expect((await user.post('/api/me/password', { current: 'password-123', password: 'new-password-1' })).status).toBe(200)
  expect((await user.get('/api/me')).body.user).not.toBeNull()
  expect((await other.get('/api/me')).body.user).toBeNull()
})

test('an account can be deleted with its password; payment records stay without the person', async () => {
  const user = await t.signUp()
  await user.put('/api/me/seller', SHOP)
  const [payment] = await t.db.query<{ id: string }>(
    `insert into payments (user_id, method, days, amount, phone, status) values ($1, 'manual', 1, 50, '254712000000', 'paid') returning id`,
    [user.id],
  )
  expect((await user.delete('/api/me', { password: 'wrong' })).status).toBe(400)
  expect((await user.delete('/api/me', { password: 'password-123' })).status).toBe(200)
  expect(await t.db.query(`select 1 from users where id = $1`, [user.id])).toHaveLength(0)
  expect(await t.db.query(`select user_id, phone from payments where id = $1`, [payment!.id])).toEqual([{ user_id: null, phone: null }])
})

test('the owner account comes from the server settings, once', async () => {
  const admin = await t.admin()
  expect((await admin.get('/api/me')).body.user.isAdmin).toBe(true)
  await ensureAdmin(t.db, { ...t.config, adminPassword: 'changed-in-settings' })
  const rows = await t.db.query(`select 1 from users where is_admin`)
  expect(rows).toHaveLength(1)
  expect((await t.guest.post('/api/login', ADMIN)).status).toBe(200)
})

test('someone who registered the owner phone first does not keep it', async () => {
  const squatter = await t.signUp('Squatter', '0700000099')
  await ensureAdmin(t.db, { ...t.config, adminPhone: '254700000099', adminPassword: 'owner-password-9' })
  expect((await squatter.get('/api/me')).body.user).toBeNull()
  const res = await t.guest.post('/api/login', { phone: '0700000099', password: 'owner-password-9' })
  expect(res.body.user.isAdmin).toBe(true)
})
