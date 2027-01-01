# Clear Marketplace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A web and Android marketplace where sellers list clearance stock free and buyers pay KSh 50 a day to reach them.

**Architecture:** One Fastify server serves a JSON API, photos and the built React app. PostgreSQL holds
everything, photos included. Capacitor packages the same React build as an Android app that calls the API
with a bearer token; the website uses an httpOnly cookie.

**Tech Stack:** Node >=22.18 (runs TypeScript directly), Fastify 5, pg, zod, sharp, React 19, Vite, vitest, Capacitor, Playwright.

**Spec:** docs/superpowers/specs/2027-01-01-clear-marketplace-design.md

## Global Constraints
- Price: KSh 50 per day, 1 to 30 days. Whole shillings only.
- Credit text: "Developed and powered by Pizza Technologies" -> https://pizzatechnologies.dpdns.org
- No secrets in the repository. Locked seller fields never leave the server without access.
- Usable at 360px wide; photos shrunk on the phone before upload.

## Review Focus
1. Safaricom's callback arrives twice, or together with a status check -> days credited once (Task 4).
2. Phone typed as 0712 345 678, +254712..., 712..., 0112... -> same account (Task 2).
3. Buyer pays while still subscribed -> days are added, not overwritten (Task 4).
4. Seller hides a number in the description ("0712-345 678", "o712...") -> refused (Task 3); "500ml x 24, 2000 pieces" -> accepted.
5. Photo from a phone is sideways, huge, HEIC or not an image -> upright and small, or a clear message (Task 3).

## Files
- `server/`: `main.ts` start, `app.ts` wiring, `config.ts` env, `db.ts` pool + migrations, `migrations/*.sql`,
  `phone.ts`, `rules.ts` contact-detail filter, `auth.ts`, `products.ts`, `photos.ts`, `payments.ts`, `mpesa.ts`, `admin.ts`, `pages.ts` share previews
- `shared/`: `catalog.ts` categories, counties, labels, credit, limits
- `web/`: React app (`main.tsx`, `api.ts`, `session.tsx`, `components/`, `pages/`, `styles.css`)
- `test/`: vitest against real PostgreSQL; `e2e/`: Playwright walk-through
- `android/`, `capacitor.config.ts`; `Dockerfile`, `render.yaml`, `README.md`

### Task 1: Skeleton, database, config
`loadConfig(env): Config`, `createDb(url): Db`, `migrate(db)`, `buildApp({config, db, mpesa?}): FastifyInstance`.
- [ ] Test: migrate twice is harmless; GET /api/health -> 200; GET /api/config gives pricePerDay 50 and payments "off"
- [ ] Implement, pass, commit

### Task 2: Accounts
`normalizePhone(input): string | null`; POST register/login/logout/password-reset, GET /api/me, PUT /api/me/seller, DELETE /api/me; `requireUser`, `requireAdmin`.
- [ ] Tests: phone forms collapse to one; duplicate phone 409; wrong password 401 with the same message as unknown phone; cookie and bearer both work; cross-site cookie POST refused; blocked user is signed out; reset code works once; deletion removes products, keeps payments; admin created from env once
- [ ] Implement, pass, commit

### Task 3: Products and photos
GET /api/products, GET /api/products/:id, GET /api/my/products, POST/PATCH/DELETE /api/products, POST /api/photos, GET /photos/:id(/thumb), POST report. `findContactDetails(text): boolean`.
- [ ] Tests: visitor, unsubscribed buyer, subscriber, owner each see exactly the right seller fields, in list and detail; filters and sorts; closed, sold, removed and blocked are hidden; only the owner edits; someone else's photo cannot be attached; number in the text refused; clearance price must be below old price; rotated photo comes out upright
- [ ] Implement, pass, commit

### Task 4: Subscription and M-Pesa
`Mpesa { push(...), query(...) }`, POST /api/payments, GET /api/payments/:id, POST /api/payments/manual, POST /api/mpesa/callback/:secret, `creditPayment(db, id, code)`.
- [ ] Tests: 3 days -> KSh 150 requested; callback unlocks for 72h; duplicate callback credits once; wrong secret 404; wrong amount not credited; cancelled -> failed with a readable reason; lost callback recovered by query; second payment extends; manual code pending until approved; same code refused twice
- [ ] Implement, pass, commit

### Task 5: Admin
GET summary, payments, users, reports; POST approve/reject, block/unblock, verify, reset-code, remove/restore, resolve.
- [ ] Tests: non-admin 403 on every route; each action has its effect
- [ ] Implement, pass, commit

### Task 6: Web app
Pages: Browse, Product, Subscribe, Sign in, Sign up, Reset, Sell (profile), Add/edit product, My products, Account, Admin, About, Terms, Privacy, Not found.
- [ ] Share preview test: /p/:id HTML carries title, price and photo, and no seller detail
- [ ] Playwright walk-through: seller signs up and uploads; visitor sees locked contact; buyer pays and sees the number; admin approves a code. At 360px and 1280px, no sideways scroll.
- [ ] Implement, pass, commit

### Task 7: Android app
- [ ] Capacitor project, icon, splash, back button, no-connection screen, release signing from environment
- [ ] `gradlew assembleDebug` succeeds; the APK contains the web build and the configured server address
- [ ] Commit

### Task 8: Ready to run
- [ ] Dockerfile, render.yaml, CI, README for a non-developer: go live, M-Pesa keys, admin, Android build
- [ ] Container starts against an empty database and passes the walk-through; commit and push
