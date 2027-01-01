export { ksh } from '../shared/catalog.ts'

/** 254712345678 -> 0712 345 678 */
export function showPhone(phone: string): string {
  return phone.replace(/^254(\d{3})(\d{3})(\d{3})$/, '0$1 $2 $3')
}

const nairobiToday = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10)

export function dayFromNow(offset: number): string {
  return new Date(Date.parse(nairobiToday()) + offset * 86_400_000).toISOString().slice(0, 10)
}

export function daysUntil(date: string): number {
  return Math.round((Date.parse(date) - Date.parse(nairobiToday())) / 86_400_000)
}

export function closing(date: string): string {
  const days = daysUntil(date)
  if (days < 0) return 'Closed'
  if (days === 0) return 'Closes today'
  if (days === 1) return 'Closes tomorrow'
  if (days <= 21) return `Closes in ${days} days`
  return `Closes ${new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`
}

export function listed(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  const ago = (n: number, unit: string) => `Listed ${n} ${unit}${n === 1 ? '' : 's'} ago`
  if (minutes < 1) return 'Listed just now'
  if (hours < 1) return ago(minutes, 'minute')
  if (days < 1) return ago(hours, 'hour')
  if (days === 1) return 'Listed yesterday'
  if (days < 14) return ago(days, 'day')
  return `Listed ${new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' })}`
}

export function showTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Nairobi' })
}

/** 480 packets, 1 box, 20 kg */
export function amount(quantity: number, unit: string): string {
  const number = quantity.toLocaleString('en-KE')
  if (quantity === 1 || !/^[a-z]+$/i.test(unit) || /^(kg|g|l|ml|m|dozen|pcs)$/i.test(unit) || /s$/i.test(unit)) return `${number} ${unit}`
  return `${number} ${unit}${/(x|ch|sh)$/i.test(unit) ? 'es' : 's'}`
}

export const dayCount = (days: number) => (days === 1 ? '1 day' : `${days} days`)

/** Only ever send people to a page of this app after they sign in. */
export function safeNext(next: string | null): string {
  return next && /^\/(?![/\\])/.test(next) ? next : '/'
}
