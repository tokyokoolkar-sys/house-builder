// v35 traced glass, P2 (design B): the texture layers, with a canvas readback stub (layerCanvasTestKit) and the app's
// own drawn finish maps (canvasStub).
import { CanvasTexture, DataTexture, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture } from 'three'
import type { DataArrayTexture } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NATURAL, type FinishFamily } from '../../../core/finishes'
import { stubCanvas } from '../../../features/finishes/canvasStub'
import { finishNormalMap } from '../../../features/finishes/normalMaps'
import { PHOTO_KINDS } from '../../../features/finishes/photo'
import { finishTexture } from '../../../features/finishes/textures'
import { fakePicture, madeBitmaps, stubLayerCanvas, type FakePicture, type RGBA } from './layerCanvasTestKit'
import { LAYER_SIZE, layerCapacity, textureLayers } from './textureLayers'

const GREY: RGBA = [90, 90, 90, 255]
const RED: RGBA = [250, 10, 10, 255]

/** a 4 x 4 picture, grey with its top-left pixel red */
const marked = () => fakePicture(4, 4, (x, y) => (x === 0 && y === 0 ? RED : GREY))
const plain = (shade = 90) => fakePicture(2, 2, () => [shade, shade, shade, 255])

/** a canvas map as finishTexture makes one: flipY true (three's default) */
const canvasMap = (picture: FakePicture) => new CanvasTexture(picture as unknown as HTMLCanvasElement)
/** a photo map as photo.ts makes one: an ImageBitmap flipped at decode, flipY false */
function photoMap(picture: FakePicture): Texture {
  const texture = new Texture(picture as unknown as ImageBitmap)
  texture.flipY = false
  return texture
}

/** the texel of a layer at (x, row), row 0 at v = 0 */
function texel(array: DataArrayTexture, layer: number, x: number, row: number): number[] {
  const at = ((layer * LAYER_SIZE + row) * LAYER_SIZE + x) * 4
  return [...(array.image.data as Uint8Array).subarray(at, at + 4)]
}

const disposals = (array: DataArrayTexture) => {
  const seen = { count: 0 }
  array.addEventListener('dispose', () => seen.count++)
  return seen
}

