import { existsSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { createDemo, type Demo } from '../demo/server.ts'
import { asForm, SHOPS, STOCK } from '../demo/stock.ts'
import type { Mpesa } from '../server/mpesa.ts'
import { CATEGORIES } from '../shared/catalog.ts'
import { ADMIN, Client, SHOP, startApp, type TestApp } from './helpers.ts'

// The demo website answers its own requests. These checks hold it to what the real server does.
const mpesa: Mpesa = { push: async () => ({ checkoutId: 'ws_CO_1' }), query: async () => ({ state: 'pending' }) }
let real: TestApp
let demo: Demo
beforeAll(async () => void (real = await startApp({ mpesa, env: { SUPPORT_PHONE: '0712000000' } })))
afterAll(() => real.close())

/** The names and kinds of everything in an answer, so that answers about different stock can be compared. */
function shape(value: unknown): unknown {
  if (Array.isArray(value)) return value.length ? [shape(value[0])] : []
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, shape(v)]))
  return value === null ? 'null' : typeof value
}

describe('the demo answers like the real server', () => {
  const form = { ...asForm(STOCK[0]!), photos: [] as string[] }

  test('from signing up to a taken-down listing', async () => {
    demo = createDemo()
    const client = new Client(real.app)
    const ask = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, demoPath = path) => {
      const [theirs, ours] = [await client.send(method, path, body), await demo.handle(method, demoPath, body)]
      const { token, ...rest } = (theirs.body ?? {}) as { token?: string }
      if (token) client.token = token
      const what = `${method} ${path}`
      expect({ what, status: ours.status }).toEqual({ what, status: theirs.status })
      expect({ what, shape: shape(JSON.parse(JSON.stringify(ours.body))) }).toEqual({ what, shape: shape(rest) })
      if (theirs.status >= 400) expect(ours.body).toEqual(theirs.body)
      return [theirs.body, ours.body] as const
    }

    await ask('GET', '/api/me')
    await ask('GET', '/api/config')
    await ask('GET', '/api/my/products')
    await ask('POST', '/api/register', { name: '', phone: '0700 000 900', password: 'password-123' })
    await ask('POST', '/api/register', { name: 'Zawadi', phone: '12', password: 'password-123' })
    await ask('POST', '/api/register', { name: 'Zawadi', phone: '0700 000 900', password: 'password-123' })
    await ask('GET', '/api/me')
    await ask('POST', '/api/products', form)
    await ask('PUT', '/api/me/seller', { ...SHOP, county: 'Atlantis' })
    await ask('PUT', '/api/me/seller', SHOP)
    await ask('POST', '/api/products', { ...form, description: 'Call 0712 345 678' })
    await ask('POST', '/api/products', { ...form, price: 9999 })
    const [a, b] = await ask('POST', '/api/products', form)
    const [there, here] = [`/api/products/${a.id}`, `/api/products/${b.id}`]
    await ask('GET', there, undefined, here)
    await ask('GET', '/api/my/products')
    await ask('GET', '/api/products?q=basins&limit=1&sort=newest')
    await ask('PUT', there, { ...form, price: 99 }, here)
    await ask('POST', `${there}/status`, { status: 'sold' }, `${here}/status`)
    await ask('POST', `${there}/status`, { status: 'active' }, `${here}/status`)
    await ask('POST', `${there}/report`, { reason: 'nonsense' }, `${here}/report`)
    await ask('POST', `${there}/report`, { reason: 'wrong', details: 'Wrong price' }, `${here}/report`)
    await ask('POST', '/api/payments', { days: 99, phone: '0700000900' })
    const [paidThere, paidHere] = await ask('POST', '/api/payments', { days: 3, phone: '0700000900' })
    await ask('GET', `/api/payments/${paidThere.id}`, undefined, `/api/payments/${paidHere.id}`)
    await ask('GET', '/api/my/payments')
    await ask('GET', '/api/admin/summary')
    await ask('POST', '/api/logout')
    client.token = ''
    await ask('GET', there, undefined, here)

    client.token = (await client.post('/api/login', ADMIN)).body.token
    demo.become('admin')
    await ask('GET', '/api/me')
    await ask('GET', '/api/admin/summary')
    await ask('GET', '/api/admin/reports')
    await ask('GET', '/api/admin/users?q=Zawadi')
    await ask('POST', `/api/admin/products/${a.id}/remove`, {}, `/api/admin/products/${b.id}/remove`)
    await ask('GET', there, undefined, here)
    await ask('POST', `/api/admin/products/${a.id}/restore`, {}, `/api/admin/products/${b.id}/restore`)
    await ask('POST', `/api/admin/products/${a.id}/restore`, {}, `/api/admin/products/${b.id}/restore`)
  })
})

describe('the demo on its own', () => {
  const get = async (path: string) => (await demo.handle('GET', path)).body

  test('opens as a visitor who cannot see any seller', async () => {
    demo = createDemo()
    expect((await get('/api/me')).user).toBeNull()
    for (const { id } of STOCK) {
      const text = JSON.stringify(await get(`/api/products/${id}`))
      for (const shop of Object.values(SHOPS)) expect(text).not.toContain(shop.area)
    }
  })

  test('each role sees what it is for', async () => {
    demo = createDemo()
    demo.become('buyer')
    expect((await get('/api/products/armchair')).seller).toMatchObject({ locked: false, name: 'Faith', area: 'Kilimani, near the market' })
    demo.become('seller')
    expect((await get('/api/my/products')).items.length).toBeGreaterThan(3)
    demo.become('admin')
    expect((await get('/api/admin/payments?status=pending')).items.length).toBeGreaterThan(0)
    demo.become('visitor')
    expect((await get('/api/me')).user).toBeNull()
  })

  test('a payment confirms itself and opens the sellers', async () => {
    let clock = Date.now()
    demo = createDemo(() => clock)
    await demo.handle('POST', '/api/register', { name: 'Zawadi', phone: '0700000900', password: 'password-123' })
    const { id } = (await demo.handle('POST', '/api/payments', { days: 2, phone: '0700000900' })).body
    expect((await get(`/api/payments/${id}`)).status).toBe('pending')
    clock += 5000
    expect((await get(`/api/payments/${id}`)).status).toBe('paid')
    const { user } = await get('/api/me')
    expect(user.hasAccess).toBe(true)
    expect(Date.parse(user.accessUntil) - clock).toBe(2 * 86_400_000)
  })

  test('filters and sorts like the real list', async () => {
    demo = createDemo()
    expect((await get('/api/products?category=food')).items.every((p: { category: string }) => p.category === 'food')).toBe(true)
    const cuts = (await get('/api/products?sort=discount')).items.map((p: { percentOff: number }) => p.percentOff)
    expect(cuts).toEqual([...cuts].sort((a, b) => b - a))
    expect(await get('/api/products?page=2')).toMatchObject({ page: 2, pages: 2, total: STOCK.length })
  })
})

describe('the sample stock', () => {
  test.each(STOCK.map((item) => [item.id, item] as const))('%s has its photographs', (id, item) => {
    for (let n = 1; n <= item.photos; n++) for (const end of ['', '-thumb']) expect(existsSync(new URL(`../demo/photos/${id}-${n}${end}.jpg`, import.meta.url))).toBe(true)
  })
  test('covers every category', () => expect(new Set(STOCK.map((item) => item.category))).toEqual(new Set(Object.keys(CATEGORIES))))
  test.each(Object.keys(CATEGORIES))('%s has a picture on the home screen', (key) =>
    expect(existsSync(new URL(`../web/public/categories/${key}.jpg`, import.meta.url))).toBe(true))
})
