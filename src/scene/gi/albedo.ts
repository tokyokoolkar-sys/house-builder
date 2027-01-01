// v29 DDGI (SPEC v29 rule 5): the colour a ray sees where it hits, as one value per BVH object. The material's colour
// alone would make every textured finish and the lawn white, and the plants (white material, vertex colours) too, so
// it is multiplied by the mean colour of the material's picture and by the mean of its vertex colours. Each mean is
// computed once, from a small sample, and cached.
import { SRGBColorSpace, type BufferGeometry, type Color, type Material, type Mesh, type Texture } from 'three'

/** a mean is read from at most this many texels or vertices: plenty for a mean, cheap for a large picture */
const SAMPLES = 4096
/** a picture is drawn this small to be read */
const READ_SIZE = 32
/** v57 rule 56: how long means are read ahead for in one picture (ms), beside a slice of the rays' tree (SLICE_MS in ddgiSystem) */
const AHEAD_MS = 3

export type RGB = [number, number, number]

/** sRGB to linear for one channel in 0..1 (the standard curve, as three's ColorManagement uses). */
export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4)
}

/**
 * The mean colour of interleaved pixels (`channels` per pixel, at least 3; values scaled by `scale` to 0..1), every
 * `step`-th pixel. When `srgb`, each pixel is made linear before it is summed, so the mean is the light a surface
 * reflects on average and not the mean of encoded numbers.
 */
export function meanOfPixels(data: ArrayLike<number>, channels: number, scale: number, srgb: boolean, step = 1): RGB {
  const sum: RGB = [0, 0, 0]
  let n = 0
  for (let i = 0; i + 2 < data.length; i += channels * step) {
    for (let c = 0; c < 3; c++) {
      const v = data[i + c] * scale
      sum[c] += srgb ? srgbToLinear(v) : v
    }
    n++
  }
  return n > 0 ? [sum[0] / n, sum[1] / n, sum[2] / n] : [1, 1, 1]
}

type Drawable = CanvasImageSource & { width?: number; height?: number; complete?: boolean; naturalWidth?: number }
type DataImage = { data?: ArrayLike<number> & { BYTES_PER_ELEMENT?: number }; width?: number; height?: number }

/** A small canvas to read pictures through, made on first use (none in a worker or a test run without a DOM). */
let reader: { context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D } | null | undefined
function readerContext() {
  if (reader !== undefined) return reader?.context ?? null
  reader = null
  try {
    const canvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(READ_SIZE, READ_SIZE)
        : typeof document !== 'undefined'
          ? Object.assign(document.createElement('canvas'), { width: READ_SIZE, height: READ_SIZE })
          : null
    const context = canvas?.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
    if (context) reader = { context }
  } catch {
    reader = null
  }
  return reader?.context ?? null
}

/** 'later' while the picture is still loading (try again), null when it cannot be read (use the colour alone). */
function readTextureMean(texture: Texture): RGB | null | 'later' {
  const image = texture.image as (Drawable & DataImage) | null | undefined
  if (!image) return 'later'
  const srgb = texture.colorSpace === SRGBColorSpace
  // A DataTexture: its texels are at hand. Only 8-bit and float data are read; anything else keeps the colour.
  if (image.data && image.width && image.height) {
    const data = image.data
    const channels = Math.round(data.length / (image.width * image.height))
    if (channels < 3) return null
    const bytes = data.BYTES_PER_ELEMENT ?? 4
    const isFloat = data instanceof Float32Array
    if (bytes !== 1 && !isFloat) return null
    const pixels = image.width * image.height
    return meanOfPixels(data, channels, isFloat ? 1 : 1 / 255, srgb, Math.max(1, Math.floor(pixels / SAMPLES)))
  }
  if (image.complete === false || image.naturalWidth === 0) return 'later'
  const context = readerContext()
  if (!context) return null
  try {
    context.clearRect(0, 0, READ_SIZE, READ_SIZE)
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, 0, 0, READ_SIZE, READ_SIZE)
    // Throws for a picture from another origin without CORS: the colour alone, then.
    const pixels = context.getImageData(0, 0, READ_SIZE, READ_SIZE).data
    return meanOfPixels(pixels, 4, 1 / 255, srgb)
  } catch {
    return null
  }
}

