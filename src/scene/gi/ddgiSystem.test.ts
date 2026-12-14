// The dev hook (window.__ddgi) takes only usable numbers: a NaN, an infinity, zero or a negative is ignored.
import { Scene } from 'three'
import { describe, expect, it } from 'vitest'
import { DDGISystem } from './ddgiSystem'

const stubRenderer = () => ({ library: { materialNodes: new Map() }, compute() {} })

function hook() {
  const system = new DDGISystem(stubRenderer() as never, new Scene(), { content: () => null })
  return { system, hook: system.hook() }
}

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
