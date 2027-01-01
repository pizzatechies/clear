import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import {
  CATEGORIES, type Category, CONDITIONS, type Condition, COUNTIES, MAX_PHOTOS, percentOff, REPORT_REASONS,
  type ReportReason, SELLER_KINDS, type SellerKind, type Sort, SORTS,
} from '../shared/catalog.ts'
import { requireUser, type User } from './auth.ts'
import type { Db } from './db.ts'
import { HttpError, parse, parseId } from './http.ts'
import { hasContactDetails } from './rules.ts'

const PAGE_SIZE = 24
const keys = <T extends string>(labels: Record<T, string>) => Object.keys(labels) as T[]

const TODAY = `(now() at time zone 'Africa/Nairobi')::date`
/** The one definition of what the public may see. */
export const PUBLIC = `p.status = 'active' and p.closes_on >= ${TODAY} and not u.is_blocked`

const nairobiDay = (offset: number) => new Date(Date.now() + 3 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10)

const NO_CONTACTS = 'Leave out phone numbers, links and handles. Subscribed buyers get your number from your seller profile.'
const shillings = (message: string) =>
  z.number(message).int('Use whole shillings').min(1, message).max(50_000_000, 'That price is too high')
const count = (message: string) => z.number(message).int('Use a whole number').min(1, message).max(10_000_000, 'That number is too high')

const ProductInput = z
  .object({
    title: z.string('Name the product').trim().min(3, 'Name the product').max(90, 'Use 90 characters or fewer').refine((v) => !hasContactDetails(v), NO_CONTACTS),
    description: z.string('Describe the stock').trim().min(1, 'Describe the stock').max(2000, 'Use 2,000 characters or fewer').refine((v) => !hasContactDetails(v), NO_CONTACTS),
    category: z.enum(keys(CATEGORIES), 'Choose a category'),
    condition: z.enum(keys(CONDITIONS), 'Choose the condition'),
    originalPrice: shillings('Enter the normal price'),
    price: shillings('Enter the clearance price'),
    unit: z.string('Say what one unit is').trim().min(1, 'Say what one unit is').max(20, 'Use 20 characters or fewer').refine((v) => !hasContactDetails(v), NO_CONTACTS),
    quantity: count('Enter how many you have'),
    minOrder: count('Enter the fewest a buyer can take'),
    closesOn: z.iso.date('Choose a closing date').refine((v) => v >= nairobiDay(0), 'Choose today or a later date').refine((v) => v <= nairobiDay(365), 'Choose a date within a year'),
    photos: z.array(z.uuid('A photo did not upload properly. Add it again.')).max(MAX_PHOTOS, `Use up to ${MAX_PHOTOS} photos`),
  })
  .refine((p) => p.price < p.originalPrice, { path: ['price'], error: 'The clearance price must be lower than the normal price' })
  .refine((p) => p.minOrder <= p.quantity, { path: ['minOrder'], error: 'This is more than you have in stock' })

const ListQuery = z.object({
  q: z.string().trim().max(100).catch(''),
  category: z.enum(keys(CATEGORIES)).optional().catch(undefined),
  county: z.enum(COUNTIES).optional().catch(undefined),
  kind: z.enum(keys(SELLER_KINDS)).optional().catch(undefined),
  maxPrice: z.coerce.number().int().positive().max(2_000_000_000).optional().catch(undefined),
  sort: z.enum(keys(SORTS)).catch('newest'),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
})

const ORDER: Record<Sort, string> = {
  newest: 'p.created_at desc',
  discount: '(p.original_price - p.price)::float / p.original_price desc, p.created_at desc',
  price: 'p.price, p.created_at desc',
  closing: 'p.closes_on, p.created_at desc',
}

export type CardRow = {
  id: string
  title: string
  category: Category
  condition: Condition
  original_price: number
  price: number
  unit: string
  quantity: number
  min_order: number
  closes_on: string
  status: 'active' | 'closed' | 'sold' | 'removed'
  created_at: Date
  photo: string | null
  kind: SellerKind
  county: string
  verified: boolean
}

