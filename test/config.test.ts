import { expect, test } from 'vitest'
import { loadConfig } from '../server/config.ts'

const base = { DATABASE_URL: 'postgres://x/y' }

test('half an M-Pesa setup stops the server and names what is missing', () => {
  expect(() => loadConfig({ ...base, MPESA_CONSUMER_KEY: 'k', MPESA_SHORTCODE: '1' })).toThrow(/MPESA_CONSUMER_SECRET, MPESA_PASSKEY/)
})
test('a till is paid through buy goods, a paybill through paybill', () => {
  const keys = { ...base, MPESA_CONSUMER_KEY: 'k', MPESA_CONSUMER_SECRET: 's', MPESA_SHORTCODE: '111', MPESA_PASSKEY: 'p' }
  expect(loadConfig(keys).mpesa).toMatchObject({ transactionType: 'CustomerPayBillOnline', partyB: '111', baseUrl: 'https://sandbox.safaricom.co.ke' })
  expect(loadConfig({ ...keys, MPESA_TILL: '222' }).mpesa).toMatchObject({ transactionType: 'CustomerBuyGoodsOnline', shortcode: '111', partyB: '222' })
  expect(loadConfig({ ...keys, MPESA_ENV: 'live', PUBLIC_URL: 'https://clear.test/' }).mpesa!.baseUrl).toBe('https://api.safaricom.co.ke')
  expect(() => loadConfig({ ...keys, MPESA_ENV: 'live' })).toThrow(/https/)
})
test('the owner account needs a proper password', () => {
  expect(() => loadConfig({ ...base, ADMIN_PHONE: '0712345678' })).toThrow(/ADMIN_PASSWORD/)
  expect(() => loadConfig({ ...base, ADMIN_PHONE: 'x', ADMIN_PASSWORD: 'long-enough-1' })).toThrow(/ADMIN_PHONE/)
})
test('hosting services are recognised', () => {
  expect(loadConfig({ ...base, RENDER_EXTERNAL_URL: 'https://clear.onrender.com' }).publicUrl).toBe('https://clear.onrender.com')
  expect(loadConfig({ ...base, RAILWAY_PUBLIC_DOMAIN: 'clear.up.railway.app' }).publicUrl).toBe('https://clear.up.railway.app')
})
