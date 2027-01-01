import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import Fastify, { type FastifyError } from 'fastify'
import { adminRoutes } from './admin.ts'
import { accountRoutes, ensureAdmin } from './auth.ts'
import type { Config } from './config.ts'
import type { Db } from './db.ts'
import { HttpError } from './http.ts'
import { createMpesa, type Mpesa } from './mpesa.ts'
import { pageRoutes } from './pages.ts'
import { paymentRoutes } from './payments.ts'
import { photoRoutes } from './photos.ts'
import { productRoutes } from './products.ts'

export type Deps = { config: Config; db: Db; mpesa?: Mpesa; webDir?: string; logger?: boolean }

export async function buildApp({ config, db, webDir, logger = true, ...deps }: Deps) {
  const mpesa = deps.mpesa ?? (config.mpesa ? createMpesa(config.mpesa, config.publicUrl) : null)

  const app = Fastify({
    logger: logger && { level: 'info', redact: ['req.headers.authorization', 'req.headers.cookie'] },
    // Hosts such as Render and Railway sit in front of the server as one proxy. Anything further out is hearsay.
    trustProxy: (_address, hop) => hop === 0,
    bodyLimit: 200 * 1024,
  })

  app.setErrorHandler((error: FastifyError | HttpError, request, reply) => {
    if (error instanceof HttpError) return reply.status(error.status).send({ error: error.message, field: error.field })
    const status = error.statusCode ?? 500
    if (status === 429) return reply.status(429).send({ error: 'Too many tries. Wait a few minutes and try again.' })
    if (status === 413) return reply.status(413).send({ error: 'That is too large to send' })
    if (status < 500) return reply.status(status).send({ error: 'The request was not understood' })
    request.log.error(error)
    return reply.status(500).send({ error: 'Something went wrong on our side. Try again.' })
  })

  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    // The Android app shows photos from this server inside its own screens.
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
  await app.register(cors, {
    origin: config.appOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['content-type', 'authorization', 'x-clear-app'],
  })
  await app.register(cookie)
  await app.register(rateLimit, { global: false })

  app.addHook('onSend', async (request, reply) => {
    if (request.url.startsWith('/api/')) reply.header('cache-control', 'no-store')
  })

  app.get('/api/health', async () => {
    await db.query('select 1')
    return { ok: true }
  })

  app.get('/api/config', async () => ({
    pricePerDay: config.pricePerDay,
    payments: mpesa ? { mode: 'stk' } : config.manual ? { mode: 'manual', ...config.manual } : { mode: 'off' },
    supportPhone: config.supportPhone,
    androidUrl: config.androidUrl,
  }))

  accountRoutes(app, { db, config })
  photoRoutes(app, { db })
  productRoutes(app, { db })
  paymentRoutes(app, { db, config, mpesa })
  adminRoutes(app, { db })
  if (webDir) await pageRoutes(app, { db, config, webDir })

  app.setNotFoundHandler((_request, reply) => reply.status(404).send({ error: 'Not found' }))

  await ensureAdmin(db, config)
  return app
}
