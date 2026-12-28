// v36 (SPEC v36 rule 15): the drawn finishes of the facade materials that have no wall finish of their own:
// terracotta, corten, aluminium, timber (slats) and GRC. Each is a grey picture around white, drawn once in code on
// first use (as data, not on a canvas: the same in the browser and the tests, and ready at once, so bounced light reads
// it the first time) or ahead of it, some rows at a time (finishesAhead), repeating once per its tile in metres; a part's coordinates are metres on its faces
// (partGeometry), so a thin slat and a tall fin wear the same grain at the same scale. The part's colour, shaded per
// copy, is the instance (or a cut copy's vertex) colour that tints it.
//
// Tiles, chosen so that a part 1 to 3 m long shows no obvious repeat (each tile is a whole number of its own features,
// so it wraps without a seam):
// - terracotta 0.4 m: 16 extrusion grooves, a 25 mm pitch, each groove its own tone;
// - corten 2 m: rust blotches from 0.5 m down to 30 mm, and a speckle;
// - aluminium 0.5 m: a brushed streak per millimetre along u, faint;
// - timber 2.4 m along the grain (u) by 0.6 m across it: four boards of 0.15 m, each its own tone and grain, knots
//   here and there;
// - GRC 1 m: smooth, faint trowel strokes, sparse small pores.
//
// Each texture carries its exact linear mean (userData.meanLinear), which bounced light reads instead of a read-back.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType } from 'three'
import type { FacadeMaterialKind } from '../../../core/types'
import { whenIdle } from '../../../core/whenIdle'
import { heightToNormals } from '../../finishes/normalMaps'

/** The facade materials drawn here. */
export const DRAWN_KINDS = ['terracotta', 'corten', 'aluminium', 'timber', 'grc'] as const
export type DrawnKind = (typeof DRAWN_KINDS)[number]

export const isDrawnKind = (kind: FacadeMaterialKind): kind is DrawnKind => (DRAWN_KINDS as readonly string[]).includes(kind)

/** What a finish is: its tile in metres and pixels (u along, v up), how strongly New's normal map tilts it, and its picture. */
interface FinishSpec {
  /** metres the tile covers along u and v */
  tile: readonly [number, number]
  /** pixels along u and v */
  size: readonly [number, number]
  /** New's normal map strength (the slope of its grey taken as height) */
  strength: number
  /** the grey (sRGB, 0..1) at pixel (i, j) of the tile, j = 0 its bottom row (v = 0) */
  grey: (i: number, j: number) => number
}

// ---- seeded noise that wraps at the tile ----

