import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { buildApp } from '../server/app.ts'
import { Client, SHOP, startApp, type TestApp } from './helpers.ts'

let t: TestApp
let site: Client
let dir: string
let id: string
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'clear-web-'))
  await mkdir(join(dir, 'assets'))
  await writeFile(join(dir, 'index.html'), '<!doctype html><head><!--meta--></head><div id="root"></div>')
  await writeFile(join(dir, 'assets/app-abc123.js'), 'ok')
  t = await startApp()
  const app = await buildApp({ config: t.config, db: t.db, logger: false, webDir: dir })
  site = new Client(app)
  const seller = await t.signUp()
  await seller.put('/api/me/seller', SHOP)
  id = (await seller.post('/api/products', {
    title: 'Sofa "L" <script>alert(1)</script>', description: 'Three seats & a footrest', category: 'furniture', condition: 'used',
    originalPrice: 40000, price: 18000, unit: 'piece', quantity: 1, minOrder: 1, photos: [],
    closesOn: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10),
  })).body.id
})
afterAll(async () => {
  await site.app.close()
  await t.close()
  await rm(dir, { recursive: true })
})

test('every address opens the app', async () => {
  for (const path of ['/', '/subscribe', '/sell/new', '/about']) {
    const res = await site.get(path)
    expect([path, res.status]).toEqual([path, 200])
    expect(res.body).toContain('<div id="root">')
    expect(res.body).toContain('<title>Clear')
  }
})

test('a shared product shows its name and price, and nothing about the seller', async () => {
  const { body, status } = await site.get(`/p/${id}`)
  expect(status).toBe(200)
  expect(body).toContain('KSh 18,000')
  expect(body).toContain('55% off')
  expect(body).toContain(`https://clear.test/p/${id}`)
  expect(body).not.toContain('<script>alert')
  expect(body).toContain('Sofa &quot;L&quot; &lt;script&gt;')
  for (const secret of ['Mama Njeri', '254722111222', 'Kamukunji']) expect(body).not.toContain(secret)
})

test('a product that is gone opens the app but tells search engines so', async () => {
  const res = await site.get(`/p/${crypto.randomUUID()}`)
  expect(res.status).toBe(404)
  expect(res.body).toContain('<div id="root">')
})

test('built files are kept by the browser, and the page itself is always checked', async () => {
  expect((await site.get('/assets/app-abc123.js')).headers['cache-control']).toContain('immutable')
  expect((await site.get('/')).headers['cache-control']).toBe('no-cache')
  expect((await site.get('/assets/missing.js')).status).toBe(404)
  expect((await site.get('/api/nope')).headers['content-type']).toContain('application/json')
})
