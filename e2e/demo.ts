/** Walks through the built demo website inside a locked-down frame, as the place that hosts it shows it. Run with: npm run demo:check */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { STOCK } from '../demo/stock.ts'

const { chromium } = createRequire(import.meta.url)('playwright')
const root = fileURLToPath(new URL('../dist/demo', import.meta.url))
const shots = fileURLToPath(new URL('./shots/demo-', import.meta.url))
mkdirSync(fileURLToPath(new URL('./shots', import.meta.url)), { recursive: true })

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' }
const SELF = 'http://localhost:4830'
const server = createServer(async (request, response) => {
  const path = new URL(request.url!, SELF).pathname
  if (path === '/') return response.setHeader('content-type', 'text/html').end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0"><iframe sandbox="allow-scripts allow-forms allow-popups" src="/some/folder/index.html${new URL(request.url!, SELF).searchParams.has('shared') ? '#p-slipons' : ''}" style="border:0;width:100vw;height:100vh;display:block"></iframe>`)
  const file = normalize(path.replace('/some/folder', ''))
  try {
    const data = await readFile(join(root, file))
    response.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'access-control-allow-origin': '*',
      'content-security-policy': `default-src 'none'; script-src ${SELF} 'unsafe-inline'; style-src ${SELF} 'unsafe-inline'; font-src ${SELF}; img-src ${SELF} data: blob:; connect-src ${SELF}`,
    }).end(data)
  } catch {
    response.writeHead(404).end()
  }
}).listen(4830)

const browser = await chromium.launch()
const problems: string[] = []
let step = 'start'
setTimeout(() => {
  console.error(`Stuck after: ${step}`)
  process.exit(1)
}, 60_000).unref()

async function open(device: object, address = '/') {
  const page = await (await browser.newContext(device)).newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', (error: Error) => problems.push(error.message))
  page.on('console', (m: { type(): string; text(): string }) => m.type() === 'error' && problems.push(m.text().slice(0, 300)))
  page.on('response', (r: { status(): number; url(): string }) => r.status() >= 400 && !r.url().endsWith('favicon.ico') && problems.push(`${r.status()} ${r.url()}`))
  page.on('request', (r: { url(): string }) => !/^(http:\/\/localhost:4830|blob:|data:)/.test(r.url()) && problems.push(`asked ${r.url()}`))
  await page.goto(SELF + address)
  const app = page.frames()[1]
  const look = async (name: string) => {
    step = name
    await app.locator('.loading, .waiting').first().waitFor({ state: 'detached' })
    await app.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].filter((img) => !img.complete && img.loading !== 'lazy').map((img) => new Promise((done) => (img.onload = img.onerror = done))))
    })
    const { wide, broken } = await app.evaluate(() => ({
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      broken: [...document.images].filter((img) => img.complete && !img.naturalWidth).map((img) => img.src),
    }))
    assert.equal(wide, 0, `${name} scrolls sideways by ${wide}px`)
    assert.deepEqual(broken, [], `${name} has pictures that do not load`)
    await page.waitForTimeout(900)
    await page.screenshot({ path: `${shots}${name}.png` })
  }
  const as = (role: string) => app.getByRole('button', { name: role, exact: true }).click()
  return { app, look, as }
}

