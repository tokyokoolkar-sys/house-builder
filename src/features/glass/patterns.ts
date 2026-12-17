// The glass patterns (SPEC v21 rule R5): height fields drawn in code on a wrapping tile, turned into normal maps for
// the New look's patterned glass. One tile covers `glass.size` metres; glass UVs are in metres, so a material repeats
// its map 1 / size times a metre.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, type Texture } from 'three'
import type { GlassPattern } from '../../core/types'
import { heightToNormals } from '../finishes/normalMaps'

/** a tile's side, pixels; a power of two, so it mipmaps */
export const PATTERN_TILE = 256

export type DrawnPattern = Exclude<GlassPattern, 'none'>

/** how strongly each pattern bends the light: the material's normalScale (SPEC v21 rule R4). The user tunes these. */
export const PATTERN_STRENGTH: Record<DrawnPattern, number> = { ribs: 1, blocks: 1, hammered: 0.8 }

/** the transmission pass's thickness per pattern, metres (SPEC v21 rule R4): how far the light bends through it */
export const PATTERN_THICKNESS: Record<GlassPattern, number> = { none: 0.01, ribs: 0.03, blocks: 0.08, hammered: 0.02 }

const N = PATTERN_TILE
const wrap = (i: number) => ((i % N) + N) % N
/** the distance from a to b the short way round the tile, so a shape near one edge carries on past it */
const across = (a: number, b: number) => {
  const d = Math.abs(a - b) % N
  return Math.min(d, N - d)
}

// Heights are in pixels, so a slope of 1 is 45 degrees and heightToNormals takes them at strength 1. Row 0 is v = 0 and
// column 0 is u = 0, as heightToNormals reads them.

/** One upright rounded rib across the tile: a raised cosine, its valleys at the tile's edges, steepest at 45 degrees. */
function ribs(): Float32Array {
  const lum = new Float32Array(N * N)
  const depth = N / Math.PI
  for (let x = 0; x < N; x++) {
    const h = depth * (0.5 - 0.5 * Math.cos((2 * Math.PI * (x + 0.5)) / N))
    for (let y = 0; y < N; y++) lum[y * N + x] = h
  }
  return lum
}

/** the recessed border round a block, as a share of the tile; half of it falls on each side (the lens reads it too) */
export const BLOCK_BORDER = 0.08
/** how deep the border is sunk, and how far its edge ramps, pixels: a 45 degree bevel */
const BLOCK_DEPTH = 4
/** how much the block's face rises in its middle: a slight pillow (the lens takes it out again, see lens.ts) */
export const BLOCK_PILLOW = 10

/**
 * One square block per tile: a sunk border, a bevel up to the face, and the face pillowed slightly.
 * (v24 rule G2: `blocksRect` below draws the rectangular block.)
 */
function blocks(): Float32Array {
  const lum = new Float32Array(N * N)
  const half = (N * BLOCK_BORDER) / 2
  const inner = N / 2 - half
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // From the tile's middle, in pixels; the border runs round the tile's edges, so the tile wraps on it.
      const dx = Math.abs(x + 0.5 - N / 2)
      const dy = Math.abs(y + 0.5 - N / 2)
      const fromEdge = inner - Math.max(dx, dy)
      const rise = Math.min(1, Math.max(0, fromEdge / BLOCK_DEPTH))
      const u = Math.min(1, dx / inner)
      const v = Math.min(1, dy / inner)
      lum[y * N + x] = rise * (BLOCK_DEPTH + BLOCK_PILLOW * (1 - u * u) * (1 - v * v))
    }
  }
  return lum
}

/** a small fixed generator, so the dimples are the same on every page */
function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** dimples per side of the tile */
const DIMPLES = 6
const DIMPLE_DEPTH = 9

/**
 * Hammered: smooth round dimples on a jittered grid, measured the short way round the tile so they cross its edges and
 * it wraps. Where two overlap the deeper one wins, which leaves the soft ridges of beaten glass.
 */
function hammered(): Float32Array {
  const random = seeded(21)
  const cell = N / DIMPLES
  const dimples: { x: number; y: number; r: number; d: number }[] = []
  for (let j = 0; j < DIMPLES; j++) {
    for (let i = 0; i < DIMPLES; i++) {
      dimples.push({
        x: (i + 0.5 + (random() - 0.5) * 0.7) * cell,
        y: (j + 0.5 + (random() - 0.5) * 0.7) * cell,
        r: cell * (0.62 + random() * 0.25),
        d: DIMPLE_DEPTH * (0.8 + random() * 0.4),
      })
    }
  }
  const lum = new Float32Array(N * N)
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let h = 0
      for (const dimple of dimples) {
        const s = (across(x + 0.5, dimple.x) ** 2 + across(y + 0.5, dimple.y) ** 2) / (dimple.r * dimple.r)
        if (s < 1) h = Math.min(h, -dimple.d * (1 - s) ** 2)
      }
      lum[y * N + x] = h
    }
  }
  return lum
}

/** rounds a joint share or a tile shape to 3 decimals, so typed sizes reuse their images (SPEC v24 G1, caching) */
const round3 = (x: number) => Math.round(x * 1000) / 1000

/**
 * v24 (SPEC v24 G1, G2): a rectangular block and its joint, as a height field on a tile. The tile covers one block plus
 * one joint, so the joint is the border: jointU and jointV are the joint's share of the tile across and up, half on each
 * side, so the tile wraps on it. `shape` is the tile's height over its width, (h + joint) / (w + joint). A joint gives it
 * through its shares (their ratio is the shape); a zero joint has no ratio, so it is told the shape. The longer side is
 * PATTERN_TILE pixels and the shorter is in proportion, so a pixel is the same metres both ways and the bevel is 45
 * degrees on both axes after the tile is stretched to the block.
 */
