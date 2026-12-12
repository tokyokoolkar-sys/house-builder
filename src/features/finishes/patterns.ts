// The pattern each finish kind is drawn with: neutral light greys around white, so that a material's colour
// tints it (pattern x colour) and the colour reads as itself. Drawn in code on a canvas, seeded, and tiling
// seamlessly. Plain kinds (plaster, painted) have none. Nothing here touches the DOM until a pattern is drawn.
import type { FinishFamily } from '../../core/finishes'

export interface Pattern {
  /** pixels per side of the square canvas */
  size: number
  /** metres of surface one tile covers */
  tile: number
  draw: (g: CanvasRenderingContext2D, size: number) => void
  /**
   * The canvas holds the pattern divided by this, so parts lighter than the middle colour survive;
   * the material's colour is raised to match (finishGain). 1 when absent.
   */
  headroom?: number
}

/** How much lighter than the middle colour a neutralised floor may get: oak's lightest boards, tile glaze. */
export const FLOOR_HEADROOM = 1.3

/** Seeded, so every load paints the same surfaces. Same generator as src/scene/textures.ts. */
export function mulberry32(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const grey = (value: number, alpha = 1) => `rgb(${Math.round(value)} ${Math.round(value)} ${Math.round(value)} / ${alpha})`

/** Runs `draw` at the offsets that make content crossing a tile edge continue on the other side. */
function wrapped(size: number, draw: (dx: number, dy: number) => void): void {
  for (const dx of [-size, 0, size]) {
    for (const dy of [-size, 0, size]) draw(dx, dy)
  }
}

// ---- walls: one tile is one metre ----

/** Running bond: 16 courses to the metre, 4 bricks to the course, each row a half brick along. */
function drawBrick(g: CanvasRenderingContext2D, size: number): void {
  const random = mulberry32(31)
  const courses = 16
  const bricks = 4
  const rowH = size / courses
  const brickW = size / bricks
  g.fillStyle = grey(172)
  g.fillRect(0, 0, size, size)
  for (let row = 0; row < courses; row++) {
    const offset = row % 2 ? brickW / 2 : 0
    for (let col = -1; col <= bricks; col++) {
      const x = col * brickW + offset
      g.fillStyle = grey(226 + random() * 29)
      g.fillRect(x + 1, row * rowH + 1, brickW - 2, rowH - 2)
    }
  }
}

/** Horizontal cladding: eight boards to the metre, a shadow groove under each. */
function drawWoodWall(g: CanvasRenderingContext2D, size: number): void {
  const random = mulberry32(37)
  const boards = 8
  const h = size / boards
  for (let row = 0; row < boards; row++) {
    const top = row * h
    g.fillStyle = grey(238 + random() * 17)
    g.fillRect(0, top, size, h)
    g.strokeStyle = grey(120, 0.12)
    g.lineWidth = 1
    for (let line = 0; line < 3; line++) {
      const y0 = top + h * (0.2 + random() * 0.6)
      const amplitude = h * 0.05 * random()
      const phase = random() * Math.PI * 2
      g.beginPath()
      for (let x = 0; x <= size; x += 8) {
        const y = y0 + Math.sin((x / size) * Math.PI * 2 + phase) * amplitude
        if (x === 0) g.moveTo(x, y)
        else g.lineTo(x, y)
      }
      g.stroke()
    }
    g.fillStyle = grey(150)
    g.fillRect(0, top + h - 2, size, 2)
    g.fillStyle = grey(255, 0.5)
    g.fillRect(0, top, size, 1)
  }
}

/** Splits `total` into `count` random parts that add up to it, none thinner than `min` of an even share. */
function parts(random: () => number, count: number, total: number, min = 0.6): number[] {
  const raw = Array.from({ length: count }, () => min + random())
  const sum = raw.reduce((a, b) => a + b, 0)
  const sizes = raw.map((v) => Math.floor((v / sum) * total))
  // The rounding leftover goes to the last part, so the row closes exactly on the tile edge.
  sizes[count - 1] += total - sizes.reduce((a, b) => a + b, 0)
  return sizes
}

/** Coursed rubble: rows of different heights, blocks of different lengths. */
function drawStoneWall(g: CanvasRenderingContext2D, size: number): void {
  const random = mulberry32(41)
  g.fillStyle = grey(176)
  g.fillRect(0, 0, size, size)
  let y = 0
  for (const rowH of parts(random, 6, size)) {
    let x = random() * 20
    const count = 3 + Math.floor(random() * 2)
    // Each row's blocks are laid in the order of `parts`, from a different start, and wrap round the tile.
    for (const w of parts(random, count, size, 0.5)) {
      const tone = 214 + random() * 41
      wrapped(size, (dx, dy) => {
        g.fillStyle = grey(tone)
        g.fillRect(x + 1.5 + dx, y + 1.5 + dy, w - 3, rowH - 3)
        g.fillStyle = grey(255, 0.25)
        g.fillRect(x + 1.5 + dx, y + 1.5 + dy, w - 3, 2)
      })
      x += w
    }
    y += rowH
  }
}

/** Fine speckle in the mix, barely there. `strength` 0..1 darkens the specks. */
function drawSpeckle(g: CanvasRenderingContext2D, size: number, seed = 43, specks = 1800, strength = 1): void {
  const random = mulberry32(seed)
  g.fillStyle = grey(250)
  g.fillRect(0, 0, size, size)
  for (let i = 0; i < specks; i++) {
    const x = random() * size
    const y = random() * size
    const w = 1 + random() * 2
    const dark = random() < 0.7
    g.fillStyle = dark ? grey(205 + random() * 30, (0.3 + random() * 0.35) * strength) : grey(255, 0.7)
    wrapped(size, (dx, dy) => g.fillRect(x + dx, y + dy, w, w))
  }
}

// ---- floors: one tile is one metre unless noted ----

const FLOOR_SIZE = 512

/**
 * Turns a painted surface into a neutral pattern: each pixel divided by the surface's old middle colour (so
 * that pattern x that colour gives back the old look), averaged to grey so another colour tints it evenly,
 * and divided by FLOOR_HEADROOM so the lighter boards and glaze are kept rather than cut at white.
 */
function neutralize(g: CanvasRenderingContext2D, size: number, middle: [number, number, number]): void {
  const image = g.getImageData(0, 0, size, size)
  const { data } = image
  for (let i = 0; i < data.length; i += 4) {
    const ratio = (data[i] / middle[0] + data[i + 1] / middle[1] + data[i + 2] / middle[2]) / 3
    const value = Math.min(255, Math.round((ratio / FLOOR_HEADROOM) * 255))
    data[i] = data[i + 1] = data[i + 2] = value
  }
  g.putImageData(image, 0, 0)
}

const hex = (value: string): [number, number, number] => [
  parseInt(value.slice(1, 3), 16),
  parseInt(value.slice(3, 5), 16),
  parseInt(value.slice(5, 7), 16),
]

function drawOak(g: CanvasRenderingContext2D): void {
  const size = FLOOR_SIZE
  const random = mulberry32(3)
  const boards = 5
  const height = size / boards
  for (let row = 0; row < boards; row++) {
    const top = row * height
    // Each board a little different, as real planks are.
    g.fillStyle = `hsl(${28 + random() * 6} 42% ${52 + random() * 8}%)`
    g.fillRect(0, top, size, height)

    g.strokeStyle = 'rgb(120 78 40 / 0.22)'
    g.lineWidth = 1.2
    for (let line = 0; line < 7; line++) {
      const y0 = top + height * (0.1 + random() * 0.8)
      const amplitude = height * 0.08 * random()
      const phase = random() * Math.PI * 2
      const waves = 1 + (line % 2)
      wrapped(size, (dx) => {
        g.beginPath()
        for (let x = 0; x <= size; x += 8) {
          const y = y0 + Math.sin((x / size) * Math.PI * 2 * waves + phase) * amplitude
          if (x === 0) g.moveTo(x + dx, y)
          else g.lineTo(x + dx, y)
        }
        g.stroke()
      })
    }

    // One butt joint per board, at a random place along it.
    const joint = random() * size
    g.fillStyle = 'rgb(70 44 22 / 0.55)'
    wrapped(size, (dx) => g.fillRect(joint + dx, top, 2, height))
    g.fillStyle = 'rgb(90 56 30 / 0.5)'
    g.fillRect(0, top, size, 2)
  }
  neutralize(g, size, hex('#be9060'))
}

function drawTile(g: CanvasRenderingContext2D): void {
  const size = FLOOR_SIZE
  const random = mulberry32(5)
  // 0.5 m squares: two per metre.
  const cell = size / 2
  g.fillStyle = '#e8dcc6'
  g.fillRect(0, 0, size, size)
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
  neutralize(g, size, hex('#e8dcc6'))
}

function drawStoneFloor(g: CanvasRenderingContext2D): void {
  const size = FLOOR_SIZE
  const random = mulberry32(7)
  // A jittered lattice of 4 x 4 corners per metre; flagstones are the quads between them.
  const N = 4
  const cell = size / N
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
    x: corner[i % N][j % N].x + Math.floor(i / N) * size,
    z: corner[i % N][j % N].z + Math.floor(j / N) * size,
  })

  g.fillStyle = '#b7a68c'
  g.fillRect(0, 0, size, size)
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const quad = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
      const shade = random()
      const fill = shade > 0.5 ? `rgb(255 248 232 / ${(shade - 0.5) * 0.3})` : `rgb(70 52 32 / ${(0.5 - shade) * 0.28})`
      wrapped(size, (dx, dy) => {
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
  neutralize(g, size, hex('#b7a68c'))
}

function drawConcreteFloor(g: CanvasRenderingContext2D): void {
  const size = FLOOR_SIZE
  const random = mulberry32(11)
  g.fillStyle = '#c8bfae'
  g.fillRect(0, 0, size, size)
  const flecks = ['#a99f8e', '#d9d1c2', '#b8ae9c']
  for (let i = 0; i < 2600; i++) {
    const x = random() * size
    const y = random() * size
    const w = 1 + random() * 2.5
    const h = 1 + random() * 2.5
    g.fillStyle = flecks[Math.floor(random() * flecks.length)]
    g.globalAlpha = 0.35 + random() * 0.45
    wrapped(size, (dx, dy) => g.fillRect(x + dx, y + dy, w, h))
  }
  g.globalAlpha = 1
  neutralize(g, size, hex('#c8bfae'))
}

// ---- v19 ground finishes (SPEC v19 rule 5): neutral greys like the others, so the finish colour tints them ----

/** Grass: a light ground under thousands of short blades, some darker, some catching the light. */
function drawLawn(g: CanvasRenderingContext2D, size: number): void {
  const random = mulberry32(61)
  g.fillStyle = grey(226)
  g.fillRect(0, 0, size, size)
  g.lineCap = 'round'
  for (let i = 0; i < 5200; i++) {
    const x = random() * size
    const y = random() * size
    const length = 3 + random() * 6
    const lean = (random() - 0.5) * 0.9
    const light = random() < 0.35
    g.strokeStyle = light ? grey(255, 0.55) : grey(150 + random() * 60, 0.35 + random() * 0.3)
    g.lineWidth = 0.8 + random() * 1.2
    wrapped(size, (dx, dy) => {
      g.beginPath()
      g.moveTo(x + dx, y + dy)
      g.lineTo(x + dx + Math.sin(lean) * length, y + dy - Math.cos(lean) * length)
      g.stroke()
    })
  }
}

/** Gravel: small round stones of many greys, packed over a darker bed. */
function drawGravel(g: CanvasRenderingContext2D, size: number): void {
  const random = mulberry32(67)
  g.fillStyle = grey(170)
  g.fillRect(0, 0, size, size)
  for (let i = 0; i < 2600; i++) {
    const x = random() * size
    const y = random() * size
    const rx = 2.5 + random() * 3.5
    const ry = rx * (0.6 + random() * 0.4)
    const turn = random() * Math.PI
    const shade = 200 + random() * 55
    wrapped(size, (dx, dy) => {
      g.fillStyle = grey(shade * 0.78)
      g.beginPath()
      g.ellipse(x + dx + 0.8, y + dy + 1, rx, ry, turn, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = grey(shade)
      g.beginPath()
      g.ellipse(x + dx, y + dy, rx, ry, turn, 0, Math.PI * 2)
      g.fill()
    })
  }
}

/** Paving: 0.5 x 0.25 m slabs in a running bond, each a little different, with sand-coloured joints. */
function drawPaving(g: CanvasRenderingContext2D): void {
  const size = FLOOR_SIZE
  const random = mulberry32(71)
  const rows = 4
  const perRow = 2
  const rowH = size / rows
  const slabW = size / perRow
  g.fillStyle = grey(150)
  g.fillRect(0, 0, size, size)
  for (let row = 0; row < rows; row++) {
    const offset = row % 2 ? slabW / 2 : 0
    for (let col = -1; col <= perRow; col++) {
      const x = col * slabW + offset
      const y = row * rowH
      g.fillStyle = grey(212 + random() * 30)
      g.fillRect(x + 3, y + 3, slabW - 6, rowH - 6)
      // A few flecks of aggregate on each slab.
      for (let k = 0; k < 90; k++) {
        g.fillStyle = grey(180 + random() * 60, 0.4)
        g.fillRect(x + 4 + random() * (slabW - 8), y + 4 + random() * (rowH - 8), 2, 2)
      }
    }
  }
  neutralize(g, size, [216, 216, 216])
}

/** Decking: the oak's grain on wider boards (three to the metre), with open gaps between them. */
function drawDeck(g: CanvasRenderingContext2D): void {
  const size = FLOOR_SIZE
  const random = mulberry32(73)
  const boards = 3
  const height = size / boards
  for (let row = 0; row < boards; row++) {
    const top = row * height
    g.fillStyle = `hsl(${28 + random() * 6} 42% ${50 + random() * 8}%)`
    g.fillRect(0, top, size, height)
    g.strokeStyle = 'rgb(120 78 40 / 0.22)'
    g.lineWidth = 1.4
    for (let line = 0; line < 10; line++) {
      const y0 = top + height * (0.1 + random() * 0.8)
      const amplitude = height * 0.06 * random()
      const phase = random() * Math.PI * 2
      const waves = 1 + (line % 2)
      wrapped(size, (dx) => {
        g.beginPath()
        for (let x = 0; x <= size; x += 8) {
          const y = y0 + Math.sin((x / size) * Math.PI * 2 * waves + phase) * amplitude
          if (x === 0) g.moveTo(x + dx, y)
          else g.lineTo(x + dx, y)
        }
        g.stroke()
      })
    }
    const joint = random() * size
    g.fillStyle = 'rgb(70 44 22 / 0.55)'
    wrapped(size, (dx) => g.fillRect(joint + dx, top, 2, height))
    // The gap between boards: dark, and wider than a floor's joint.
    g.fillStyle = 'rgb(40 26 14 / 0.85)'
    g.fillRect(0, top, size, 5)
  }
  neutralize(g, size, hex('#be9060'))
}

/** Pile: a dense, fine, low-contrast noise. */
function drawCarpet(g: CanvasRenderingContext2D, size: number): void {
  const random = mulberry32(47)
  g.fillStyle = grey(244)
  g.fillRect(0, 0, size, size)
  for (let i = 0; i < 9000; i++) {
    const x = random() * size
    const y = random() * size
    const dark = random() < 0.5
    g.fillStyle = dark ? grey(190 + random() * 40, 0.4) : grey(255, 0.8)
    wrapped(size, (dx, dy) => g.fillRect(x + dx, y + dy, 1.5, 1.5))
  }
}

/**
 * Herringbone: blocks twice as long as wide, in a four-cell repeat. A horizontal block starts where
 * (x - y) is 0 modulo 4 and a vertical one where it is 3; between them they cover every cell once.
 */
function drawHerringbone(g: CanvasRenderingContext2D, size: number): void {
  const random = mulberry32(53)
  const cells = 4
  const cell = size / cells
  g.fillStyle = grey(150)
  g.fillRect(0, 0, size, size)
  for (let x = 0; x < cells; x++) {
    for (let y = 0; y < cells; y++) {
      const phase = (((x - y) % cells) + cells) % cells
      if (phase !== 0 && phase !== 3) continue
      const horizontal = phase === 0
      const w = horizontal ? cell * 2 : cell
      const h = horizontal ? cell : cell * 2
      const tone = 232 + random() * 23
      wrapped(size, (dx, dy) => {
        const px = x * cell + dx
        const py = y * cell + dy
        g.fillStyle = grey(tone)
        g.fillRect(px + 1.5, py + 1.5, w - 3, h - 3)
        // Grain along the block's length.
        g.strokeStyle = grey(110, 0.14)
        g.lineWidth = 1
        for (let line = 1; line < 4; line++) {
          g.beginPath()
          if (horizontal) {
            g.moveTo(px + 3, py + (h * line) / 4)
            g.lineTo(px + w - 3, py + (h * line) / 4)
          } else {
            g.moveTo(px + (w * line) / 4, py + 3)
            g.lineTo(px + (w * line) / 4, py + h - 3)
          }
          g.stroke()
        }
      })
    }
  }
}

// ---- roofs: one tile is half a metre, the size of the shingle texture's repeat ----

/** Rows of tiles, every other row half a tile along; the shadow line under each. */
function drawShingle(g: CanvasRenderingContext2D, size: number): void {
  const random = mulberry32(23)
  const columns = 4
  const rows = 8
  const tileW = size / columns
  const tileH = size / rows
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, size, size)
  for (let row = 0; row < rows; row++) {
    const offset = row % 2 ? tileW / 2 : 0
    for (let col = -1; col <= columns; col++) {
      const x = col * tileW + offset
      const y = row * tileH
      const tone = Math.round(206 + random() * 49)
      g.fillStyle = `rgb(${tone}, ${tone}, ${tone})`
      g.fillRect(x + 1, y + 1, tileW - 2, tileH - 2)
      g.fillStyle = 'rgb(90, 90, 90)'
      g.fillRect(x, y + tileH - 3, tileW, 3)
    }
  }
}

/** Standing seams down the slope (u is along the ridge, so they are vertical lines), two to a tile. */
function drawMetalRoof(g: CanvasRenderingContext2D, size: number): void {
  const random = mulberry32(59)
  const pans = 2
  const pan = size / pans
  for (let i = 0; i < pans; i++) {
    g.fillStyle = grey(244 + random() * 11)
    g.fillRect(i * pan, 0, pan, size)
    // The seam: a raised rib with a light edge and a shadow beside it.
    g.fillStyle = grey(150)
    g.fillRect(i * pan, 0, 3, size)
    g.fillStyle = grey(255)
    g.fillRect(i * pan + 3, 0, 2, size)
    g.fillStyle = grey(120, 0.25)
    g.fillRect(i * pan + 5, 0, 5, size)
  }
}

/** Barrel tiles: columns of half rounds down the slope, two overlapping rows to a tile. */
function drawClayTile(g: CanvasRenderingContext2D, size: number): void {
  const random = mulberry32(61)
  const columns = 4
  const rows = 2
  const w = size / columns
  const h = size / rows
  g.fillStyle = grey(190)
  g.fillRect(0, 0, size, size)
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const x = col * w
      const y = row * h
      const tone = 0.9 + random() * 0.1
      // Round across the tile: dark at the edges, light along the crown.
      const crown = g.createLinearGradient(x, 0, x + w, 0)
      crown.addColorStop(0, grey(190 * tone))
      crown.addColorStop(0.5, grey(255 * tone))
      crown.addColorStop(1, grey(190 * tone))
      g.fillStyle = crown
      g.fillRect(x, y, w, h)
      // The lower edge overlaps the next row: a shadow line under it.
      const lip = g.createLinearGradient(0, y + h - 18, 0, y + h)
      lip.addColorStop(0, grey(120, 0))
      lip.addColorStop(1, grey(120, 0.45))
      g.fillStyle = lip
      g.fillRect(x, y + h - 18, w, 18)
      g.fillStyle = grey(110)
      g.fillRect(x, y + h - 2, w, 2)
    }
  }
}

