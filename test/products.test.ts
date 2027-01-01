import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { type Client, SHOP, startApp, type TestApp } from './helpers.ts'

let t: TestApp
beforeAll(async () => void (t = await startApp()))
afterAll(() => t.close())
beforeEach(async () => void (await t.db.query('delete from products')))

const day = (offset: number) => new Date(Date.now() + 3 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10)

const product = (over: object = {}) => ({
  title: 'Ajab maize flour 2kg',
  description: 'Bales of 12. Best before April. Collect from the store.',
  category: 'food',
  condition: 'new',
  originalPrice: 200,
  price: 140,
  unit: 'packet',
  quantity: 480,
  minOrder: 12,
  closesOn: day(7),
  photos: [] as string[],
  ...over,
})

async function seller(over: object = {}) {
  const client = await t.signUp('Njeri')
  await client.put('/api/me/seller', { ...SHOP, ...over })
  return client
}

async function list(client: Client, over: object = {}): Promise<string> {
  const res = await client.post('/api/products', product(over))
  if (res.status !== 200) throw new Error(JSON.stringify(res.body))
  return res.body.id
}

const jpeg = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#c33' } }).jpeg()

const upload = (client: Client, body: Buffer, type = 'image/jpeg') => client.post('/api/photos', body, { 'content-type': type })

describe('uploading stock', () => {
  test('a seller adds a product without paying anything', async () => {
    const njeri = await seller()
    const id = await list(njeri)
    const { body } = await t.guest.get(`/api/products/${id}`)
    expect(body).toMatchObject({ title: 'Ajab maize flour 2kg', originalPrice: 200, price: 140, percentOff: 30, quantity: 480, minOrder: 12, unit: 'packet' })
  })

  test('a seller profile comes first', async () => {
    const user = await t.signUp()
    const res = await user.post('/api/products', product())
    expect(res.status).toBe(403)
    expect(res.body.error).toMatch(/seller profile/i)
  })

  test.each([
    [{ title: 'ab' }, 'title'],
    [{ price: 200 }, 'price'],
    [{ price: 250 }, 'price'],
    [{ price: 0 }, 'price'],
    [{ price: 99.5 }, 'price'],
    [{ originalPrice: 'free' }, 'originalPrice'],
    [{ quantity: 0 }, 'quantity'],
    [{ minOrder: 481 }, 'minOrder'],
    [{ category: 'spaceships' }, 'category'],
    [{ closesOn: day(-1) }, 'closesOn'],
    [{ closesOn: '2027-02-31' }, 'closesOn'],
    [{ closesOn: day(400) }, 'closesOn'],
    [{ title: 'Flour call 0712 345 678' }, 'title'],
    [{ description: 'WhatsApp 0712-345-678 for more' }, 'description'],
    [{ photos: Array.from({ length: 7 }, () => crypto.randomUUID()) }, 'photos'],
  ])('points at what is wrong: %j', async (over, field) => {
    const njeri = await seller()
    const res = await njeri.post('/api/products', product(over))
    expect(res.status).toBe(400)
    expect(res.body.field).toBe(field)
  })

  test('only the owner can change, close or delete a product', async () => {
    const njeri = await seller()
    const other = await seller()
    const id = await list(njeri)
    expect((await other.put(`/api/products/${id}`, product({ price: 1 }))).status).toBe(404)
    expect((await other.post(`/api/products/${id}/status`, { status: 'sold' })).status).toBe(404)
    expect((await other.delete(`/api/products/${id}`)).status).toBe(404)

    expect((await njeri.put(`/api/products/${id}`, product({ price: 120, quantity: 300 }))).status).toBe(200)
    expect((await t.guest.get(`/api/products/${id}`)).body).toMatchObject({ price: 120, quantity: 300, percentOff: 40 })
    expect((await njeri.delete(`/api/products/${id}`)).status).toBe(200)
    expect((await t.guest.get(`/api/products/${id}`)).status).toBe(404)
  })

  test('sold stock leaves the market and can be listed again', async () => {
    const njeri = await seller()
    const id = await list(njeri)
    await njeri.post(`/api/products/${id}/status`, { status: 'sold' })
    expect((await t.guest.get('/api/products')).body.total).toBe(0)
    expect((await t.guest.get(`/api/products/${id}`)).status).toBe(404)
    expect((await njeri.get('/api/my/products')).body.items[0]).toMatchObject({ id, status: 'sold' })
    await njeri.post(`/api/products/${id}/status`, { status: 'active' })
    expect((await t.guest.get('/api/products')).body.total).toBe(1)
  })
})

