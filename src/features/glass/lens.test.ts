// The glass lens's shared parts (SPEC "Glass lens"): the math the shaders do, the marks a lens material carries, and
// that clear glass, Classic and the glass caches are as before.
import { MeshPhysicalMaterial, MeshStandardMaterial, Vector4, type DataTexture } from 'three'
import { describe, expect, it } from 'vitest'
import { DEFAULT_GLASS } from '../../core/constants'
import type { Glass } from '../../core/types'
import { glassCacheSize, glassMaterial, siteGlass } from './glassMaterial'
import {
  blockFade,
  blockHash,
  blockSlope,
  copyLens,
  exitDirection,
  exposeLensKnobs,
  LENS_BLOCK,
  LENS_MARK,
  LENS_START,
  lensBlockOf,
  lensKnobs,
  lensMagnification,
  lensMarkOf,
  lensNormal,
  markLens,
  normalize,
  pcg,
  pillowSlope,
  type Vec3,
} from './lens'
import { blockTexture } from './patterns'

const glass = (patch: Partial<Glass> = {}): Glass => ({ ...DEFAULT_GLASS, ...patch })
const IOR = 1.5
const FACE: Vec3 = [0, 0, 1]
const U: Vec3 = [1, 0, 0]
const V: Vec3 = [0, 1, 0]
const knobs = { curvature: 0.62, tilt: 0, strength: 0 }

describe('the exit ray (rule 2)', () => {
  it('is the view ray itself through a flat face, at any angle: frosted glass shifts nothing', () => {
    for (const view of [FACE, normalize([0.5, 0.2, 1]), normalize([-2, 1, 0.4])]) {
      const exit = exitDirection(view, FACE, FACE, IOR)
      for (let i = 0; i < 3; i++) expect(exit[i]).toBeCloseTo(-view[i], 12)
    }
  })

  it('a face leaning toward +u turns the ray toward -u by about (n - 1) times the lean (a thin prism)', () => {
    const lean = 0.02
    const exit = exitDirection(FACE, normalize([lean, 0, 1]), FACE, IOR)
    expect(exit[0]).toBeCloseTo(-(IOR - 1) * lean, 4)
    expect(exit[2]).toBeLessThan(0)
  })

  it('never returns zero: past total reflection at the back face the ray inside goes on', () => {
    const view = normalize([0.9, 0, 0.2])
    const exit = exitDirection(view, normalize([-1, 0, 0.3]), FACE, IOR)
    expect(Math.hypot(...exit)).toBeCloseTo(1, 9)
  })
})

describe('the lens normal (rules 2, 5, 6)', () => {
  it('is the face when the shading normal is the face and no lean is added', () => {
    expect(lensNormal(FACE, FACE, FACE, U, V, 0.3, [0, 0])).toEqual(FACE)
  })

  it('scales the pattern\'s own lean by its strength (the map\'s lighting is left alone)', () => {
    const shading = normalize([0.5, 0, 1])
    const leaned = lensNormal(FACE, shading, FACE, U, V, 0.1, [0, 0])
    expect(leaned[0] / leaned[2]).toBeCloseTo(0.05, 9)
  })

  it('is the face where the leaned normal turns from the camera (a bevel seen edge on)', () => {
    expect(lensNormal(FACE, FACE, FACE, U, V, 0, [-30, 0])).toEqual(FACE)
  })
})

