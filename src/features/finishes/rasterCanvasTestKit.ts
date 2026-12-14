// A small 2D canvas for node tests that need the pixels a pattern draws (the drawn pattern's mean, v31): solid
// fillRect and stroked polylines, antialiased by pixel coverage and laid over what is there by their alpha, and
// getImageData / putImageData. Enough for the brick, oak and shingle patterns; other calls do nothing.

type RGBA = [number, number, number, number]

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return [f(0) * 255, f(8) * 255, f(4) * 255]
}

/** A CSS colour as the patterns write them (#rrggbb, rgb() with spaces or commas and an optional alpha, hsl()). */
export function parseColor(css: string): RGBA {
  const value = css.trim()
  if (value.startsWith('#')) return [parseInt(value.slice(1, 3), 16), parseInt(value.slice(3, 5), 16), parseInt(value.slice(5, 7), 16), 1]
  const match = /^(rgb|hsl)a?\((.*)\)$/.exec(value)
  if (!match) throw new Error(`rasterCanvas: cannot read the colour ${css}`)
  const parts = match[2].split(/[\s,/]+/).filter(Boolean)
  const alpha = parts[3] === undefined ? 1 : parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3])
  if (match[1] === 'rgb') return [parseFloat(parts[0]), parseFloat(parts[1]), parseFloat(parts[2]), alpha]
  const [r, g, b] = hslToRgb(parseFloat(parts[0]), parseFloat(parts[1]) / 100, parseFloat(parts[2]) / 100)
  return [r, g, b, alpha]
}

const segmentDistance = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax
  const dy = by - ay
  const length2 = dx * dx + dy * dy
  const t = length2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length2)) : 0
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/** A context drawing into a size x size picture of its own, opaque black to begin with. */
export function rasterContext(size: number): CanvasRenderingContext2D {
  const pixels = new Float32Array(size * size * 3)
  let paths: [number, number][][] = []
  const state = { fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1 }

  const blend = (i: number, colour: RGBA, cover: number) => {
    const a = colour[3] * cover
    if (a <= 0) return
    for (let c = 0; c < 3; c++) pixels[i * 3 + c] = pixels[i * 3 + c] * (1 - a) + colour[c] * a
  }

  const context = {
    fillRect(x: number, y: number, w: number, h: number) {
      const colour = parseColor(state.fillStyle)
      for (let py = Math.max(0, Math.floor(y)); py < Math.min(size, Math.ceil(y + h)); py++) {
        const coverY = Math.min(py + 1, y + h) - Math.max(py, y)
        for (let px = Math.max(0, Math.floor(x)); px < Math.min(size, Math.ceil(x + w)); px++) {
          const coverX = Math.min(px + 1, x + w) - Math.max(px, x)
          blend(py * size + px, colour, coverX * coverY)
        }
      }
    },
    beginPath() {
      paths = []
    },
    moveTo(x: number, y: number) {
      paths.push([[x, y]])
    },
    lineTo(x: number, y: number) {
      if (paths.length === 0) paths.push([])
      paths[paths.length - 1].push([x, y])
    },
    stroke() {
      const colour = parseColor(state.strokeStyle)
      const half = state.lineWidth / 2
      const segments: [number, number, number, number][] = []
      for (const path of paths) for (let k = 1; k < path.length; k++) segments.push([...path[k - 1], ...path[k]])
      if (segments.length === 0) return
      const xs = segments.flatMap((s) => [s[0], s[2]])
      const ys = segments.flatMap((s) => [s[1], s[3]])
      const x0 = Math.max(0, Math.floor(Math.min(...xs) - half - 1))
      const x1 = Math.min(size, Math.ceil(Math.max(...xs) + half + 1))
      const y0 = Math.max(0, Math.floor(Math.min(...ys) - half - 1))
      const y1 = Math.min(size, Math.ceil(Math.max(...ys) + half + 1))
      // The path is one shape: each pixel is covered once, by its nearest segment.
      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          let d = Infinity
          for (const s of segments) d = Math.min(d, segmentDistance(px + 0.5, py + 0.5, ...s))
          blend(py * size + px, colour, Math.max(0, Math.min(1, half + 0.5 - d)))
        }
      }
    },
    getImageData(x: number, y: number, w: number, h: number) {
      const data = new Uint8ClampedArray(w * h * 4)
      for (let row = 0; row < h; row++) {
        for (let col = 0; col < w; col++) {
          const from = ((y + row) * size + x + col) * 3
          const to = (row * w + col) * 4
          for (let c = 0; c < 3; c++) data[to + c] = Math.round(pixels[from + c])
          data[to + 3] = 255
        }
      }
      return { data, width: w, height: h }
    },
    putImageData(image: { data: ArrayLike<number>; width: number; height: number }, x: number, y: number) {
      for (let row = 0; row < image.height; row++) {
        for (let col = 0; col < image.width; col++) {
          const to = ((y + row) * size + x + col) * 3
          const from = (row * image.width + col) * 4
          for (let c = 0; c < 3; c++) pixels[to + c] = image.data[from + c]
        }
      }
    },
  }
  return new Proxy(context, {
    get: (self, key: string) => (key in state ? state[key as keyof typeof state] : ((self as Record<string, unknown>)[key] ?? (() => {}))),
    set: (_self, key: string, value) => {
      if (key in state) (state as Record<string, unknown>)[key] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
}