describe('the rows on the home screen', () => {
  test('a short list can be asked for, and still says how many there are', async () => {
    const njeri = await seller()
    for (const price of [150, 120, 90]) await list(njeri, { price })
    const { body } = await t.guest.get('/api/products?sort=discount&limit=2')
    expect(body.items.map((item: { price: number }) => item.price)).toEqual([90, 120])
    expect(body).toMatchObject({ total: 3, pages: 2 })
    expect((await t.guest.get('/api/products?sort=discount&limit=2&page=2')).body.items).toHaveLength(1)
  })

  test.each(['0', '-3', '5000', 'lots'])('a limit of %s is ignored', async (limit) => {
    await list(await seller())
    expect((await t.guest.get(`/api/products?limit=${limit}`)).body).toMatchObject({ total: 1, pages: 1, items: [{ title: expect.any(String) }] })
  })

  test('a listing says when it went up, and editing it does not make it look new', async () => {
    const njeri = await seller()
    const id = await list(njeri)
    await t.db.query(`update products set created_at = now() - interval '3 days' where id = $1`, [id])
    await njeri.put(`/api/products/${id}`, product({ price: 110 }))
    const days = (iso: string) => Math.round((Date.now() - Date.parse(iso)) / 86_400_000)
    expect(days((await t.guest.get(`/api/products/${id}`)).body.listedAt)).toBe(3)
    expect(days((await t.guest.get('/api/products')).body.items[0].listedAt)).toBe(3)
  })
})

describe('who sees the seller', () => {
  const secrets = ['Mama Njeri', '254722111222', '254733444555', 'Kamukunji']
  const leaks = (body: unknown) => secrets.filter((secret) => JSON.stringify(body).includes(secret))

  test('visitors and buyers without a subscription see the stock but nothing that identifies the seller', async () => {
    const id = await list(await seller())
    const buyer = await t.signUp()
    for (const client of [t.guest, buyer]) {
      const detail = (await client.get(`/api/products/${id}`)).body
      expect(detail.seller).toEqual({ locked: true, kind: 'wholesaler', county: 'Nairobi', verified: false })
      expect(leaks(detail)).toEqual([])
      expect(leaks((await client.get('/api/products')).body)).toEqual([])
    }
  })

  test('a subscribed buyer sees how to reach the seller', async () => {
    const id = await list(await seller())
    const buyer = await t.signUp()
    await t.subscribe(buyer)
    expect((await buyer.get(`/api/products/${id}`)).body.seller).toEqual({
      locked: false,
      kind: 'wholesaler',
      county: 'Nairobi',
      verified: false,
      name: 'Mama Njeri Wholesalers',
      phone: '254722111222',
      whatsapp: '254733444555',
      area: 'Kamukunji, stall 14',
    })
  })

  test('the lock comes back when the subscription ends', async () => {
    const id = await list(await seller())
    const buyer = await t.signUp()
    await t.subscribe(buyer)
    await t.db.query(`update users set access_until = now() - interval '1 second' where id = $1`, [buyer.id])
    expect((await buyer.get(`/api/products/${id}`)).body.seller.locked).toBe(true)
  })

  test('selling does not unlock other sellers, only your own listing', async () => {
    const njeri = await seller()
    const otieno = await seller({ name: 'Otieno' })
    const id = await list(njeri)
    expect((await njeri.get(`/api/products/${id}`)).body).toMatchObject({ mine: true, seller: { locked: false } })
    expect((await otieno.get(`/api/products/${id}`)).body).toMatchObject({ mine: false, seller: { locked: true } })
  })

  test('answers about a person are never stored by a cache in between', async () => {
    expect((await t.guest.get('/api/products')).headers['cache-control']).toBe('no-store')
  })
})