/** A flat roof's membrane: plain, with seams between the sheets that are barely there. */
function drawMembrane(g: CanvasRenderingContext2D, size: number): void {
  g.fillStyle = grey(255)
  g.fillRect(0, 0, size, size)
  g.fillStyle = grey(120, 0.07)
  g.fillRect(0, 0, 2, size)
}

// ---- trim and stairs: wood grain, one tile is half a metre ----

/** Long grain lines along u, with the odd knot-free ripple. */
function drawGrain(g: CanvasRenderingContext2D, size: number): void {
  const random = mulberry32(67)
  g.fillStyle = grey(250)
  g.fillRect(0, 0, size, size)
  for (let line = 0; line < 38; line++) {
    const y0 = random() * size
    const amplitude = size * 0.01 * random()
    const phase = random() * Math.PI * 2
    const waves = 1 + Math.floor(random() * 2)
    g.strokeStyle = grey(110 + random() * 40, 0.1 + random() * 0.12)
    g.lineWidth = 1 + random() * 1.4
    wrapped(size, (dx) => {
      g.beginPath()
      for (let x = 0; x <= size; x += 8) {
        const y = y0 + Math.sin((x / size) * Math.PI * 2 * waves + phase) * amplitude
        if (x === 0) g.moveTo(x + dx, y)
        else g.lineTo(x + dx, y)
      }
      g.stroke()
    })
  }
}

