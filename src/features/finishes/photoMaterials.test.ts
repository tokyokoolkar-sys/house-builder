// Photo textures on the shared finish materials (SPEC v31 rules 4-5): swapped in place, tinted by the finish's colour
// at the drawn brightness wherever a colour is set, back to the drawn finish exactly, and following the setting and
// the look whatever order the maps arrive in.
import { Color, FloatType, IntType, NearestFilter, UnsignedIntType, type Texture } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLOR_INVALID } from '../../core/constants'
import { stubCanvas } from './canvasStub'

/** fetch and createImageBitmap that answer when told to, and count what was asked. */
function fakeNetwork({ fail }: { fail?: (url: string) => boolean } = {}) {
  const asked: string[] = []
  const pending: (() => void)[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      asked.push(url)
      return new Promise((resolve) => {
        pending.push(() => resolve(fail?.(url) ? { ok: false, status: 404 } : { ok: true, status: 200, blob: async () => ({ url }) }))
      })
    }),
  )
  vi.stubGlobal('createImageBitmap', vi.fn(async (blob: { url: string }) => ({ width: 1024, height: 1024, url: blob.url })))
  return {
    asked,
    async release() {
      while (pending.length) pending.shift()!()
      for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0))
    },
  }
}

/** A page's worth of fresh modules: the materials, the look, the camera mode and the photo setting. */
async function page({ look = 'new', photo = 'on' }: { look?: 'new' | 'classic'; photo?: 'on' | 'off' } = {}) {
  vi.resetModules()
  stubCanvas()
  const [{ surfaceMaterial }, { useLookStore }, { usePhotoStore }, { useUI }, { finishNormalMap }, { newSurface }, { photoGain, PHOTO_KINDS }] = await Promise.all([
    import('./materials'),
    import('../../core/look'),
    import('../../core/photo'),
    import('../../core/ui'),
    import('./normalMaps'),
    import('./newLook'),
    import('./photo'),
  ])
  useUI.setState({ cameraMode: 'orbit' })
  useLookStore.setState({ look })
  usePhotoStore.setState({ photo })
  return {
    surfaceMaterial,
    setLook: (value: 'new' | 'classic') => useLookStore.setState({ look: value }),
    setPhoto: (value: 'on' | 'off') => usePhotoStore.getState().setPhoto(value),
    setMode: (mode: 'orbit' | 'plan') => useUI.setState({ cameraMode: mode }),
    finishNormalMap,
    strength: (family: 'wall' | 'floor' | 'roof', kind: string) => newSurface(family, kind).strength,
    gain: (key: keyof typeof PHOTO_KINDS) => photoGain(PHOTO_KINDS[key]),
  }
}