export function blocksRect(
  jointU: number,
  jointV: number,
  shape = jointU > 0 && jointV > 0 ? jointU / jointV : 1,
): { cols: number; rows: number; lum: Float32Array } {
  const cols = shape >= 1 ? Math.max(1, Math.round(N / shape)) : N
  const rows = shape >= 1 ? N : Math.max(1, Math.round(N * shape))
  const lum = new Float32Array(cols * rows)
  // Half the joint on each side of the tile's edge, in pixels, measured across and up.
  const innerU = cols / 2 - (cols * jointU) / 2
  const innerV = rows / 2 - (rows * jointV) / 2
  // The pillow is the square block's share of the tile, applied to the shorter side: a thin block gets a thin pillow,
  // so its face stays gently sloped. It is a share, not a size, so one shape keeps one map at any size.
  const pillow = (BLOCK_PILLOW * Math.min(cols, rows)) / N
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const dx = Math.abs(x + 0.5 - cols / 2)
      const dy = Math.abs(y + 0.5 - rows / 2)
      // The nearest edge of the face, in pixels: the bevel rises from the joint's sunk edge to the face at 45 degrees.
      const fromEdge = Math.min(innerU - dx, innerV - dy)
      const rise = Math.min(1, Math.max(0, fromEdge / BLOCK_DEPTH))
      const u = Math.min(1, dx / Math.max(innerU, 1e-9))
      const v = Math.min(1, dy / Math.max(innerV, 1e-9))
      lum[y * cols + x] = rise * (BLOCK_DEPTH + pillow * (1 - u * u) * (1 - v * v))
    }
  }
  return { cols, rows, lum }
}

/** A rectangular tile's normal map (the Sobel of heightToNormals), wrapping on both edges, RGBA bytes. */
function rectNormals(lum: Float32Array, cols: number, rows: number): Uint8Array {
  const out = new Uint8Array(cols * rows * 4)
  const wrapTo = (i: number, size: number) => ((i % size) + size) % size
  const at = (x: number, y: number) => lum[wrapTo(y, rows) * cols + wrapTo(x, cols)]
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const slopeX = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)) / 8
      const slopeY = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)) / 8
      const nx = -slopeX
      const ny = -slopeY
      const length = Math.hypot(nx, ny, 1)
      const i = (y * cols + x) * 4
      out[i] = Math.round(((nx / length) * 0.5 + 0.5) * 255)
      out[i + 1] = Math.round(((ny / length) * 0.5 + 0.5) * 255)
      out[i + 2] = Math.round((0.5 / length + 0.5) * 255)
      out[i + 3] = 255
    }
  }
  return out
}

const HEIGHTS: Record<DrawnPattern, () => Float32Array> = { ribs, blocks, hammered }

/** The pattern's heights, pixels, PATTERN_TILE square; row 0 is v = 0. */
export const patternHeights = (pattern: DrawnPattern): Float32Array => HEIGHTS[pattern]()

/** The pattern's tangent-space normal map, RGBA bytes, as heightToNormals gives it. */
export const patternNormals = (pattern: DrawnPattern): Uint8Array => heightToNormals(patternHeights(pattern), N, 1)

const textures = new Map<DrawnPattern, Texture>()
/** v24: the rectangular block tiles, by their joint shares (the key a glass's block makes, see glassMaterial) */
const blockTiles = new Map<string, Texture>()

/**
 * The pattern's normal map, made once and shared. It is drawn from numbers alone (no canvas), so it is the real map in
 * the node tests too. Filtered smoothly: glass bends what is behind it, and a nearest-pixel map would show its pixels.
 */
export function patternTexture(pattern: DrawnPattern): Texture {
  let texture = textures.get(pattern)
  if (!texture) {
    texture = mapTexture(patternNormals(pattern), N, N)
    textures.set(pattern, texture)
  }
  return texture
}

/** A normal map as a texture: wrapping, smoothly filtered, read as data (not colour). */
function mapTexture(normals: Uint8Array, cols: number, rows: number): Texture {
  const texture = new DataTexture(normals, cols, rows)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 8
  texture.colorSpace = NoColorSpace
  texture.needsUpdate = true
  return texture
}

/**
 * The key a block tile is cached under (SPEC v24 G1, caching): the joint shares rounded to 3 decimals. A joint's shares
 * carry the shape, so only a zero joint adds its shape to the key.
 */
export function blockKey(jointU: number, jointV: number, shape: number): string {
  const u = round3(jointU)
  const v = round3(jointV)
  return u > 0 && v > 0 ? `blocks:${u}:${v}` : `blocks:0:0:${round3(shape)}`
}

/**
 * v24 (SPEC v24 G1, G2): the normal map of a rectangular block tile, made once per key (see blockKey). One tile covers one
 * block plus one joint: the material sets the repeat.
 */
export function blockTexture(jointU: number, jointV: number, shape: number): Texture {
  const key = blockKey(jointU, jointV, shape)
  let texture = blockTiles.get(key)
  if (!texture) {
    const u = round3(jointU)
    const v = round3(jointV)
    const jointed = u > 0 && v > 0
    const { cols, rows, lum } = blocksRect(u, v, jointed ? u / v : round3(shape))
    texture = mapTexture(rectNormals(lum, cols, rows), cols, rows)
    blockTiles.set(key, texture)
  }
  return texture
}

/** how many pattern textures there are, for the tests (SPEC v21 rule R7); v24: the block tiles count too */
export const patternTextureCount = () => textures.size + blockTiles.size

/** a pixel of a tile, wrapping, for the tests */
export const tileIndex = (x: number, y: number) => wrap(y) * N + wrap(x)
