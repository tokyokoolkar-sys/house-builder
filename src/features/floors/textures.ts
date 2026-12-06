// Four seeded floor textures. Each covers exactly one metre and tiles seamlessly,
// so UVs in metres (see triangulate.ts) give real-scale floors.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import type { FloorFinishKind } from '../../core/types'

/** pixels per metre: 2 mm each */
const SIZE = 512
const THUMB = 96

/** Seeded, so every load paints the same floors. Same generator as src/scene/textures.ts. */
function mulberry32(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Runs draw at the offsets that make content crossing a tile edge continue on the other side. */
function wrapped(draw: (dx: number, dy: number) => void): void {
  for (const dx of [-SIZE, 0, SIZE]) {
    for (const dy of [-SIZE, 0, SIZE]) draw(dx, dy)
  }
}

function drawOak(g: CanvasRenderingContext2D): void {
  const random = mulberry32(3)
  const boards = 5
  const height = SIZE / boards
  for (let row = 0; row < boards; row++) {
    const top = row * height
    // Each board a little different, as real planks are.
    g.fillStyle = `hsl(${28 + random() * 6} 42% ${52 + random() * 8}%)`
    g.fillRect(0, top, SIZE, height)

    g.strokeStyle = 'rgb(120 78 40 / 0.22)'
    g.lineWidth = 1.2
    for (let line = 0; line < 7; line++) {
      const y0 = top + height * (0.1 + random() * 0.8)
      const amplitude = height * 0.08 * random()
      const phase = random() * Math.PI * 2
      const waves = 1 + (line % 2)
      wrapped((dx) => {
        g.beginPath()
        for (let x = 0; x <= SIZE; x += 8) {
          const y = y0 + Math.sin((x / SIZE) * Math.PI * 2 * waves + phase) * amplitude
          if (x === 0) g.moveTo(x + dx, y)
          else g.lineTo(x + dx, y)
        }
        g.stroke()
      })
    }

    // One butt joint per board, at a random place along it.
    const joint = random() * SIZE
    g.fillStyle = 'rgb(70 44 22 / 0.55)'
    wrapped((dx) => g.fillRect(joint + dx, top, 2, height))
    g.fillStyle = 'rgb(90 56 30 / 0.5)'
    g.fillRect(0, top, SIZE, 2)
  }
}

function drawTile(g: CanvasRenderingContext2D): void {
  const random = mulberry32(5)
  // 0.5 m squares: two per metre.
  const cell = SIZE / 2
  g.fillStyle = '#e8dcc6'
  g.fillRect(0, 0, SIZE, SIZE)
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      const x = i * cell
      const y = j * cell
      // Glaze varies a little from tile to tile.
      g.fillStyle = `rgb(255 250 240 / ${random() * 0.14})`
      g.fillRect(x, y, cell, cell)
      g.strokeStyle = '#b6a183'
      g.lineWidth = 6
      g.strokeRect(x + 3, y + 3, cell - 6, cell - 6)
    }
  }
}

function drawStone(g: CanvasRenderingContext2D): void {
  const random = mulberry32(7)
  // A jittered lattice of 4 × 4 corners per metre; flagstones are the quads between them.
  const N = 4
  const cell = SIZE / N
  const corner: { x: number; z: number }[][] = []
  for (let i = 0; i < N; i++) {
    corner.push([])
    for (let j = 0; j < N; j++) {
      corner[i].push({
        x: i * cell + (random() - 0.5) * cell * 0.56,
        z: j * cell + (random() - 0.5) * cell * 0.56,
      })
    }
  }
  // Index N is corner 0 one tile over, so the lattice closes without a seam.
  const at = (i: number, j: number) => ({
    x: corner[i % N][j % N].x + Math.floor(i / N) * SIZE,
    z: corner[i % N][j % N].z + Math.floor(j / N) * SIZE,
  })

  g.fillStyle = '#b7a68c'
  g.fillRect(0, 0, SIZE, SIZE)
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const quad = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
      const shade = random()
      const fill = shade > 0.5 ? `rgb(255 248 232 / ${(shade - 0.5) * 0.3})` : `rgb(70 52 32 / ${(0.5 - shade) * 0.28})`
      wrapped((dx, dy) => {
        g.beginPath()
        quad.forEach(({ x, z }, k) => (k === 0 ? g.moveTo(x + dx, z + dy) : g.lineTo(x + dx, z + dy)))
        g.closePath()
        g.fillStyle = '#b7a68c'
        g.fill()
        g.fillStyle = fill
        g.fill()
        g.strokeStyle = 'rgb(90 72 50 / 0.6)'
        g.lineWidth = 4
        g.stroke()
      })
    }
  }
}

function drawConcrete(g: CanvasRenderingContext2D): void {
  const random = mulberry32(11)
  g.fillStyle = '#c8bfae'
  g.fillRect(0, 0, SIZE, SIZE)
  const flecks = ['#a99f8e', '#d9d1c2', '#b8ae9c']
  for (let i = 0; i < 2600; i++) {
    const x = random() * SIZE
    const y = random() * SIZE
    const w = 1 + random() * 2.5
    const h = 1 + random() * 2.5
    g.fillStyle = flecks[Math.floor(random() * flecks.length)]
    g.globalAlpha = 0.35 + random() * 0.45
    wrapped((dx, dy) => g.fillRect(x + dx, y + dy, w, h))
  }
  g.globalAlpha = 1
}

const DRAW: Record<FloorFinishKind, (g: CanvasRenderingContext2D) => void> = {
  oak: drawOak,
  tile: drawTile,
  stone: drawStone,
  concrete: drawConcrete,
  // Stand-ins until the v6 textures land.
  carpet: drawConcrete,
  herringbone: drawOak,
}

const canvases = new Map<FloorFinishKind, HTMLCanvasElement>()
const textures = new Map<FloorFinishKind, CanvasTexture>()
const thumbnails = new Map<FloorFinishKind, string>()

function canvasFor(material: FloorFinishKind): HTMLCanvasElement {
  let canvas = canvases.get(material)
  if (!canvas) {
    canvas = document.createElement('canvas')
    canvas.width = canvas.height = SIZE
    DRAW[material](canvas.getContext('2d')!)
    canvases.set(material, canvas)
  }
  return canvas
}

/** Built on first use, so importing this file touches no DOM. */
export function floorTexture(material: FloorFinishKind): CanvasTexture {
  let texture = textures.get(material)
  if (!texture) {
    texture = new CanvasTexture(canvasFor(material))
    texture.colorSpace = SRGBColorSpace
    texture.wrapS = texture.wrapT = RepeatWrapping
    texture.anisotropy = 8
    textures.set(material, texture)
  }
  return texture
}

/** A small preview of the same texture, for the material swatches. */
export function floorThumbnail(material: FloorFinishKind): string {
  let url = thumbnails.get(material)
  if (!url) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = THUMB
    canvas.getContext('2d')!.drawImage(canvasFor(material), 0, 0, THUMB, THUMB)
    url = canvas.toDataURL('image/png')
    thumbnails.set(material, url)
  }
  return url
}