type Material = { map: { image?: unknown } | null; normalMap: { image?: unknown } | null; color: Color; normalScale: { x: number }; version: number }
const isPhoto = (m: Material) => (m.map?.image as { url?: string } | undefined)?.url?.endsWith('_diff.jpg') === true
const rgb = (c: Color) => [c.r, c.g, c.b]
/** the finish's colour, linear, raised by the photo gain: what a photo material's colour must be */
const expected = (hex: string, gain: number) => rgb(new Color(hex).multiplyScalar(gain))
const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6))

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('photo maps on a finish material', () => {
  it('arrive in the slots the drawn maps held, with the finish colour times the gain, and no rebuild asked for', async () => {
    const net = fakeNetwork()
    const p = await page()
    const brick = p.surfaceMaterial('wall', { kind: 'brick', color: '#a85d42' }) as unknown as Material
    const drawn = { map: brick.map, color: rgb(brick.color), normalMap: brick.normalMap }
    expect(drawn.normalMap).toBe(p.finishNormalMap('wall', 'brick'))
    expect(net.asked).toHaveLength(2)
    const version = brick.version
    await net.release()
    expect(isPhoto(brick)).toBe(true)
    expect((brick.normalMap?.image as { url: string }).url).toMatch(/brick_nor\.jpg$/)
    expect(brick.normalScale.x).toBe(1)
    close(rgb(brick.color), expected('#a85d42', p.gain('wall:brick')))
    expect(brick.version).toBe(version)
    // The colour drawn was raised by nothing (brick has no headroom): the photo is the finish times its drawn mean.
    close(drawn.color, rgb(new Color('#a85d42')))
  })

  it('a finish colour or kind changed after the maps arrived starts as photo with its own colour; a plain kind stays drawn', async () => {
    const net = fakeNetwork()
    const p = await page()
    p.surfaceMaterial('wall', { kind: 'brick', color: '#a85d42' })
    p.surfaceMaterial('floor', { kind: 'oak', color: '#be9060' })
    await net.release()
    const blue = p.surfaceMaterial('wall', { kind: 'brick', color: '#3b5ba8' }) as unknown as Material
    expect(isPhoto(blue)).toBe(true)
    close(rgb(blue.color), expected('#3b5ba8', p.gain('wall:brick')))
    const stone = p.surfaceMaterial('wall', { kind: 'stone', color: '#3b5ba8' }) as unknown as Material
    expect(isPhoto(stone)).toBe(false)
    // Oak's pattern has a headroom: its drawn colour is raised by it, the photo's by the gain alone.
    const oak = p.surfaceMaterial('floor', { kind: 'oak', color: '#a07050' }) as unknown as Material
    expect(isPhoto(oak)).toBe(true)
    close(rgb(oak.color), expected('#a07050', p.gain('floor:oak')))
    expect(net.asked).toHaveLength(4)
  })

  it('a wall drawn after the maps arrived (a gable slope at its own scale too) has them at once', async () => {
    const net = fakeNetwork()
    const p = await page()
    p.surfaceMaterial('roof', { kind: 'shingle', color: '#6b6b6b' })
    await net.release()
    const slope = p.surfaceMaterial('roof', { kind: 'shingle', color: '#6b6b6b' }, { unit: 0.5 }) as unknown as Material
    expect(isPhoto(slope)).toBe(true)
    close(rgb(slope.color), expected('#6b6b6b', p.gain('roof:shingle')))
  })

  it("an invalid red (tinted) stays drawn and red; the untinted material keeps its photo and gain, and back", async () => {
    const net = fakeNetwork()
    const p = await page()
    const finish = { kind: 'brick', color: '#a85d42' } as const
    const wall = p.surfaceMaterial('wall', finish) as unknown as Material
    await net.release()
    const red = p.surfaceMaterial('wall', finish, { tint: COLOR_INVALID, opacity: 0.5 }) as unknown as Material
    expect(isPhoto(red)).toBe(false)
    close(rgb(red.color), rgb(new Color(COLOR_INVALID)))
    expect(p.surfaceMaterial('wall', finish)).toBe(wall as never)
    expect(isPhoto(wall)).toBe(true)
    close(rgb(wall.color), expected('#a85d42', p.gain('wall:brick')))
    // A selection glow is not a tint: it keeps the photo.
    const glowing = p.surfaceMaterial('wall', finish, { glow: '#4da3ff' }) as unknown as Material
    expect(isPhoto(glowing)).toBe(true)
    close(rgb(glowing.color), expected('#a85d42', p.gain('wall:brick')))
  })

  it('New, Classic, New: the drawn map and colour exactly in Classic, the photo and gain again in New', async () => {
    const net = fakeNetwork()
    const p = await page()
    const oak = p.surfaceMaterial('floor', { kind: 'oak', color: '#be9060' }) as unknown as Material
    await net.release()
    p.setLook('classic')
    const classic = { map: oak.map, color: rgb(oak.color) }
    expect(isPhoto(oak)).toBe(false)
    expect(oak.normalMap).toBeNull()
    close(classic.color, rgb(new Color('#be9060').multiplyScalar(1.3 ** 2.2)))
    p.setLook('new')
    expect(isPhoto(oak)).toBe(true)
    close(rgb(oak.color), expected('#be9060', p.gain('floor:oak')))
    // Plan draws Classic.
    p.setMode('plan')
    expect(isPhoto(oak)).toBe(false)
    expect(oak.map).toBe(classic.map)
    p.setMode('orbit')
    expect(isPhoto(oak)).toBe(true)
    expect(net.asked).toHaveLength(2)
  })

  it('the setting Off, On, Off: the drawn finish (with New normals) back and forth, no rebuild asked for', async () => {
    const net = fakeNetwork()
    const p = await page()
    const brick = p.surfaceMaterial('wall', { kind: 'brick', color: '#a85d42' }) as unknown as Material
    const drawnMap = brick.map
    await net.release()
    const version = brick.version
    p.setPhoto('off')
    expect(brick.map).toBe(drawnMap)
    close(rgb(brick.color), rgb(new Color('#a85d42')))
    expect(brick.normalMap).toBe(p.finishNormalMap('wall', 'brick'))
    expect(brick.normalScale.x).toBe(p.strength('wall', 'brick'))
    p.setPhoto('on')
    expect(isPhoto(brick)).toBe(true)
    close(rgb(brick.color), expected('#a85d42', p.gain('wall:brick')))
    p.setPhoto('off')
    expect(brick.map).toBe(drawnMap)
    expect(brick.version).toBe(version)
    expect(net.asked).toHaveLength(2)
  })
})