export const CARD = `p.id, p.title, p.category, p.condition, p.original_price, p.price, p.unit, p.quantity, p.min_order, p.closes_on,
  case when p.status = 'active' and p.closes_on < ${TODAY} then 'closed' else p.status end as status, p.created_at,
  (select id from photos where product_id = p.id order by position limit 1) as photo, s.kind, s.county, s.verified`
export const FROM = `from products p join sellers s on s.user_id = p.seller_id join users u on u.id = p.seller_id`

export const toCard = (row: CardRow) => ({
  id: row.id,
  title: row.title,
  category: row.category,
  condition: row.condition,
  originalPrice: row.original_price,
  price: row.price,
  percentOff: percentOff(row.original_price, row.price),
  unit: row.unit,
  quantity: row.quantity,
  minOrder: row.min_order,
  closesOn: row.closes_on,
  status: row.status,
  photo: row.photo,
  kind: row.kind,
  county: row.county,
  verified: row.verified,
})

type DetailRow = CardRow & {
  description: string
  seller_id: string
  photos: string[] | null
  seller_name: string
  seller_phone: string
  whatsapp: string | null
  area: string
  is_public: boolean
}

export function productRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.get('/api/products', async (request) => {
    const query = ListQuery.parse(request.query)
    const params: unknown[] = []
    const where = [PUBLIC]
    const add = (condition: (n: string) => string, value: unknown) => {
      params.push(value)
      where.push(condition(`$${params.length}`))
    }
    for (const word of query.q.split(/\s+/).filter(Boolean).slice(0, 8)) {
      const like = `%${word.replace(/[\\%_]/g, '\\$&')}%`
      const categories = keys(CATEGORIES).filter((key) => CATEGORIES[key].toLowerCase().includes(word.toLowerCase()))
      params.push(like, categories)
      const n = params.length
      where.push(`(p.title ilike $${n - 1} or p.description ilike $${n - 1} or p.category = any($${n}))`)
    }
    if (query.category) add((n) => `p.category = ${n}`, query.category)
    if (query.county) add((n) => `s.county = ${n}`, query.county)
    if (query.kind) add((n) => `s.kind = ${n}`, query.kind)
    if (query.maxPrice) add((n) => `p.price <= ${n}`, query.maxPrice)

    const condition = where.join(' and ')
    const [[counted], rows] = await Promise.all([
      db.query<{ total: number }>(`select count(*)::int as total ${FROM} where ${condition}`, params),
      db.query<CardRow>(
        `select ${CARD} ${FROM} where ${condition} order by ${ORDER[query.sort]}, p.id limit ${PAGE_SIZE} offset ${(query.page - 1) * PAGE_SIZE}`,
        params,
      ),
    ])
    const total = counted!.total
    return { items: rows.map(toCard), total, page: query.page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) }
  })

  app.get('/api/products/:id', async (request) => {
    const viewer = request.user
    const [row] = await db.query<DetailRow>(
      `select ${CARD}, p.description, p.seller_id, s.name as seller_name, s.phone as seller_phone, s.whatsapp, s.area, (${PUBLIC}) as is_public,
         (select array_agg(id order by position) from photos where product_id = p.id) as photos
       ${FROM} where p.id = $1`,
      [parseId(request.params)],
    )
    const mine = !!row && row.seller_id === viewer?.id
    if (!row || (!row.is_public && !mine && !viewer?.isAdmin)) throw new HttpError(404, 'This listing is no longer available')
    return { ...toCard(row), description: row.description, photos: row.photos ?? [], mine, seller: sellerFor(viewer, row, mine) }
  })

  /** The subscription's whole value sits behind this check. */
  function sellerFor(viewer: User | null, row: DetailRow, mine: boolean) {
    const open = { kind: row.kind, county: row.county, verified: row.verified }
    if (!mine && !viewer?.hasAccess && !viewer?.isAdmin) return { locked: true, ...open }
    return { locked: false, ...open, name: row.seller_name, phone: row.seller_phone, whatsapp: row.whatsapp, area: row.area }
  }

  app.get('/api/my/products', async (request) => {
    const user = requireUser(request)
    const rows = await db.query<CardRow>(`select ${CARD} ${FROM} where p.seller_id = $1 order by p.created_at desc limit 500`, [user.id])
    return { items: rows.map(toCard) }
  })

  function requireSeller(user: User) {
    if (!user.seller) throw new HttpError(403, 'Set up your seller profile first')
  }

  async function attachPhotos(tx: Db, userId: string, productId: string, photos: string[]) {
    await tx.query('delete from photos where product_id = $1 and not (id = any($2::uuid[]))', [productId, photos])
    const attached = await tx.query(
      `update photos set product_id = $2, position = array_position($3::uuid[], id)
       where id = any($3::uuid[]) and owner_id = $1 and (product_id is null or product_id = $2) returning id`,
      [userId, productId, photos],
    )
    if (attached.length !== new Set(photos).size) throw new HttpError(400, 'A photo did not upload properly. Add it again.', 'photos')
  }

  const values = (p: z.infer<typeof ProductInput>) => [
    p.title, p.description, p.category, p.condition, p.originalPrice, p.price, p.unit, p.quantity, p.minOrder, p.closesOn,
  ]

  app.post('/api/products', async (request) => {
    const user = requireUser(request)
    requireSeller(user)
    const body = parse(ProductInput, request.body)
    return db.tx(async (tx) => {
      const [row] = await tx.query<{ id: string }>(
        `insert into products (seller_id, title, description, category, condition, original_price, price, unit, quantity, min_order, closes_on)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
        [user.id, ...values(body)],
      )
      await attachPhotos(tx, user.id, row!.id, body.photos)
      return { id: row!.id }
    })
  })

  const notYours = new HttpError(404, 'That listing is not one of yours')

  app.put('/api/products/:id', async (request) => {
    const user = requireUser(request)
    const id = parseId(request.params)
    const body = parse(ProductInput, request.body)
    await db.tx(async (tx) => {
      const rows = await tx.query(
        `update products set title = $3, description = $4, category = $5, condition = $6, original_price = $7, price = $8, unit = $9,
           quantity = $10, min_order = $11, closes_on = $12 where id = $1 and seller_id = $2 returning id`,
        [id, user.id, ...values(body)],
      )
      if (!rows.length) throw notYours
      await attachPhotos(tx, user.id, id, body.photos)
    })
    return { id }
  })

  app.post('/api/products/:id/status', async (request) => {
    const user = requireUser(request)
    const id = parseId(request.params)
    const { status } = parse(z.object({ status: z.enum(['active', 'sold'], 'Choose active or sold') }), request.body)
    const [row] = await db.query<{ status: string }>('select status from products where id = $1 and seller_id = $2', [id, user.id])
    if (!row) throw notYours
    if (row.status === 'removed') throw new HttpError(403, 'An admin removed this listing. Contact support.')
    await db.query(`update products set status = $3 where id = $1 and seller_id = $2 and status <> 'removed'`, [id, user.id, status])
    return { ok: true }
  })

  app.delete('/api/products/:id', async (request) => {
    const user = requireUser(request)
    const rows = await db.query('delete from products where id = $1 and seller_id = $2 returning id', [parseId(request.params), user.id])
    if (!rows.length) throw notYours
    return { ok: true }
  })

  const Report = z.object({
    reason: z.enum(keys<ReportReason>(REPORT_REASONS), 'Choose what is wrong'),
    details: z.string().trim().max(500, 'Use 500 characters or fewer').default(''),
  })

  app.post('/api/products/:id/report', async (request) => {
    const user = requireUser(request)
    const id = parseId(request.params)
    const body = parse(Report, request.body)
    const rows = await db.query(
      `insert into reports (product_id, user_id, reason, details) select id, $2, $3, $4 from products where id = $1
       on conflict (product_id, user_id) do update set reason = excluded.reason, details = excluded.details, created_at = now(), resolved_at = null
       returning id`,
      [id, user.id, body.reason, body.details],
    )
    if (!rows.length) throw new HttpError(404, 'This listing is no longer available')
    return { ok: true }
  })
}