const textureMeans = new Map<string, RGB | null>()
const keyOf = (texture: Texture) => `${texture.uuid}:${texture.version}`
const vertexMeans = new Map<string, RGB>()

/**
 * v31: the exact linear mean a texture says it has (`userData.meanLinear`, three finite numbers), or null. The photo
 * maps carry it: a 32 px downscale of a high-contrast photo reads about 9 % dark. Drawn textures carry none.
 */
function knownMean(texture: Texture): RGB | null {
  const mean = (texture.userData as { meanLinear?: unknown } | undefined)?.meanLinear
  if (!Array.isArray(mean) || mean.length !== 3 || !mean.every((v) => typeof v === 'number' && Number.isFinite(v))) return null
  return [mean[0], mean[1], mean[2]] as RGB
}

/**
 * The mean linear colour of a texture, or null when it cannot be read (yet): the mean it carries when it has one,
 * else read from its picture and cached by uuid and version.
 */
export function textureMean(texture: Texture): RGB | null {
  const known = knownMean(texture)
  if (known) return known
  const key = keyOf(texture)
  if (textureMeans.has(key)) return textureMeans.get(key) ?? null
  const mean = readTextureMean(texture)
  if (mean === 'later') return null
  textureMeans.set(key, mean)
  return mean
}

const coloursKey = (geometry: BufferGeometry) => `${geometry.uuid}:${(geometry.getAttribute('color') as { version?: number } | undefined)?.version ?? 0}`

/** The mean of a geometry's vertex colours (linear, as three keeps them), or null when it has none. */
export function vertexColourMean(geometry: BufferGeometry): RGB | null {
  const colours = geometry.getAttribute('color')
  if (!colours || colours.count === 0) return null
  const key = coloursKey(geometry)
  const cached = vertexMeans.get(key)
  if (cached) return cached
  const step = Math.max(1, Math.floor(colours.count / SAMPLES))
  const sum: RGB = [0, 0, 0]
  let n = 0
  for (let i = 0; i < colours.count; i += step) {
    sum[0] += colours.getX(i)
    sum[1] += colours.getY(i)
    sum[2] += colours.getZ(i)
    n++
  }
  const mean: RGB = [sum[0] / n, sum[1] / n, sum[2] / n]
  vertexMeans.set(key, mean)
  return mean
}

type Surface = Material & { color?: Color; map?: Texture | null; vertexColors?: boolean }

/**
 * v57 rule 56: reads the means that surfaceAlbedo will ask for with these meshes, a few in each picture. On a first visit they took 20 ms of the
 * one step that hands the rays the new house. What is not read by then, or has no picture yet, is read there as before. `next` waits
 * for a picture; `wanted` tells whether anybody still asks.
 */
export async function readMeansAhead(meshes: readonly Mesh[], next: () => Promise<unknown>, wanted: () => boolean): Promise<void> {
  const reads = new Map<object, () => unknown>()
  for (const mesh of meshes) {
    for (const surface of [mesh.material].flat() as (Surface | null)[]) {
      const { map, vertexColors } = surface ?? {}
      if (map && !knownMean(map) && !textureMeans.has(keyOf(map))) reads.set(map, () => textureMean(map))
      if (vertexColors && !vertexMeans.has(coloursKey(mesh.geometry))) reads.set(mesh.geometry, () => vertexColourMean(mesh.geometry))
    }
  }
  let from = -Infinity
  for (const read of reads.values()) {
    if (performance.now() - from >= AHEAD_MS) {
      await next()
      if (!wanted()) return
      from = performance.now()
    }
    read()
  }
}

/**
 * The albedo a ray sees on a mesh drawn with this material: its colour (linear), times its picture's mean colour,
 * times the mean vertex colour when the material uses vertex colours. Written into `target`.
 */
export function surfaceAlbedo(material: Material | null, geometry: BufferGeometry, target: Color): Color {
  const surface = material as Surface | null
  target.setRGB(1, 1, 1)
  if (!surface) return target
  if (surface.color) target.copy(surface.color)
  if (surface.map) {
    const mean = textureMean(surface.map)
    if (mean) target.setRGB(target.r * mean[0], target.g * mean[1], target.b * mean[2])
  }
  if (surface.vertexColors) {
    const mean = vertexColourMean(geometry)
    if (mean) target.setRGB(target.r * mean[0], target.g * mean[1], target.b * mean[2])
  }
  return target
}