describe('what is fetched', () => {
  it('nothing with the setting Off, nor in Classic or Plan with it On', async () => {
    const net = fakeNetwork()
    const p = await page({ photo: 'off' })
    p.surfaceMaterial('wall', { kind: 'brick', color: '#a85d42' })
    p.setLook('classic')
    p.setPhoto('on')
    p.surfaceMaterial('floor', { kind: 'oak', color: '#be9060' })
    p.setMode('plan')
    p.setLook('new')
    p.surfaceMaterial('roof', { kind: 'shingle', color: '#6b6b6b' })
    expect(net.asked).toEqual([])
    p.setMode('orbit')
    expect(net.asked).toHaveLength(6)
  })

  it('only the kinds in use', async () => {
    const net = fakeNetwork()
    const p = await page()
    p.surfaceMaterial('wall', { kind: 'plaster', color: '#f2ede4' })
    p.surfaceMaterial('floor', { kind: 'oak', color: '#be9060' })
    expect(net.asked.map((u) => u.split('/').pop())).toEqual(['oak_diff.jpg', 'oak_nor.jpg'])
  })
})

describe('races', () => {
  it('a waiter that throws, ahead of a brick material: the brick still gets its photo, one error logged, nothing unhandled', async () => {
    const net = fakeNetwork()
    const p = await page()
    const { photoMaps } = await import('./photo')
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    try {
      const broken = () => {
        throw new Error('a broken waiter')
      }
      expect(photoMaps('wall', 'brick', 1, broken)).toBeNull()
      expect(photoMaps('wall', 'brick', 0.5, () => broken())).toBeNull()
      const brick = p.surfaceMaterial('wall', { kind: 'brick', color: '#a85d42' }) as unknown as Material
      await net.release()
      expect(isPhoto(brick)).toBe(true)
      close(rgb(brick.color), expected('#a85d42', p.gain('wall:brick')))
      expect(error).toHaveBeenCalledTimes(1)
      expect(unhandled).not.toHaveBeenCalled()
    } finally {
      process.off('unhandledRejection', unhandled)
    }
  })

  it('the setting Off while a fetch is in flight: the drawn finish stays when the maps arrive', async () => {
    const net = fakeNetwork()
    const p = await page()
    const brick = p.surfaceMaterial('wall', { kind: 'brick', color: '#a85d42' }) as unknown as Material
    p.setPhoto('off')
    await net.release()
    expect(isPhoto(brick)).toBe(false)
    close(rgb(brick.color), rgb(new Color('#a85d42')))
    p.setPhoto('on')
    expect(isPhoto(brick)).toBe(true)
  })

  it('Off then On in the same task, while in flight: the maps end up shown', async () => {
    const net = fakeNetwork()
    const p = await page()
    const brick = p.surfaceMaterial('wall', { kind: 'brick', color: '#a85d42' }) as unknown as Material
    p.setPhoto('off')
    p.setPhoto('on')
    await net.release()
    expect(isPhoto(brick)).toBe(true)
    close(rgb(brick.color), expected('#a85d42', p.gain('wall:brick')))
    expect(net.asked).toHaveLength(2)
  })

  it('a switch to Classic while in flight: Classic when they arrive, the photo on the way back to New', async () => {
    const net = fakeNetwork()
    const p = await page()
    const shingle = p.surfaceMaterial('roof', { kind: 'shingle', color: '#6b6b6b' }) as unknown as Material
    p.setLook('classic')
    await net.release()
    expect(isPhoto(shingle)).toBe(false)
    expect(shingle.normalMap).toBeNull()
    p.setLook('new')
    expect(isPhoto(shingle)).toBe(true)
  })

  it('a failed fetch keeps the drawn finish, through every later switch, with no retry', async () => {
    const net = fakeNetwork({ fail: (url) => url.includes('brick') })
    const p = await page()
    const brick = p.surfaceMaterial('wall', { kind: 'brick', color: '#a85d42' }) as unknown as Material
    const oak = p.surfaceMaterial('floor', { kind: 'oak', color: '#be9060' }) as unknown as Material
    const drawnMap = brick.map
    await net.release()
    expect(brick.map).toBe(drawnMap)
    expect(isPhoto(oak)).toBe(true)
    p.setPhoto('off')
    p.setPhoto('on')
    p.setLook('classic')
    p.setLook('new')
    p.surfaceMaterial('wall', { kind: 'brick', color: '#3b5ba8' })
    expect(brick.map).toBe(drawnMap)
    close(rgb(brick.color), rgb(new Color('#a85d42')))
    expect(net.asked).toHaveLength(4)
    expect(console.warn).toHaveBeenCalledTimes(1)
  })
})

