// The dev hook (window.__ddgi) takes only usable numbers: a NaN, an infinity, zero or a negative is ignored (a sky
// intensity of 0 is allowed).
import { PointLight, Scene, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { DDGISystem } from './ddgiSystem'

const stubRenderer = () => ({ library: { materialNodes: new Map() }, compute() {} })

function hook() {
  const system = new DDGISystem(stubRenderer() as never, new Scene(), { content: () => null })
  return { system, hook: system.hook() }
}

describe('the sun blend', () => {
  it('a drag of the sun that stops catches up in the quick blend once, after SUN_PAUSE_S of no steps', () => {
    const { system } = hook()
    const s = system as unknown as { clock: number; fastStart: number; lightStep(jump?: boolean): void }
    system.setEnabled(true)
    // Past the fast window that turning on opens (a catch-up inside an edit's window stays the edit's).
    s.clock = 5
    s.lightStep(false)
    const resets = system.resets
    // Still dragging (a step a tenth of a second ago): no catch-up.
    s.clock += 0.3
    system.frame()
    expect(system.resets).toBe(resets)
    s.clock += 0.3
    system.frame()
    expect(system.resets).toBe(resets + 1)
    expect(s.fastStart).toBe(s.clock)
    // Its own window: quick at first, then rising to the resting tau, over 1.5 s.
    const times = () => (system as unknown as { blendTimes(): { edited: number; fast: boolean } }).blendTimes()
    expect(times()).toMatchObject({ edited: system.tauFast, fast: true })
    s.clock += 1
    expect(times().fast).toBe(true)
    expect(times().edited).toBeGreaterThan(system.tauFast)
    s.clock += 0.6
    expect(times().fast).toBe(false)
    // Once only, and never for a jump (it has its own quick-ish blend).
    s.clock += 1
    system.frame()
    s.lightStep(true)
    s.clock += 1
    system.frame()
    expect(system.resets).toBe(resets + 2)
    system.dispose()
  })
})

describe('the lamps', () => {
  it('a lamp turned on or off opens an edit window round it, as far as its light reaches, and not round the others', () => {
    const scene = new Scene()
    const near = new PointLight(0xffffff, 2, 6, 2)
    near.position.set(10, 1, 0)
    const far = new PointLight(0xffffff, 2, 6, 2)
    far.position.set(-30, 1, 0)
    scene.add(near, far)
    scene.updateMatrixWorld()
    const system = new DDGISystem(stubRenderer() as never, scene, { content: () => null })
    const s = system as unknown as { clock: number; fastStart: number; fastRegion: { min: Vector3; max: Vector3 } }
    system.setEnabled(true)
    s.clock = 5
    system.frame()
    // Both came: the region holds both.
    expect(s.fastRegion.min.x).toBeCloseTo(-36)
    expect(s.fastRegion.max.x).toBeCloseTo(16)
    s.clock = 10
    near.intensity = 0
    system.frame()
    expect(s.fastStart).toBe(10)
    expect(s.fastRegion.min.toArray()).toEqual([4, -5, -6])
    expect(s.fastRegion.max.toArray()).toEqual([16, 7, 6])
    expect(system.hook().lamps).toBe(1)
    // A lamp's window is all quick, and longer than an edit's (the dark room's last light drains slowly).
    const times = () => (system as unknown as { blendTimes(): { edited: number; fast: boolean } }).blendTimes()
    s.clock = 11.5
    expect(times()).toMatchObject({ edited: system.tauFast, fast: true })
    s.clock = 11.7
    expect(times().fast).toBe(false)
    system.dispose()
  })
})

describe('the dev hook', () => {
  it('ignores ray counts and factors that are not positive finite numbers', () => {
    const { system, hook: h } = hook()
    const rays = h.raysPerProbe
    const factor = h.fastRayFactor
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, 0, -4]) {
      h.setRaysPerProbe(bad)
      h.setFastRayFactor(bad)
    }
    expect(h.raysPerProbe).toBe(rays)
    expect(h.fastRayFactor).toBe(factor)
    h.setRaysPerProbe(32)
    expect(h.raysPerProbe).toBe(32)
    system.dispose()
  })

  it('ignores blend times that are not usable, and a hold share outside 0 to 1', () => {
    const { system, hook: h } = hook()
    const before = [h.tauFast, h.tauSlow, h.tauSun, h.tauJump, h.fastWindowMs, h.sunWindowMs, h.holdShare]
    h.setBlendTimes({ tauFast: Number.NaN, tauSlow: 0, tauSun: -1, tauJump: Number.POSITIVE_INFINITY, fastWindowMs: -5, sunWindowMs: Number.NaN, holdShare: 2 })
    expect([h.tauFast, h.tauSlow, h.tauSun, h.tauJump, h.fastWindowMs, h.sunWindowMs, h.holdShare]).toEqual(before)
    h.setBlendTimes({ fastWindowMs: 400, holdShare: 0.5 })
    expect([h.fastWindowMs, h.holdShare]).toEqual([400, 0.5])
    system.dispose()
  })

  it('ignores a zero or negative tau and a zero window (each would stop the blend or divide by zero)', () => {
    const { system, hook: h } = hook()
    const before = [h.tauFast, h.tauSlow, h.tauSun, h.tauJump, h.fastWindowMs, h.sunWindowMs]
    h.setBlendTimes({ tauFast: 0, tauSlow: -1, tauSun: 0, tauJump: -0.5, fastWindowMs: 0, sunWindowMs: 0 })
    h.setBlendTimes({ tauFast: -0.1, tauSun: Number.NEGATIVE_INFINITY, fastWindowMs: Number.POSITIVE_INFINITY, sunWindowMs: -1 })
    expect([h.tauFast, h.tauSlow, h.tauSun, h.tauJump, h.fastWindowMs, h.sunWindowMs]).toEqual(before)
    h.setBlendTimes({ tauFast: 0.05, tauSlow: 2, tauSun: 2.5, tauJump: 0.4, fastWindowMs: 500, sunWindowMs: 2000 })
    expect([h.tauFast, h.tauSlow, h.tauSun, h.tauJump, h.fastWindowMs, h.sunWindowMs]).toEqual([0.05, 2, 2.5, 0.4, 500, 2000])
    system.dispose()
  })

  it('takes a sky intensity of 0 (a black sky) or more, and ignores negative and non-finite ones', () => {
    const { system, hook: h } = hook()
    h.setSkyIntensity(0.5)
    for (const bad of [-0.1, -2, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) h.setSkyIntensity(bad)
    expect(h.skyIntensity).toBe(0.5)
    h.setSkyIntensity(0)
    expect(h.skyIntensity).toBe(0)
    h.setSkyIntensity(1.25)
    expect(h.skyIntensity).toBe(1.25)
    system.dispose()
  })

  it('a frame time override must be a positive finite number, or null to measure again', () => {
    const { system, hook: h } = hook()
    const read = () => (system as unknown as { dtOverride: number | null }).dtOverride
    for (const bad of [Number.NaN, Number.NEGATIVE_INFINITY, 0, -50]) h.setDtOverride(bad)
    expect(read()).toBeNull()
    h.setDtOverride(50)
    expect(read()).toBe(50)
    h.setDtOverride(Number.NaN)
    expect(read()).toBe(50)
    h.setDtOverride(null)
    expect(read()).toBeNull()
    system.dispose()
  })
})