beforeEach(() => {
  vi.useFakeTimers()
  stubLayerCanvas()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('textureLayers', () => {
  it('makes both arrays as design B: rgba8, 512 square, sRGB and linear, mipmapped, repeating, not flipped', () => {
    const layers = textureLayers()
    for (const [array, colorSpace] of [
      [layers.albedo, SRGBColorSpace],
      [layers.normal, NoColorSpace],
    ] as const) {
      expect(array.image.width).toBe(LAYER_SIZE)
      expect(array.image.height).toBe(LAYER_SIZE)
      expect(array.image.depth).toBe(8)
      expect(array.image.data).toBeInstanceOf(Uint8Array)
      expect(array.colorSpace).toBe(colorSpace)
      expect(array.generateMipmaps).toBe(true)
      expect(array.minFilter).toBe(LinearMipmapLinearFilter)
      expect(array.wrapS).toBe(RepeatWrapping)
      expect(array.wrapT).toBe(RepeatWrapping)
      expect(array.flipY).toBe(false)
      // the first upload sends one layer, not the whole empty array
      expect([...array.layerUpdates]).toEqual([0])
    }
    layers.dispose()
  })

  it('gives one layer per picture across repeats (a canvas under several scales, a photo bitmap shared)', async () => {
    stubCanvas()
    const layers = textureLayers()
    const brick = finishTexture('wall', 'brick', 1)!
    const brickGable = finishTexture('wall', 'brick', 0.5)!
    expect(brickGable).not.toBe(brick)
    expect(brickGable.image).toBe(brick.image)
    const photo = photoMap(plain())
    const photoScaled = new Texture()
    photoScaled.source = photo.source
    photoScaled.repeat.set(3, 3)
    for (const texture of [brick, brickGable, photo, photoScaled]) layers.layerOf(texture, 'albedo')
    expect(layers.pending).toBe(2)
    await vi.runAllTimersAsync()
    expect(layers.pending).toBe(0)
    expect([brick, brickGable, photo, photoScaled].map((t) => layers.layerOf(t, 'albedo'))).toEqual([0, 0, 1, 1])
    layers.dispose()
  })

  it('answers -1 while a picture waits and its layer once its task has run, one layer per task', async () => {
    const layers = textureLayers()
    const maps = [canvasMap(plain(10)), canvasMap(plain(20)), canvasMap(plain(30))]
    expect(maps.map((t) => layers.layerOf(t, 'albedo'))).toEqual([-1, -1, -1])
    expect(layers.pending).toBe(3)
    // asking again queues nothing more
    expect(layers.layerOf(maps[0], 'albedo')).toBe(-1)
    expect(layers.pending).toBe(3)
    await vi.advanceTimersToNextTimerAsync()
    expect(layers.pending).toBe(2)
    expect(maps.map((t) => layers.layerOf(t, 'albedo'))).toEqual([0, -1, -1])
    await vi.advanceTimersToNextTimerAsync()
    await vi.advanceTimersToNextTimerAsync()
    expect(maps.map((t) => layers.layerOf(t, 'albedo'))).toEqual([0, 1, 2])
    expect(texel(layers.albedo, 2, 7, 7)).toEqual([30, 30, 30, 255])
    expect([...layers.albedo.layerUpdates]).toEqual([0, 1, 2])
    layers.dispose()
  })

  it('counts pending and calls onChange after each layer lands, until unsubscribed', async () => {
    const layers = textureLayers()
    const calls: number[] = []
    const stop = layers.onChange(() => calls.push(layers.pending))
    layers.layerOf(canvasMap(plain(1)), 'albedo')
    layers.layerOf(photoMap(plain(2)), 'normal')
    expect(layers.pending).toBe(2)
    await vi.advanceTimersToNextTimerAsync()
    expect(calls).toEqual([1])
    stop()
    await vi.runAllTimersAsync()
    expect(calls).toEqual([1])
    expect(layers.pending).toBe(0)
    layers.dispose()
  })

  it('keeps calling the other listeners when one throws', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const layers = textureLayers()
    const calls: string[] = []
    layers.onChange(() => {
      throw new Error('a listener fails')
    })
    layers.onChange(() => calls.push('second'))
    layers.layerOf(canvasMap(plain()), 'albedo')
    await vi.runAllTimersAsync()
    expect(calls).toEqual(['second'])
    expect(error).toHaveBeenCalledTimes(1)
    layers.dispose()
  })

  it('reports a picture that cannot be read (another origin without CORS), and reads the next one', async () => {
    const layers = textureLayers()
    const changes = vi.fn()
    layers.onChange(changes)
    const foreign = plain()
    foreign.tainted = true
    const foreignMap = canvasMap(foreign)
    const local = canvasMap(plain(40))
    expect(layers.readable(foreignMap)).toBe(true)
    layers.layerOf(foreignMap, 'albedo')
    layers.layerOf(local, 'albedo')
    await vi.runAllTimersAsync()
    expect(layers.readable(foreignMap)).toBe(false)
    expect(layers.layerOf(foreignMap, 'albedo')).toBe(-1)
    expect(layers.pending).toBe(0)
    expect(changes).toHaveBeenCalledTimes(2)
    // the tainted canvas was dropped: the next picture still reads, into the first layer
    expect(layers.layerOf(local, 'albedo')).toBe(0)
    expect(texel(layers.albedo, 0, 0, 0)).toEqual([40, 40, 40, 255])
    layers.dispose()
  })

  it('reports every picture unreadable where there is no canvas (a node test), and one with no image', () => {
    vi.unstubAllGlobals()
    const layers = textureLayers()
    const map = canvasMap(plain())
    expect(layers.readable(map)).toBe(false)
    expect(layers.layerOf(map, 'albedo')).toBe(-1)
    expect(layers.pending).toBe(0)
    stubLayerCanvas()
    const blank = new Texture()
    expect(layers.readable(blank)).toBe(false)
    expect(layers.layerOf(blank, 'albedo')).toBe(-1)
    expect(layers.layerOf(null, 'albedo')).toBe(-1)
    expect(layers.pending).toBe(0)
    layers.dispose()
  })

  it('starts at the pictures asked for rounded up to 8', () => {
    const layers = textureLayers()
    for (let i = 0; i < 9; i++) layers.layerOf(canvasMap(plain(i)), 'albedo')
    expect(layers.albedo.image.depth).toBe(16)
    expect(layers.normal.image.depth).toBe(8)
    layers.dispose()
    expect([0, 1, 8, 9, 16, 17].map(layerCapacity)).toEqual([8, 8, 8, 16, 16, 24])
  })

  it('grows to a deeper array that keeps every layer at its index, and frees the old one', async () => {
    const layers = textureLayers()
    const maps = Array.from({ length: 8 }, (_, i) => canvasMap(plain(i * 10)))
    for (const map of maps) layers.layerOf(map, 'albedo')
    await vi.runAllTimersAsync()
    const before = layers.albedo
    expect(before.image.depth).toBe(8)
    const freed = disposals(before)
    const changes = vi.fn()
    layers.onChange(changes)
    const ninth = canvasMap(plain(200))
    layers.layerOf(ninth, 'albedo')
    await vi.runAllTimersAsync()
    const after = layers.albedo
    expect(after).not.toBe(before)
    expect(after.image.depth).toBe(16)
    expect(freed.count).toBe(1)
    expect(changes).toHaveBeenCalledTimes(1)
    expect(maps.map((t) => layers.layerOf(t, 'albedo'))).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(layers.layerOf(ninth, 'albedo')).toBe(8)
    for (let i = 0; i < 8; i++) expect(texel(after, i, 5, 5)).toEqual([i * 10, i * 10, i * 10, 255])
    expect(texel(after, 8, 5, 5)).toEqual([200, 200, 200, 255])
    // its first upload carries the copied layers as well as the new one; the rest of it is cleared by WebGPU
    expect([...after.layerUpdates]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
    // the same settings from creation (one format and filter class)
    expect([after.colorSpace, after.minFilter, after.generateMipmaps, after.flipY]).toEqual([
      before.colorSpace,
      before.minFilter,
      before.generateMipmaps,
      before.flipY,
    ])
    layers.dispose()
  })

  it('dispose frees both arrays and cancels the fills still waiting, closing a bitmap it made', async () => {
    const layers = textureLayers()
    const freed = [disposals(layers.albedo), disposals(layers.normal)]
    const changes = vi.fn()
    layers.onChange(changes)
    const map = canvasMap(plain())
    const normals = new DataTexture(new Uint8Array(4 * 4 * 4).fill(128), 4, 4)
    // the DataTexture's bitmap arrives only after dispose
    const decoded = fakePicture(4, 4, () => GREY)
    let arrive = () => {}
    vi.stubGlobal('createImageBitmap', () => new Promise((resolve) => (arrive = () => resolve(decoded))))
    layers.layerOf(map, 'albedo')
    layers.layerOf(normals, 'normal')
    layers.layerOf(canvasMap(plain(70)), 'albedo')
    // the canvas lands; the DataTexture is sent to be decoded; the second canvas waits
    await vi.advanceTimersToNextTimerAsync()
    await vi.advanceTimersToNextTimerAsync()
    expect(changes).toHaveBeenCalledTimes(1)
    expect(layers.pending).toBe(2)
    layers.dispose()
    expect(freed.map((f) => f.count)).toEqual([1, 1])
    expect(vi.getTimerCount()).toBe(0)
    arrive()
    await vi.runAllTimersAsync()
    expect(changes).toHaveBeenCalledTimes(1)
    expect(decoded.closed).toBe(true)
    expect(layers.layerOf(normals, 'normal')).toBe(-1)
    expect(layers.layerOf(map, 'albedo')).toBe(-1)
    // a second dispose does nothing
    layers.dispose()
  })

  it("accepts a drawn DataTexture normal map (the app's own), through a bitmap it then closes", async () => {
    stubCanvas()
    const layers = textureLayers()
    const normal = finishNormalMap('wall', 'brick')!
    expect(normal).toBeInstanceOf(DataTexture)
    expect(layers.readable(normal)).toBe(true)
    expect(layers.layerOf(normal, 'normal')).toBe(-1)
    await vi.runAllTimersAsync()
    expect(layers.layerOf(normal, 'normal')).toBe(0)
    // the stub's canvas is blank, so the map is flat: (128, 128, 255)
    expect(texel(layers.normal, 0, 0, 0)).toEqual([128, 128, 255, 255])
    expect(madeBitmaps).toHaveLength(1)
    expect(madeBitmaps[0].closed).toBe(true)
    layers.dispose()
  })

  it('reports a DataTexture that is not rgba8 bytes unreadable', () => {
    const layers = textureLayers()
    expect(layers.readable(new DataTexture(new Float32Array(16), 2, 2))).toBe(false)
    layers.dispose()
  })

  describe('honours each source kind\'s flipY: the top-left pixel of the picture lands where the map shows it', () => {
    const top = LAYER_SIZE - 1
    it('a canvas map (flipY true): its top row is v = 1, the last row of the layer', async () => {
      const layers = textureLayers()
      const map = canvasMap(marked())
      expect(map.flipY).toBe(true)
      layers.layerOf(map, 'albedo')
      await vi.runAllTimersAsync()
      expect(texel(layers.albedo, 0, 0, top)).toEqual([...RED])
      expect(texel(layers.albedo, 0, 0, 0)).toEqual([...GREY])
      layers.dispose()
    })

    it('a photo map (ImageBitmap, flipY false, flipped at decode): its first row is v = 0, the first of the layer', async () => {
      const layers = textureLayers()
      layers.layerOf(photoMap(marked()), 'albedo')
      await vi.runAllTimersAsync()
      expect(texel(layers.albedo, 0, 0, 0)).toEqual([...RED])
      expect(texel(layers.albedo, 0, 0, top)).toEqual([...GREY])
      layers.dispose()
    })

    it('a DataTexture (flipY false): its row 0 is v = 0, the first of the layer', async () => {
      const layers = textureLayers()
      const map = new DataTexture(marked().pixels.slice(), 4, 4)
      expect(map.flipY).toBe(false)
      layers.layerOf(map, 'normal')
      await vi.runAllTimersAsync()
      expect(texel(layers.normal, 0, 0, 0)).toEqual([...RED])
      expect(texel(layers.normal, 0, 0, top)).toEqual([...GREY])
      layers.dispose()
    })
  })

  it('fits every drawn finish kind and photo kind at its starting capacity, each picture in a layer of its own', async () => {
    stubCanvas()
    const layers = textureLayers()
    const albedo = new Set<Texture>()
    const normal = new Set<Texture>()
    for (const family of Object.keys(NATURAL) as FinishFamily[]) {
      for (const kind of Object.keys(NATURAL[family])) {
        const map = finishTexture(family, kind)
        if (map) albedo.add(map)
        const normalMap = finishNormalMap(family, kind)
        if (normalMap) normal.add(normalMap)
      }
    }
    const drawn = albedo.size
    expect(normal.size).toBe(drawn)
    // each photo kind's diffuse and normal bitmaps
    for (let kind = 0; kind < Object.keys(PHOTO_KINDS).length; kind++) {
      albedo.add(photoMap(plain()))
      normal.add(photoMap(plain()))
    }
    expect(drawn).toBeGreaterThan(0)
    for (const map of albedo) layers.layerOf(map, 'albedo')
    for (const map of normal) layers.layerOf(map, 'normal')
    const arrays = [layers.albedo, layers.normal]
    expect(arrays.map((a) => a.image.depth)).toEqual([layerCapacity(albedo.size), layerCapacity(normal.size)])
    await vi.runAllTimersAsync()
    expect(layers.pending).toBe(0)
    // no growth: the arrays made at the start hold them all
    expect([layers.albedo, layers.normal]).toEqual(arrays)
    for (const [maps, slot] of [
      [albedo, 'albedo'],
      [normal, 'normal'],
    ] as const) {
      const used = [...maps].map((map) => layers.layerOf(map, slot))
      expect(new Set(used).size).toBe(maps.size)
      expect(Math.min(...used)).toBe(0)
      expect(Math.max(...used)).toBe(maps.size - 1)
    }
    layers.dispose()
  })
})
