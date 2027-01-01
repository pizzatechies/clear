import { timingSafeEqual } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { MAX_DAYS } from '../shared/catalog.ts'
import { phoneField, requireUser } from './auth.ts'
import type { Config } from './config.ts'
import type { Db } from './db.ts'
import { HttpError, parse, parseId } from './http.ts'
import { failureReason, type Mpesa } from './mpesa.ts'

/**
 * Marks a payment as paid and gives the buyer their days, exactly once no matter how many
 * confirmations arrive. Returns false when it was already credited.
 */
export async function creditPayment(db: Db, paymentId: string, mpesaCode: string | null): Promise<boolean> {
  return db.tx(async (tx) => {
    const [payment] = await tx.query<{ user_id: string | null; days: number }>(
      `update payments set status = 'paid', reason = null, settled_at = now() where id = $1 and status <> 'paid' returning user_id, days`,
      [paymentId],
    )
    if (mpesaCode) {
      await tx.query(
        `update payments set mpesa_code = $2 where id = $1 and mpesa_code is null and not exists (select 1 from payments where mpesa_code = $2)`,
        [paymentId, mpesaCode],
      )
    }
    if (!payment) return false
    await tx.query(`update users set access_until = greatest(now(), coalesce(access_until, now())) + make_interval(days => $2) where id = $1`, [
      payment.user_id,
      payment.days,
    ])
    return true
  })
}

const failPayment = (db: Db, id: string, reason: string) =>
  db.query(`update payments set status = 'failed', reason = $2, settled_at = now() where id = $1 and status = 'pending'`, [id, reason])

/** Asks Safaricom about one payment whose confirmation has not arrived. */
async function checkPayment(db: Db, mpesa: Mpesa, id: string, minimumAge: number): Promise<void> {
  // Claiming the row first keeps a page that asks every few seconds from flooding Safaricom.
  const [row] = await db.query<{ checkout_id: string }>(
    `update payments set checked_at = now() where id = $1 and status = 'pending' and checkout_id is not null
       and created_at < now() - make_interval(secs => $2) and (checked_at is null or checked_at < now() - interval '8 seconds')
     returning checkout_id`,
    [id, minimumAge],
  )
  if (!row) return
  const result = await mpesa.query(row.checkout_id)
  if (result.state === 'paid') await creditPayment(db, id, null)
  if (result.state === 'failed') await failPayment(db, id, result.reason)
}

/** Settles payments whose confirmation got lost after the buyer left the page. */
export async function sweepPayments(db: Db, mpesa: Mpesa): Promise<void> {
  const rows = await db.query<{ id: string }>(
    `select id from payments where method = 'stk' and status = 'pending' and created_at between now() - interval '1 day' and now() - interval '90 seconds'
     order by checked_at nulls first limit 20`,
  )
  for (const { id } of rows) await checkPayment(db, mpesa, id, 90)
  await db.query(
    `update payments set status = 'failed', reason = 'M-Pesa never confirmed this payment.', settled_at = now()
     where method = 'stk' and status = 'pending' and created_at < now() - interval '1 day'`,
  )
}

const days = z.number('Choose how many days').int('Choose a whole number of days').min(1, 'Choose at least one day').max(MAX_DAYS, `Choose up to ${MAX_DAYS} days`)
const Push = z.object({ days, phone: phoneField('Enter the M-Pesa number to charge, like 0712 345 678') })
const Manual = z.object({
  days,
  code: z
    .string('Enter the M-Pesa code')
    .transform((value) => value.replace(/\s/g, '').toUpperCase())
    .refine((value) => /^[A-Z0-9]{10}$/.test(value), 'An M-Pesa code is 10 letters and numbers, like TAB1X2Y3Z4'),
})
const Notification = z.object({
  Body: z.object({
    stkCallback: z.object({
      CheckoutRequestID: z.string(),
      ResultCode: z.coerce.number(),
      CallbackMetadata: z.object({ Item: z.array(z.object({ Name: z.string(), Value: z.unknown() })) }).optional(),
    }),
  }),
})

type PaymentRow = {
  id: string
  method: 'stk' | 'manual'
  days: number
  amount: number
  status: 'pending' | 'paid' | 'failed'
  mpesa_code: string | null
  reason: string | null
  created_at: Date
}
const toPayment = (row: PaymentRow) => ({
  id: row.id,
  method: row.method,
  days: row.days,
  amount: row.amount,
  status: row.status,
  code: row.mpesa_code,
  reason: row.reason,
  createdAt: row.created_at.toISOString(),
})
const COLUMNS = 'id, method, days, amount, status, mpesa_code, reason, created_at'

