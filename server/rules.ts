const DIGIT_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']

const GAP = '[\\s\\-._()/*]*'
// 0712345678 or 254712345678 however it is spaced out, and 712345678 written in its usual groups.
const PHONE = new RegExp(`(?<!\\d)(?:\\+?254${GAP}0?|0)${GAP}[17](?:${GAP}\\d){8}(?!\\d)|(?<![\\d.,])[17]\\d{2}[ -]?\\d{3}[ -]?\\d{3}(?![\\d.,]?\\d)`)
const LINK = /https?:|www\.|\bwa\.me\b|\b[a-z0-9-]+\.(?:com|net|org|info|biz|shop|store|africa|me|ke|co\.ke)\b/i
const HANDLE = /@[a-z_][\w.]{2,}/i

/**
 * True when public text would let a buyer skip the subscription and reach the seller anyway.
 * Sellers' real numbers live on their profile, where access is checked.
 */
export function hasContactDetails(text: string): boolean {
  const digits = text
    .toLowerCase()
    .replace(/\b(?:zero|one|two|three|four|five|six|seven|eight|nine)\b/g, (word) => String(DIGIT_WORDS.indexOf(word)))
    .replace(/(?<![a-z])o(?=[\s\-.]*\d)|(?<=\d)o(?=\d)/g, '0')
  return PHONE.test(digits) || LINK.test(text) || HANDLE.test(text)
}
