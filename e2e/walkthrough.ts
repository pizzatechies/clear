/**
 * Walks through Clear in a real browser the way people do: a seller lists stock on a phone, a visitor meets
 * the lock, a buyer pays and reaches the seller, an admin approves a typed code. Run with: npm run e2e
 */
import { strict as assert } from 'node:assert'
import { execFile } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import type { Mpesa } from '../server/mpesa.ts'
import { CREDIT } from '../shared/catalog.ts'
import { ADMIN, SHOP, startApp } from '../test/helpers.ts'
import { jpeg, PICTURES } from './pictures.ts'

const { chromium } = createRequire(import.meta.url)('playwright')
const shots = fileURLToPath(new URL('./shots/', import.meta.url))
await mkdir(shots, { recursive: true })
const webDir = fileURLToPath(new URL('../dist/web', import.meta.url))

const PHONE = { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
const DESK = { viewport: { width: 1280, height: 860 } }
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)

const pushed: string[] = []
const mpesa: Mpesa = {
  async push() {
    pushed.push(`ws_CO_${pushed.length}`)
    return { checkoutId: pushed.at(-1)! }
  },
  query: async () => ({ state: 'pending' }),
}

// The Android flow's server would be on the internet. Here it is on this computer, which Chrome asks permission for.
const browser = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks'] })
const problems: string[] = []
let step = 'start'
setTimeout(() => {
  console.error(`Stuck after: ${step}`)
  process.exit(1)
}, 60_000).unref()

async function serve(port: number, env: Record<string, string>, pay?: Mpesa) {
  const t = await startApp({ env: { PUBLIC_URL: `http://localhost:${port}`, SUPPORT_PHONE: '0712000000', ...env }, mpesa: pay, webDir })
  await t.app.listen({ port })
  const contexts: { close(): Promise<void> }[] = []
  const open = async (device: object) => {
    const context = await browser.newContext({ ...device, baseURL: `http://localhost:${port}` })
    contexts.push(context)
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    page.on('pageerror', (error: Error) => problems.push(`${page.url()}: ${error.message}`))
    page.on('console', (m: { type(): string; text(): string }) => m.type() === 'error' && !/status of 4\d\d|ERR_INTERNET_DISCONNECTED/.test(m.text()) && problems.push(`${page.url()}: ${m.text().slice(0, 300)}`))
    return page
  }
  const close = async () => {
    await Promise.all(contexts.map((context) => context.close()))
    await t.close()
  }
  return { t, open, close }
}

/** Every page keeps within the screen and carries the credit. */
async function check(page: any, name: string) {
  step = name
  // Settled: nothing is loading, and the fonts and the pictures on screen have arrived.
  await page.locator('.loading, .waiting').first().waitFor({ state: 'detached' })
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].filter((img) => !img.complete && img.loading !== 'lazy').map((img) => new Promise((done) => (img.onload = img.onerror = done))))
  })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert.equal(overflow, 0, `${name} scrolls sideways by ${overflow}px`)
  assert.equal(await page.locator('footer .credit a').getAttribute('href'), CREDIT.url, `${name} has no credit link`)
  await page.screenshot({ animations: 'disabled', path: `${shots}${name}.png`, fullPage: true })
}

async function signUp(page: any, name: string, phone: string) {
  await page.getByLabel('Your name').fill(name)
  await page.getByLabel('Phone number').fill(phone)
  await page.getByLabel('Password', { exact: true }).fill('password-123')
  await page.getByRole('button', { name: 'Create account' }).click()
}

