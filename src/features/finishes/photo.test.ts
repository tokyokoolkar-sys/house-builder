// Photo textures (SPEC v31 rules 2-5): the table against the shipped manifest and the drawn patterns, and the loader.
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { meanOfPixels } from '../../scene/gi/albedo'
import { patternFor } from './patterns'
import { PHOTO_KINDS, photoGain, photoKind } from './photo'
import { rasterContext } from './rasterCanvasTestKit'

interface ManifestAsset {
  family: string
  kind: string
  stem: string
  id: string
  licence: string
  page: string
  authors: string[]
  dimensions_mm: number[]
  tile_m: number
  headroom: number
  storedMeanLinear: number[]
  normal: { meanNormalBefore: number[]; tiltDegBefore: number; meanNormalAfter: number[]; tiltDegAfter: number }
  files: { diff: { file: string; from: string }; nor: { file: string; from: string } }
}
const manifest = JSON.parse(readFileSync(new URL('../../../public/textures/photo/v1/manifest.json', import.meta.url), 'utf8')) as {
  assets: ManifestAsset[]
}

describe('the photo table', () => {
  it('matches the manifest shipped beside the maps: stem, tile size from the asset dimensions, headroom, CC0', () => {
    expect(manifest.assets.map((a) => `${a.family}:${a.kind}`).sort()).toEqual(Object.keys(PHOTO_KINDS).sort())
    for (const asset of manifest.assets) {
      const spec = photoKind(asset.family as never, asset.kind)!
      expect(spec.stem).toBe(asset.stem)
      expect(asset.dimensions_mm[0]).toBe(asset.dimensions_mm[1])
      expect(spec.tile).toBeCloseTo(asset.dimensions_mm[0] / 1000, 6)
      expect(spec.tile).toBe(asset.tile_m)
      expect(spec.headroom).toBe(asset.headroom)
      expect(asset.licence).toBe('CC0')
      expect(asset.page).toBe(`https://polyhaven.com/a/${asset.id}`)
      expect(asset.authors.length).toBeGreaterThan(0)
      expect(asset.files.diff.file).toBe(`${asset.stem}_diff.jpg`)
      expect(asset.files.nor.file).toBe(`${asset.stem}_nor.jpg`)
      expect(asset.files.nor.from).toContain('_nor_gl_1k.jpg')
    }
  })

  it("carries each stored map's exact linear mean from the manifest, about 1 / H per channel", () => {
    for (const asset of manifest.assets) {
      const spec = photoKind(asset.family as never, asset.kind)!
      expect([...spec.meanLinear]).toEqual(asset.storedMeanLinear)
      for (const v of spec.meanLinear) expect(Math.abs(v * spec.headroom - 1)).toBeLessThan(0.02)
    }
  })

  it('ships re-centred normal maps: mean normal within half a degree of +Z (SPEC v31 rule 3)', () => {
    for (const asset of manifest.assets) {
      expect(asset.normal.tiltDegAfter).toBeLessThan(0.5)
      expect(asset.normal.meanNormalAfter[2]).toBeGreaterThan(0.95)
    }
  })

  it('is the first wave only: brick walls, oak floors, shingle roofs; a wooden stair is not drawn in oak, so stays drawn', () => {
    expect(photoKind('wall', 'brick')?.stem).toBe('brick')
    expect(photoKind('floor', 'oak')?.stem).toBe('oak')
    expect(photoKind('roof', 'shingle')?.stem).toBe('shingle')
    for (const [family, kind] of [['wall', 'plaster'], ['wall', 'stone'], ['floor', 'lawn'], ['roof', 'membrane'], ['trim', 'wood'], ['stair', 'wood']] as const) {
      expect(photoKind(family, kind)).toBeNull()
    }
    expect(patternFor('stair', 'wood')).not.toBe(patternFor('floor', 'oak'))
  })

  it("the gain is the map's headroom times the drawn pattern's mean", () => {
    expect(photoGain(PHOTO_KINDS['wall:brick'])).toBeCloseTo(5.6251 * 0.8013, 6)
  })

  // The drawn mean as albedo.ts reads the drawn texture: the canvas drawn down to 32 px, made linear, averaged, and
  // raised by the pattern's headroom (sRGB, so to the 2.2) as the material's colour is.
  it.each(Object.entries(PHOTO_KINDS))('%s: drawnMean is what the drawn pattern reads as, within 2%%', (key, spec) => {
    const [family, kind] = key.split(':') as ['wall' | 'floor' | 'roof', string]
    const pattern = patternFor(family, kind)!
    const size = pattern.size
    const g = rasterContext(size)
    pattern.draw(g, size)
    const { data } = g.getImageData(0, 0, size, size)
    const READ = 32
    const block = size / READ
    const small = new Float32Array(READ * READ * 4)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const to = (Math.floor(y / block) * READ + Math.floor(x / block)) * 4
        for (let c = 0; c < 3; c++) small[to + c] += data[(y * size + x) * 4 + c] / (block * block)
      }
    }
    const mean = meanOfPixels(small, 4, 1 / 255, true)
    const effective = ((mean[0] + mean[1] + mean[2]) / 3) * (pattern.headroom ?? 1) ** 2.2
    expect(Math.abs(effective / spec.drawnMean - 1)).toBeLessThan(0.02)
  })
})

