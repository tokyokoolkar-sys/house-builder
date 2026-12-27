import { CanvasTexture, Color, FrontSide, DoubleSide } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLOR_INVALID, COLOR_POP, FLOOR_FINISH_KINDS, PALETTE_COLORS, WALL_FINISH_KINDS } from '../../core/constants'
import { NATURAL } from '../../core/finishes'
import { useLookStore } from '../../core/look'
import { stubCanvas } from './canvasStub'
import { surfaceMaterial } from './materials'
import { FLOOR_HEADROOM, isPlain, patternFor } from './patterns'
import { finishTexture } from './textures'
import { finishThumbnail, makeThumbnailsAhead } from './thumbnails'

// These describe Classic's materials, and a page starts with New since v51.
beforeEach(() => useLookStore.setState({ look: 'classic' }))
afterEach(() => vi.unstubAllGlobals())

describe('which kinds have a pattern', () => {
  it('draws plaster, painted trim and a membrane plain, and every other kind patterned', () => {
    expect(isPlain('wall', 'plaster')).toBe(true)
    expect(isPlain('trim', 'painted')).toBe(true)
    expect(isPlain('trim', 'metal')).toBe(true)
    expect(isPlain('roof', 'membrane')).toBe(true)
    for (const kind of ['brick', 'wood', 'stone', 'concrete']) expect(isPlain('wall', kind)).toBe(false)
    for (const kind of FLOOR_FINISH_KINDS) expect(isPlain('floor', kind)).toBe(false)
    for (const kind of ['shingle', 'metal', 'clayTile']) expect(isPlain('roof', kind)).toBe(false)
    for (const kind of ['wood', 'concrete']) expect(isPlain('stair', kind)).toBe(false)
  })

  it('has a pattern for every textured kind of every family', () => {
    for (const kind of WALL_FINISH_KINDS) expect(patternFor('wall', kind) === null).toBe(kind === 'plaster')
    for (const kind of FLOOR_FINISH_KINDS) expect(patternFor('floor', kind)).not.toBeNull()
  })
})

describe('finishThumbnail', () => {
  it('is empty for a plain kind', () => {
    stubCanvas()
    expect(finishThumbnail('wall', 'plaster')).toBe('')
    expect(finishThumbnail('trim', 'painted')).toBe('')
    expect(finishThumbnail('roof', 'membrane')).toBe('')
  })

  it('is a 64 px data URL tile for a textured kind, the same one each time', () => {
    stubCanvas()
    const url = finishThumbnail('wall', 'brick')
    expect(url).toMatch(/^data:image\/png/)
    expect(finishThumbnail('wall', 'brick')).toBe(url)
    expect(finishThumbnail('floor', 'carpet')).not.toBe(url)
  })

  it('is empty where there is no canvas to draw on', () => {
    expect(finishThumbnail('wall', 'stone')).toBe('')
  })
})

describe('the tiles made ahead (v55)', () => {
  /** the page's idle moments, taken one at a time */
  function idle() {
    const waiting = new Map<number, () => void>()
    let last = 0
    vi.stubGlobal('requestIdleCallback', (work: () => void, { timeout }: { timeout?: number } = {}) => {
      // A page that is late with its pictures has no idle moment: without a latest time the tiles would never be made there.
      expect(timeout).toBeGreaterThan(0)
      waiting.set(++last, work)
      return last
    })
    vi.stubGlobal('cancelIdleCallback', (id: number) => void waiting.delete(id))
    return {
      waiting,
      pass: () => {
        const [[id, work]] = waiting
        waiting.delete(id)
        work()
      },
    }
  }
  /** how many canvases were made since the last time asked */
  function canvases() {
    stubCanvas()
    const make = vi.spyOn(document, 'createElement')
    return () => {
      const made = make.mock.calls.length
      make.mockClear()
      return made
    }
  }

  it('are made a canvas each idle moment, the plain kinds left out, and the picker then makes none', () => {
    const made = canvases()
    const { waiting, pass } = idle()
    makeThumbnailsAhead([['stair', 'wood'], ['stair', 'metal'], ['stair', 'concrete']])
    expect(made()).toBe(0)
    for (let go = 0; go < 4; go++) {
      pass()
      expect(made()).toBe(1)
    }
    expect(waiting.size).toBe(0)
    for (const kind of ['wood', 'concrete']) expect(finishThumbnail('stair', kind)).toMatch(/^data:/)
    expect(made()).toBe(0)
    // Nothing is left to wait for.
    makeThumbnailsAhead([['stair', 'wood']])
    expect(waiting.size).toBe(0)
  })

  it('stop when told to, and the picker makes what is missing', () => {
    const made = canvases()
    const { waiting, pass } = idle()
    const stop = makeThumbnailsAhead([['roof', 'clayTile'], ['roof', 'metal']])
    pass()
    stop()
    expect(waiting.size).toBe(0)
    expect(made()).toBe(1)
    expect(finishThumbnail('roof', 'clayTile')).toMatch(/^data:/)
    expect(made()).toBe(1)
  })
})

