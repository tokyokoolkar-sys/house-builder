// A seeded shingle texture for the gable slopes: rows of tiles, each a slightly
// different light tone, so the terracotta colour reads as roof, not paint.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'

const SIZE = 256
const COLUMNS = 4
const ROWS = 8
const SEED = 23

/** Seeded, so the roof looks the same on every load. */
function mulberry32(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Drawn white, so the material's colour tints it. Tiles wrap seamlessly. */
export function shingleTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const g = canvas.getContext('2d')!
  const random = mulberry32(SEED)
  const tileW = SIZE / COLUMNS
  const tileH = SIZE / ROWS

  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, SIZE, SIZE)
  for (let row = 0; row < ROWS; row++) {
    // Every other row is offset by half a tile, as on a real roof.
    const offset = row % 2 ? tileW / 2 : 0
    for (let col = -1; col <= COLUMNS; col++) {
      const x = col * tileW + offset
      const y = row * tileH
      const tone = Math.round(206 + random() * 49)
      g.fillStyle = `rgb(${tone}, ${tone}, ${tone})`
      g.fillRect(x + 1, y + 1, tileW - 2, tileH - 2)
      // The shadow line under each tile.
      g.fillStyle = 'rgb(90, 90, 90)'
      g.fillRect(x, y + tileH - 3, tileW, 3)
    }
  }

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.anisotropy = 8
  return texture
}