/** A hash of integers to 0..1. */
function hash(a: number, b: number, seed: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const wrap = (i: number, n: number) => ((i % n) + n) % n
const smooth = (t: number) => t * t * (3 - 2 * t)

/** Value noise on a lattice of px by py cells over the unit tile (so it wraps), at u, v in 0..1: 0..1. */
function noise(u: number, v: number, px: number, py: number, seed: number): number {
  const [x, y] = [u * px, v * py]
  const [x0, y0] = [Math.floor(x), Math.floor(y)]
  const [tx, ty] = [smooth(x - x0), smooth(y - y0)]
  const at = (i: number, j: number) => hash(wrap(i, px), wrap(j, py), seed)
  const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx
  const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx
  return a + (b - a) * ty
}

/** Octaves of noise from px by py cells, each twice as fine and half as strong: about 0..1, mean 0.5. */
function fbm(u: number, v: number, px: number, py: number, octaves: number, seed: number): number {
  let [sum, weight, total] = [0, 1, 0]
  for (let o = 0; o < octaves; o++) {
    sum += weight * noise(u, v, px << o, py << o, seed + o)
    total += weight
    weight /= 2
  }
  return sum / total
}

const clamp01 = (t: number) => Math.min(1, Math.max(0, t))

// ---- the five finishes ----

/** Terracotta: extruded grooves along u every 25 mm, each its own tone, a rounded face between dark joints. */
const TERRACOTTA_GROOVES = 16
function terracotta(size: number): FinishSpec['grey'] {
  return (i, j) => {
    const [u, v] = [i / size, j / size]
    const at = v * TERRACOTTA_GROOVES
    const groove = Math.floor(at)
    const t = at - groove
    const tone = 0.92 + 0.05 * (hash(groove, 0, 11) - 0.5) * 2
    // The rounded face catches light in its middle; the joint between two grooves is a narrow dark line.
    const face = 0.035 * (Math.sin(Math.PI * t) - 0.64)
    const joint = t < 0.07 || t > 0.97 ? -0.2 : 0
    // Fired clay is not even along its length either.
    const along = 0.03 * (noise(u, groove / TERRACOTTA_GROOVES, 6, TERRACOTTA_GROOVES, 12) - 0.5) + 0.012 * (hash(i, j, 13) - 0.5)
    return tone + face + joint + along
  }
}

/** Corten: low-frequency rust blotches (warped, so no lattice shows), a finer mottle, and a speckle of dark and light grains. */
function corten(size: number): FinishSpec['grey'] {
  return (i, j) => {
    const [u, v] = [i / size, j / size]
    // A warp that wraps with the tile, then blotches on lattices of 3, 5 and 7 cells that never line up.
    const [wu, wv] = [0.12 * (fbm(u, v, 3, 3, 2, 22) - 0.5), 0.12 * (fbm(u, v, 3, 3, 2, 23) - 0.5)]
    const [x, y] = [u + wu, v + wv]
    const blotch = (noise(x, y, 3, 3, 21) + noise(x, y, 5, 5, 24) + 0.6 * noise(x, y, 7, 7, 26)) / 2.6 - 0.5
    const mottle = fbm(x, y, 24, 24, 3, 25) - 0.5
    const grain = hash(i, j, 27)
    const speckle = grain < 0.06 ? -0.12 * (1 - grain / 0.06) : grain > 0.97 ? 0.05 : 0
    return 0.9 + 0.5 * blotch + 0.18 * mottle + speckle + 0.03 * (hash(i, j, 28) - 0.5)
  }
}

/** Aluminium: brushed, a streak per row along u, each row's tone wandering slowly along it; low contrast. */
function aluminium(size: number): FinishSpec['grey'] {
  return (i, j) => {
    const u = i / size
    const row = hash(j, 0, 31) - 0.5
    const band = noise(0, j / size, 1, 64, 34) - 0.5
    const wander = noise(u, j / size, 4, size, 32) - 0.5
    return 0.94 + 0.05 * row + 0.035 * band + 0.04 * wander * row * 2 + 0.006 * (hash(i, j, 33) - 0.5)
  }
}

/** Timber's boards across a tile, and a knot's radius in metres. */
const BOARDS = 4
const KNOT_RADIUS = 0.016
/** Timber: boards along u, each its own tone, its own grain lines bending round the occasional knot, and fine fibres. */
function timber(tile: readonly [number, number], size: readonly [number, number]): FinishSpec['grey'] {
  const [w, h] = size
  const width = tile[1] / BOARDS
  // Knots: up to two a board, each at its own place along it (metres), wrapping at the tile.
  const knots = Array.from({ length: BOARDS }, (_, b) =>
    [0, 1].filter((k) => hash(b, 10 + k, 41) < 0.45).map((k) => ({ u: hash(b, 20 + k, 41) * tile[0], v: (0.25 + 0.5 * hash(b, 30 + k, 41)) * width, r: KNOT_RADIUS * (0.7 + 0.6 * hash(b, 40 + k, 41)) })),
  )
  return (i, j) => {
    const [u, v] = [i / w, j / h]
    const at = v * BOARDS
    const board = Math.floor(at)
    const across = (at - board) * width // metres across the board
    const along = u * tile[0] // metres along it
    const tone = 0.93 + 0.04 * (hash(board, 3, 41) - 0.5) * 2
    const lines = 5 + 4 * hash(board, 4, 41)
    // The grain wanders slowly along the board; near a knot it bends round it, and darkens.
    let phase = (across / width) * lines + 1.2 * (fbm(u, board / BOARDS, 5, BOARDS, 3, 42 + board) - 0.5) * 2 + hash(board, 5, 41) * 7
    let core = 0
    for (const knot of knots[board]) {
      const du = Math.min(Math.abs(along - knot.u), tile[0] - Math.abs(along - knot.u))
      const dv = across - knot.v
      const d = Math.hypot(du / 1.5, dv)
      phase += 1.6 * Math.exp(-((d / (3 * knot.r)) ** 2)) * Math.sign(dv || 1)
      if (d < knot.r) core = Math.min(core, -0.3 * (1 - (d / knot.r) ** 2) - 0.1)
      else if (d < 1.25 * knot.r) core = Math.min(core, -0.14)
    }
    const ring = phase - Math.floor(phase)
    // Late wood: a darker band of each growth line, soft on one side.
    const late = -0.1 * Math.pow(Math.max(0, Math.sin(Math.PI * ring)), 8) - 0.03 * ring
    // Fibres: fine streaks along the board, each row's own.
    const fibre = 0.035 * (noise(u, j / h, 40, h, 44) - 0.5) * (hash(j, board, 45) - 0.2)
    // Board edges: a hairline joint, one row of pixels.
    const edge = j % (h / BOARDS) === 0 ? -0.14 : 0
    return tone + late + fibre + core + edge + 0.015 * (hash(i, j, 43) - 0.5)
  }
}

/** GRC: smooth, faint trowel strokes running on a slant, a soft cloud, and sparse small pores. */
function grc(size: number): FinishSpec['grey'] {
  return (i, j) => {
    const [u, v] = [i / size, j / size]
    // Streaks along v − u (45°): a whole tile's shift across the tile, so it still wraps.
    const trowel = fbm(u, v - u, 3, 14, 2, 51) - 0.5
    const cloud = fbm(u, v, 3, 3, 2, 52) - 0.5
    const pore = hash(i, j, 53) < 0.0025 ? -0.22 : hash(i >> 1, j >> 1, 54) < 0.0006 ? -0.16 : 0
    return 0.93 + 0.05 * trowel + 0.04 * cloud + pore + 0.01 * (hash(i, j, 55) - 0.5)
  }
}

const TIMBER_TILE = [2.4, 0.6] as const
const TIMBER_SIZE = [1024, 256] as const

const SPECS: Record<DrawnKind, () => FinishSpec> = {
  terracotta: () => ({ tile: [0.4, 0.4], size: [256, 256], strength: 1.2, grey: terracotta(256) }),
  corten: () => ({ tile: [2, 2], size: [512, 512], strength: 0.4, grey: corten(512) }),
  aluminium: () => ({ tile: [0.5, 0.5], size: [512, 512], strength: 0.15, grey: aluminium(512) }),
  timber: () => ({ tile: TIMBER_TILE, size: TIMBER_SIZE, strength: 0.6, grey: timber(TIMBER_TILE, TIMBER_SIZE) }),
  grc: () => ({ tile: [1, 1], size: [512, 512], strength: 0.5, grey: grc(512) }),
}

/** A finish's tile in metres, along u and v (timber's u runs along its grain). */
export const finishTile = (kind: DrawnKind): readonly [number, number] => spec(kind).tile

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

/** A finish drawn: its spec, its RGBA bytes (grey, opaque), its grey as height (0..1), and its exact linear mean. */
interface Drawn {
  spec: FinishSpec
  data: Uint8Array
  height: Float32Array
  mean: number
}

const specs = new Map<DrawnKind, FinishSpec>()
const drawn = new Map<DrawnKind, Drawn>()

function spec(kind: DrawnKind): FinishSpec {
  let made = specs.get(kind)
  if (!made) {
    made = SPECS[kind]()
    specs.set(kind, made)
  }
  return made
}

/** A finish drawn row by row, a step for each. */
function* rows(kind: DrawnKind): Generator<void, Drawn> {
  const finish = spec(kind)
  const [w, h] = finish.size
  const data = new Uint8Array(w * h * 4)
  const height = new Float32Array(w * h)
  let sum = 0
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const byte = Math.round(clamp01(finish.grey(i, j)) * 255)
      const k = j * w + i
      data.fill(byte, 4 * k, 4 * k + 3)
      data[4 * k + 3] = 255
      height[k] = byte / 255
      sum += srgbToLinear(byte / 255)
    }
    yield
  }
  return { spec: finish, data, height, mean: sum / (w * h) }
}

