import { expect, test } from 'vitest'
import { listed } from '../web/format.ts'

const now = Date.parse('2027-01-20T12:00:00Z')
const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString()

test.each([
  [0, 'Listed just now'],
  [-3, 'Listed just now'], // a phone whose clock is slow
  [1, 'Listed 1 minute ago'],
  [59, 'Listed 59 minutes ago'],
  [60, 'Listed 1 hour ago'],
  [23 * 60 + 59, 'Listed 23 hours ago'],
  [24 * 60, 'Listed yesterday'],
  [48 * 60, 'Listed 2 days ago'],
  [13 * 24 * 60, 'Listed 13 days ago'],
  [30 * 24 * 60, 'Listed 21 Dec 2026'],
])('%i minutes after listing: %s', (minutes, words) => expect(listed(ago(minutes), now)).toBe(words))