describe('one image per block (rule 5)', () => {
  const block = new Vector4(0.241, 0.056, 0.235, 0.05)

  it('a block glass\'s grid is its tile and face; a square block glass\'s is its size less the border; others have none', () => {
    expect(lensBlockOf(glass({ pattern: 'blocks', block: { w: 0.235, h: 0.05, joint: 0.006 } }))!.toArray()).toEqual([0.241, 0.056, 0.235, 0.05])
    expect(lensBlockOf(glass({ pattern: 'blocks', size: 0.19 }))!.toArray().map((x) => +x.toFixed(6))).toEqual([0.19, 0.19, 0.1748, 0.1748])
    expect(lensBlockOf(glass({ pattern: 'ribs', block: { w: 0.235, h: 0.05, joint: 0.006 } }))).toBeNull()
    expect(lensBlockOf(glass({ roughness: 0.6 }))).toBeNull()
  })

  it('the hash is PCG on 32-bit words, fixed per block, in [0, 1), and differs between neighbours', () => {
    // pcg(0) worked by hand: state 2891336453, word ((state >> 14) ^ state) * 277803737, then (word >> 22) ^ word.
    expect(pcg(0)).toBe(129708002)
    expect(blockHash(3, -2)).toEqual(blockHash(3, -2))
    const seen = new Set<number>()
    for (let c = -5; c < 5; c++) {
      for (let r = -5; r < 5; r++) {
        const [a, b] = blockHash(c, r)
        for (const x of [a, b]) expect(x >= 0 && x < 1).toBe(true)
        seen.add(a)
      }
    }
    expect(seen.size).toBe(100)
  })

  it('fades from 0 at fadeFrom pixels a course to 1 at fadeTo, smoothly, and is safe with the two swapped', () => {
    expect(blockFade(2, 3, 6)).toBe(0)
    expect(blockFade(4.5, 3, 6)).toBe(0.5)
    expect(blockFade(9, 3, 6)).toBe(1)
    expect(blockFade(5, 6, 3)).toBe(0)
    expect(Number.isFinite(blockFade(5, 4, 4))).toBe(true)
  })

  it('the pillow slope is the lean the block\'s own normal map gives its face', () => {
    const jointU = 0.006 / 0.241
    const jointV = 0.006 / 0.056
    const tile = blockTexture(jointU, jointV, 0.056 / 0.241) as DataTexture
    const { width: cols, height: rows, data } = tile.image as { width: number; height: number; data: Uint8Array }
    const decode = (byte: number) => (byte / 255) * 2 - 1
    for (const [px, py] of [[90, 30], [40, 20], [180, 38], [128, 12], [70, 45]]) {
      const i = (py * cols + px) * 4
      const lean = [decode(data[i]) / decode(data[i + 2]), decode(data[i + 1]) / decode(data[i + 2])]
      const x = ((px + 0.5) / cols - 0.5) * 0.241
      const y = ((py + 0.5) / rows - 0.5) * 0.056
      const [su, sv] = pillowSlope(x, y, block)
      // u's leans are small (under 0.05), so it is held tighter; one byte of the map is 0.008.
      expect(Math.abs(lean[0] - su)).toBeLessThan(0.01)
      expect(Math.abs(lean[1] - sv)).toBeLessThan(0.02)
      expect(Math.sign(lean[0])).toBe(Math.sign(su))
    }
    expect(pillowSlope(0.12, 0, block)).toEqual([0, 0])
  })

  it('is zero at a block\'s middle, leans away from it (a converging face), and each block\'s middle is its own', () => {
    expect(blockSlope([0.5, 0.5], block, 1, knobs)).toEqual([0, 0])
    expect(blockSlope([7.5, -3.5], block, 1, knobs)).toEqual([0, 0])
    const [su, sv] = blockSlope([0.75, 0.25], block, 1, knobs)
    expect(su).toBeCloseTo(0.62 * 0.25 * 0.241, 12)
    expect(sv).toBeCloseTo(-0.62 * 0.25 * 0.056, 12)
    // Converging: the ray through the right of a block turns left.
    const view = FACE
    const exit = exitDirection(view, lensNormal(view, FACE, FACE, U, V, 0, [su, sv]), FACE, IOR)
    expect(exit[0]).toBeLessThan(0)
    expect(exit[1]).toBeGreaterThan(0)
  })

  it('takes the map\'s pillow out at its strength, and fades only the in-block part, never the tilt', () => {
    const at: [number, number] = [0.8, 0.6]
    const x = 0.3 * 0.241
    const y = 0.1 * 0.056
    const [pu, pv] = pillowSlope(x, y, block)
    const withMap = blockSlope(at, block, 1, { curvature: 0, tilt: 0, strength: 0.5 })
    expect(withMap[0]).toBeCloseTo(-0.5 * pu, 12)
    expect(withMap[1]).toBeCloseTo(-0.5 * pv, 12)
    const tilted = blockSlope(at, block, 0, { curvature: 0.62, tilt: 0.03, strength: 0.3 })
    const [hu, hv] = blockHash(0, 0)
    expect(tilted[0]).toBeCloseTo(0.03 * (2 * hu - 1), 12)
    expect(tilted[1]).toBeCloseTo(0.03 * (2 * hv - 1), 12)
  })

  it('the starting curvature makes the screen a mosaic at 7 m with the garden 6 m behind, as the shaders\' math does', () => {
    expect(Math.abs(lensMagnification(7, 6, LENS_START.curvature, IOR))).toBeLessThan(0.05)
    // A ray traced through the lens math across a block's middle scales by what lensMagnification says.
    const before = 7
    for (const behind of [2, 6, 12]) {
      const landing = (x: number) => {
        const view = normalize([-x, 0, before])
        const exit = exitDirection(view, lensNormal(view, FACE, FACE, U, V, 0, [LENS_START.curvature * x, 0]), FACE, IOR)
        return x + (exit[0] / -exit[2]) * behind
      }
      const traced = (landing(0.002) - landing(-0.002)) / 0.004
      expect(traced).toBeCloseTo(lensMagnification(before, behind, LENS_START.curvature, IOR), 2)
    }
  })
})

