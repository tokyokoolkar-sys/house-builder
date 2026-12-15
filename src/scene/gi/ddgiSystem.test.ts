// The dev hook (window.__ddgi) takes only usable numbers: a NaN, an infinity, zero or a negative is ignored (a sky
// intensity of 0 is allowed).
import { Box3, BoxGeometry, Mesh, MeshStandardMaterial, PointLight, Scene, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { REASSIGNED_BY_VIEW } from '../sky/LightPool'
import { DDGISystem, GIBVH } from './ddgiSystem'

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
  it('a walk that makes the pool re-rank (a swap every 0.5 to 1 s for 10 s) opens no lamp window, and the trace still sees each swap', () => {
    const scene = new Scene()
    // Eight pool lights, 4 m apart along x, as LightPool lights the eight fixtures nearest the walker.
    const pool = Array.from({ length: 8 }, (_, i) => {
      const light = new PointLight(0xffffff, 2, 6, 2)
      light.position.set(i * 4, 1, 0)
      scene.add(light)
      return light
    })
    scene.updateMatrixWorld()
    const system = new DDGISystem(stubRenderer() as never, scene, { content: () => null })
    const s = system as unknown as { clock: number; fastStart: number; fastRegion: Box3; blendTimes(): { fast: boolean }; lamps: { array: Float32Array } }
    system.setEnabled(true)
    s.clock = 5
    system.frame()
    // The lamps came: one window, everywhere they reach. Let it close.
    expect(s.blendTimes().fast).toBe(true)
    s.clock = 10
    expect(s.blendTimes().fast).toBe(false)
    const resets = system.resets
    // Walking along +x: the pool's farthest light (the lowest x) goes to a fixture 4 m past the nearest one.
    const gaps = [0.5, 0.75, 1, 0.6, 0.9, 0.55, 0.8, 1, 0.65, 0.7, 0.95, 0.5, 0.85, 0.6]
    let next = s.clock + gaps[0]
    let swaps = 0
    let fastFor = 0
    const end = s.clock + 10
    let ahead = 7 * 4
    for (let frame = 0; s.clock < end; frame++) {
      for (const light of pool) light.userData[REASSIGNED_BY_VIEW] = false
      if (s.clock >= next) {
        const farthest = pool.reduce((a, b) => (a.position.x < b.position.x ? a : b))
        ahead += 4
        farthest.position.x = ahead
        farthest.updateMatrixWorld()
        farthest.userData[REASSIGNED_BY_VIEW] = true
        swaps++
        next += gaps[swaps % gaps.length]
      }
      system.frame()
      if (s.blendTimes().fast) fastFor += 0.05
      s.clock += 0.05
    }
    expect(swaps).toBeGreaterThanOrEqual(10)
    expect(system.lampSwaps).toBe(swaps)
    // No quick window and no 4x rays at all from the swaps, so no region to grow.
    expect(fastFor).toBe(0)
    expect(system.resets).toBe(resets)
    // The trace has the lights where the pool put them.
    const xs = Array.from({ length: 8 }, (_, i) => s.lamps.array[i * 8]).sort((a, b) => a - b)
    expect(xs).toEqual(pool.map((light) => light.position.x).sort((a, b) => a - b))
    expect(system.hook().lamps).toBe(8)
    system.dispose()
  })

  it('during the walk, a lamp switched off (even one the pool just swapped) still opens its window round it alone', () => {
    const scene = new Scene()
    const pool = Array.from({ length: 8 }, (_, i) => {
      const light = new PointLight(0xffffff, 2, 6, 2)
      light.position.set(i * 4, 1, 0)
      scene.add(light)
      return light
    })
    scene.updateMatrixWorld()
    const system = new DDGISystem(stubRenderer() as never, scene, { content: () => null })
    const s = system as unknown as { clock: number; fastStart: number; fastRegion: Box3; blendTimes(): { fast: boolean; edited: number } }
    system.setEnabled(true)
    s.clock = 5
    system.frame()
    s.clock = 10
    // A swap: the light at x 0 goes to x 40.
    pool[0].position.x = 40
    pool[0].updateMatrixWorld()
    pool[0].userData[REASSIGNED_BY_VIEW] = true
    system.frame()
    expect(s.blendTimes().fast).toBe(false)
    // The same light switched off before the pool's next ranking (its flag still set): a real lamp step.
    s.clock = 10.1
    pool[0].intensity = 0
    system.frame()
    expect(s.fastStart).toBe(10.1)
    expect(s.blendTimes()).toMatchObject({ fast: true, edited: system.tauFast })
    expect(s.fastRegion.min.toArray()).toEqual([34, -5, -6])
    expect(s.fastRegion.max.toArray()).toEqual([46, 7, 6])
    // Another swap inside the open window neither re-arms it nor grows its region.
    s.clock = 11
    pool[1].position.x = 44
    pool[1].updateMatrixWorld()
    pool[1].userData[REASSIGNED_BY_VIEW] = true
    system.frame()
    expect(s.fastStart).toBe(10.1)
    expect(s.fastRegion.max.toArray()).toEqual([46, 7, 6])
    s.clock = 11.75
    expect(s.blendTimes().fast).toBe(false)
    // A light moved without the flag (a fixture dragged by an edit) is a lamp step, as before.
    pool[2].userData[REASSIGNED_BY_VIEW] = false
    pool[2].position.x = 9
    pool[2].updateMatrixWorld()
    system.frame()
    expect(s.fastStart).toBe(11.75)
    expect(s.fastRegion.min.x).toBeCloseTo(2)
    expect(s.fastRegion.max.x).toBeCloseTo(15)
    // A light the scene no longer has went: a window round where it was.
    s.clock = 14
    scene.remove(pool[3])
    ;(system as unknown as { lampLights: PointLight[] }).lampLights = pool.filter((light) => light !== pool[3])
    system.frame()
    expect(s.fastStart).toBe(14)
    expect(s.fastRegion.min.x).toBeCloseTo(6)
    expect(s.fastRegion.max.x).toBeCloseTo(18)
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

describe('the BVH buffers (v35)', () => {
  /** `count` boxes in a row, each its own geometry */
  const boxes = (count: number) =>
    Array.from({ length: count }, (_, i) => {
      const mesh = new Mesh(new BoxGeometry(1, 1 + i * 0.01, 1), new MeshStandardMaterial())
      mesh.position.set(i * 2, 0, 0)
      mesh.updateMatrixWorld()
      return mesh
    })

  it('a buffer that must grow keeps its storage node and swaps its value: no new trace kernel', async () => {
    type Kept = Record<'nodes' | 'objects' | 'geometry', { attribute: { array: Uint32Array; addEventListener(type: string, fn: () => void): void }; node: { value: unknown } }>
    const first = boxes(2)
    const bvh = new GIBVH(first, { attributes: { position: 'vec4f' } })
    bvh.allowed = new Set(first)
    expect(await bvh.refresh()).toBe(true)
    const kept = (bvh as unknown as { kept: Kept }).kept
    const keys = ['nodes', 'objects', 'geometry'] as const
    const nodes = keys.map((key) => kept[key].node)
    const attributes = keys.map((key) => kept[key].attribute)
    const generation = bvh.generation
    const disposed: string[] = []
    keys.forEach((key, i) => attributes[i].addEventListener('dispose', () => disposed.push(key)))
    // Twenty times the objects: every buffer outgrows its headroom.
    const many = boxes(40)
    bvh.objects = many
    bvh.allowed = new Set(many)
    expect(await bvh.refresh()).toBe(true)
    keys.forEach((key, i) => {
      expect(kept[key].node).toBe(nodes[i])
      expect(kept[key].attribute).not.toBe(attributes[i])
      expect(kept[key].node.value).toBe(kept[key].attribute)
      expect(kept[key].attribute.array.length).toBeGreaterThan(attributes[i].array.length)
    })
    expect(disposed.sort()).toEqual(['geometry', 'nodes', 'objects'])
    expect(bvh.generation).toBe(generation)
    expect(bvh.growths).toBe(3)
    // Back to fewer: the grown buffers are kept as they are.
    bvh.objects = first
    bvh.allowed = new Set(first)
    expect(await bvh.refresh()).toBe(true)
    expect(bvh.growths).toBe(3)
    expect(bvh.generation).toBe(generation)
    bvh.dispose()
  })
})

describe('the traced glass client (v35)', () => {
  it('is told when Bounced light leaves (before probeShare goes to 0) and when the system is freed', () => {
    const { system } = hook()
    const calls: string[] = []
    system.attachGlass({
      frame: () => calls.push('frame'),
      beforeLeave: () => calls.push(`beforeLeave:${system.engaged}`),
      afterEngage: () => calls.push('afterEngage'),
      dispose: () => calls.push('dispose'),
    })
    system.setEnabled(true)
    // A stub renderer and an empty scene: nothing is traced, so no traced frame and no switch.
    system.frame()
    system.setEnabled(false)
    expect(calls).toEqual(['beforeLeave:false'])
    system.dispose()
    expect(calls).toEqual(['beforeLeave:false', 'dispose'])
  })
})
