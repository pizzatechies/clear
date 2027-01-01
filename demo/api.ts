import { createDemo } from './server.ts'

/** Takes the place of web/api.ts in the demo build: the same calls, answered inside the page. */
export * from '../web/api.ts'

/** Where the demo is published, so that a shared listing opens the demo on that listing. */
const DEMO_URL = import.meta.env.VITE_DEMO_URL ?? location.href.replace(/#.*/, '')

export const demo = createDemo()
const uploads = new Map<string, string>()

const ask = window.fetch.bind(window)
window.fetch = async (input, init) => {
  if (typeof input !== 'string' || !input.startsWith('/api/')) return ask(input, init)
  const { method = 'GET', body } = init ?? {}
  // Long enough to see that something is happening, as on a good phone connection.
  await new Promise((done) => setTimeout(done, method === 'GET' ? 120 : 350))
  if (input === '/api/photos') {
    const id = crypto.randomUUID()
    uploads.set(id, URL.createObjectURL(body as Blob))
    return Response.json({ id })
  }
  const answer = await demo.handle(method, input, typeof body === 'string' ? JSON.parse(body) : undefined)
  return Response.json(answer.body, { status: answer.status })
}

export const photoUrl = (id: string, size: 'full' | 'thumb' = 'full') => uploads.get(id) ?? `photos/${id}${size === 'thumb' ? '-thumb' : ''}.jpg`
export const listingUrl = (id: string) => `${DEMO_URL}#p-${id}`