/** What was begun ahead of its first use and is not done, by kind. */
type Begun<T> = Map<DrawnKind, Generator<void, T>>
const begunRows: Begun<Drawn> = new Map()
const begunNormals: Begun<Uint8Array> = new Map()

/** Goes on with a kind's work, begun or not, until it is done or it is `until` (performance.now()); undefined while it is not done. */
function goOn<T>(begun: Begun<T>, kind: DrawnKind, begin: () => Generator<void, T>, until = Infinity): T | undefined {
  const steps = begun.get(kind) ?? begin()
  // Kept only while it waits: one that threw is over, and would hand the next caller nothing.
  begun.delete(kind)
  for (;;) {
    const step = steps.next()
    if (step.done) return step.value
    if (until !== Infinity && performance.now() >= until) {
      begun.set(kind, steps)
      return undefined
    }
  }
}

function draw(kind: DrawnKind): Drawn {
  let done = drawn.get(kind)
  if (!done) drawn.set(kind, (done = goOn(begunRows, kind, () => rows(kind))!))
  return done
}

/** A finish's RGBA bytes (row 0 at v = 0) and its size, for the tests. */
export function finishPixels(kind: DrawnKind): { data: Uint8Array; width: number; height: number } {
  const { data, spec: finish } = draw(kind)
  return { data, width: finish.size[0], height: finish.size[1] }
}