async function phone() {
  const { app, look, as } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
  await app.getByText(`${STOCK.length} listings`).waitFor()
  await app.getByRole('region', { name: 'Biggest price cuts' }).getByRole('link', { name: 'See all' }).waitFor()
  await look('phone-home')
  await app.getByRole('region', { name: 'Biggest price cuts' }).scrollIntoViewIfNeeded()
  await app.evaluate(() => document.querySelector('[aria-label="Biggest price cuts"]')!.scrollIntoView())
  await look('phone-rows')

  await app.getByRole('navigation', { name: 'Categories' }).getByRole('button', { name: 'Furniture' }).click()
  await app.getByText(/^1 listing/).waitFor()
  await app.getByRole('link', { name: /Red velvet armchair/ }).click()
  await app.getByText('Listed 8 hours ago in Nairobi').waitFor()
  await app.evaluate(() => scrollTo(0, 0))
  await look('phone-product')
  assert.ok(!(await app.content()).includes('Kilimani'), 'a visitor cannot see where the seller is')

  // A visitor signs up, pays and reaches the seller.
  await app.getByRole('link', { name: 'See this seller for KSh 50' }).click()
  await app.getByLabel('Your name').fill('Zawadi')
  await app.getByLabel('Phone number').fill('0700 000 900')
  await app.getByLabel('Password', { exact: true }).fill('password-123')
  await app.getByRole('button', { name: 'Create account' }).click()
  await app.getByRole('button', { name: 'Pay KSh 50 with M-Pesa' }).click()
  await app.getByText('Check your phone').waitFor()
  await app.getByText('Paid. You’re in.').waitFor()
  await app.getByRole('link', { name: 'See the seller' }).click()
  await app.getByText('Kilimani, near the market').waitFor()
  await app.getByRole('link', { name: /^Call/ }).click()
  await app.getByText('Nobody is called from the demo.').waitFor()
  await look('phone-seller-open')

  // A seller adds a product with their own photo.
  await as('Seller')
  await app.getByRole('link', { name: 'Add a product' }).click()
  await app.locator('input[type=file]').setInputFiles(fileURLToPath(new URL('../demo/photos/bicycle-1.jpg', import.meta.url)))
  await app.getByAltText('Photo 1').waitFor()
  await app.getByLabel('Product name').fill('Delivery bicycle')
  await app.getByLabel('Description').fill('Call 0712 345 678')
  await app.getByLabel('Category').selectOption('other')
  await app.getByLabel('How many you have').fill('2')
  await app.getByLabel('Normal price per piece').fill('9000')
  await app.getByLabel('Clearance price per piece').fill('5000')
  await app.getByRole('button', { name: 'List it free' }).click()
  await app.getByText('Leave out phone numbers').waitFor()
  await app.getByLabel('Description').fill('Strong frame, good for deliveries.')
  await app.getByRole('button', { name: 'List it free' }).click()
  await app.getByText('This is your listing, and buyers can see it.').waitFor()
  await look('phone-new-listing')
  await app.evaluate(() => history.back())
  await app.getByRole('heading', { name: 'My stock' }).waitFor()
}

async function desk() {
  const { app, look, as } = await open({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 })
  await app.getByText(`${STOCK.length} listings`).waitFor()
  await app.getByRole('region', { name: 'Closing soon' }).waitFor()
  await look('desk-home')
  await as('Buyer')
  await app.getByLabel('Search stock').fill('towels')
  await app.getByRole('button', { name: 'Search' }).click()
  await app.getByRole('link', { name: /Cotton bath towels/ }).click()
  await app.getByText('Njeri Wholesale Stores').waitFor()
  await app.getByRole('region', { name: 'More in home and kitchen' }).waitFor()
  await app.evaluate(() => scrollTo(0, 0))
  await look('desk-product')
  await as('Admin')
  await app.getByText('TLV9P3F8GA').waitFor()
  await look('desk-admin')
  await app.getByRole('button', { name: 'Approve' }).first().click()
  await app.getByText('TLV9P3F8GA').waitFor({ state: 'detached' })
}

/** Somebody is sent a link to one product. */
async function shared() {
  const { app } = await open({ viewport: { width: 390, height: 844 } }, '/?shared')
  await app.getByRole('heading', { name: STOCK.find((sample) => sample.id === 'slipons')!.title }).waitFor()
}

try {
  await Promise.all([phone(), desk(), shared()])
  assert.deepEqual(problems, [], 'the browser reported errors')
  console.log('Demo walk-through passed')
} catch (error) {
  console.error(`After ${step}:`, error, problems)
  process.exitCode = 1
}
await browser.close()
server.close()
