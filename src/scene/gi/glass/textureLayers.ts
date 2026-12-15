// v35 traced glass, P2 (SPEC v35 rule 3, design B): the pictures of the house's maps as layers of two texture arrays,
// so a traced hit samples the same colour and normal maps the screen does. A layer is keyed by the picture
// (texture.image: a canvas, an ImageBitmap, a DataTexture's { data }), not the Texture: every repeat of one picture is
// one layer, and the repeat stays in the hit record (P1). Layers are filled one per task (setTimeout 0), never inside a
// frame: the picture is drawn into a 512 x 512 canvas, read back and copied into its slice of the array, rows reversed
// for a flipY source so a layer reads with the same UVs as the material's own map. Nothing is allocated until
// textureLayers() is called, and the arrays only when first read or filled.
import type { Texture } from 'three'
import {
  DataArrayTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  UnsignedByteType,
} from 'three'
import { noLayers, type TextureLayers } from './contract'

/** pixels per side of a layer */
export const LAYER_SIZE = 512
const ROW_BYTES = LAYER_SIZE * 4
const LAYER_BYTES = LAYER_SIZE * ROW_BYTES
/** capacity is a multiple of this */
export const LAYER_STEP = 8

/** The layers an array holds for this many pictures: rounded up to LAYER_STEP, at least LAYER_STEP. */
export const layerCapacity = (pictures: number): number => Math.max(LAYER_STEP, Math.ceil(pictures / LAYER_STEP) * LAYER_STEP)

type Slot = 'albedo' | 'normal'
type Picture = object
type Surface = OffscreenCanvas | HTMLCanvasElement
type Readback = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D

/** A DataTexture's picture: bytes, row 0 at v = 0 */
interface DataPicture {
  data: ArrayBufferView
  width: number
  height: number
}

interface Job {
  stack: Stack
  picture: Picture
  flipY: boolean
  /** what is drawn: the picture itself, or the bitmap made from a DataTexture's bytes (closed once drawn) */
  source: CanvasImageSource | null
}

/** One array and the pictures in it. */
interface Stack {
  colorSpace: string
  array: DataArrayTexture | null
  /** landed pictures by layer */
  layers: WeakMap<Picture, number>
  /** layers in use (the next layer to fill) */
  used: number
  /** pictures queued or being filled for this array */
  waiting: Set<Picture>
}

const isDataPicture = (picture: Picture): picture is DataPicture => ArrayBuffer.isView((picture as Partial<DataPicture>).data)

/** rgba8 bytes we can turn into ImageData: three's drawn normal maps */
const isRgba8 = ({ data, width, height }: DataPicture): boolean =>
  (data instanceof Uint8Array || data instanceof Uint8ClampedArray) && width > 0 && height > 0 && data.length === width * height * 4

const isDrawable = (picture: Picture): boolean => {
  const { width, height } = picture as { width?: unknown; height?: unknown }
  return typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0
}

/** a 512 x 512 canvas to read pictures back from, or null where there is none (a node test without a stub) */
function makeSurface(): Surface | null {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(LAYER_SIZE, LAYER_SIZE)
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = LAYER_SIZE
  return canvas
}

const canFill = (): boolean => typeof OffscreenCanvas !== 'undefined' || typeof document !== 'undefined'
const canDecode = (): boolean => typeof createImageBitmap !== 'undefined' && typeof ImageData !== 'undefined'

/**
 * rgba8, 512 x 512 x depth, mipmapped and repeating. Format, filters and colour space are set here once and never
 * changed (OBSTACLES "v31 photo textures": a pipeline compiled across a change of filter class failed for good).
 * Its first upload sends only the first `filled` layers (at least one): WebGPU clears a new texture, so the empty
 * layers need no bytes.
 */
function makeArray(depth: number, colorSpace: string, filled: number): DataArrayTexture {
  const array = new DataArrayTexture(new Uint8Array(LAYER_BYTES * depth), LAYER_SIZE, LAYER_SIZE, depth)
  array.format = RGBAFormat
  array.type = UnsignedByteType
  array.colorSpace = colorSpace
  array.wrapS = array.wrapT = RepeatWrapping
  array.magFilter = LinearFilter
  array.minFilter = LinearMipmapLinearFilter
  array.generateMipmaps = true
  array.flipY = false
  for (let layer = 0; layer < Math.max(filled, 1); layer++) array.addLayerUpdate(layer)
  array.needsUpdate = true
  return array
}

/**
 * The texture layers for the traced glass (design B). `albedo` and `normal` are made when first read or filled, with
 * room for the pictures asked for so far (layerCapacity); a picture past it makes a deeper array holding every earlier
 * layer at the same index, and the old one is disposed. Readers take `albedo` and `normal` again after each onChange
 * and set them as their texture nodes' values: on a marked material three keeps the pipeline for a deeper array (P2
 * gate 3). onChange is called after a layer lands and after a picture is found unreadable when drawn.
 */
