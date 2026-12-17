// public/icon.svg -> icon-180/192/512.png  (npm run icons)
import { readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

const root = new URL('../public/', import.meta.url)
const svg = await readFile(new URL('icon.svg', root))
for (const size of [180, 192, 512]) {
  const png = await sharp(svg, { density: 72 * (size / 512) * 2 })
    .resize(size, size)
    .flatten({ background: '#5865f2' })
    .png()
    .toBuffer()
  await writeFile(new URL(`icon-${size}.png`, root), png)
  console.log(`icon-${size}.png`)
}
