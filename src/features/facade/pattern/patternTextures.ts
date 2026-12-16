// v36 (SPEC v36 rule 7): the alpha textures of a pattern's sheets. A panel's holes, round or square, one to a tile of
// `pitch` metres and sized so the open share of the sheet is `open`; a mesh part's woven threads, open 0.5. Coordinates
// on a sheet's faces are metres (partGeometry), so a tile repeats once per pitch. Made as data, not on a canvas: the
// same in the browser and the tests.
//
// The `open` rule changes a panel's open ratio copy by copy. Neither renderer reads a per-instance attribute in its
// stock materials without a shader patch of its own (GLSL for WebGL, TSL for WebGPU), so the ratio is binned instead:
// copies are drawn by OPEN_STEP bins, each with its own texture.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three'
import { FACADE_PATTERN } from '../../../core/constants'
import type { CellPart } from '../../../core/types'
import { HeldCache } from './heldCache'

/** A tile's pixels a side. */
export const TILE = 64
/** Samples a side per pixel: a texel's alpha is how much of it the sheet covers. */
const SAMPLES = 8
/** The step a panel's open ratio is drawn at. */
export const OPEN_STEP = 0.05
/** A mesh part's weave: a thread every this many metres, both ways. */
export const MESH_PITCH = 0.025

export type HoleShape = NonNullable<CellPart['holes']>['shape']

/** An open ratio pulled into its limits and onto its bin. */
export function openBin(open: number): number {
  const { min, max } = FACADE_PATTERN.rule.open
  const kept = Number.isFinite(open) ? Math.min(max, Math.max(min, open)) : min
  return Math.round(Math.round(kept / OPEN_STEP) * OPEN_STEP * 100) / 100
}

/** The share of a unit tile a centred circle of radius r covers, cut to the tile. */
function circleShare(r: number): number {
  if (r <= 0.5) return Math.PI * r * r
  if (r >= Math.SQRT1_2) return 1
  // The circle less the four caps beyond the tile's edges, each at 0.5 from the centre.
  const cap = r * r * Math.acos(0.5 / r) - 0.5 * Math.sqrt(r * r - 0.25)
  return Math.PI * r * r - 4 * cap
}

/** A round hole's radius, as a share of its tile, that leaves `open` of the tile open (it may run past the tile's edges). */
export function holeRadius(open: number): number {
  let [low, high] = [0, Math.SQRT1_2]
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2
    if (circleShare(mid) < open) low = mid
    else high = mid
  }
  return (low + high) / 2
}

/** Whether a point of a unit tile is open: in the hole, or between a mesh's threads. */
type OpenAt = (u: number, v: number) => boolean

function holeTest(shape: HoleShape, open: number): OpenAt {
  if (shape === 'square') {
    const half = Math.sqrt(open) / 2
    return (u, v) => Math.abs(u - 0.5) < half && Math.abs(v - 0.5) < half
  }
  const r = holeRadius(open)
  return (u, v) => (u - 0.5) ** 2 + (v - 0.5) ** 2 < r * r
}

/** Threads along the tile's edges, so their crossings sit at its corners, wide enough to leave half of it open. */
function weaveTest(): OpenAt {
  const half = (1 - Math.sqrt(FACADE_PATTERN.meshOpen)) / 2
  const offEdge = (t: number) => Math.min(t, 1 - t) >= half
  return (u, v) => offEdge(u) && offEdge(v)
}

/** A tile's RGBA bytes, every channel the share of its texel the sheet covers (alpha maps read green). */
function tile(isOpen: OpenAt): Uint8Array {
  const data = new Uint8Array(TILE * TILE * 4)
  for (let j = 0; j < TILE; j++) {
    for (let i = 0; i < TILE; i++) {
      let solid = 0
      for (let b = 0; b < SAMPLES; b++) {
        for (let a = 0; a < SAMPLES; a++) {
          if (!isOpen((i + (a + 0.5) / SAMPLES) / TILE, (j + (b + 0.5) / SAMPLES) / TILE)) solid++
        }
      }
      data.fill(Math.round((255 * solid) / (SAMPLES * SAMPLES)), (j * TILE + i) * 4, (j * TILE + i) * 4 + 4)
    }
  }
  return data
}

/** The open share of a tile's bytes: what its alpha leaves uncovered. */
export function openRatio(data: Uint8Array): number {
  let covered = 0
  for (let k = 1; k < data.length; k += 4) covered += data[k]
  return 1 - covered / (255 * (data.length / 4))
}

const tiles = new Map<string, Uint8Array>()
/** How many hole textures are kept beyond those a kept material holds (the cell editor drags the pitch: each is a key). */
export const PATTERN_TEXTURE_MAX = 64

const textures = new HeldCache<DataTexture>(PATTERN_TEXTURE_MAX, (texture) => texture.dispose())

function tileOf(key: string, isOpen: () => OpenAt): Uint8Array {
  let data = tiles.get(key)
  if (!data) {
    data = tile(isOpen())
    tiles.set(key, data)
  }
  return data
}

/** A tile repeating once every `pitch` metres, mipmapped, shared under its key. */
function textureOf(key: string, data: Uint8Array, pitch: number): DataTexture {
  return textures.get(`${key}@${pitch}`, () => {
    const texture = new DataTexture(data, TILE, TILE, RGBAFormat, UnsignedByteType)
    texture.wrapS = texture.wrapT = RepeatWrapping
    texture.repeat.set(1 / pitch, 1 / pitch)
    texture.magFilter = LinearFilter
    texture.minFilter = LinearMipmapLinearFilter
    texture.generateMipmaps = true
    texture.needsUpdate = true
    return texture
  })
}

/** Keeps a texture from being disposed until the returned release is called (a material wearing it holds it). */
export const holdPatternTexture = (texture: DataTexture): (() => void) => textures.hold(texture)

/** The bytes of a hole tile, for the tests. */
export const holeTile = (shape: HoleShape, open: number): Uint8Array => tileOf(`${shape}:${openBin(open)}`, () => holeTest(shape, openBin(open)))
/** The bytes of the mesh tile, for the tests. */
export const meshTile = (): Uint8Array => tileOf('mesh', weaveTest)

/** A panel's holes at this pitch (metres) and open ratio (drawn at its bin). The same texture for the same arguments while kept. */
export function holesTexture(shape: HoleShape, pitch: number, open: number): DataTexture {
  const key = `${shape}:${openBin(open)}`
  return textureOf(key, holeTile(shape, open), pitch)
}

/** A mesh part's weave, open 0.5, a thread every MESH_PITCH. */
export const meshTexture = (): DataTexture => textureOf('mesh', meshTile(), MESH_PITCH)

/** How many textures are kept, for the tests. */
export const patternTextureCount = () => textures.size
