import type { FastifyInstance } from 'fastify'
import sharp from 'sharp'
import type { Db } from './db.ts'
import { HttpError, parseId } from './http.ts'
import { requireUser } from './auth.ts'

const FULL = 1280
const THUMB = 480

// Each resize already uses several threads; more at once only costs memory on a small server.
sharp.cache(false)
sharp.concurrency(2)

export function photoRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.addContentTypeParser(/^image\//, { parseAs: 'buffer', bodyLimit: 15 * 1024 * 1024 }, (_request, body, done) => done(null, body))

  app.post(
    '/api/photos',
    {
      bodyLimit: 15 * 1024 * 1024,
      config: { rateLimit: { max: 120, timeWindow: '1 hour', keyGenerator: (request) => `photos:${request.user?.id ?? request.ip}` } },
    },
    async (request) => {
      const user = requireUser(request)
      if (!user.seller) throw new HttpError(403, 'Set up your seller profile first')
      const unreadable = new HttpError(400, 'That file could not be read as a photo. Use a JPG or PNG.', 'photos')
      if (!Buffer.isBuffer(request.body) || /svg/i.test(request.headers['content-type'] ?? '')) throw unreadable

      let full: Buffer
      let thumb: Buffer
      try {
        // rotate() applies the camera's orientation; everything else the camera recorded, location included, is dropped.
        const image = sharp(request.body, { limitInputPixels: 60_000_000 }).rotate().flatten({ background: '#fff' })
        full = await image.clone().resize(FULL, FULL, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 76, mozjpeg: true }).toBuffer()
        thumb = await sharp(full).resize(THUMB, THUMB, { fit: 'cover', position: 'attention' }).jpeg({ quality: 70, mozjpeg: true }).toBuffer()
      } catch {
        throw unreadable
      }

      await db.query(`delete from photos where owner_id = $1 and product_id is null and created_at < now() - interval '1 day'`, [user.id])
      const [row] = await db.query<{ id: string }>('insert into photos (owner_id, full_size, thumb) values ($1, $2, $3) returning id', [
        user.id,
        full,
        thumb,
      ])
      return { id: row!.id }
    },
  )

  for (const [path, column] of [['/photos/:id', 'full_size'], ['/photos/:id/thumb', 'thumb']] as const) {
    app.get(path, async (request, reply) => {
      const [row] = await db.query<{ data: Buffer }>(`select ${column} as data from photos where id = $1`, [parseId(request.params)])
      if (!row) throw new HttpError(404, 'Photo not found')
      // A photo's address is new every time its content is, so it can be kept for good.
      return reply.type('image/jpeg').header('cache-control', 'public, max-age=31536000, immutable').send(row.data)
    })
  }
}
