import { z } from 'zod'
import { CATEGORIES, CONDITIONS, COUNTIES, MAX_DAYS, MAX_PHOTOS, SELLER_KINDS, type SellerKind } from '../shared/catalog.ts'
import { normalizePhone } from './phone.ts'
import { hasContactDetails } from './rules.ts'

/** What each form accepts and what it says when something is wrong. Nothing here touches the database, so the demo uses it too. */

const keys = <T extends string>(labels: Record<T, string>) => Object.keys(labels) as T[]

const name = z.string('Enter your name').trim().min(1, 'Enter your name').max(60, 'Use 60 characters or fewer')
const password = z.string('Enter a password').min(8, 'Use at least 8 characters').max(200, 'Use 200 characters or fewer')
const phoneField = (message = 'Enter a Kenyan mobile number, like 0712 345 678') =>
  z.string(message).transform((value, ctx) => {
    const phone = normalizePhone(value)
    if (!phone) ctx.addIssue({ code: 'custom', message })
    return phone ?? z.NEVER
  })

export const Register = z.object({ name, phone: phoneField(), password })
export const Login = z.object({ phone: phoneField(), password: z.string('Enter your password').min(1, 'Enter your password').max(200) })
export const Reset = z.object({ phone: phoneField(), code: z.string('Enter the reset code').trim().min(1, 'Enter the reset code'), password })
export const ChangePassword = z.object({ current: z.string('Enter your current password'), password })
export const SellerProfile = z.object({
  kind: z.enum(Object.keys(SELLER_KINDS) as SellerKind[], 'Choose retailer, wholesaler or individual'),
  name: z.string('Enter the name buyers should see').trim().min(2, 'Enter the name buyers should see').max(80, 'Use 80 characters or fewer'),
  phone: phoneField(),
  whatsapp: z.union([z.literal('').transform(() => null), z.null(), phoneField('Enter a WhatsApp number like 0712 345 678, or leave it empty')]).optional(),
  county: z.enum(COUNTIES, 'Choose your county'),
  area: z.string('Say where buyers can find you').trim().min(2, 'Say where buyers can find you').max(120, 'Use 120 characters or fewer'),
})

const nairobiDay = (offset: number) => new Date(Date.now() + 3 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10)

const NO_CONTACTS = 'Leave out phone numbers, links and handles. Subscribed buyers get your number from your seller profile.'
const shillings = (message: string) =>
  z.number(message).int('Use whole shillings').min(1, message).max(50_000_000, 'That price is too high')
const count = (message: string) => z.number(message).int('Use a whole number').min(1, message).max(10_000_000, 'That number is too high')

export const ProductInput = z
  .object({
    title: z.string('Name the product').trim().min(3, 'Name the product').max(90, 'Use 90 characters or fewer').refine((v) => !hasContactDetails(v), NO_CONTACTS),
    description: z.string('Describe the stock').trim().min(1, 'Describe the stock').max(2000, 'Use 2,000 characters or fewer').refine((v) => !hasContactDetails(v), NO_CONTACTS),
    category: z.enum(keys(CATEGORIES), 'Choose a category'),
    condition: z.enum(keys(CONDITIONS), 'Choose the condition'),
    originalPrice: shillings('Enter the normal price'),
    price: shillings('Enter the clearance price'),
    unit: z.string('Say what one unit is').trim().min(1, 'Say what one unit is').max(20, 'Use 20 characters or fewer').refine((v) => !hasContactDetails(v), NO_CONTACTS),
    quantity: count('Enter how many you have'),
    minOrder: count('Enter the fewest a buyer can take'),
    closesOn: z.iso.date('Choose a closing date').refine((v) => v >= nairobiDay(0), 'Choose today or a later date').refine((v) => v <= nairobiDay(365), 'Choose a date within a year'),
    photos: z.array(z.uuid('A photo did not upload properly. Add it again.')).max(MAX_PHOTOS, `Use up to ${MAX_PHOTOS} photos`),
  })
  .refine((p) => p.price < p.originalPrice, { path: ['price'], error: 'The clearance price must be lower than the normal price' })
  .refine((p) => p.minOrder <= p.quantity, { path: ['minOrder'], error: 'This is more than you have in stock' })

const days = z.number('Choose how many days').int('Choose a whole number of days').min(1, 'Choose at least one day').max(MAX_DAYS, `Choose up to ${MAX_DAYS} days`)
export const Push = z.object({ days, phone: phoneField('Enter the M-Pesa number to charge, like 0712 345 678') })
export const Manual = z.object({
  days,
  code: z
    .string('Enter the M-Pesa code')
    .transform((value) => value.replace(/\s/g, '').toUpperCase())
    .refine((value) => /^[A-Z0-9]{10}$/.test(value), 'An M-Pesa code is 10 letters and numbers, like TAB1X2Y3Z4'),
})
