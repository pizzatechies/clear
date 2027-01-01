// Draws every icon from one shape, so the web app and the Android app always match.
import { mkdir, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

const INK = '#26103a'
const TAG = '#ffd60a'

// A price card on its string, with the old price struck out. Fits a 100 x 100 box.
const card = `
  <g transform="rotate(-14 50 50)">
    <path d="M26 27H86V73H26L8 50Z" fill="${TAG}"/>
    <circle cx="25" cy="50" r="5" fill="${INK}"/>
    <rect x="39" y="35" width="24" height="7" fill="${INK}" opacity=".55"/>
    <path d="M36 43.500 66 33.500" stroke="#cf1040" stroke-width="4"/>
    <rect x="39" y="49" width="39" height="15" fill="${INK}"/>
  </g>`

const icon = (scale, background) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  ${background}
  <g transform="translate(50 50) scale(${scale}) translate(-50 -50)">${card}
  </g>
</svg>`
const rounded = `<rect width="100" height="100" rx="20" fill="${INK}"/>`
const square = `<rect width="100" height="100" fill="${INK}"/>`

const png = (svg, size, file) => sharp(Buffer.from(svg), { density: 600 }).resize(size, size).png().toFile(file)

await writeFile('web/public/icon.svg', icon(0.9, rounded))
await png(icon(0.9, rounded), 192, 'web/public/icon-192.png')
await png(icon(0.9, rounded), 512, 'web/public/icon-512.png')
// Phones crop these to their own shape, so the card stays inside the middle.
await png(icon(0.68, square), 512, 'web/public/icon-maskable-512.png')

const share = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${INK}"/>
  <g transform="translate(330 45) scale(5.4)">${card}</g>
</svg>`
await sharp(Buffer.from(share)).png().toFile('web/public/share.png')

const res = 'android/app/src/main/res'
if (process.argv.includes('--android')) {
  for (const [name, size] of Object.entries({ mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 })) {
    await mkdir(`${res}/mipmap-${name}`, { recursive: true })
    await png(icon(0.9, rounded), size, `${res}/mipmap-${name}/ic_launcher.png`)
    await png(icon(0.9, '<circle cx="50" cy="50" r="50" fill="' + INK + '"/>').replace('scale(0.9)', 'scale(0.78)'), size, `${res}/mipmap-${name}/ic_launcher_round.png`)
    await png(icon(0.6, ''), Math.round(size * 2.25), `${res}/mipmap-${name}/ic_launcher_foreground.png`)
  }
}
