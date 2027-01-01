import { z } from 'zod'
import { CATEGORIES, type Category, percentOff, PRICE_PER_DAY, REPORT_REASONS, type ReportReason } from '../shared/catalog.ts'
import { Login, ProductInput, Push, Register, SellerProfile } from '../server/forms.ts'
import { HttpError, parse } from '../server/http.ts'
import { normalizePhone } from '../server/phone.ts'
import type { Card, Config, Payment, Product, SellerProfile as Profile, User } from '../web/types.ts'
import { asForm, SHOPS, STOCK } from './stock.ts'

/** Stands in for the real server inside the demo page. Everything lives in memory: nothing is sent anywhere, and a reload starts again. */

export type Role = 'visitor' | 'buyer' | 'seller' | 'admin'
type Person = { id: string; name: string; phone: string; isAdmin: boolean; isBlocked: boolean; accessUntil: number; seller: Profile | null }
type Item = Omit<z.infer<typeof ProductInput>, 'photos'> & { id: string; owner: Person; photos: string[]; status: 'active' | 'sold' | 'removed'; createdAt: number }
type Paid = Payment & { owner: Person; phone: string; settledAt: number }
type Report = { id: string; item: Item; by: Person; reason: ReportReason; details: string; createdAt: number; open: boolean }

const HOUR = 3_600_000
const DAY = 24 * HOUR
const PAGE_SIZE = 24
/** How long the pretend M-Pesa message takes to be answered. */
const PAY_DELAY = 4000

export type Demo = ReturnType<typeof createDemo>