/** fetch and createImageBitmap that answer when told to, and count what was asked. */
function fakeNetwork({ fail }: { fail?: (url: string) => boolean } = {}) {
  const asked: string[] = []
  const pending: (() => void)[] = []
  const bitmaps: { url: string; close: ReturnType<typeof vi.fn> }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      asked.push(url)
      return new Promise((resolve) => {
        pending.push(() => resolve(fail?.(url) ? { ok: false, status: 404 } : { ok: true, status: 200, blob: async () => ({ url }) }))
      })
    }),
  )
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async (blob: { url: string }, options: ImageBitmapOptions) => {
      const made = { width: 1024, height: 1024, url: blob.url, options, close: vi.fn() }
      bitmaps.push(made)
      return made
    }),
  )
  return {
    asked,
    /** every bitmap decoded, with its close() spy */
    bitmaps,
    /** answers every request so far, then lets the promises after them run */
    async release() {
      while (pending.length) pending.shift()!()
      for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0))
    },
  }
}

describe('the photo loader', () => {
  beforeEach(() => {
    vi.resetModules()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('fetches a kind once, on first use, and gives maps (flipped bitmaps, unflipped textures) once they are here', async () => {
    const net = fakeNetwork()
    const { photoMaps, PHOTO_BASE } = await import('./photo')
    const ready = vi.fn()
    expect(photoMaps('wall', 'brick', 1, ready)).toBeNull()
    expect(photoMaps('wall', 'brick', 1, ready)).toBeNull()
    expect(net.asked).toEqual([`${PHOTO_BASE}brick_diff.jpg`, `${PHOTO_BASE}brick_nor.jpg`])
    expect(PHOTO_BASE).toBe('/textures/photo/v1/')
    await net.release()
    expect(ready).toHaveBeenCalledTimes(1)
    const maps = photoMaps('wall', 'brick', 1, ready)!
    expect(maps.map.flipY).toBe(false)
    expect(maps.map.colorSpace).toBe('srgb')
    expect(maps.normal.colorSpace).toBe('')
    expect((maps.map.image as { options: ImageBitmapOptions }).options.imageOrientation).toBe('flipY')
    expect(maps.map.repeat.x).toBe(1)
    expect(maps.gain).toBeCloseTo(5.6251 * 0.8013, 6)
    expect(maps.map.userData.meanLinear).toEqual([0.17911, 0.17718, 0.17516])
    expect(maps.normal.userData.meanLinear).toBeUndefined()
    expect(net.asked).toHaveLength(2)
    expect(ready).toHaveBeenCalledTimes(1)
  })

  it('another scale is a clone sharing the picture, repeated for its own unit', async () => {
    const net = fakeNetwork()
    const { photoMaps } = await import('./photo')
    photoMaps('roof', 'shingle', 1, () => {})
    await net.release()
    const one = photoMaps('roof', 'shingle', 1, () => {})!
    const gable = photoMaps('roof', 'shingle', 0.5, () => {})!
    expect(gable.map).not.toBe(one.map)
    expect(gable.map.source).toBe(one.map.source)
    expect(gable.map.userData.meanLinear).toEqual(one.map.userData.meanLinear)
    expect(gable.normal.source).toBe(one.normal.source)
    expect(gable.map.repeat.x).toBeCloseTo(0.5 / 1.5, 9)
    expect(one.map.repeat.x).toBeCloseTo(1 / 1.5, 9)
    expect(photoMaps('roof', 'shingle', 0.5, () => {})).toBe(gable)
  })

  it("another scale does not bump the shared source's version (WebGL would upload the bitmap again), yet is ready", async () => {
    const net = fakeNetwork()
    const { photoMaps } = await import('./photo')
    photoMaps('roof', 'shingle', 1, () => {})
    await net.release()
    const one = photoMaps('roof', 'shingle', 1, () => {})!
    const before = { map: one.map.source.version, normal: one.normal.source.version, mapOwn: one.map.version }
    expect(before.map).toBeGreaterThan(0)
    const gable = photoMaps('roof', 'shingle', 0.5, () => {})!
    expect(one.map.source.version).toBe(before.map)
    expect(one.normal.source.version).toBe(before.normal)
    expect(one.map.version).toBe(before.mapOwn)
    // Above 0, so neither renderer binds a placeholder for it.
    expect(gable.map.version).toBeGreaterThan(0)
    expect(gable.normal.version).toBeGreaterThan(0)
    // The settings WebGL keys its shared texture on, and the rest that draw it, are the first's.
    for (const [a, b] of [[gable.map, one.map], [gable.normal, one.normal]]) {
      for (const field of ['wrapS', 'wrapT', 'magFilter', 'minFilter', 'anisotropy', 'format', 'internalFormat', 'type', 'generateMipmaps', 'premultiplyAlpha', 'flipY', 'unpackAlignment', 'colorSpace', 'mapping', 'channel'] as const) {
        expect(a[field]).toBe(b[field])
      }
    }
    expect(gable.map.userData).toEqual(one.map.userData)
    expect(gable.map.userData).not.toBe(one.map.userData)
    expect(gable.normal.colorSpace).toBe('')
    expect(gable.map.colorSpace).toBe('srgb')
  })

  it("when one of a kind's two maps fails, the other's decoded bitmap is closed", async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const net = fakeNetwork({ fail: (url) => url.endsWith('brick_nor.jpg') })
    const { photoMaps, photoLoads } = await import('./photo')
    photoMaps('wall', 'brick', 1, () => {})
    await net.release()
    expect(photoLoads()).toEqual({ 'wall:brick': 'failed' })
    expect(net.bitmaps.map((b) => b.url.split('/').pop())).toEqual(['brick_diff.jpg'])
    expect(net.bitmaps[0].close).toHaveBeenCalledTimes(1)
  })

  it('a kind that arrives whole keeps both bitmaps open', async () => {
    const net = fakeNetwork()
    const { photoMaps } = await import('./photo')
    photoMaps('floor', 'oak', 1, () => {})
    await net.release()
    expect(net.bitmaps).toHaveLength(2)
    for (const b of net.bitmaps) expect(b.close).not.toHaveBeenCalled()
  })

  it('nothing is fetched for a kind without photo maps', async () => {
    const net = fakeNetwork()
    const { photoMaps } = await import('./photo')
    expect(photoMaps('wall', 'plaster', 1, () => {})).toBeNull()
    expect(photoMaps('stair', 'wood', 1, () => {})).toBeNull()
    expect(net.asked).toEqual([])
  })

  it('a failed kind is remembered for the page: not retried, nothing thrown, one warning at most, the others load', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const net = fakeNetwork({ fail: (url) => url.includes('brick') || url.includes('shingle') })
    const { photoMaps, photoLoads } = await import('./photo')
    const ready = vi.fn()
    photoMaps('wall', 'brick', 1, ready)
    photoMaps('roof', 'shingle', 1, ready)
    photoMaps('floor', 'oak', 1, ready)
    await net.release()
    expect(photoLoads()).toEqual({ 'wall:brick': 'failed', 'roof:shingle': 'failed', 'floor:oak': 'ready' })
    expect(photoMaps('wall', 'brick', 1, ready)).toBeNull()
    expect(photoMaps('wall', 'brick', 0.5, ready)).toBeNull()
    expect(photoMaps('floor', 'oak', 1, ready)).not.toBeNull()
    expect(net.asked).toHaveLength(6)
    expect(ready).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(error).not.toHaveBeenCalled()
  })

  it('a decode error or no network fails the same way', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    vi.stubGlobal('createImageBitmap', vi.fn(async () => Promise.reject(new Error('decode'))))
    const { photoMaps, photoLoads } = await import('./photo')
    photoMaps('floor', 'oak', 1, () => {})
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0))
    expect(photoLoads()).toEqual({ 'floor:oak': 'failed' })
  })
})
