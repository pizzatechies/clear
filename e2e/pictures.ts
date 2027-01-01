import sharp from 'sharp'

// Plain drawings standing in for sellers' photos.
const scene = (background: string, floor: string, goods: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
  <rect width="400" height="400" fill="${background}"/><rect y="280" width="400" height="120" fill="${floor}"/>${goods}</svg>`
const many = (n: number, draw: (i: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join('')

export const PICTURES = {
  flour: scene('#cfe0ea', '#9d7b58', many(6, (i) => {
    const x = 50 + (i % 3) * 102, y = i < 3 ? 175 : 75
    return `<rect x="${x}" y="${y}" width="92" height="120" rx="6" fill="#f7f3e6"/><rect x="${x}" y="${y + 30}" width="92" height="46" fill="#1f6fb5"/><circle cx="${x + 46}" cy="${y + 53}" r="15" fill="#f4c430"/><path d="M${x} ${y + 12}h92" stroke="#c9c2a8" stroke-width="3"/>`
  })),
  basins: scene('#f0d9c6', '#7e8b96', many(7, (i) => `<path d="M${90 + i * 3} ${300 - i * 30}h${220 - i * 6}l-26 44h-${168 - i * 6}z" fill="${['#d6336c', '#1c7ed6', '#37b24d', '#f59f00'][i % 4]}"/><ellipse cx="200" cy="${300 - i * 30}" rx="${110 - i * 3}" ry="13" fill="${['#a61e4d', '#1864ab', '#2b8a3e', '#e67700'][i % 4]}"/>`)),
  shoes: scene('#dfe6df', '#b98f62', many(4, (i) => {
    const x = 40 + (i % 2) * 165, y = 120 + Math.floor(i / 2) * 110
    return `<path d="M${x} ${y}c20 18 45 8 55-6 22 34 52 40 92 46 10 2 10 26 2 30H${x - 4}c-6-22-6-50 4-70z" transform="scale(.86) translate(${x * 0.16} ${y * 0.16})" fill="#25242b"/><path d="M${x - 6} ${y + 66}h164" stroke="#f1f1ec" stroke-width="11" transform="translate(4 -3)"/>`
  })),
  tiles: scene('#dcd3c3', '#8d8f94', many(16, (i) => `<rect x="${52 + (i % 4) * 75}" y="${40 + Math.floor(i / 4) * 75}" width="71" height="71" fill="${i % 2 ^ Math.floor(i / 4) % 2 ? '#5e8f8c' : '#e9e4d6'}"/><path d="M${60 + (i % 4) * 75} ${100 + Math.floor(i / 4) * 75}l40-50" stroke="#fff" stroke-width="2" opacity=".5"/>`)),
  sofa: scene('#e6dccb', '#6d4f3a', `<rect x="62" y="130" width="276" height="120" rx="22" fill="#8a4b2f"/><rect x="36" y="180" width="60" height="120" rx="20" fill="#75402a"/><rect x="304" y="180" width="60" height="120" rx="20" fill="#75402a"/><rect x="90" y="212" width="110" height="62" rx="12" fill="#a55c3a"/><rect x="202" y="212" width="110" height="62" rx="12" fill="#a55c3a"/><path d="M76 300v24M324 300v24" stroke="#2c1c14" stroke-width="12"/>`),
  radio: scene('#c9d3e6', '#3b3f4a', `<rect x="56" y="130" width="288" height="170" rx="18" fill="#17181d"/><circle cx="128" cy="215" r="54" fill="#2e3038"/><circle cx="128" cy="215" r="24" fill="#555864"/><circle cx="272" cy="215" r="54" fill="#2e3038"/><circle cx="272" cy="215" r="24" fill="#555864"/><rect x="172" y="152" width="56" height="26" fill="#3ddc97"/><path d="M110 130c0-60 180-60 180 0" fill="none" stroke="#17181d" stroke-width="12"/>`),
  dresses: scene('#f1e3ea', '#a58a74', `<path d="M30 70h340" stroke="#555" stroke-width="8"/>${many(5, (i) => `<path d="M${62 + i * 66} 72v22l-22 16 12 30-20 130h66l-20-130 12-30-22-16" fill="${['#e8590c', '#5f3dc4', '#0b7285', '#c2255c', '#2b8a3e'][i]}"/>`)}`),
}

export const jpeg = (name: keyof typeof PICTURES, width = 1600) => sharp(Buffer.from(PICTURES[name]), { density: 300 }).resize(width).jpeg({ quality: 90 }).toBuffer()