const WALL_PATTERNS: Record<string, Pattern | null> = {
  plaster: null,
  brick: { size: 256, tile: 1, draw: drawBrick },
  wood: { size: 256, tile: 1, draw: drawWoodWall },
  stone: { size: 256, tile: 1, draw: drawStoneWall },
  concrete: { size: 256, tile: 1, draw: (g, size) => drawSpeckle(g, size, 43, 1800, 0.55) },
}

const FLOOR_PATTERNS: Record<string, Pattern | null> = {
  oak: { size: FLOOR_SIZE, tile: 1, draw: drawOak, headroom: FLOOR_HEADROOM },
  tile: { size: FLOOR_SIZE, tile: 1, draw: drawTile, headroom: FLOOR_HEADROOM },
  stone: { size: FLOOR_SIZE, tile: 1, draw: drawStoneFloor, headroom: FLOOR_HEADROOM },
  concrete: { size: FLOOR_SIZE, tile: 1, draw: drawConcreteFloor, headroom: FLOOR_HEADROOM },
  carpet: { size: 256, tile: 1, draw: drawCarpet },
  herringbone: { size: 256, tile: 0.4, draw: drawHerringbone },
  // v19: ground finishes (SPEC v19 rule 5). Water is drawn plain: its pool shows a water surface over it.
  lawn: { size: 256, tile: 0.5, draw: drawLawn },
  gravel: { size: 256, tile: 0.5, draw: drawGravel },
  paving: { size: FLOOR_SIZE, tile: 1, draw: drawPaving, headroom: FLOOR_HEADROOM },
  deck: { size: FLOOR_SIZE, tile: 1.2, draw: drawDeck, headroom: FLOOR_HEADROOM },
}