export function createDemo(now: () => number = Date.now) {
  let count = 0
  const nextId = (kind: string) => `${kind}-${++count}`
  const iso = (time: number) => new Date(time).toISOString()
  const today = () => iso(now() + 3 * HOUR).slice(0, 10)

  const people: Person[] = []
  // 0700 000 0xx: plainly placeholders. The demo page also never lets a call or a WhatsApp message go out.
  const person = (name: string, more: Partial<Person> = {}) => {
    const made: Person = { id: nextId('person'), name, phone: `2547000000${String(people.length + 10)}`, isAdmin: false, isBlocked: false, accessUntil: 0, seller: null, ...more }
    people.push(made)
    return made
  }
  const owners = Object.fromEntries(
    Object.entries(SHOPS).map(([key, { owner, ...shop }]) => {
      const made = person(owner)
      made.seller = { ...shop, phone: made.phone, whatsapp: made.phone }
      return [key, made]
    }),
  ) as Record<keyof typeof SHOPS, Person>
  const amina = person('Amina Yusuf', { accessUntil: now() + 20 * HOUR })
  const halima = person('Halima Noor')
  const brian = person('Brian Otieno')
  const admin = person('Clear admin', { isAdmin: true })

  const items: Item[] = STOCK.map((sample) => ({
    ...asForm(sample),
    id: sample.id,
    owner: owners[sample.shop],
    photos: Array.from({ length: sample.photos }, (_, i) => `${sample.id}-${i + 1}`),
    status: 'active',
    createdAt: now() - sample.hoursAgo * HOUR,
  }))

  const payment = (owner: Person, days: number, hoursAgo: number, more: Partial<Paid> = {}): Paid => ({
    id: nextId('payment'), owner, phone: owner.phone, method: 'stk', days, amount: days * PRICE_PER_DAY, status: 'paid', code: null, reason: null,
    createdAt: iso(now() - hoursAgo * HOUR), settledAt: now() - hoursAgo * HOUR, ...more,
  })
  const payments: Paid[] = [
    payment(amina, 1, 4, { code: 'TLV7K2M9QX' }),
    payment(amina, 3, 200, { code: 'TLN3R8W1ZB' }),
    payment(owners.juma, 7, 90, { code: 'TLR5D4H6YC' }),
    payment(halima, 3, 0.3, { method: 'manual', status: 'pending', code: 'TLV9P3F8GA' }),
    payment(brian, 1, 1.2, { method: 'manual', status: 'pending', code: 'TLV2N6J4SE' }),
  ]
  const reports: Report[] = [
    { id: nextId('report'), item: items.find((p) => p.id === 'phone')!, by: brian, reason: 'wrong', details: 'I was told only one is left, not three.', createdAt: now() - 6 * HOUR, open: true },
  ]
  let me: Person | null = null

  const hasAccess = (p: Person) => p.accessUntil > now()
  const toUser = (p: Person): User => ({
    id: p.id, name: p.name, phone: p.phone, isAdmin: p.isAdmin, accessUntil: p.accessUntil ? iso(p.accessUntil) : null, hasAccess: hasAccess(p), seller: p.seller,
  })
  const isPublic = (p: Item) => p.status === 'active' && p.closesOn >= today() && !p.owner.isBlocked
  const toCard = (p: Item): Card => ({
    id: p.id, title: p.title, category: p.category, condition: p.condition, originalPrice: p.originalPrice, price: p.price, percentOff: percentOff(p.originalPrice, p.price),
    unit: p.unit, quantity: p.quantity, minOrder: p.minOrder, closesOn: p.closesOn, listedAt: iso(p.createdAt),
    status: p.status === 'active' && p.closesOn < today() ? 'closed' : p.status, photo: p.photos[0] ?? null,
    kind: p.owner.seller!.kind, county: p.owner.seller!.county, verified: p.owner.seller!.verified,
  })
  const toPayment = ({ id, method, days, amount, status, code, reason, createdAt }: Paid): Payment => ({ id, method, days, amount, status, code, reason, createdAt })
  const newest = (a: Item, b: Item) => b.createdAt - a.createdAt

  function credit(paid: Paid) {
    if (paid.status !== 'pending') return
    Object.assign(paid, { status: 'paid', settledAt: now(), code: paid.code ?? `TM${String(now()).slice(-8)}` })
    paid.owner.accessUntil = Math.max(now(), paid.owner.accessUntil) + paid.days * DAY
  }

  const user = () => {
    if (!me) throw new HttpError(401, 'Sign in first')
    return me
  }
  const seller = () => {
    if (!user().seller) throw new HttpError(403, 'Set up your seller profile first')
    return user()
  }
  const own = (id: string) => {
    const item = items.find((p) => p.id === id && p.owner === user())
    if (!item) throw new HttpError(404, 'That listing is not one of yours')
    return item
  }
  const found = <T>(thing: T | undefined, message: string): T => {
    if (!thing) throw new HttpError(404, message)
    return thing
  }
  const readForm = (body: unknown) => {
    const photos = (body as { photos?: string[] })?.photos ?? []
    return { ...parse(ProductInput, { ...(body as object), photos: [] }), photos }
  }
  const signIn = (p: Person) => {
    me = p
    return { user: toUser(p) }
  }

  function list(query: URLSearchParams) {
    const is = (name: string, value: string) => !query.get(name) || query.get(name) === value
    const words = (query.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean)
    const most = Number(query.get('maxPrice')) || Infinity
    const order: Record<string, (a: Item, b: Item) => number> = {
      discount: (a, b) => b.price / b.originalPrice < a.price / a.originalPrice ? 1 : -1,
      price: (a, b) => a.price - b.price,
      closing: (a, b) => a.closesOn.localeCompare(b.closesOn),
    }
    const matches = items
      .filter((p) => isPublic(p) && is('category', p.category) && is('county', p.owner.seller!.county) && is('kind', p.owner.seller!.kind) && p.price <= most)
      .filter((p) => words.every((word) => `${p.title} ${p.description} ${CATEGORIES[p.category as Category]}`.toLowerCase().includes(word)))
      .sort(newest)
      .sort(order[query.get('sort') ?? ''] ?? newest)
    const limit = Math.min(Number(query.get('limit')) || PAGE_SIZE, PAGE_SIZE)
    const page = Number(query.get('page')) || 1
    return { items: matches.slice((page - 1) * limit, page * limit).map(toCard), total: matches.length, page, pages: Math.max(1, Math.ceil(matches.length / limit)) }
  }

  function detail(id: string): Product {
    const p = items.find((item) => item.id === id)
    const mine = !!p && p.owner === me
    if (!p || (!isPublic(p) && !mine && !me?.isAdmin)) throw new HttpError(404, 'This listing is no longer available')
    const { kind, county, verified, name, phone, whatsapp, area } = p.owner.seller!
    const open = mine || me?.isAdmin || (me && hasAccess(me))
    return {
      ...toCard(p), description: p.description, photos: p.photos, mine,
      seller: open ? { locked: false, kind, county, verified, name, phone, whatsapp, area } : { locked: true, kind, county, verified },
    }
  }

  const ok = { ok: true }
  type Handler = (id: string, body: unknown, query: URLSearchParams) => unknown

  const forAdmin: Record<string, Handler> = {
    'GET /summary': () => {
      const paid = payments.filter((p) => p.status === 'paid')
      const sum = (rows: Paid[]) => rows.reduce((total, p) => total + p.amount, 0)
      return {
        people: people.length, sellers: people.filter((p) => p.seller).length, listings: items.filter(isPublic).length, subscribers: people.filter(hasAccess).length,
        pendingPayments: payments.filter((p) => p.status === 'pending' && p.method === 'manual').length, openReports: reports.filter((r) => r.open).length,
        earned: sum(paid), earnedToday: sum(paid.filter((p) => iso(p.settledAt + 3 * HOUR).slice(0, 10) === today())),
      }
    },
    'GET /payments': (_id, _body, query) => ({
      items: payments.filter((p) => p.status === (query.get('status') ?? 'pending')).map((p) => ({ ...toPayment(p), phone: p.phone, name: p.owner.name })),
    }),
    'POST /payments/:id/approve': (id) => (credit(found(payments.find((p) => p.id === id), 'Payment not found')), ok),
    'POST /payments/:id/reject': (id) => {
      const paid = payments.find((p) => p.id === id && p.status === 'pending')
      if (!paid) throw new HttpError(409, 'This payment is already settled')
      Object.assign(paid, { status: 'failed', reason: `We could not find a payment with code ${paid.code}.`, code: null, settledAt: now() })
      return ok
    },
    'GET /reports': () => ({
      items: reports.filter((r) => r.open).map(({ id, item, by, reason, details, createdAt }) => ({
        id, reason, details, createdAt: iso(createdAt), productId: item.id, title: item.title, status: item.status,
        sellerName: item.owner.seller!.name, sellerId: item.owner.id, reporter: by.name,
      })),
    }),
    'POST /reports/:id/resolve': (id) => {
      for (const r of reports) if (r.id === id) r.open = false
      return ok
    },
    'GET /users': (_id, _body, query) => {
      const words = (query.get('q') ?? '').toLowerCase()
      const phone = normalizePhone(words)
      return {
        items: people.filter((p) => `${p.name} ${p.seller?.name ?? ''}`.toLowerCase().includes(words) || p.phone === phone).reverse().map((p) => ({
          id: p.id, name: p.name, phone: p.phone, isAdmin: p.isAdmin, isBlocked: p.isBlocked, createdAt: iso(now()), accessUntil: hasAccess(p) ? iso(p.accessUntil) : null,
          kind: p.seller?.kind ?? null, sellerName: p.seller?.name ?? null, sellerPhone: p.seller?.phone ?? null, county: p.seller?.county ?? null, area: p.seller?.area ?? null,
          verified: p.seller?.verified ?? false, listings: items.filter((item) => item.owner === p).length,
        })),
      }
    },
    'POST /users/:id/block': (id, body) => (Object.assign(found(people.find((p) => p.id === id), 'Account not found'), { isBlocked: (body as { blocked: boolean }).blocked }), ok),
    'POST /users/:id/verify': (id, body) => {
      const shop = found(people.find((p) => p.id === id)?.seller ?? undefined, 'This person has no seller profile')
      shop.verified = (body as { verified: boolean }).verified
      return ok
    },
    'POST /users/:id/reset-code': () => ({ code: 'DEMO2345' }),
    'POST /products/:id/remove': (id) => {
      const item = found(items.find((p) => p.id === id), 'Listing not found')
      item.status = 'removed'
      for (const r of reports) if (r.item === item) r.open = false
      return ok
    },
    'POST /products/:id/restore': (id) => {
      const item = items.find((p) => p.id === id && p.status === 'removed')
      if (!item) throw new HttpError(409, 'This listing has not been taken down')
      item.status = 'active'
      return ok
    },
  }

  const routes: Record<string, Handler> = {
    'GET /config': (): Config => ({ pricePerDay: PRICE_PER_DAY, payments: { mode: 'stk' }, supportPhone: '254700000000', androidUrl: null }),
    'GET /me': () => ({ user: me && toUser(me) }),
    'POST /register': (_id, body) => {
      const { name, phone } = parse(Register, body)
      if (people.some((p) => p.phone === phone)) throw new HttpError(409, 'This phone number already has an account. Sign in instead.', 'phone')
      return signIn(person(name, { phone }))
    },
    'POST /login': (_id, body) => {
      const { phone } = parse(Login, body)
      const p = people.find((one) => one.phone === phone)
      if (!p) throw new HttpError(401, 'That phone number and password do not match')
      return signIn(p)
    },
    'POST /password-reset': () => {
      throw new HttpError(400, 'Reset codes come from a real admin, so this step is not part of the demo.', 'code')
    },
    'POST /logout': () => ((me = null), ok),
    'POST /me/password': () => (user(), ok),
    'PUT /me/seller': (_id, body) => {
      const p = user()
      const { whatsapp, ...shop } = parse(SellerProfile, body)
      const same = p.seller?.name === shop.name && p.seller.phone === shop.phone && p.seller.kind === shop.kind
      p.seller = { ...shop, whatsapp: whatsapp ?? null, verified: same && p.seller!.verified }
      return { user: toUser(p) }
    },
    'DELETE /me': () => {
      const p = user()
      if (p.isAdmin) throw new HttpError(400, 'An admin account cannot be deleted from the app')
      people.splice(people.indexOf(p), 1)
      for (let i = items.length - 1; i >= 0; i--) if (items[i]!.owner === p) items.splice(i, 1)
      me = null
      return ok
    },
    'GET /products': (_id, _body, query) => list(query),
    'GET /products/:id': (id) => detail(id),
    'GET /my/products': () => ({ items: items.filter((p) => p.owner === user()).sort(newest).map(toCard) }),
    'POST /products': (_id, body) => {
      const owner = seller()
      const id = nextId('listing')
      items.push({ ...readForm(body), id, owner, status: 'active', createdAt: now() })
      return { id }
    },
    'PUT /products/:id': (id, body) => {
      user()
      const form = readForm(body)
      Object.assign(own(id), form)
      return { id }
    },
    'POST /products/:id/status': (id, body) => {
      const item = own(id)
      if (item.status === 'removed') throw new HttpError(403, 'An admin removed this listing. Contact support.')
      item.status = (body as { status: 'active' | 'sold' }).status
      return ok
    },
    'DELETE /products/:id': (id) => (items.splice(items.indexOf(own(id)), 1), ok),
    'POST /products/:id/report': (id, body) => {
      const by = user()
      const { reason, details } = parse(z.object({ reason: z.enum(Object.keys(REPORT_REASONS) as ReportReason[], 'Choose what is wrong'), details: z.string().trim().max(500, 'Use 500 characters or fewer').default('') }), body)
      reports.push({ id: nextId('report'), item: found(items.find((p) => p.id === id), 'This listing is no longer available'), by, reason, details, createdAt: now(), open: true })
      return ok
    },
    'POST /payments': (_id, body) => {
      const owner = user()
      const { days, phone } = parse(Push, body)
      const paid = payment(owner, days, 0, { status: 'pending', phone })
      payments.unshift(paid)
      return toPayment(paid)
    },
    'GET /payments/:id': (id) => {
      const paid = found(payments.find((p) => p.id === id && p.owner === user()), 'Payment not found')
      if (paid.method === 'stk' && now() - Date.parse(paid.createdAt) > PAY_DELAY) credit(paid)
      return toPayment(paid)
    },
    'GET /my/payments': () => ({ items: payments.filter((p) => p.owner === user()).map(toPayment) }),
  }

  return {
    /** Answers one request the way the real server would. */
    async handle(method: string, url: string, body?: unknown): Promise<{ status: number; body: any }> {
      const { pathname, searchParams } = new URL(url, 'https://demo.invalid')
      const isAdmin = pathname.startsWith('/api/admin/')
      const path = pathname.replace(isAdmin ? '/api/admin' : '/api', '')
      try {
        if (isAdmin && !user().isAdmin) throw new HttpError(403, 'Only an admin can do that')
        const table = isAdmin ? forAdmin : routes
        const exact = table[`${method} ${path}`]
        if (exact) return { status: 200, body: exact('', body, searchParams) }
        const [, group, id, action] = path.split('/')
        const handler = table[`${method} /${group}/:id${action ? `/${action}` : ''}`]
        if (!handler || !id) throw new HttpError(404, 'Not found')
        return { status: 200, body: handler(decodeURIComponent(id), body, searchParams) }
      } catch (error) {
        if (!(error instanceof HttpError)) throw error
        return { status: error.status, body: { error: error.message, ...(error.field ? { field: error.field } : {}) } }
      }
    },
    become(role: Role) {
      me = { visitor: null, buyer: amina, seller: owners.njeri, admin }[role]
      if (me === amina && !hasAccess(amina)) amina.accessUntil = now() + 20 * HOUR
    },
  }
}