/**
 * three r187's WGSLNodeBuilder.isUnfilterable, as far as the texture alone decides it (no float32-filterable feature
 * assumed): an unfilterable texture is read with textureLoad and no sampler, a filterable one with textureSample and
 * a sampler binding. Integer and float types, or Nearest for both filters.
 */
const unfilterable = (t: Texture) =>
  t.type === IntType || t.type === UnsignedIntType || t.type === FloatType || (t.minFilter === NearestFilter && t.magFilter === NearestFilter)
/** the texture fields RenderObject.getMaterialCacheKey keys a material on, on WebGPU (wrapR too, which a 2D texture lacks) */
const keyFields = (t: Texture) => [t.mapping, t.channel, t.magFilter, t.minFilter, t.wrapS, t.wrapT]

// v31 fix 3: the photo swaps into the drawn map's slots with no rebuild (rule 5). A pipeline compiled across the swap
// takes its shader from one texture and its bindings from the other, so the two must give the same shader: the same
// filter class (textureSample or textureLoad) and the same colour space (the decode in the shader).
describe('the drawn and the photo map in one slot give the same shader', () => {
  const cases = [
    ['wall', 'brick', 1, '#a85d42'],
    ['floor', 'oak', 1, '#be9060'],
    ['roof', 'shingle', 1, '#6b6b6b'],
    ['roof', 'shingle', 0.5, '#6b6b6b'],
  ] as const
  for (const [family, kind, unit, color] of cases) {
    it(`${family} ${kind} at unit ${unit}: map and normalMap agree on filter class, colour space and key fields`, async () => {
      const net = fakeNetwork()
      const p = await page()
      const material = p.surfaceMaterial(family, { kind, color }, { unit }) as unknown as Material & { map: Texture | null; normalMap: Texture | null }
      expect(isPhoto(material)).toBe(false)
      const drawn = { map: material.map!, normalMap: material.normalMap! }
      expect(drawn.normalMap).toBe(p.finishNormalMap(family, kind, unit))
      await net.release()
      expect(isPhoto(material)).toBe(true)
      for (const slot of ['map', 'normalMap'] as const) {
        const photo = material[slot]!
        expect(photo).not.toBe(drawn[slot])
        expect(unfilterable(drawn[slot])).toBe(unfilterable(photo))
        // both filtered, as decided: the drawn normal map is linear, not the photo nearest
        expect(unfilterable(drawn[slot])).toBe(false)
        expect(drawn[slot].colorSpace).toBe(photo.colorSpace)
        // and the same render-object key, so the swap makes no new pipeline on WebGPU either
        expect(keyFields(drawn[slot])).toEqual(keyFields(photo))
      }
    })
  }
})