/** A finish's exact linear mean (its grey, each channel alike). */
export const finishMean = (kind: DrawnKind): number => draw(kind).mean

function texture(data: Uint8Array, finish: FinishSpec, colorSpace: string): DataTexture {
  const made = new DataTexture(data, finish.size[0], finish.size[1], RGBAFormat, UnsignedByteType)
  made.wrapS = made.wrapT = RepeatWrapping
  made.repeat.set(1 / finish.tile[0], 1 / finish.tile[1])
  // Filtered and mipmapped (a DataTexture is Nearest by default, which WebGPU reads unfiltered), as the finishes' normal maps.
  made.magFilter = LinearFilter
  made.minFilter = LinearMipmapLinearFilter
  made.generateMipmaps = true
  made.anisotropy = 8
  made.colorSpace = colorSpace
  made.needsUpdate = true
  return made
}

const maps = new Map<DrawnKind, DataTexture>()
const normalMaps = new Map<DrawnKind, DataTexture>()

/** A finish's colour map (sRGB), repeating once per its tile in metres; drawn on first use, the same object after. */
export function finishMap(kind: DrawnKind): DataTexture {
  let map = maps.get(kind)
  if (!map) {
    const { data, spec: finish, mean } = draw(kind)
    map = texture(data, finish, SRGBColorSpace)
    map.userData.meanLinear = [mean, mean, mean]
    maps.set(kind, map)
  }
  return map
}

/** A finish's normal map for the New look, its grey taken as height, repeating as its colour map does. */
export function finishNormal(kind: DrawnKind): DataTexture {
  let map = normalMaps.get(kind)
  if (!map) {
    const { spec: finish } = draw(kind)
    map = texture(goOn(begunNormals, kind, () => normalRows(kind))!, finish, NoColorSpace)
    normalMaps.set(kind, map)
  }
  return map
}

/**
 * heightToNormals for any tile: square tiles go to it directly, in one go; one that is not square is one width by height, so it is
 * filtered per axis here, row by row, the same way (Sobel, wrapping).
 */
function* normalRows(kind: DrawnKind): Generator<void, Uint8Array> {
  const { height, spec: finish } = draw(kind)
  const [w, h] = finish.size
  if (w === h) return heightToNormals(height, w, finish.strength)
  const out = new Uint8Array(w * h * 4)
  const at = (x: number, y: number) => height[wrap(y, h) * w + wrap(x, w)]
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const slopeX = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)) / 8
      const slopeY = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)) / 8
      const [nx, ny] = [-slopeX * finish.strength, -slopeY * finish.strength]
      const length = Math.hypot(nx, ny, 1)
      const k = (y * w + x) * 4
      out[k] = Math.round(((nx / length) * 0.5 + 0.5) * 255)
      out[k + 1] = Math.round(((ny / length) * 0.5 + 0.5) * 255)
      out[k + 2] = Math.round((0.5 / length + 0.5) * 255)
      out[k + 3] = 255
    }
    yield
  }
  return out
}

/** what one go at them may take, in milliseconds, and the longest wait for the next: so little fits into each picture of a page that is never idle */
const GO_MS = 6
const NEXT_MS = 30

/**
 * v55 (SPEC v55 rule 39): draws these kinds' pictures before they are first worn, some rows each time the page has nothing else to
 * do, or NEXT_MS after the last at the latest; `normals`: New's normal maps too. Then calls `done`. Hands back how to stop:
 * what is begun is gone on with by whoever wears it first.
 */
export function finishesAhead(kinds: readonly DrawnKind[], normals: boolean, done: () => void): () => void {
  const left = kinds.flatMap((kind) => [
    (until: number) => {
      if (drawn.has(kind)) return true
      const found = goOn(begunRows, kind, () => rows(kind), until)
      if (found) drawn.set(kind, found)
      return found !== undefined
    },
    (until: number) => {
      if (!normals || normalMaps.has(kind)) return true
      const found = goOn(begunNormals, kind, () => normalRows(kind), until)
      if (found) normalMaps.set(kind, texture(found, spec(kind), NoColorSpace))
      return found !== undefined
    },
  ])
  let stop = () => {}
  const next = () => {
    if (left.length === 0) return done()
    stop = whenIdle(() => {
      const until = performance.now() + GO_MS
      while (left.length > 0 && performance.now() < until && left[0](until)) left.shift()
      next()
    }, NEXT_MS)
  }
  next()
  return () => stop()
}
