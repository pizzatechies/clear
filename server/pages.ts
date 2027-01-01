import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import fastifyStatic from '@fastify/static'
import type { FastifyInstance, FastifyReply } from 'fastify'
import { APP_NAME, ksh, percentOff } from '../shared/catalog.ts'
import type { Config } from './config.ts'
import type { Db } from './db.ts'
import { HttpError, parseId } from './http.ts'
import { FROM, PUBLIC } from './products.ts'

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)

type Meta = { title: string; description: string; url: string; image: string }

const tags = ({ title, description, url, image }: Meta) => `<title>${escape(title)}</title>
    <meta name="description" content="${escape(description)}">
    <link rel="canonical" href="${escape(url)}">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="${APP_NAME}">
    <meta property="og:title" content="${escape(title)}">
    <meta property="og:description" content="${escape(description)}">
    <meta property="og:url" content="${escape(url)}">
    <meta property="og:image" content="${escape(image)}">
    <meta name="twitter:card" content="summary_large_image">`

/** Serves the built web app, with a proper preview when a product link is shared on WhatsApp. */
export async function pageRoutes(app: FastifyInstance, { db, config, webDir }: { db: Db; config: Config; webDir: string }) {
  const html = readFileSync(join(webDir, 'index.html'), 'utf8')
  const home: Omit<Meta, 'url'> = {
    title: `${APP_NAME}: clearance stock straight from the seller`,
    description: 'Retailers, wholesalers and individuals clearing stock across Kenya. Deal with the seller directly, with no broker.',
    image: `${config.publicUrl}/share.png`,
  }
  const send = (reply: FastifyReply, status: number, meta: Meta) =>
    reply.status(status).type('text/html; charset=utf-8').header('cache-control', 'no-cache').send(html.replace('<!--meta-->', () => tags(meta)))

  await app.register(fastifyStatic, {
    root: webDir,
    index: false,
    wildcard: false,
    cacheControl: false,
    setHeaders: (reply, path) => void reply.header('cache-control', path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600'),
  })

  app.get('/p/:id', async (request, reply) => {
    const url = `${config.publicUrl}/p/${(request.params as { id: string }).id}`
    let id: string
    try {
      id = parseId(request.params)
    } catch {
      return send(reply, 404, { ...home, url })
    }
    const [row] = await db.query<{ title: string; price: number; original_price: number; county: string; photo: string | null }>(
      `select p.title, p.price, p.original_price, s.county, (select id from photos where product_id = p.id order by position limit 1) as photo
       ${FROM} where p.id = $1 and ${PUBLIC}`,
      [id],
    )
    if (!row) return send(reply, 404, { ...home, url })
    return send(reply, 200, {
      title: `${row.title}, ${ksh(row.price)}`,
      description: `${percentOff(row.original_price, row.price)}% off, was ${ksh(row.original_price)}. In ${row.county}. Deal with the seller directly on ${APP_NAME}.`,
      url,
      image: row.photo ? `${config.publicUrl}/photos/${row.photo}` : home.image,
    })
  })

  app.get('/*', async (request, reply) => {
    const path = request.url.split('?')[0]!
    // Something that looks like a file or an API call was asked for by mistake, not by a person.
    if (path.startsWith('/api/') || path.startsWith('/photos/') || /\.\w+$/.test(path)) throw new HttpError(404, 'Not found')
    return send(reply, 200, { ...home, url: `${config.publicUrl}${path}` })
  })
}
