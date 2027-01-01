import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const css = readFileSync(new URL('../web/styles.css', import.meta.url), 'utf8')

// The Android app runs on phones whose built-in browser dates from 2020. It skips a whole rule or line it does not know,
// which on a real phone took away the side margins and pushed the tab bar off the screen.
test.each([
  ['padding-inline', /padding-(inline|block)/],
  [':is()', /:is\(/],
  [':not() with a list', /:not\([^)]*,/],
  ['dvh without a vh line before it', /(?<!height: 100vh;\s*)min-height: 100dvh/],
])('the styles do not depend on %s', (_name, pattern) => {
  expect(css).not.toMatch(pattern)
})
