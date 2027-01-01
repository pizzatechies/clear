/** Names, limits and prices that the server and the screens must agree on. */

export const APP_NAME = 'Clear'
export const PRICE_PER_DAY = 50
export const MAX_DAYS = 30
export const MAX_PHOTOS = 6
export const CREDIT = {
  text: 'Developed and powered by',
  name: 'Pizza Technologies',
  url: 'https://pizzatechnologies.dpdns.org',
}

export const SELLER_KINDS = {
  retailer: 'Retailer',
  wholesaler: 'Wholesaler',
  individual: 'Individual',
} as const
export type SellerKind = keyof typeof SELLER_KINDS

export const CATEGORIES = {
  food: 'Food and drinks',
  clothing: 'Clothes and textiles',
  shoes: 'Shoes and bags',
  electronics: 'Phones and electronics',
  home: 'Home and kitchen',
  furniture: 'Furniture',
  beauty: 'Beauty and personal care',
  baby: 'Baby and kids',
  hardware: 'Hardware and building',
  farm: 'Farm and garden',
  auto: 'Vehicles and spares',
  office: 'Books and office',
  other: 'Everything else',
} as const
export type Category = keyof typeof CATEGORIES

export const CONDITIONS = {
  new: 'New',
  open_box: 'Opened, unused',
  used: 'Used',
  damaged: 'Damaged or faulty',
} as const
export type Condition = keyof typeof CONDITIONS

export const SORTS = {
  newest: 'Newest first',
  discount: 'Biggest discount',
  price: 'Lowest price',
  closing: 'Closing soonest',
} as const
export type Sort = keyof typeof SORTS

export const REPORT_REASONS = {
  fake: 'It looks fake or a scam',
  sold: 'It is already sold',
  wrong: 'The details or price are wrong',
  banned: 'It is illegal or unsafe to sell',
  other: 'Something else',
} as const
export type ReportReason = keyof typeof REPORT_REASONS

export const COUNTIES = [
  'Baringo', 'Bomet', 'Bungoma', 'Busia', 'Elgeyo-Marakwet', 'Embu', 'Garissa', 'Homa Bay', 'Isiolo', 'Kajiado',
  'Kakamega', 'Kericho', 'Kiambu', 'Kilifi', 'Kirinyaga', 'Kisii', 'Kisumu', 'Kitui', 'Kwale', 'Laikipia', 'Lamu',
  'Machakos', 'Makueni', 'Mandera', 'Marsabit', 'Meru', 'Migori', 'Mombasa', "Murang'a", 'Nairobi', 'Nakuru', 'Nandi',
  'Narok', 'Nyamira', 'Nyandarua', 'Nyeri', 'Samburu', 'Siaya', 'Taita-Taveta', 'Tana River', 'Tharaka-Nithi',
  'Trans Nzoia', 'Turkana', 'Uasin Gishu', 'Vihiga', 'Wajir', 'West Pokot',
] as const

/** KSh 1,250 */
export function ksh(amount: number): string {
  return `KSh ${amount.toLocaleString('en-KE')}`
}

export function percentOff(original: number, clearance: number): number {
  return Math.floor(((original - clearance) / original) * 100)
}
