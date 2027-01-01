import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { COUNTIES, SELLER_KINDS, type SellerKind } from '../shared/catalog.ts'
import type { Config } from './config.ts'
import type { Db } from './db.ts'
import { HttpError, parse } from './http.ts'
import { normalizePhone } from './phone.ts'

const COOKIE = 'clear_session'
const SESSION_DAYS = 60

export type Seller = {
  kind: SellerKind
  name: string
  phone: string
  whatsapp: string | null
  county: string
  area: string
  verified: boolean
}

export type User = {
  id: string
  name: string
  phone: string
  isAdmin: boolean
  accessUntil: string | null
  hasAccess: boolean
  seller: Seller | null
}

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null
    sessionHash: string | null
  }
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  )
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  return `${salt.toString('base64')}:${(await derive(password, salt)).toString('base64')}`
}

async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(':').map((part) => Buffer.from(part, 'base64'))
  return timingSafeEqual(await derive(password, salt!), key!)
}

// Compared against when the phone is unknown, so both answers take the same time.
const nobody = hashPassword(randomBytes(16).toString('hex'))

/** Makes sure the account named in the server settings exists and is the owner's. */
export async function ensureAdmin(db: Db, config: Pick<Config, 'adminPhone' | 'adminPassword'>): Promise<void> {
  if (!config.adminPhone || !config.adminPassword) return
  const [existing] = await db.query<{ id: string; is_admin: boolean }>('select id, is_admin from users where phone = $1', [config.adminPhone])
  if (existing?.is_admin) return
  const hash = await hashPassword(config.adminPassword)
  if (!existing) {
    await db.query(
      `insert into users (phone, name, password_hash, is_admin) values ($1, 'Clear admin', $2, true) on conflict (phone) do nothing`,
      [config.adminPhone, hash],
    )
    return
  }
  // Anyone can register any number, so an earlier sign-up with the owner's phone is not proof of being the owner.
  await db.tx(async (tx) => {
    await tx.query('update users set password_hash = $2, is_admin = true, is_blocked = false where id = $1', [existing.id, hash])
    await tx.query('delete from sessions where user_id = $1', [existing.id])
  })
}

type UserRow = {
  id: string
  name: string
  phone: string
  is_admin: boolean
  access_until: Date | null
  has_access: boolean
  seller: Seller | null
}

const USER_COLUMNS = `u.id, u.name, u.phone, u.is_admin, u.access_until, coalesce(u.access_until > now(), false) as has_access,
  case when s.user_id is null then null else json_build_object('kind', s.kind, 'name', s.name, 'phone', s.phone,
    'whatsapp', s.whatsapp, 'county', s.county, 'area', s.area, 'verified', s.verified) end as seller`

const toUser = (row: UserRow): User => ({
  id: row.id,
  name: row.name,
  phone: row.phone,
  isAdmin: row.is_admin,
  accessUntil: row.access_until?.toISOString() ?? null,
  hasAccess: row.has_access,
  seller: row.seller,
})

export async function findUser(db: Db, id: string): Promise<User> {
  const [row] = await db.query<UserRow>(`select ${USER_COLUMNS} from users u left join sellers s on s.user_id = u.id where u.id = $1`, [id])
  if (!row) throw new HttpError(404, 'Account not found')
  return toUser(row)
}

export function requireUser(request: FastifyRequest): User {
  if (!request.user) throw new HttpError(401, 'Sign in first')
  return request.user
}

export function requireAdmin(request: FastifyRequest): User {
  const user = requireUser(request)
  if (!user.isAdmin) throw new HttpError(403, 'Only an admin can do that')
  return user
}

const name = z.string('Enter your name').trim().min(1, 'Enter your name').max(60, 'Use 60 characters or fewer')
const password = z.string('Enter a password').min(8, 'Use at least 8 characters').max(200, 'Use 200 characters or fewer')
export const phoneField = (message = 'Enter a Kenyan mobile number, like 0712 345 678') =>
  z.string(message).transform((value, ctx) => {
    const phone = normalizePhone(value)
    if (!phone) ctx.addIssue({ code: 'custom', message })
    return phone ?? z.NEVER
  })

