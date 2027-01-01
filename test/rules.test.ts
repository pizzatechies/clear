import { expect, test } from 'vitest'
import { hasContactDetails } from '../server/rules.ts'

test.each([
  'Call 0712345678',
  'call 0712 345 678 now',
  '0712-345-678',
  '+254 (712) 345 678',
  'whatsapp 254712345678',
  'o712 345 678',
  '07l2345678'.replace('l', '1'),
  '0 7 1 2 3 4 5 6 7 8',
  '712345678',
  '712 345 678',
  'zero seven one two three four five six seven eight',
  'see www.myshop.co.ke',
  'https://example.com/x',
  'myshop.com',
  'wa.me/abc',
  'insta @mamanjeri_shop',
  'mail me shop@example.com',
])('refuses %j', (text) => expect(hasContactDetails(text)).toBe(true))

test.each([
  '500ml x 24, 2000 pieces',
  'Sizes 10, 17, 20, 25, 30, 40',
  'KSh 1,200 down from 1,700 each',
  'Rice 5kg @ 600, 10kg @ 1150',
  'Serial batch 2026-11-30, expires 2027-04-15',
  'Model SM-A155F, 128GB, 50MP camera. Boxed.',
  'One sofa, two chairs and three stools',
  'Packed 12 per carton.Minimum two cartons',
  '',
])('allows %j', (text) => expect(hasContactDetails(text)).toBe(false))
