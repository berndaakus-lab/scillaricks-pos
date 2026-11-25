// Builds every icon from the brand logo:  npm run icons
// Source: public/brand/logo-source.jpg (1080×1080, gold on near-black).
import sharp from 'sharp'
import { mkdirSync, writeFileSync } from 'node:fs'

const SRC = 'public/brand/logo-source.jpg'
const BG = { r: 0, g: 0, b: 0, alpha: 1 }
mkdirSync('public/icons', { recursive: true })

const fit = (size, scale) =>
  sharp(SRC).resize(Math.round(size * scale), Math.round(size * scale))
    .extend({ top: 0, bottom: 0, left: 0, right: 0, background: BG })

async function padded(size, scale, out) {
  const inner = await sharp(SRC).resize(Math.round(size * scale), Math.round(size * scale)).png().toBuffer()
  await sharp({ create: { width: size, height: size, channels: 4, background: BG } })
    .composite([{ input: inner, gravity: 'centre' }]).png().toFile(out)
}

// Normal icons: the logo fills the square.
await sharp(SRC).resize(192, 192).png().toFile('public/icons/icon-192.png')
await sharp(SRC).resize(512, 512).png().toFile('public/icons/icon-512.png')
// Maskable: Android may crop to a circle, so keep the artwork inside the central 72%.
await padded(512, 0.72, 'public/icons/maskable-512.png')
await padded(192, 0.72, 'public/icons/maskable-192.png')
// iOS home screen + browser tab icon.
await sharp(SRC).resize(180, 180).png().toFile('src/app/apple-icon.png')

// Monogram + bottle without the wordmark, for the header and login (square, black background).
const crop = await sharp(SRC).extract({ left: 205, top: 115, width: 740, height: 600 }).png().toBuffer()
const square = await sharp({ create: { width: 740, height: 740, channels: 4, background: BG } })
  .composite([{ input: crop, top: 70, left: 0 }]).png().toBuffer()
await sharp(square).resize(480, 480).png().toFile('public/brand/mark.png')
// Full logo with the name, for the login screen.
await sharp(SRC).resize(720, 720).png().toFile('public/brand/logo.png')

// Favicon: the monogram + bottle (the wordmark is unreadable at tab size).
// icon.png for modern browsers, favicon.ico (16/32/48, PNG-compressed entries) for everything else.
await sharp('public/brand/mark.png').resize(256, 256).png().toFile('src/app/icon.png')
const sizes = [16, 32, 48]
const pngs = await Promise.all(sizes.map(n => sharp('public/brand/mark.png').resize(n, n).png().toBuffer()))
const head = Buffer.alloc(6 + 16 * sizes.length)
head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4)
let offset = head.length
sizes.forEach((n, i) => {
  const e = 6 + 16 * i
  head.writeUInt8(n, e); head.writeUInt8(n, e + 1); head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6)
  head.writeUInt32LE(pngs[i].length, e + 8); head.writeUInt32LE(offset, e + 12)
  offset += pngs[i].length
})
writeFileSync('src/app/favicon.ico', Buffer.concat([head, ...pngs]))

console.log('icons written')