async function paidInTheApp() {
  const { t, open, close } = await serve(4811, { MPESA_CONSUMER_KEY: 'k', MPESA_CONSUMER_SECRET: 's', MPESA_SHORTCODE: '1', MPESA_PASSKEY: 'p' }, mpesa)
  const secret = t.config.mpesa!.callbackSecret

  const seller = await open(PHONE)
  await seller.goto('/sell')
  await check(seller, 'phone-sell-pitch')
  await seller.getByRole('link', { name: 'Start selling' }).click()
  await check(seller, 'phone-sign-up')
  await signUp(seller, 'Njeri Kamau', '0722111222')
  await seller.getByLabel('Wholesaler').check()
  await seller.getByLabel('Shop or business name').fill('Mama Njeri Wholesalers')
  await seller.getByLabel('County').selectOption('Nairobi')
  await seller.getByRole('button', { name: 'Save and add a product' }).click()
  await seller.getByText('Say where buyers can find you').waitFor()
  await seller.getByLabel('Where to find you').fill('Kamukunji, stall 14')
  await seller.getByText('Say where buyers can find you').waitFor({ state: 'detached' })
  await check(seller, 'phone-seller-profile')
  await seller.getByRole('button', { name: 'Save and add a product' }).click()

  await seller.locator('input[type=file]').setInputFiles([
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await jpeg('flour', 3000) },
    { name: 'b.jpg', mimeType: 'image/jpeg', buffer: await jpeg('basins', 3000) },
  ])
  await seller.getByAltText('Photo 2').waitFor()
  await seller.getByLabel('Product name').fill('Maize flour 2kg, bales of 12')
  await seller.getByLabel('Description').fill('Best before April. Call 0722 111 222')
  await seller.getByLabel('Category').selectOption('food')
  await seller.getByLabel('Sold by the').fill('packet')
  await seller.getByLabel('How many you have').fill('480')
  await seller.getByLabel('Normal price per packet').fill('200')
  await seller.getByLabel('Clearance price per packet').fill('140')
  await seller.getByLabel('Smallest order').fill('12')

  // The camera can push the app out of memory: coming back must not lose the work.
  await seller.reload()
  assert.equal(await seller.getByLabel('Product name').inputValue(), 'Maize flour 2kg, bales of 12')
  await seller.getByAltText('Photo 2').waitFor()

  await seller.getByRole('button', { name: 'List it free' }).click()
  await seller.getByText('Leave out phone numbers').waitFor()
  await check(seller, 'phone-add-product')
  await seller.getByLabel('Description').fill('Best before April. Collect from our store or we load your truck.')
  await seller.getByRole('button', { name: 'List it free' }).click()
  await seller.getByText('This is your listing, and buyers can see it.').waitFor()
  const productUrl = new URL(seller.url()).pathname
  await seller.goto('/sell')
  await check(seller, 'phone-my-stock')

  await moreStock(t)

  const visitor = await open(DESK)
  await visitor.goto('/')
  await visitor.getByText('Maize flour 2kg').waitFor()
  await check(visitor, 'desk-browse')
  await visitor.getByLabel('Search stock').fill('sofa')
  await visitor.getByRole('button', { name: 'Search' }).click()
  await visitor.getByText(/^1 listing/).waitFor()
  await visitor.getByRole('button', { name: 'Clear filters' }).click()
  await visitor.getByText('7 listings').waitFor()
  await visitor.goto(productUrl)
  await check(visitor, 'desk-product-locked')
  assert.ok(!(await visitor.content()).includes('Mama Njeri'), 'the seller is hidden from a visitor')

  const buyer = await open(PHONE)
  await buyer.goto('/')
  await buyer.getByText('Maize flour 2kg').waitFor()
  await check(buyer, 'phone-browse')
  await buyer.getByText('Maize flour 2kg').click()
  await check(buyer, 'phone-product-locked')
  await buyer.getByRole('link', { name: 'See this seller for KSh 50' }).click()
  await signUp(buyer, 'Otieno', '0712345678')
  await buyer.getByRole('button', { name: '3 days' }).click()
  await check(buyer, 'phone-subscribe')
  await buyer.getByRole('button', { name: 'Pay KSh 150 with M-Pesa' }).click()
  await buyer.getByText('Check your phone').waitFor()
  await buyer.reload()
  await buyer.getByText('Check your phone').waitFor()
  await check(buyer, 'phone-waiting')
  const confirmed = await fetch(`http://localhost:4811/api/payments/notify/${secret}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ Body: { stkCallback: { CheckoutRequestID: pushed.at(-1), ResultCode: 0, CallbackMetadata: { Item: [{ Name: 'Amount', Value: 150 }, { Name: 'MpesaReceiptNumber', Value: 'TAB1X2Y3Z4' }] } } } }),
  })
  assert.equal(confirmed.status, 200)
  await buyer.getByText('Paid. You’re in.').waitFor()
  await check(buyer, 'phone-paid')
  await buyer.getByRole('link', { name: 'See the seller' }).click()
  const call = buyer.getByRole('link', { name: 'Call 0722 111 222' })
  await call.waitFor()
  assert.equal(await call.getAttribute('href'), 'tel:+254722111222')
  assert.match(await buyer.getByRole('link', { name: 'WhatsApp' }).getAttribute('href'), /^https:\/\/wa\.me\/254722111222\?text=Hello/)
  await check(buyer, 'phone-product-open')
  await buyer.goto('/account')
  await buyer.getByText('You can see every seller’s contacts').waitFor()
  await check(buyer, 'phone-account')

  await Promise.all(
    ['about', 'terms', 'privacy', 'reset', 'signin', 'no-such-page'].flatMap((path) =>
      ([['phone', PHONE], ['desk', DESK]] as const).map(async ([kind, device]) => {
        const page = await open(device)
        await page.goto(`/${path}`)
        await page.locator('h1').waitFor()
        await check(page, `${kind}-${path}`)
        await page.context().close()
      }),
    ),
  )
  await close()
}

async function paidByCode() {
  const { t, open, close } = await serve(4812, { PAY_TILL: '555123', PAY_NAME: 'Clear Market' })
  await moreStock(t)
  const buyer = await open(PHONE)
  await buyer.goto('/subscribe')
  await buyer.getByRole('link', { name: 'Create an account to pay' }).click()
  await signUp(buyer, 'Halima', '0733000111')
  await buyer.getByText('555123').waitFor()
  await buyer.getByLabel('M-Pesa code').fill('tcd4e5f6g7')
  await check(buyer, 'phone-pay-by-code')
  await buyer.getByRole('button', { name: 'Send code' }).click()
  await buyer.getByText('Checking your code').waitFor()

  const admin = await open(DESK)
  await admin.goto('/admin')
  await admin.getByLabel('Phone number').fill(ADMIN.phone)
  await admin.getByLabel('Password', { exact: true }).fill(ADMIN.password)
  await admin.getByRole('button', { name: 'Sign in' }).click()
  await admin.getByText('TCD4E5F6G7').waitFor()
  await check(admin, 'desk-admin-payments')
  await admin.getByRole('button', { name: 'Approve' }).click()
  await admin.getByText('No payments are waiting.').waitFor()
  await admin.getByRole('button', { name: 'People' }).click()
  await admin.getByText('Halima').waitFor()
  await check(admin, 'desk-admin-people')
  await admin.goto('/')
  await admin.getByRole('link', { name: /Plastic basins/ }).first().click()
  await admin.getByRole('button', { name: 'Take down' }).click()
  await admin.getByText('Taken down. Buyers cannot see it.').waitFor()
  await check(admin, 'desk-admin-listing')
  assert.equal((await t.guest.get('/api/products?q=basins')).body.total, 0)
  await admin.getByRole('button', { name: 'Put it back' }).click()
  await admin.getByRole('button', { name: 'Take down' }).waitFor()
  assert.equal((await t.guest.get('/api/products?q=basins')).body.total, 1)
  await buyer.getByText('Paid. You’re in.').waitFor({ timeout: 15_000 })
  await close()
}

/**
 * The same screens as the Android app carries them: loaded from the phone itself at https://localhost,
 * talking to the server from there, signed in with a token instead of a cookie.
 */
async function insideTheAndroidApp() {
  const appDir = fileURLToPath(new URL('../dist/app-test/', import.meta.url))
  await promisify(execFile)('npx', ['vite', 'build', '--outDir', '../dist/app-test'], { env: { ...process.env, VITE_API_URL: 'http://localhost:4813' } })
  const { open, close } = await serve(4813, { PAY_TILL: '555123' })
  const page = await open(PHONE)
  const types: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2', svg: 'image/svg+xml' }
  await page.route('https://localhost/**', async (route: any) => {
    const { pathname } = new URL(route.request().url())
    const file = /\.\w+$/.test(pathname) ? pathname : '/index.html'
    await route.fulfill({ body: await readFile(join(appDir, file)), contentType: types[file.split('.').pop()!] ?? 'application/octet-stream' })
  })
  await page.goto('https://localhost/')
  await page.getByText('No stock is listed yet').waitFor()
  await check(page, 'app-browse')
  await page.getByRole('link', { name: 'List your stock free' }).click()
  await page.getByRole('link', { name: 'Start selling' }).click()
  await signUp(page, 'Wafula', '0701222333')
  await page.getByLabel('Individual').check()
  await page.getByLabel('Name buyers will see').fill('Wafula')
  await page.getByLabel('County').selectOption('Bungoma')
  await page.getByLabel('Where to find you').fill('Kanduyi stage')
  await page.getByRole('button', { name: 'Save and add a product' }).click()
  assert.equal(await page.getByLabel('Take a photo').getAttribute('capture'), 'environment')
  await page.getByLabel('Choose photos').setInputFiles({ name: 'sofa.jpg', mimeType: 'image/jpeg', buffer: await jpeg('sofa') })
  await page.getByAltText('Photo 1').waitFor()
  await check(page, 'app-add-product')
  await page.getByLabel('Product name').fill('Three-seater sofa')
  await page.getByLabel('Description').fill('Two years old, no tears.')
  await page.getByLabel('Category').selectOption('furniture')
  await page.getByLabel('How many you have').fill('1')
  await page.getByLabel('Normal price').fill('42,000')
  await page.getByLabel('Clearance price').fill('17,500')
  await page.getByRole('button', { name: 'List it free' }).click()
  await page.getByText('This is your listing, and buyers can see it.').waitFor()
  await page.reload()
  await page.getByText('This is your listing, and buyers can see it.').waitFor()

  await page.context().setOffline(true)
  await page.getByRole('link', { name: 'Account' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByText('No connection. Check your internet and try again.').waitFor()
  await page.context().setOffline(false)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('heading', { name: 'Sign in' }).waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('clear-token')), null)
  await close()
}

async function moreStock(t: Awaited<ReturnType<typeof startApp>>) {
  const stock: [keyof typeof PICTURES, object, object][] = [
    ['basins', { title: 'Plastic basins, mixed colours', category: 'home', originalPrice: 350, price: 180, unit: 'piece', quantity: 240, minOrder: 6, closesOn: day(1) }, { kind: 'retailer', name: 'Juma Household', county: 'Mombasa' }],
    ['shoes', { title: 'Boys’ black school shoes, sizes 30 to 38', category: 'shoes', originalPrice: 1800, price: 950, unit: 'pair', quantity: 64, minOrder: 1, closesOn: day(9) }, { kind: 'retailer', name: 'Bata corner', county: 'Kisumu' }],
    ['tiles', { title: 'Floor tiles 40 x 40, end of line', category: 'hardware', originalPrice: 1450, price: 870, unit: 'box', quantity: 118, minOrder: 5, closesOn: day(30) }, { name: 'Kariobangi Tiles', county: 'Kiambu' }],
    ['sofa', { title: 'Three-seater sofa, moving house', category: 'furniture', condition: 'used', originalPrice: 42000, price: 17500, unit: 'piece', quantity: 1, minOrder: 1, closesOn: day(4) }, { kind: 'individual', name: 'Faith', county: 'Nairobi' }],
    ['radio', { title: 'Bluetooth radio, opened boxes', category: 'electronics', condition: 'open_box', originalPrice: 5500, price: 3200, unit: 'piece', quantity: 35, minOrder: 1, closesOn: day(6) }, { name: 'Luthuli Electronics', county: 'Nairobi' }],
    ['dresses', { title: 'Cotton dresses, last season', category: 'clothing', originalPrice: 1200, price: 450, unit: 'piece', quantity: 300, minOrder: 10, closesOn: day(12) }, { name: 'Eastleigh Fashions', county: 'Nairobi' }],
  ]
  for (const [picture, product, shop] of stock) {
    const client = await t.signUp('Seller')
    await client.put('/api/me/seller', { ...SHOP, ...shop })
    const photo = await client.post('/api/photos', await jpeg(picture, 900), { 'content-type': 'image/jpeg' })
    const res = await client.post('/api/products', { description: 'Clearing to make room.', condition: 'new', photos: [photo.body.id], ...product })
    assert.equal(res.status, 200, JSON.stringify(res.body))
  }
}

try {
  await Promise.all([paidInTheApp(), paidByCode(), insideTheAndroidApp()])
  assert.deepEqual(problems, [], 'the browser reported errors')
  console.log('Walk-through passed')
} catch (error) {
  console.error(`After ${step}:`, error, problems)
  process.exit(1)
} finally {
  await browser.close()
}
process.exit(0)
