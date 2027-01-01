/** Any common way of writing a Kenyan mobile number -> 2547XXXXXXXX / 2541XXXXXXXX, or null. */
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/[\s\-().]/g, '').replace(/^\+/, '')
  const match = /^(?:254)?0?([17]\d{8})$/.exec(digits)
  return match ? `254${match[1]}` : null
}
