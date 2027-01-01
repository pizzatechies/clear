import type { Category, Condition, ReportReason, SellerKind } from '../shared/catalog.ts'

export type SellerProfile = {
  kind: SellerKind
  name: string
  phone: string
  whatsapp: string | null
  county: string
  area: string
  verified: boolean
}

export type User = {
  id: string
  name: string
  phone: string
  isAdmin: boolean
  accessUntil: string | null
  hasAccess: boolean
  seller: SellerProfile | null
}

export type Config = {
  pricePerDay: number
  payments:
    | { mode: 'off' }
    | { mode: 'stk' }
    | { mode: 'manual'; kind: 'till' | 'paybill'; number: string; account: string | null; name: string | null }
  supportPhone: string | null
  androidUrl: string | null
}

export type Card = {
  id: string
  title: string
  category: Category
  condition: Condition
  originalPrice: number
  price: number
  percentOff: number
  unit: string
  quantity: number
  minOrder: number
  closesOn: string
  listedAt: string
  status: 'active' | 'closed' | 'sold' | 'removed'
  photo: string | null
  kind: SellerKind
  county: string
  verified: boolean
}

export type Product = Card & {
  description: string
  photos: string[]
  mine: boolean
  seller:
    | { locked: true; kind: SellerKind; county: string; verified: boolean }
    | { locked: false; kind: SellerKind; county: string; verified: boolean; name: string; phone: string; whatsapp: string | null; area: string }
}

export type Payment = {
  id: string
  method: 'stk' | 'manual'
  days: number
  amount: number
  status: 'pending' | 'paid' | 'failed'
  code: string | null
  reason: string | null
  createdAt: string
}

export type Report = {
  id: string
  reason: ReportReason
  details: string
  createdAt: string
  productId: string
  title: string
  status: Card['status']
  sellerName: string
  sellerId: string
  reporter: string
}