const ROOF_PATTERNS: Record<string, Pattern | null> = {
  shingle: { size: 256, tile: 0.5, draw: drawShingle },
  metal: { size: 256, tile: 0.5, draw: drawMetalRoof },
  clayTile: { size: 256, tile: 0.5, draw: drawClayTile },
  // Drawn only on a flat roof; on a pitched one the roof's materials leave it out.
  membrane: { size: 256, tile: 0.5, draw: drawMembrane },
}

const GRAIN: Pattern = { size: 256, tile: 0.5, draw: drawGrain }

const TRIM_PATTERNS: Record<string, Pattern | null> = { painted: null, wood: GRAIN, metal: null }

const STAIR_PATTERNS: Record<string, Pattern | null> = {
  wood: GRAIN,
  concrete: { size: 256, tile: 1, draw: (g, size) => drawSpeckle(g, size, 71, 1800, 0.7) },
  metal: null,
}

const PATTERNS: Record<FinishFamily, Record<string, Pattern | null>> = {
  wall: WALL_PATTERNS,
  floor: FLOOR_PATTERNS,
  roof: ROOF_PATTERNS,
  trim: TRIM_PATTERNS,
  stair: STAIR_PATTERNS,
}

/** The kind's pattern, or null when it is drawn plain. */
export const patternFor = (family: FinishFamily, kind: string): Pattern | null => PATTERNS[family][kind] ?? null

/** Kinds with no visible pattern: their card tile shows the colour alone. */
export const isPlain = (family: FinishFamily, kind: string): boolean =>
  patternFor(family, kind) === null || (family === 'roof' && kind === 'membrane')