describe('browsing', () => {
  test('closed listings and blocked sellers are not shown', async () => {
    const njeri = await seller()
    const closed = await list(njeri)
    await t.db.query(`update products set closes_on = $2 where id = $1`, [closed, day(-1)])
    const today = await list(njeri, { closesOn: day(0) })
    const blocked = await seller()
    await list(blocked)
    await t.db.query(`update users set is_blocked = true where id = $1`, [blocked.id])

    const { body } = await t.guest.get('/api/products')
    expect(body.items.map((item: { id: string }) => item.id)).toEqual([today])
    expect((await t.guest.get(`/api/products/${closed}`)).status).toBe(404)
    expect((await njeri.get('/api/my/products')).body.items.find((p: { id: string }) => p.id === closed).status).toBe('closed')
  })

  test('filters narrow the list', async () => {
    const nairobi = await seller()
    const kisumu = await seller({ kind: 'individual', county: 'Kisumu' })
    await list(nairobi, { title: 'Maize flour', price: 140 })
    await list(kisumu, { title: 'Leather sofa', category: 'furniture', originalPrice: 40000, price: 18000, quantity: 1, minOrder: 1, unit: 'piece' })
    const titles = async (query: string) => (await t.guest.get(`/api/products?${query}`)).body.items.map((p: { title: string }) => p.title)

    expect(await titles('q=SOFA')).toEqual(['Leather sofa'])
    expect(await titles('q=sofa%20leather')).toEqual(['Leather sofa'])
    expect(await titles('q=furniture')).toEqual(['Leather sofa'])
    expect(await titles('q=100%25')).toEqual([])
    expect(await titles('category=food')).toEqual(['Maize flour'])
    expect(await titles('county=Kisumu')).toEqual(['Leather sofa'])
    expect(await titles('kind=wholesaler')).toEqual(['Maize flour'])
    expect(await titles('maxPrice=200')).toEqual(['Maize flour'])
    expect(await titles('category=nonsense&page=abc')).toHaveLength(2)
  })

  test('sorting puts the best match for the choice first', async () => {
    const njeri = await seller()
    await list(njeri, { title: 'Old deal', originalPrice: 1000, price: 200, closesOn: day(9) })
    await list(njeri, { title: 'Cheap one', originalPrice: 100, price: 90, closesOn: day(5) })
    await list(njeri, { title: 'Ends soon', originalPrice: 1000, price: 800, closesOn: day(1) })
    const first = async (sort: string) => (await t.guest.get(`/api/products?sort=${sort}`)).body.items[0].title
    expect(await first('newest')).toBe('Ends soon')
    expect(await first('discount')).toBe('Old deal')
    expect(await first('price')).toBe('Cheap one')
    expect(await first('closing')).toBe('Ends soon')
  })

  test('long lists come in pages without repeats', async () => {
    const njeri = await seller()
    for (let i = 0; i < 27; i++) await list(njeri, { title: `Item ${i}` })
    const one = (await t.guest.get('/api/products')).body
    const two = (await t.guest.get('/api/products?page=2')).body
    expect(one).toMatchObject({ total: 27, page: 1, pages: 2 })
    expect(new Set([...one.items, ...two.items].map((p: { id: string }) => p.id)).size).toBe(27)
  })
})

describe('photos', () => {
  test('a big sideways phone photo comes out upright, small and without its location', async () => {
    const njeri = await seller()
    const original = await jpeg(4000, 3000)
      .withExif({ IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '1/1 17/1 0/1' } })
      .withMetadata({ orientation: 6 })
      .toBuffer()
    const up = await upload(njeri, original)
    expect(up.status).toBe(200)
    const id = await list(njeri, { photos: [up.body.id] })
    expect((await t.guest.get(`/api/products/${id}`)).body.photos).toEqual([up.body.id])
    expect((await t.guest.get('/api/products')).body.items[0].photo).toBe(up.body.id)

    const full = await t.guest.get(`/photos/${up.body.id}`)
    expect(full.headers['content-type']).toBe('image/jpeg')
    const meta = await sharp(full.raw).metadata()
    expect([meta.width, meta.height]).toEqual([960, 1280])
    expect(meta.exif).toBeUndefined()
    const thumb = await t.guest.get(`/photos/${up.body.id}/thumb`)
    expect(thumb.raw.length).toBeLessThan(40_000)
  })

  test('something that is not a photo gets a clear answer', async () => {
    const njeri = await seller()
    const res = await upload(njeri, Buffer.from('<svg onload="alert(1)"/>'), 'image/svg+xml')
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/JPG or PNG/)
  })

  test('a photo that belongs to someone else, or to another product, cannot be used', async () => {
    const njeri = await seller()
    const other = await seller()
    const photo = (await upload(njeri, await jpeg(50, 50).toBuffer())).body.id
    expect((await other.post('/api/products', product({ photos: [photo] }))).body.field).toBe('photos')
    await list(njeri, { photos: [photo] })
    expect((await njeri.post('/api/products', product({ photos: [photo] }))).body.field).toBe('photos')
  })

  test('editing can reorder photos and drops the ones taken out', async () => {
    const njeri = await seller()
    const [a, b, c] = await Promise.all([1, 2, 3].map(async () => (await upload(njeri, await jpeg(50, 50).toBuffer())).body.id))
    const id = await list(njeri, { photos: [a, b] })
    await njeri.put(`/api/products/${id}`, product({ photos: [c, a] }))
    expect((await njeri.get(`/api/products/${id}`)).body.photos).toEqual([c, a])
    expect((await t.guest.get(`/photos/${b}`)).status).toBe(404)
  })
})

describe('reports', () => {
  test('a signed-in person can report a listing once', async () => {
    const id = await list(await seller())
    const buyer = await t.signUp()
    expect((await t.guest.post(`/api/products/${id}/report`, { reason: 'fake' })).status).toBe(401)
    expect((await buyer.post(`/api/products/${id}/report`, { reason: 'nope' })).status).toBe(400)
    expect((await buyer.post(`/api/products/${id}/report`, { reason: 'fake', details: 'Asked for a deposit' })).status).toBe(200)
    expect((await buyer.post(`/api/products/${id}/report`, { reason: 'sold' })).status).toBe(200)
    expect(await t.db.query('select reason from reports where product_id = $1', [id])).toEqual([{ reason: 'sold' }])
  })
})