const Register = z.object({ name, phone: phoneField(), password })
const Login = z.object({ phone: phoneField(), password: z.string('Enter your password').min(1, 'Enter your password').max(200) })
const Reset = z.object({ phone: phoneField(), code: z.string('Enter the reset code').trim().min(1, 'Enter the reset code'), password })
const ChangePassword = z.object({ current: z.string('Enter your current password'), password })
const SellerProfile = z.object({
  kind: z.enum(Object.keys(SELLER_KINDS) as SellerKind[], 'Choose retailer, wholesaler or individual'),
  name: z.string('Enter the name buyers should see').trim().min(2, 'Enter the name buyers should see').max(80, 'Use 80 characters or fewer'),
  phone: phoneField(),
  whatsapp: z.union([z.literal('').transform(() => null), z.null(), phoneField('Enter a WhatsApp number like 0712 345 678, or leave it empty')]).optional(),
  county: z.enum(COUNTIES, 'Choose your county'),
  area: z.string('Say where buyers can find you').trim().min(2, 'Say where buyers can find you').max(120, 'Use 120 characters or fewer'),
})

/** Limits by the phone being tried: many people share one address on mobile networks. */
const perPhone = {
  config: {
    rateLimit: {
      max: 20,
      timeWindow: '15 minutes',
      hook: 'preHandler' as const,
      keyGenerator: (request: FastifyRequest) => {
        const phone = (request.body as { phone?: unknown } | undefined)?.phone
        return `phone:${typeof phone === 'string' ? (normalizePhone(phone) ?? 'invalid') : 'none'}:${request.routeOptions.url}`
      },
    },
  },
}

export async function createResetCode(db: Db, userId: string): Promise<string> {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const code = Array.from({ length: 8 }, () => letters[randomInt(letters.length)]).join('')
  await db.query(
    `insert into reset_codes (user_id, code_hash, expires_at) values ($1, $2, now() + interval '1 hour')
     on conflict (user_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at`,
    [userId, sha256(code)],
  )
  return code
}

