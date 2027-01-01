import type { MpesaConfig } from './config.ts'

export type PushRequest = { phone: string; amount: number; reference: string }
export type PaymentResult = { state: 'pending' } | { state: 'paid' } | { state: 'failed'; reason: string }

export type Mpesa = {
  /** Asks the customer's phone to show the M-Pesa PIN prompt. Returns Safaricom's id for it. */
  push(request: PushRequest): Promise<{ checkoutId: string }>
  query(checkoutId: string): Promise<PaymentResult>
}

const REASONS: Record<number, string> = {
  1: 'There is not enough money in that M-Pesa account.',
  1019: 'The request expired before it was confirmed. Try again.',
  1032: 'You cancelled the request on your phone.',
  1037: 'The phone could not be reached. Check that it is on, then try again.',
  2001: 'The M-Pesa PIN was wrong. Try again.',
}

export function failureReason(resultCode: number): string {
  return REASONS[resultCode] ?? 'M-Pesa did not complete the payment. Try again.'
}

/** Daraja wants YYYYMMDDHHmmss in Nairobi time. */
function timestamp(): string {
  return new Date(Date.now() + 3 * 3_600_000).toISOString().replace(/\D/g, '').slice(0, 14)
}

/** Safaricom's Daraja API: Lipa na M-Pesa Online (STK push). */
export function createMpesa(config: MpesaConfig, publicUrl: string): Mpesa {
  let token: { value: string; until: number } | null = null

  async function accessToken(): Promise<string> {
    if (token && token.until > Date.now()) return token.value
    const res = await fetch(`${config.baseUrl}/oauth/v1/generate?grant_type=client_credentials`, {
      headers: { authorization: `Basic ${Buffer.from(`${config.consumerKey}:${config.consumerSecret}`).toString('base64')}` },
      signal: AbortSignal.timeout(20_000),
    })
    const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: string }
    if (!res.ok || !body.access_token) throw new Error(`Daraja refused the consumer key or secret (HTTP ${res.status})`)
    token = { value: body.access_token, until: Date.now() + (Number(body.expires_in ?? 3600) - 120) * 1000 }
    return token.value
  }

  async function call(path: string, payload: object) {
    const time = timestamp()
    const res = await fetch(`${config.baseUrl}${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        BusinessShortCode: config.shortcode,
        Password: Buffer.from(`${config.shortcode}${config.passkey}${time}`).toString('base64'),
        Timestamp: time,
        ...payload,
      }),
      signal: AbortSignal.timeout(25_000),
    })
    return { ok: res.ok, status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, string | undefined> }
  }

  return {
    async push({ phone, amount, reference }) {
      const { ok, status, body } = await call('/mpesa/stkpush/v1/processrequest', {
        TransactionType: config.transactionType,
        Amount: amount,
        PartyA: phone,
        PartyB: config.partyB,
        PhoneNumber: phone,
        CallBackURL: `${publicUrl}/api/payments/notify/${config.callbackSecret}`,
        AccountReference: reference.slice(0, 12),
        TransactionDesc: 'Clear access',
      })
      if (!ok || body.ResponseCode !== '0' || !body.CheckoutRequestID) {
        throw new Error(`Daraja refused the payment request (HTTP ${status}): ${body.errorMessage ?? body.ResponseDescription ?? 'no reason given'}`)
      }
      return { checkoutId: body.CheckoutRequestID }
    },

    async query(checkoutId) {
      const { ok, body } = await call('/mpesa/stkpushquery/v1/query', { CheckoutRequestID: checkoutId })
      // While the customer is still deciding, Daraja answers with an error or with code 4999.
      if (!ok || body.ResultCode === undefined || String(body.ResultCode) === '4999') return { state: 'pending' }
      const code = Number(body.ResultCode)
      return code === 0 ? { state: 'paid' } : { state: 'failed', reason: failureReason(code) }
    },
  }
}
