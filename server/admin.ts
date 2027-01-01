import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { createResetCode, requireAdmin } from './auth.ts'
import type { Db } from './db.ts'
import { HttpError, parse, parseId } from './http.ts'
import { creditPayment } from './payments.ts'
import { normalizePhone } from './phone.ts'
import { FROM, PUBLIC } from './products.ts'

export function adminRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.register(async (admin) => {
    admin.addHook('preHandler', async (request) => void requireAdmin(request))

    admin.get('/api/admin/summary', async () => {
      const [row] = await db.query(
        `select (select count(*)::int from users) as people,
                (select count(*)::int from sellers) as sellers,
                (select count(*)::int ${FROM} where ${PUBLIC}) as listings,
                (select count(*)::int from users where access_until > now()) as subscribers,
                (select count(*)::int from payments where status = 'pending' and method = 'manual') as "pendingPayments",
                (select count(*)::int from reports where resolved_at is null) as "openReports",
                (select coalesce(sum(amount), 0)::int from payments where status = 'paid') as earned,
                (select coalesce(sum(amount), 0)::int from payments where status = 'paid'
                   and (settled_at at time zone 'Africa/Nairobi')::date = (now() at time zone 'Africa/Nairobi')::date) as "earnedToday"`,
      )
      return row
    })

    admin.get('/api/admin/payments', async (request) => {
      const { status } = z.object({ status: z.enum(['pending', 'paid', 'failed']).catch('pending') }).parse(request.query)
      // The codes waiting longest come first; settled ones are a history, newest first.
      const items = await db.query(
        `select p.id, p.method, p.days, p.amount, p.status, p.phone, p.mpesa_code as code, p.reason, p.created_at as "createdAt", u.name
         from payments p left join users u on u.id = p.user_id where p.status = $1
         order by ${status === 'pending' ? `p.method = 'stk', p.created_at` : 'p.settled_at desc'} limit 200`,
        [status],
      )
      return { items }
    })

    admin.post('/api/admin/payments/:id/approve', async (request) => {
      const id = parseId(request.params)
      const [row] = await db.query('select 1 from payments where id = $1', [id])
      if (!row) throw new HttpError(404, 'Payment not found')
      await creditPayment(db, id, null)
      return { ok: true }
    })

    admin.post('/api/admin/payments/:id/reject', async (request) => {
      // The code is let go so that a buyer who was rejected too early can send it again.
      const rows = await db.query(
        `update payments set status = 'failed', settled_at = now(), mpesa_code = null,
           reason = 'We could not find a payment with code ' || coalesce(mpesa_code, '(none)') || '.'
         where id = $1 and status = 'pending' and method = 'manual' returning id`,
        [parseId(request.params)],
      )
      if (!rows.length) throw new HttpError(409, 'This payment is already settled')
      return { ok: true }
    })

    admin.get('/api/admin/users', async (request) => {
      const { q } = z.object({ q: z.string().trim().max(60).catch('') }).parse(request.query)
      const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`
      const items = await db.query(
        `select u.id, u.name, u.phone, u.is_admin as "isAdmin", u.is_blocked as "isBlocked", u.created_at as "createdAt",
                case when u.access_until > now() then u.access_until end as "accessUntil",
                s.kind, s.name as "sellerName", s.phone as "sellerPhone", s.county, s.area, coalesce(s.verified, false) as verified,
                (select count(*)::int from products where seller_id = u.id) as listings
         from users u left join sellers s on s.user_id = u.id
         where u.name ilike $1 or s.name ilike $1 or u.phone = $2 or s.phone = $2
         order by u.created_at desc limit 100`,
        [like, normalizePhone(q)],
      )
      return { items }
    })

    admin.post('/api/admin/users/:id/block', async (request) => {
      const id = parseId(request.params)
      const { blocked } = parse(z.object({ blocked: z.boolean('Say whether to block or unblock') }), request.body)
      const [user] = await db.query<{ is_admin: boolean }>('select is_admin from users where id = $1', [id])
      if (!user) throw new HttpError(404, 'Account not found')
      if (user.is_admin) throw new HttpError(400, 'An admin cannot be blocked')
      await db.query('update users set is_blocked = $2 where id = $1', [id, blocked])
      if (blocked) await db.query('delete from sessions where user_id = $1', [id])
      return { ok: true }
    })

    admin.post('/api/admin/users/:id/verify', async (request) => {
      const { verified } = parse(z.object({ verified: z.boolean('Say whether the seller is verified') }), request.body)
      const rows = await db.query('update sellers set verified = $2 where user_id = $1 returning user_id', [parseId(request.params), verified])
      if (!rows.length) throw new HttpError(404, 'This person has no seller profile')
      return { ok: true }
    })

    admin.post('/api/admin/users/:id/reset-code', async (request) => {
      const id = parseId(request.params)
      const [user] = await db.query<{ is_admin: boolean }>('select is_admin from users where id = $1', [id])
      if (!user) throw new HttpError(404, 'Account not found')
      if (user.is_admin) throw new HttpError(400, 'Change an admin password from the account page')
      return { code: await createResetCode(db, id) }
    })

    admin.get('/api/admin/reports', async () => {
      const items = await db.query(
        `select r.id, r.reason, r.details, r.created_at as "createdAt", r.product_id as "productId", p.title, p.status,
                s.name as "sellerName", p.seller_id as "sellerId", u.name as reporter
         from reports r join products p on p.id = r.product_id join sellers s on s.user_id = p.seller_id join users u on u.id = r.user_id
         where r.resolved_at is null order by r.created_at limit 200`,
      )
      return { items }
    })

    admin.post('/api/admin/reports/:id/resolve', async (request) => {
      await db.query('update reports set resolved_at = now() where id = $1 and resolved_at is null', [parseId(request.params)])
      return { ok: true }
    })

    admin.post('/api/admin/products/:id/remove', async (request) => {
      const id = parseId(request.params)
      const rows = await db.query(`update products set status = 'removed' where id = $1 returning id`, [id])
      if (!rows.length) throw new HttpError(404, 'Listing not found')
      await db.query('update reports set resolved_at = now() where product_id = $1 and resolved_at is null', [id])
      return { ok: true }
    })

    admin.post('/api/admin/products/:id/restore', async (request) => {
      const rows = await db.query(`update products set status = 'active' where id = $1 and status = 'removed' returning id`, [parseId(request.params)])
      if (!rows.length) throw new HttpError(409, 'This listing has not been taken down')
      return { ok: true }
    })
  })
}