export function paymentRoutes(app: FastifyInstance, { db, config, mpesa }: { db: Db; config: Config; mpesa: Mpesa | null }) {
  const perUser = (max: number) => ({
    config: { rateLimit: { max, timeWindow: '15 minutes', keyGenerator: (request: { user: { id: string } | null; ip: string }) => `pay:${request.user?.id ?? request.ip}` } },
  })

  app.post('/api/payments', perUser(15), async (request) => {
    const user = requireUser(request)
    if (!mpesa) throw new HttpError(409, 'Paying from the app is not open yet')
    const body = parse(Push, request.body)

    const payment = await db.tx(async (tx) => {
      // One at a time per person, so that a double tap finds the first request instead of sending another.
      await tx.query('select 1 from users where id = $1 for update', [user.id])
      const [recent] = await tx.query<PaymentRow>(
        `select ${COLUMNS} from payments where user_id = $1 and method = 'stk' and status = 'pending' and days = $2 and phone = $3
           and created_at > now() - interval '45 seconds'`,
        [user.id, body.days, body.phone],
      )
      if (recent) return { row: recent, isNew: false }
      const [row] = await tx.query<PaymentRow>(
        `insert into payments (user_id, method, days, amount, phone) values ($1, 'stk', $2, $3, $4) returning ${COLUMNS}`,
        [user.id, body.days, body.days * config.pricePerDay, body.phone],
      )
      return { row: row!, isNew: true }
    })

    if (payment.isNew) {
      try {
        const { checkoutId } = await mpesa.push({ phone: body.phone, amount: payment.row.amount, reference: `Clear ${body.days}d` })
        await db.query('update payments set checkout_id = $2 where id = $1', [payment.row.id, checkoutId])
      } catch (error) {
        request.log.error(error)
        await failPayment(db, payment.row.id, 'The request did not reach M-Pesa.')
        throw new HttpError(502, 'M-Pesa is not answering right now. You have not been charged. Try again in a minute.')
      }
    }
    return toPayment(payment.row)
  })

  app.post('/api/payments/manual', perUser(15), async (request) => {
    const user = requireUser(request)
    if (!config.manual || mpesa) throw new HttpError(409, 'Codes are not being accepted. Pay from the app instead.')
    const body = parse(Manual, request.body)
    const [row] = await db.query<PaymentRow>(
      `insert into payments (user_id, method, days, amount, phone, mpesa_code) values ($1, 'manual', $2, $3, $4, $5)
       on conflict (mpesa_code) do nothing returning ${COLUMNS}`,
      [user.id, body.days, body.days * config.pricePerDay, user.phone, body.code],
    )
    if (!row) throw new HttpError(409, 'That M-Pesa code has already been used. Check it and try again.', 'code')
    return toPayment(row)
  })

  app.get('/api/my/payments', async (request) => {
    const user = requireUser(request)
    const rows = await db.query<PaymentRow>(`select ${COLUMNS} from payments where user_id = $1 order by created_at desc limit 50`, [user.id])
    return { items: rows.map(toPayment) }
  })

  app.get('/api/payments/:id', async (request) => {
    const user = requireUser(request)
    const id = parseId(request.params)
    const find = async () => {
      const [row] = await db.query<PaymentRow>(`select ${COLUMNS} from payments where id = $1 and user_id = $2`, [id, user.id])
      if (!row) throw new HttpError(404, 'Payment not found')
      return row
    }
    const row = await find()
    if (row.status !== 'pending' || row.method !== 'stk' || !mpesa) return toPayment(row)
    await checkPayment(db, mpesa, id, 15).catch((error) => request.log.warn(error))
    return toPayment(await find())
  })

  // Safaricom reports the outcome here. The name avoids words that Daraja is known to reject in an address.
  app.post('/api/payments/notify/:secret', { logLevel: 'silent' }, async (request) => {
    const given = Buffer.from((request.params as { secret: string }).secret)
    const expected = Buffer.from(config.mpesa?.callbackSecret ?? '')
    if (!expected.length || given.length !== expected.length || !timingSafeEqual(given, expected)) throw new HttpError(404, 'Not found')

    const accepted = { ResultCode: 0, ResultDesc: 'Accepted' }
    const parsed = Notification.safeParse(request.body)
    if (!parsed.success) return accepted
    const result = parsed.data.Body.stkCallback
    const [payment] = await db.query<{ id: string; amount: number }>('select id, amount from payments where checkout_id = $1', [result.CheckoutRequestID])
    if (!payment) return accepted

    if (result.ResultCode !== 0) {
      await failPayment(db, payment.id, failureReason(result.ResultCode))
      return accepted
    }
    const item = (name: string) => result.CallbackMetadata?.Item.find((entry) => entry.Name === name)?.Value
    if (Number(item('Amount')) < payment.amount || item('Amount') === undefined) {
      console.error(`payment ${payment.id}: confirmation says KSh ${item('Amount')}, expected ${payment.amount}; not credited`)
      return accepted
    }
    const receipt = item('MpesaReceiptNumber')
    await creditPayment(db, payment.id, typeof receipt === 'string' ? receipt : null)
    return accepted
  })
}