describe('finishTexture', () => {
  it('has none for a plain kind', () => {
    stubCanvas()
    expect(finishTexture('wall', 'plaster')).toBeNull()
  })

  it('is made once per kind and scale, and repeats so that a tile covers its own metres', () => {
    stubCanvas()
    const floor = finishTexture('floor', 'oak')!
    expect(finishTexture('floor', 'oak')).toBe(floor)
    expect(floor).toBeInstanceOf(CanvasTexture)
    expect(floor.repeat.x).toBe(1)
    // A herringbone repeats every 0.4 m.
    expect(finishTexture('floor', 'herringbone')!.repeat.x).toBeCloseTo(2.5)
    // A gable's UVs are in half metres, a flat roof's in metres; a tile is half a metre.
    expect(finishTexture('roof', 'shingle', 0.5)!.repeat.x).toBe(1)
    expect(finishTexture('roof', 'shingle', 1)!.repeat.x).toBe(2)
    expect(finishTexture('roof', 'shingle', 1)).not.toBe(finishTexture('roof', 'shingle', 0.5))
  })

  it('is one shared blank texture outside a browser', () => {
    const a = finishTexture('wall', 'concrete')
    expect(a).not.toBeNull()
    expect(finishTexture('wall', 'wood')).toBe(a)
  })
})

describe('surfaceMaterial', () => {
  it('shares one material per family, kind, colour and look', () => {
    const brick = surfaceMaterial('wall', { kind: 'brick', color: '#a85d42' })
    expect(surfaceMaterial('wall', { kind: 'brick', color: '#a85d42' })).toBe(brick)
    expect(surfaceMaterial('wall', { kind: 'brick', color: '#a85d43' })).not.toBe(brick)
    expect(surfaceMaterial('wall', { kind: 'wood', color: '#a85d42' })).not.toBe(brick)
    expect(surfaceMaterial('wall', { kind: 'brick', color: '#a85d42' }, { glow: COLOR_POP })).not.toBe(brick)
  })

  it('tints with a palette colour and with a custom one', () => {
    expect(surfaceMaterial('wall', { kind: 'plaster', color: 'sage' }).color.getHexString()).toBe('9db08c')
    expect(surfaceMaterial('wall', { kind: 'plaster', color: '#123456' }).color.getHexString()).toBe('123456')
    // The name and its hex are one material.
    expect(surfaceMaterial('wall', { kind: 'plaster', color: 'sage' })).toBe(
      surfaceMaterial('wall', { kind: 'plaster', color: '#9db08c' }),
    )
  })

  it('keeps every palette colour as itself', () => {
    for (const color of PALETTE_COLORS) {
      const material = surfaceMaterial('floor', { kind: 'carpet', color })
      expect(`#${material.color.getHexString()}`).not.toBe('#000000')
    }
  })

  it('draws a kind with its pattern and a plain one without', () => {
    stubCanvas()
    expect(surfaceMaterial('wall', { kind: 'stone', color: 'stone' }).map).not.toBeNull()
    expect(surfaceMaterial('wall', { kind: 'plaster', color: 'stone' }).map).toBeNull()
  })

  it('draws a membrane plain on a pitched roof and seamed on a flat one', () => {
    stubCanvas()
    const membrane = { kind: 'membrane', color: '#b9ab97' } as const
    expect(surfaceMaterial('roof', membrane, { unit: 0.5, plain: true }).map).toBeNull()
    expect(surfaceMaterial('roof', membrane).map).not.toBeNull()
  })

  it('gives trim metal a low roughness and a little metalness, as the steel was', () => {
    const metal = surfaceMaterial('trim', { kind: 'metal', color: '#6e757d' })
    expect([metal.roughness, metal.metalness]).toEqual([0.45, 0.1])
    expect(surfaceMaterial('trim', { kind: 'painted', color: '#f6f1e7' }).metalness).toBe(0)
  })

  it('shows the glow, the invalid tint, the ghost and double sides the caller asks for', () => {
    const finish = { kind: 'plaster', color: 'chalk' } as const
    const selected = surfaceMaterial('wall', finish, { glow: COLOR_POP })
    expect(selected.emissive.getHexString()).toBe(COLOR_POP.slice(1).toLowerCase())
    expect(selected.emissiveIntensity).toBeGreaterThan(0)
    const red = surfaceMaterial('wall', finish, { tint: COLOR_INVALID, opacity: 0.5 })
    expect(red.color.getHexString()).toBe(COLOR_INVALID.slice(1).toLowerCase())
    expect([red.transparent, red.depthWrite]).toEqual([true, false])
    expect(surfaceMaterial('wall', finish).side).toBe(FrontSide)
    expect(surfaceMaterial('wall', finish, { doubleSided: true }).side).toBe(DoubleSide)
  })

  it('keeps each kind its own colour, raised by the headroom its floor pattern was stored with', () => {
    expect(NATURAL.floor.oak).toBe('#be9060')
    const oak = surfaceMaterial('floor', { kind: 'oak', color: NATURAL.floor.oak }).color
    const expected = new Color('#be9060').multiplyScalar(FLOOR_HEADROOM ** 2.2)
    expect([oak.r, oak.g, oak.b]).toEqual([expected.r, expected.g, expected.b])
    expect(surfaceMaterial('floor', { kind: 'carpet', color: '#a99f91' }).color.getHexString()).toBe('a99f91')
  })
})
