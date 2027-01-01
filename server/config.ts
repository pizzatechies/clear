import { createHmac } from 'node:crypto'
import { PRICE_PER_DAY } from '../shared/catalog.ts'
import { normalizePhone } from './phone.ts'

export type MpesaConfig = {
  baseUrl: string
  consumerKey: string
  consumerSecret: string
  /** The number payments are requested from (head office number for a till). */
  shortcode: string
  /** The number that receives the money. Same as the shortcode for a paybill. */
  partyB: string
  passkey: string
  transactionType: 'CustomerPayBillOnline' | 'CustomerBuyGoodsOnline'
  callbackSecret: string
}

export type ManualConfig = { kind: 'till' | 'paybill'; number: string; account: string | null; name: string | null }

export type Config = ReturnType<typeof loadConfig>

type Env = Record<string, string | undefined>

export function loadConfig(env: Env) {
  const get = (key: string) => env[key]?.trim() || undefined

  const databaseUrl = get('DATABASE_URL')
  if (!databaseUrl) throw new Error('DATABASE_URL is not set. Point it at a PostgreSQL database.')

  const publicUrl = (
    get('PUBLIC_URL') ??
    get('RENDER_EXTERNAL_URL') ??
    (get('RAILWAY_PUBLIC_DOMAIN') ? `https://${get('RAILWAY_PUBLIC_DOMAIN')}` : 'http://localhost:3000')
  ).replace(/\/+$/, '')

  const phone = (key: string) => {
    const value = get(key)
    if (!value) return null
    const normalized = normalizePhone(value)
    if (!normalized) throw new Error(`${key} is not a valid Kenyan mobile number.`)
    return normalized
  }

  const adminPhone = phone('ADMIN_PHONE')
  const adminPassword = get('ADMIN_PASSWORD') ?? null
  if (adminPhone && (adminPassword?.length ?? 0) < 10) {
    throw new Error('ADMIN_PASSWORD must be set to at least 10 characters when ADMIN_PHONE is set.')
  }

  return {
    databaseUrl,
    publicUrl,
    port: Number(get('PORT') ?? 3000),
    pricePerDay: PRICE_PER_DAY,
    mpesa: loadMpesa(get, publicUrl),
    manual: loadManual(get),
    supportPhone: phone('SUPPORT_PHONE'),
    androidUrl: get('ANDROID_APP_URL') ?? null,
    adminPhone,
    adminPassword,
    /** Where the Android app's own screens load from. */
    appOrigins: ['https://localhost'],
  }
}

function loadMpesa(get: (key: string) => string | undefined, publicUrl: string): MpesaConfig | null {
  const keys = ['MPESA_CONSUMER_KEY', 'MPESA_CONSUMER_SECRET', 'MPESA_SHORTCODE', 'MPESA_PASSKEY']
  const missing = keys.filter((key) => !get(key))
  if (missing.length === keys.length) return null
  if (missing.length) throw new Error(`M-Pesa is half set up. Missing: ${missing.join(', ')}.`)
  const live = get('MPESA_ENV') === 'live'
  if (live && !publicUrl.startsWith('https://')) throw new Error('PUBLIC_URL must start with https:// for live M-Pesa.')
  const secret = get('MPESA_CONSUMER_SECRET')!
  const till = get('MPESA_TILL')
  return {
    baseUrl: live ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke',
    consumerKey: get('MPESA_CONSUMER_KEY')!,
    consumerSecret: secret,
    shortcode: get('MPESA_SHORTCODE')!,
    partyB: till ?? get('MPESA_SHORTCODE')!,
    passkey: get('MPESA_PASSKEY')!,
    transactionType: till ? 'CustomerBuyGoodsOnline' : 'CustomerPayBillOnline',
    // Safaricom does not sign its callbacks, so the address itself has to be unguessable.
    callbackSecret: createHmac('sha256', secret).update('clear-callback').digest('hex').slice(0, 40),
  }
}

function loadManual(get: (key: string) => string | undefined): ManualConfig | null {
  const till = get('PAY_TILL')
  const paybill = get('PAY_PAYBILL')
  if (!till && !paybill) return null
  return {
    kind: till ? 'till' : 'paybill',
    number: (till ?? paybill)!,
    account: till ? null : (get('PAY_ACCOUNT') ?? null),
    name: get('PAY_NAME') ?? null,
  }
}
