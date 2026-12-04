import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'

/** Seeded, so the diorama looks the same on every load. */
function mulberry32(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function canvasTexture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** A flat base colour scattered with small flecks; tiles seamlessly. */
export function speckleTexture(options: {
  base: string
  flecks: readonly string[]
  count: number
  fleckSize: number
  repeat: [number, number]
  seed: number
}): CanvasTexture {
  const { base, flecks, count, fleckSize, repeat, seed } = options
  const size = 512
  const texture = canvasTexture(size, size, (g) => {
    const random = mulberry32(seed)
    g.fillStyle = base
    g.fillRect(0, 0, size, size)
    for (let i = 0; i < count; i++) {
      const x = random() * size
      const y = random() * size
      const w = fleckSize * (0.5 + random())
      const h = fleckSize * (0.5 + random())
      g.fillStyle = flecks[Math.floor(random() * flecks.length)]
      g.globalAlpha = 0.35 + random() * 0.5
      // Draw wrapped copies so flecks crossing an edge continue on the other side.
      for (const dx of [-size, 0, size]) {
        for (const dy of [-size, 0, size]) g.fillRect(x + dx, y + dy, w, h)
      }
    }
  })
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.repeat.set(...repeat)
  texture.anisotropy = 8
  return texture
}

/** A radial fade from `inner` to `outer`. */
export function radialTexture(inner: string, outer: string, innerStop = 0): CanvasTexture {
  const size = 256
  return canvasTexture(size, size, (g) => {
    const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    gradient.addColorStop(innerStop, inner)
    gradient.addColorStop(1, outer)
    g.fillStyle = gradient
    g.fillRect(0, 0, size, size)
  })
}