export function textureLayers(): TextureLayers {
  const stacks: Record<Slot, Stack> = {
    albedo: { colorSpace: SRGBColorSpace, array: null, layers: new WeakMap(), used: 0, waiting: new Set() },
    normal: { colorSpace: NoColorSpace, array: null, layers: new WeakMap(), used: 0, waiting: new Set() },
  }
  const unreadable = new WeakSet<Picture>()
  const queue: Job[] = []
  const listeners = new Set<() => void>()
  let timer: ReturnType<typeof setTimeout> | null = null
  let surface: Surface | null = null
  let readback: Readback | null = null
  let disposed = false
  let listenerFailed = false

  const arrayOf = (stack: Stack): DataArrayTexture => {
    if (disposed) return stack.colorSpace === SRGBColorSpace ? noLayers.albedo : noLayers.normal
    return (stack.array ??= makeArray(layerCapacity(stack.used + stack.waiting.size), stack.colorSpace, 0))
  }

  /** room for one more layer: a deeper array with every layer so far copied at its own index */
  const makeRoom = (stack: Stack): DataArrayTexture => {
    const array = arrayOf(stack)
    if (stack.used < array.image.depth) return array
    const grown = makeArray(layerCapacity(stack.used + stack.waiting.size), stack.colorSpace, stack.used)
    ;(grown.image.data as Uint8Array).set(array.image.data as Uint8Array)
    array.dispose()
    return (stack.array = grown)
  }

  const changed = () => {
    for (const listener of listeners) {
      // Each in its own try: one that throws must not keep the news from the others.
      try {
        listener()
      } catch (error) {
        if (!listenerFailed) {
          listenerFailed = true
          console.error('Texture layers: a listener failed', error)
        }
      }
    }
  }

  const schedule = () => {
    if (timer === null && queue.length > 0 && !disposed) timer = setTimeout(run, 0)
  }

  const fail = (job: Job) => {
    job.stack.waiting.delete(job.picture)
    unreadable.add(job.picture)
  }

  /** the picture drawn at 512 x 512 and read back, top row first; null when it cannot be read */
  const read = (source: CanvasImageSource): Uint8ClampedArray | null => {
    surface ??= makeSurface()
    readback ??= (surface?.getContext('2d', { willReadFrequently: true }) as Readback | null) ?? null
    if (!readback) return null
    readback.globalCompositeOperation = 'copy'
    readback.imageSmoothingEnabled = true
    readback.imageSmoothingQuality = 'high'
    try {
      readback.drawImage(source, 0, 0, LAYER_SIZE, LAYER_SIZE)
      return readback.getImageData(0, 0, LAYER_SIZE, LAYER_SIZE).data
    } catch {
      // Another origin without CORS taints the canvas for good: the next picture gets a fresh one.
      surface = readback = null
      return null
    }
  }

  const land = (job: Job, pixels: Uint8ClampedArray) => {
    const { stack } = job
    const array = makeRoom(stack)
    const layer = stack.used++
    const target = array.image.data as Uint8Array
    const base = layer * LAYER_BYTES
    // A flipY source is uploaded with its top row at v = 1; the array is not flipped, so its rows go in bottom-up.
    if (job.flipY) {
      for (let row = 0; row < LAYER_SIZE; row++) {
        target.set(pixels.subarray(row * ROW_BYTES, (row + 1) * ROW_BYTES), base + (LAYER_SIZE - 1 - row) * ROW_BYTES)
      }
    } else {
      target.set(pixels, base)
    }
    // Only this layer is uploaded (three's WebGPU backend honours layer updates); the mips are made again.
    array.addLayerUpdate(layer)
    array.needsUpdate = true
    stack.waiting.delete(job.picture)
    stack.layers.set(job.picture, layer)
  }

  /** a DataTexture's bytes as a bitmap (decoded off this task); the job goes back to the front of the queue */
  const decode = (job: Job) => {
    const { data, width, height } = job.picture as DataPicture
    const bytes = new Uint8ClampedArray(data.buffer as ArrayBuffer, data.byteOffset, data.byteLength)
    createImageBitmap(new ImageData(bytes, width, height)).then(
      (bitmap) => {
        if (disposed) return bitmap.close()
        queue.unshift({ ...job, source: bitmap })
        schedule()
      },
      () => {
        if (disposed) return
        fail(job)
        changed()
      },
    )
  }

  /** one task: one layer filled (or one DataTexture sent to be decoded) */
  function run() {
    timer = null
    const job = queue.shift()
    if (!job || disposed) return
    if (!job.source) {
      decode(job)
    } else {
      const pixels = read(job.source)
      if (job.source !== job.picture) (job.source as ImageBitmap).close()
      if (pixels) land(job, pixels)
      else fail(job)
      changed()
    }
    schedule()
  }

  /** whether this picture can be read at all, before trying (it may still fail when drawn: another origin) */
  const fillable = (picture: Picture | null | undefined): picture is Picture => {
    if (!picture || unreadable.has(picture) || !canFill()) return false
    return isDataPicture(picture) ? isRgba8(picture) && canDecode() : isDrawable(picture)
  }

  return {
    get albedo() {
      return arrayOf(stacks.albedo)
    },
    get normal() {
      return arrayOf(stacks.normal)
    },
    layerOf(texture, slot) {
      const picture = texture?.image as Picture | null | undefined
      if (disposed || !fillable(picture)) return -1
      const stack = stacks[slot]
      const layer = stack.layers.get(picture)
      if (layer !== undefined) return layer
      if (!stack.waiting.has(picture)) {
        stack.waiting.add(picture)
        queue.push({ stack, picture, flipY: texture!.flipY, source: isDataPicture(picture) ? null : (picture as CanvasImageSource) })
        schedule()
      }
      return -1
    },
    readable: (texture: Texture) => fillable(texture.image as Picture | null | undefined),
    get pending() {
      return stacks.albedo.waiting.size + stacks.normal.waiting.size
    },
    onChange(callback) {
      listeners.add(callback)
      return () => void listeners.delete(callback)
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (timer !== null) clearTimeout(timer)
      timer = null
      for (const job of queue) if (job.source && job.source !== job.picture) (job.source as ImageBitmap).close()
      queue.length = 0
      for (const stack of Object.values(stacks)) {
        stack.array?.dispose()
        stack.array = null
        stack.waiting.clear()
      }
      listeners.clear()
      surface = readback = null
    },
  }
}