export function accountRoutes(app: FastifyInstance, { db, config }: { db: Db; config: Config }) {
  const secure = config.publicUrl.startsWith('https://')

  app.decorateRequest('user', null)
  app.decorateRequest('sessionHash', null)

  app.addHook('onRequest', async (request) => {
    const header = request.headers.authorization
    const bearer = header?.startsWith('Bearer ') ? header.slice(7) : undefined
    const cookie = request.cookies[COOKIE]
    const token = bearer ?? cookie
    if (!token) return
    if (!bearer && request.method !== 'GET' && request.method !== 'HEAD') {
      const origin = request.headers.origin
      if (origin && origin !== config.publicUrl && origin !== `${request.protocol}://${request.host}`) {
        throw new HttpError(403, 'This request came from another website')
      }
    }
    const hash = sha256(token)
    const [row] = await db.query<UserRow>(
      `select ${USER_COLUMNS} from sessions x join users u on u.id = x.user_id left join sellers s on s.user_id = u.id
       where x.token_hash = $1 and x.expires_at > now() and not u.is_blocked`,
      [hash],
    )
    if (!row) return
    request.user = toUser(row)
    request.sessionHash = hash
  })

  async function signIn(request: FastifyRequest, reply: FastifyReply, userId: string) {
    const token = randomBytes(32).toString('base64url')
    await db.query(`delete from sessions where user_id = $1 and expires_at < now()`, [userId])
    await db.query(`insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))`, [
      sha256(token),
      userId,
      SESSION_DAYS,
    ])
    const user = await findUser(db, userId)
    if (request.headers['x-clear-app']) return { user, token }
    reply.setCookie(COOKIE, token, { path: '/', httpOnly: true, secure, sameSite: 'lax', maxAge: SESSION_DAYS * 86_400 })
    return { user }
  }

  app.post('/api/register', { config: { rateLimit: { max: 200, timeWindow: '1 hour' } } }, async (request, reply) => {
    const body = parse(Register, request.body)
    const [row] = await db.query<{ id: string }>(
      `insert into users (phone, name, password_hash) values ($1, $2, $3) on conflict (phone) do nothing returning id`,
      [body.phone, body.name, await hashPassword(body.password)],
    )
    if (!row) throw new HttpError(409, 'This phone number already has an account. Sign in instead.', 'phone')
    return signIn(request, reply, row.id)
  })

  app.post('/api/login', perPhone, async (request, reply) => {
    const body = parse(Login, request.body)
    const [row] = await db.query<{ id: string; password_hash: string; is_blocked: boolean }>(
      'select id, password_hash, is_blocked from users where phone = $1',
      [body.phone],
    )
    const ok = await checkPassword(body.password, row?.password_hash ?? (await nobody))
    if (!row || !ok) throw new HttpError(401, 'That phone number and password do not match')
    if (row.is_blocked) throw new HttpError(403, 'This account has been blocked. Contact support.')
    return signIn(request, reply, row.id)
  })

  app.post('/api/logout', async (request, reply) => {
    if (request.sessionHash) await db.query('delete from sessions where token_hash = $1', [request.sessionHash])
    reply.clearCookie(COOKIE, { path: '/' })
    return { ok: true }
  })

  app.post('/api/password-reset', perPhone, async (request, reply) => {
    const body = parse(Reset, request.body)
    const hash = await hashPassword(body.password)
    const userId = await db.tx(async (tx) => {
      const [row] = await tx.query<{ user_id: string }>(
        `delete from reset_codes r using users u where u.id = r.user_id and u.phone = $1 and r.code_hash = $2
         and r.expires_at > now() and not u.is_blocked returning r.user_id`,
        [body.phone, sha256(body.code.toUpperCase())],
      )
      if (!row) throw new HttpError(400, 'That code is wrong or has expired. Ask support for a new one.', 'code')
      await tx.query('update users set password_hash = $2 where id = $1', [row.user_id, hash])
      await tx.query('delete from sessions where user_id = $1', [row.user_id])
      return row.user_id
    })
    return signIn(request, reply, userId)
  })

  app.get('/api/me', async (request) => ({ user: request.user }))

  async function confirmPassword(userId: string, value: string, field: string) {
    const [row] = await db.query<{ password_hash: string }>('select password_hash from users where id = $1', [userId])
    if (!row || !(await checkPassword(value, row.password_hash))) throw new HttpError(400, 'That is not your current password', field)
  }

  app.post('/api/me/password', async (request) => {
    const user = requireUser(request)
    const body = parse(ChangePassword, request.body)
    await confirmPassword(user.id, body.current, 'current')
    await db.query('update users set password_hash = $2 where id = $1', [user.id, await hashPassword(body.password)])
    await db.query('delete from sessions where user_id = $1 and token_hash <> $2', [user.id, request.sessionHash])
    return { ok: true }
  })

  app.put('/api/me/seller', async (request) => {
    const user = requireUser(request)
    const body = parse(SellerProfile, request.body)
    // A verified badge vouches for one shop, so changing who or what the shop is takes it away.
    await db.query(
      `insert into sellers (user_id, kind, name, phone, whatsapp, county, area) values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (user_id) do update set kind = excluded.kind, name = excluded.name, phone = excluded.phone,
         whatsapp = excluded.whatsapp, county = excluded.county, area = excluded.area,
         verified = sellers.verified and sellers.name = excluded.name and sellers.phone = excluded.phone and sellers.kind = excluded.kind`,
      [user.id, body.kind, body.name, body.phone, body.whatsapp ?? null, body.county, body.area],
    )
    return { user: await findUser(db, user.id) }
  })

  app.delete('/api/me', async (request, reply) => {
    const user = requireUser(request)
    if (user.isAdmin) throw new HttpError(400, 'An admin account cannot be deleted from the app')
    const body = parse(z.object({ password: z.string('Enter your password') }), request.body)
    await confirmPassword(user.id, body.password, 'password')
    await db.tx(async (tx) => {
      await tx.query('update payments set phone = null where user_id = $1', [user.id])
      await tx.query('delete from users where id = $1', [user.id])
    })
    reply.clearCookie(COOKIE, { path: '/' })
    return { ok: true }
  })
}