describe('the marks (rules 1, 8)', () => {
  it('every glass drawn through the transmission pass is marked with its pattern; blocks carry their grid', () => {
    for (const pattern of ['ribs', 'blocks', 'hammered'] as const) {
      const material = glassMaterial(glass({ pattern, size: 0.041 }))
      expect(lensMarkOf(material)).toBe(pattern)
      expect(LENS_BLOCK in material).toBe(pattern === 'blocks')
    }
    expect(lensMarkOf(glassMaterial(glass({ roughness: 0.61 })))).toBe('none')
  })

  it('clear glass and Classic are not touched', () => {
    const clear = glassMaterial(glass({ roughness: 0.3 }))
    expect(LENS_MARK in clear).toBe(false)
    expect(LENS_BLOCK in clear).toBe(false)
    expect(clear.onBeforeCompile).toBe(new MeshPhysicalMaterial().onBeforeCompile)
    expect(clear.customProgramCacheKey()).toBe(new MeshPhysicalMaterial().customProgramCacheKey())
    const classic = new MeshStandardMaterial()
    expect(siteGlass(classic, glass({ pattern: 'ribs' }), 'classic')).toBe(classic)
    expect(LENS_MARK in classic).toBe(false)
  })

  it('keys lens shaders apart from other materials\', and lens materials share theirs (WebGL\'s program key)', () => {
    const ribs = glassMaterial(glass({ pattern: 'ribs', size: 0.022 }))
    const frosted = glassMaterial(glass({ roughness: 0.62 }))
    expect(ribs.customProgramCacheKey()).toBe(frosted.customProgramCacheKey())
    expect(ribs.customProgramCacheKey()).not.toBe(new MeshPhysicalMaterial({ transmission: 1 }).customProgramCacheKey())
  })

  it('adds nothing to the glass caches: one material per glass value, as before', () => {
    const value = glass({ pattern: 'blocks', size: 0.17, tint: 'grey' })
    const material = glassMaterial(value)
    const size = glassCacheSize()
    expect(glassMaterial({ ...value })).toBe(material)
    expect(glassCacheSize()).toEqual(size)
  })

  it('copyLens gives a clone the marks clone() leaves out, and nothing to an unmarked material', () => {
    const material = new MeshPhysicalMaterial({ transmission: 1 })
    markLens(material, glass({ pattern: 'blocks', size: 0.19 }))
    const copy = material.clone()
    expect(lensMarkOf(copy)).toBeNull()
    copyLens(material, copy)
    expect(lensMarkOf(copy)).toBe('blocks')
    expect((copy as unknown as Record<string, unknown>)[LENS_BLOCK]).toBe((material as unknown as Record<string, unknown>)[LENS_BLOCK])
    const plain = new MeshPhysicalMaterial()
    copyLens(new MeshPhysicalMaterial(), plain)
    expect(LENS_MARK in plain).toBe(false)
  })
})

describe('the dev knobs (rule 5)', () => {
  it('reads and sets every knob live, R as 1 / curvature, and resets to the starting values', () => {
    const page = {} as { __lens?: ReturnType<typeof exposeLensKnobs> }
    const hook = exposeLensKnobs(page)
    expect(page.__lens).toBe(hook)
    hook.tilt = 0.05
    expect(lensKnobs.tilt.value).toBe(0.05)
    hook.R = 2
    expect(lensKnobs.curvature.value).toBe(0.5)
    expect(hook.R).toBe(2)
    hook.R = Infinity
    expect(lensKnobs.curvature.value).toBe(0)
    hook.reset()
    expect(hook.show()).toEqual(LENS_START)
  })
})
