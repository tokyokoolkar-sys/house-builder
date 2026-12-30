// The dev hook (window.__ddgi) takes only usable numbers: a NaN, an infinity, zero or a negative is ignored (a sky
// intensity of 0 is allowed).
import { Box3, BoxGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, PointLight, Scene, Texture, Vector3, type BufferGeometry } from 'three'
import { validateBounds, type MeshBVH } from 'three-mesh-bvh'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_GLASS } from '../../core/constants'
import { glassMaterial } from '../../features/glass/glassMaterial'
import { drawWithOutline } from '../highlight/outlineAhead'
import { REASSIGNED_BY_VIEW } from '../sky/LightPool'
import { noteSky } from '../sky/sunLight'
// @ts-expect-error three ships no types for RenderObject; the test calls its own key function, unchanged.
import RenderObject from 'three/src/renderers/common/RenderObject.js'
import { PROBE_MARK } from './ddgiEnvironment'
import { DDGISystem, GIBVH, probeMarkedCopy, PROXY_VISIBLE } from './ddgiSystem'
import type { VolumeUniforms } from './ddgiKernels'
import { giMeshes, glassPanes, meshSignature } from './giSource'
import { noLayers } from './glass/contract'
import { TRACED_AS } from '../../core/tracedAs'
import { HIT, HIT_FLAGS, HIT_WORDS, OBJECT_VISIBLE_WORD, PANE, PANE_WORDS, paneBaseOf, SHADING, SHADING_WORDS, VEC4 } from './glass/layout'
import { onePaneUnit, unitUserData } from './glass/unitData'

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

describe("the sky's light (SPEC v50 rule 1)", () => {
  it("catches up at once when Walk comes or goes, not when the sun gives a new map, and passes the skies on", () => {
    const scene = new Scene()
    const system = new DDGISystem(stubRenderer() as never, scene, { content: () => null })
    const s = system as unknown as { clock: number; fastStart: number; uniforms: Record<'skyTint' | 'roomSky' | 'rayRoomSky', { value: Vector3 }> }
    system.setEnabled(true)
    const show = (walking: boolean, light: Color, rooms = light) => {
      scene.environment = new Texture()
      noteSky(scene.environment, { walking, light, rooms })
      s.clock += 5
      system.frame()
      return s.fastStart === s.clock
    }
    show(false, new Color(0.5, 0.5, 0.4))
    expect(show(false, new Color(0.6, 0.6, 0.5))).toBe(false)
    expect(s.uniforms.skyTint.value.x).toBeCloseTo(0.6, 9)
    expect(s.uniforms.roomSky.value.toArray()).toEqual([1, 1, 1])
    expect(show(true, new Color(0.6, 0.5, 0.5), new Color(1.2, 1, 0.7))).toBe(true)
    expect(s.uniforms.skyTint.value.toArray()).toEqual([0.6, 0.5, 0.5])
    expect(s.uniforms.roomSky.value.toArray()).toEqual([2, 2, 1.4])
    expect(s.uniforms.rayRoomSky.value.toArray()).toEqual([2, 2, 1.4])
    expect(show(true, new Color(0.6, 0.5, 0.5), new Color(1.2, 1, 0.7))).toBe(false)
    expect(show(false, new Color(0.6, 0.6, 0.5))).toBe(true)
    expect(s.uniforms.roomSky.value.toArray()).toEqual([1, 1, 1])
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

  it('v55: a rebuild does one piece of its work a picture, and goes on without pictures on a hidden page', async () => {
    const pictures: (() => void)[] = []
    vi.stubGlobal('document', { hidden: false })
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => pictures.push(callback))
    // Every piece takes long enough to be the last of its picture.
    let clock = 0
    const now = vi.spyOn(performance, 'now').mockImplementation(() => (clock += 10))
    try {
      const some = boxes(3)
      const bvh = new GIBVH(some, { attributes: { position: 'vec4f' } })
      bvh.allowed = new Set(some)
      let done = false
      const run = bvh.refresh().then((ok) => (done = ok))
      let drawn = 0
      for (; !done && drawn < 100; drawn++) {
        // Waiting for one picture at a time, and doing nothing before it is drawn.
        await new Promise((resolve) => setTimeout(resolve, 5))
        expect(pictures.length).toBe(done ? 0 : 1)
        pictures.shift()?.()
        await new Promise((resolve) => setTimeout(resolve, 5))
      }
      // Three trees of boxes, the cluster tree, what to pack, and the packing.
      expect(drawn).toBeGreaterThan(5)
      await run
      vi.stubGlobal('document', { hidden: true })
      expect(await bvh.refresh()).toBe(true)
      expect(pictures.length).toBe(0)
    } finally {
      now.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('v55: the tree over all meshes is split over pictures too, and none of it is traced before it is whole', async () => {
    const pictures: (() => void)[] = []
    vi.stubGlobal('document', { hidden: false })
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => pictures.push(callback))
    let clock = 0
    const now = vi.spyOn(performance, 'now').mockImplementation(() => (clock += 10))
    /** How many pictures a rebuild goes over. */
    const rebuilt = async (bvh: GIBVH) => {
      let done = false
      void bvh.refresh().then((ok) => (done = ok))
      let drawn = 0
      while (!done && drawn < 1000) {
        const picture = pictures.shift()
        if (picture) drawn++
        picture?.()
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
      return drawn
    }
    try {
      const some = boxes(33)
      const bvh = new GIBVH(some, { attributes: { position: 'vec4f' } })
      bvh.allowed = new Set(some)
      await rebuilt(bvh)
      const before = (bvh as unknown as { bvh: unknown }).bvh
      expect(before).toBeTruthy()
      // Every mesh's own tree is kept: what is left is what to pack and the packing (two pieces a mesh), and before them the
      // tree over all, which was in one piece with them: its clusters, and its 65 nodes with a look at the clock every 16.
      const run = rebuilt(bvh)
      for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 1))
      expect((bvh as unknown as { bvh: unknown }).bvh).toBe(before)
      expect(await run).toBeGreaterThanOrEqual(2 * 33 + 2 + 4)
      expect((bvh as unknown as { bvh: unknown }).bvh).not.toBe(before)
    } finally {
      now.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  describe('v55: a rebuild while the house is being changed', () => {
    let pictures: ((began?: number) => void)[] = []
    let clock = 0
    beforeEach(() => {
      pictures = []
      clock = 0
      vi.stubGlobal('document', { hidden: false })
      vi.stubGlobal('requestAnimationFrame', (callback: () => void) => pictures.push(callback))
      // Every piece takes long enough to be the last of its picture.
      vi.spyOn(performance, 'now').mockImplementation(() => (clock += 10))
    })
    afterEach(() => {
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    })
    const tasks = () => new Promise((resolve) => setTimeout(resolve, 0))
    /** One picture drawn, and what waited for it done; false where nothing waited. */
    const draw = async () => {
      const picture = pictures.shift()
      picture?.()
      await tasks()
      return picture !== undefined
    }
    const started = (some: Mesh[]) => {
      const bvh = new GIBVH(some, { attributes: { position: 'vec4f' } })
      bvh.allowed = new Set(some)
      const run = { bvh, done: undefined as boolean | undefined }
      void bvh.refresh().then((ok) => (run.done = ok))
      return run
    }
    const finish = async (run: { done?: boolean }) => {
      let drawn = 0
      for (; run.done === undefined && drawn < 1000; drawn++) await draw()
      return drawn
    }
    /** What the rays would trace now. */
    const traced = (bvh: GIBVH) => {
      const { kept } = bvh as unknown as { kept: Record<string, { attribute: { array: Uint32Array } }> }
      return ['nodes', 'objects', 'geometry'].map((key) => [...kept[key].attribute.array])
    }

    it('lets pictures with a change in them go by, and does nothing until one comes without', async () => {
      const still = await finish(started(boxes(4)))
      const run = started(boxes(4))
      await draw()
      const build = vi.spyOn(run.bvh as unknown as { build: () => unknown }, 'build')
      run.bvh.changing = () => true
      for (let i = 0; i < 6; i++) expect(await draw()).toBe(true)
      // The first of them had its piece coming before anyone knew of the change.
      expect(build.mock.calls.length).toBe(0)
      run.bvh.changing = () => false
      await draw()
      expect(build.mock.calls.length).toBe(1)
      expect(7 + (await finish(run))).toBe(still + 5)
      expect(run.done).toBe(true)
    })

    it('ends all the same when the changes never stop: the light still comes', async () => {
      const still = await finish(started(boxes(4)))
      const run = started(boxes(4))
      run.bvh.changing = () => true
      const drawn = await finish(run)
      expect(run.done).toBe(true)
      expect(run.bvh.ready).toBe(true)
      expect(drawn).toBeGreaterThan(still)
      // 150 ms of the clock above, which ticks at every look at it: twice a picture let go by.
      expect(drawn).toBeLessThanOrEqual(still + 15)
    })

    it('waits for nothing on a hidden page', async () => {
      vi.stubGlobal('document', { hidden: true })
      const run = started(boxes(4))
      run.bvh.changing = () => true
      for (let i = 0; i < 100 && run.done === undefined; i++) await tasks()
      expect(run.done).toBe(true)
      expect(pictures.length).toBe(0)
    })

    it('stops where it stands when its house is gone, and writes nothing', async () => {
      const run = started(boxes(4))
      run.bvh.changing = () => true
      for (let i = 0; i < 4; i++) await draw()
      run.bvh.dispose()
      await draw()
      expect(run.done).toBe(false)
      expect(run.bvh.ready).toBe(false)
      expect(pictures.length).toBe(0)
    })

    it('takes a mesh as it is by then: a shape changed in place, a shape put in its place, another number of copies', async () => {
      const make = () => {
        const some: Mesh[] = boxes(4)
        const copies = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 5)
        for (let i = 0; i < 5; i++) copies.setMatrixAt(i, new Matrix4().makeTranslation(i, 5, 0))
        copies.count = 2
        copies.updateMatrixWorld()
        return [...some, copies] as Mesh[]
      }
      const change = (some: Mesh[]) => {
        some[0].geometry.translate(0, 3, 0)
        some[1].geometry = new BoxGeometry(2, 3, 4)
        ;(some[4] as InstancedMesh).count = 5
      }
      const after = make()
      change(after)
      const fresh = started(after)
      await finish(fresh)

      const some = make()
      const run = started(some)
      // The meshes' own trees are built; a change while it waits for the tree over them.
      const build = vi.spyOn(run.bvh as unknown as { build: () => unknown }, 'build')
      for (let i = 0; i < 4; i++) await draw()
      expect(build.mock.calls.length).toBe(4)
      run.bvh.changing = () => true
      for (let i = 0; i < 3; i++) await draw()
      change(some)
      run.bvh.changing = () => false
      // Each changed shape in a picture of its own, not all in the one of the clusters.
      let most = 0
      while (run.done === undefined) {
        const before = build.mock.calls.length
        await draw()
        most = Math.max(most, build.mock.calls.length - before)
      }
      expect(build.mock.calls.length).toBe(6)
      expect(most).toBe(1)
      expect(traced(run.bvh)).toEqual(traced(fresh.bvh))
    })

    it('is told of a change by the picture it stood in, or by a hand that moves on from one', async () => {
      const at = { changed: -Infinity, moving: false }
      const system = new DDGISystem(stubRenderer() as never, new Scene(), { content: () => null, changedAt: () => at.changed, handMoving: () => at.moving })
      const { changing } = system as unknown as { changing: (picture: number) => boolean }
      expect(changing(1000)).toBe(false)
      at.changed = 1005
      expect(changing(1000)).toBe(true)
      expect(changing(1006)).toBe(false)
      // Just after a change (the clock ticks 10), a hand still moving is taken to make the next one, but not for long.
      clock = 1050
      at.moving = true
      expect(changing(1040)).toBe(true)
      clock = 1200
      expect(changing(1190)).toBe(false)
      system.dispose()
    })

    it('counts the stillness from the change itself where it came while a rebuild ran', async () => {
      const scene = new Scene()
      const some = boxes(4).map((mesh) => Object.assign(mesh, { castShadow: true, receiveShadow: true }))
      scene.add(...some)
      const at = { changed: -Infinity }
      const system = new DDGISystem(stubRenderer() as never, scene, { content: () => scene, changedAt: () => at.changed, inputHeld: () => true })
      const inside = system as unknown as { building: boolean }
      const look = () => {
        clock += 50
        system.frame()
      }
      system.setEnabled(true)
      for (let i = 0; i < 60 && !inside.building; i++) look()
      expect(inside.building).toBe(true)
      some[0].position.x += 1
      // As the picture that tells of it has it.
      some[0].updateMatrixWorld()
      at.changed = clock
      for (let i = 0; i < 500 && inside.building; i++) await draw()
      expect(system.bvhBuilds).toBe(1)
      expect(clock - at.changed).toBeGreaterThan(200)
      // It has stood still for long enough by now: the first look at it begins the next, and that ends the matter.
      look()
      expect(inside.building).toBe(true)
      for (let i = 0; i < 500 && inside.building; i++) await draw()
      expect(system.bvhBuilds).toBe(2)
      for (let i = 0; i < 20; i++) look()
      expect(inside.building).toBe(false)
      // A change after it waits as ever.
      some[0].position.x += 1
      at.changed = clock
      look()
      expect(inside.building).toBe(false)
      system.dispose()
    })

    const EVERY = new Box3(new Vector3(-1e8, -1e8, -1e8), new Vector3(1e8, 1e8, 1e8))
    /** A house whose rebuild has begun, looked at every 50 ms: what it traces at the end is held to what a new build gives. */
    const begun = () => {
      const scene = new Scene()
      const some = boxes(6).map((mesh) => Object.assign(mesh, { castShadow: true, receiveShadow: true }))
      scene.add(...some)
      const at = { changed: -Infinity }
      const system = new DDGISystem(stubRenderer() as never, scene, { content: () => scene, changedAt: () => at.changed })
      const inside = system as unknown as { building: boolean; bvh: GIBVH; fastRegion: Box3; clock: number }
      const look = () => {
        clock += 50
        system.frame()
      }
      const end = async () => {
        for (let i = 0; i < 500 && inside.building; i++) await draw()
        expect(inside.building).toBe(false)
      }
      const settle = async () => {
        for (let i = 0; i < 8; i++) {
          look()
          if (inside.building) await end()
        }
      }
      system.setEnabled(true)
      return { scene, some, at, system, inside, look, end, settle }
    }

    it.each([
      ['moved', (mesh: Mesh) => void (mesh.position.x += 40), (mesh: Mesh) => void (mesh.position.x -= 40)],
      ['hidden', (mesh: Mesh) => void (mesh.visible = false), (mesh: Mesh) => void (mesh.visible = true)],
    ])('does not keep a mesh that was %s for a while as it ran, at any time, and is back as it was', { timeout: 30000 }, async (_, away, back) => {
      const right = begun()
      right.some[3].position.x += 0.1
      await right.settle()
      const wanted = traced(right.inside.bvh)
      right.system.dispose()
      let begunAgain = 0
      let pictures = Infinity
      for (const [from, to] of [0, 1, 2, 4].flatMap((start) => [1, 3, 100].map((length) => [start, start + length]))) {
        if (from > pictures) break
        const { some, system, inside, look, end, settle } = begun()
        await settle()
        // Past the first build's window, so that the next one's own region shows.
        inside.clock = 100
        // One in the middle, so that the house's bounds and the probes stay.
        some[3].position.x += 0.1
        for (let i = 0; i < 60 && !inside.building; i++) look()
        for (let i = 0; i < to && (inside.building || ((pictures = i), false)); i++) {
          if (i === from) {
            away(some[2])
            some[2].updateMatrixWorld()
          }
          await draw()
        }
        // Back while it runs, or only at its end.
        if (to >= 100) await end()
        back(some[2])
        some[2].updateMatrixWorld()
        await end()
        const [builds, resets] = [system.bvhBuilds, system.resets]
        inside.clock = 200
        await settle()
        expect(traced(inside.bvh), `away from picture ${from} to ${to}`).toEqual(wanted)
        begunAgain += system.bvhBuilds - builds
        expect(system.rebuildPending).toBe(false)
        // Where the mesh had been, or stood hidden, the light is made anew: round it, not all over the house.
        if (system.bvhBuilds > builds) {
          expect(system.resets).toBeGreaterThan(resets)
          expect(inside.fastRegion.containsBox(EVERY)).toBe(false)
        }
        system.dispose()
      }
      expect(begunAgain).toBeGreaterThan(0)
    })

    it('waits for a new change after a rebuild that another came into', async () => {
      const { some, at, system, inside, look, end, settle } = begun()
      await settle()
      const change = () => {
        some[0].position.x += 1
        at.changed = clock
      }
      change()
      for (let i = 0; i < 60 && !inside.building; i++) look()
      expect(inside.building).toBe(true)
      change()
      some[0].updateMatrixWorld()
      await end()
      // Before the first look another edit, which the picture that is to tell of it has not drawn: it may have more to come.
      some[1].position.x += 1
      look()
      expect(inside.building).toBe(false)
      for (let i = 0; i < 6 && !inside.building; i++) look()
      expect(inside.building).toBe(true)
      await end()
      system.dispose()
    })

    it('ends when Bounced light is switched off half-way, and lets the page rest', async () => {
      const scene = new Scene()
      scene.add(...boxes(4).map((mesh) => Object.assign(mesh, { castShadow: true, receiveShadow: true })))
      const system = new DDGISystem(stubRenderer() as never, scene, { content: () => scene, changedAt: () => Infinity })
      const inside = system as unknown as { building: boolean }
      system.setEnabled(true)
      for (let i = 0; i < 60 && !inside.building; i++) {
        clock += 50
        system.frame()
      }
      expect(inside.building).toBe(true)
      for (let i = 0; i < 3; i++) await draw()
      expect(inside.building).toBe(true)
      expect(system.settled).toBe(false)
      system.setEnabled(false)
      for (let i = 0; i < 500 && inside.building; i++) await draw()
      expect(inside.building).toBe(false)
      system.dispose()
    })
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

describe('turning off after a material changed while on (v35)', () => {
  it("makes again the render data drawn since a change (the traced glass's mark); a change in the leave's own task is three's", async () => {
    const scene = new Scene()
    const drawn = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
    const repainted = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
    scene.add(drawn, repainted)
    const system = new DDGISystem(stubRenderer() as never, scene, { content: () => null })
    const inner = system as unknown as { startSwitch(): void; followMaterials(): void; refreshBatch(): number }
    system.setEnabled(true)
    inner.startSwitch()
    // The switch's own batch, done.
    inner.refreshBatch()
    inner.followMaterials()
    // A change after the mark, then a frame (followMaterials runs before each draw): drawn with the probes since.
    drawn.material.needsUpdate = true
    inner.followMaterials()
    // A change in the same task as turning off (the look's repaint): three makes that render data again itself.
    repainted.material.needsUpdate = true
    const refreshed = new Map<Mesh, number>([
      [drawn, 0],
      [repainted, 0],
    ])
    for (const mesh of refreshed.keys()) mesh.addEventListener('dispose', () => refreshed.set(mesh, refreshed.get(mesh)! + 1))
    system.setEnabled(false)
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect([...refreshed.values()]).toEqual([1, 0])
    system.dispose()
  })
})

describe('the traced glass in the BVH (v35 P1, design A)', () => {
  type Kept = { attribute: { array: Uint32Array }; node: { value: { array: Uint32Array } } }
  type Inner = {
    rebuild(meshes: Mesh[], panes: Mesh[] | null, giSignature?: string, plants?: Mesh[]): Promise<void>
    bvh: GIBVH | null
    fastRegion: Box3
    layout: unknown
    phase: string
    refreshGlass(): void
  }
  const inner = (system: DDGISystem) => system as unknown as Inner
  const clear = glassMaterial(DEFAULT_GLASS)

  function wall(x: number, material = new MeshStandardMaterial()) {
    const mesh = new Mesh(new BoxGeometry(1, 2, 0.2), material)
    mesh.position.set(x, 1, 0)
    mesh.castShadow = true
    return mesh
  }
  function pane(key: string, x: number) {
    const mesh = new Mesh(new BoxGeometry(0.8, 1, 0.01), clear)
    mesh.position.set(x, 1, 0.5)
    mesh.userData = unitUserData(onePaneUnit(key, 0.01))
    return mesh
  }
  function house(walls = 3, panes = 2) {
    const scene = new Scene()
    const root = new Group()
    scene.add(root)
    for (let i = 0; i < walls; i++) root.add(wall(i * 2))
    for (let i = 0; i < panes; i++) root.add(pane(`p${i}`, i * 2))
    const system = new DDGISystem(stubRenderer() as never, scene, { content: () => root })
    const build = async (glass: boolean) => {
      scene.updateMatrixWorld(true)
      const plants: Mesh[] = []
      const meshes = giMeshes(scene, plants)
      await inner(system).rebuild(meshes, glass ? glassPanes(scene) : null, meshSignature(meshes), plants)
    }
    return { scene, root, system, build }
  }
  const kept = (bvh: GIBVH) => (bvh as unknown as { kept: Record<string, Kept | undefined> }).kept
  const recordLength = (bvh: GIBVH) => (bvh as unknown as { recordLength: number }).recordLength

  it('the first build resets the probes everywhere; a change of glass only (a pane moved, traced glass switched) resets none; a traced mesh moved resets round it', async () => {
    const { root, system, build } = house()
    system.setEnabled(true)
    const resets = system.resets
    await build(true)
    expect(system.resets).toBe(resets + 1)
    expect(inner(system).fastRegion.containsBox(new Box3(new Vector3(-1e8, -1e8, -1e8), new Vector3(1e8, 1e8, 1e8)))).toBe(true)
    expect(system.hook().glassPanes).toBe(2)
    const layout = inner(system).layout
    const builds = system.bvhBuilds
    root.children[4].position.x += 0.5
    await build(true)
    await build(false)
    expect(system.views()).toBeNull()
    await build(true)
    expect(system.views()).not.toBeNull()
    expect(system.bvhBuilds).toBe(builds + 3)
    expect(system.resets).toBe(resets + 1)
    expect(inner(system).layout).toBe(layout)
    // Inside the house's bounds: the probes stay where they are, and only those round the wall reset.
    root.children[1].position.x += 0.3
    // Past the first build's fast window (a reset inside an open one widens its region).
    ;(system as unknown as { clock: number }).clock = 10
    await build(true)
    expect(system.resets).toBe(resets + 2)
    expect(inner(system).fastRegion.max.x).toBeLessThan(100)
    system.dispose()
  })

  /** Switched on, built and past the first window, the passes stood in for: a frame's settings read from its uniforms. */
  async function shown(at: Vector3, corners: [number, number][] = [], beforeFirst?: (root: Group, build: (glass: boolean) => Promise<void>) => Promise<void>) {
    const { scene, root, system, build } = house()
    for (const [x, z] of corners) {
      const corner = wall(x)
      corner.position.set(x, 3, z)
      root.add(corner)
    }
    const camera = new PerspectiveCamera()
    camera.position.copy(at)
    system.setSources({ content: () => root, camera: () => camera })
    system.setEnabled(true)
    await build(false)
    scene.environment = new Texture()
    type Frame = { clock: number; warm: number; engaged: boolean; kernels: unknown; traceKey(): string; catchUp(): void; reset(region?: Box3, kind?: string): void; uniforms: VolumeUniforms }
    const s = system as unknown as Frame
    const pass = () => ({ count: 0, dispose() {} })
    const passes = (of: Frame) => ({ key: of.traceKey(), ready: true, sky: { value: scene.environment }, trace: pass(), blend: pass(), copyIrradiance: pass(), copyDistance: pass() })
    s.kernels = passes(s)
    system.setDtOverride(25)
    await beforeFirst?.(root, build)
    // The first frame after a build keeps nothing of what was.
    system.frame()
    const u = s.uniforms
    const holds = (x: number, y: number, z: number) => new Box3(u.fastMin.value, u.fastMax.value).containsPoint(new Vector3(x, y, z))
    return { system, s, u, camera, holds, root, build, passes }
  }
  const box = (x0: number, x1: number) => new Box3(new Vector3(x0, 0, -1), new Vector3(x1, 2, 1))

  it('while the whole house catches up with the light, only the probes within 6 m of the camera trace more rays', async () => {
    const { system, s, u, camera, holds } = await shown(new Vector3(3, 1.6, -2))
    // Before the probes show, all of them: at the first build, and at a catch-up after it.
    system.frame()
    expect(holds(500, 0, 500)).toBe(true)
    expect(u.rayCount.value).toBe(2 * u.baseRays.value)
    s.clock = 10
    s.catchUp()
    system.frame()
    expect(holds(500, 0, 500)).toBe(true)

    s.engaged = true
    s.clock = 20
    s.catchUp()
    system.frame()
    for (const axis of ['x', 'y', 'z'] as const) {
      const at = (off: number) => {
        const p = camera.position.clone()
        p[axis] += off
        return holds(p.x, p.y, p.z)
      }
      expect([at(-6.1), at(-5.9), at(5.9), at(6.1)]).toEqual([false, true, true, false])
    }
    // One blend for every probe, a little slower than an edit's: it makes up for the rays the others go without.
    expect(u.hysteresis.value).toBe(u.fastHysteresis.value)
    expect(u.hysteresis.value).toBeCloseTo(Math.exp(-0.025 / 0.045), 9)
    // It goes with the camera.
    camera.position.x = -4
    system.frame()
    expect([holds(-4, 1.6, -2), holds(3, 1.6, -2)]).toEqual([true, false])
    system.dispose()
  })

  it('in a house of many probes the reach shrinks with their number, to a room and no further', async () => {
    // Bounds of an ordinary two-storey house, 14 x 10 m.
    const { system, s, u, camera, holds } = await shown(new Vector3(0, 1.6, 0), [[-6.5, -5], [6.5, 5]])
    s.engaged = true
    s.clock = 10
    s.catchUp()
    const extra = () => {
      system.frame()
      const [origin, spacing, counts] = [u.probeOrigin.value, u.probeSpacing.value, u.probeCounts.value]
      let n = 0
      for (let x = 0; x < counts.x; x++)
        for (let y = 0; y < counts.y; y++) for (let z = 0; z < counts.z; z++) if (holds(origin.x + x * spacing.x, origin.y + y * spacing.y, origin.z + z * spacing.z)) n++
      return n
    }
    expect(system.probes).toBeGreaterThan(5000)
    expect(extra()).toBeLessThanOrEqual(2500)
    expect(extra()).toBeGreaterThan(1000)
    expect([holds(3, 1.6, 0), holds(0, 1.6, -3), holds(6, 1.6, 0)]).toEqual([true, true, false])
    // Out at the corner fewer are near: it reaches further.
    camera.position.set(-7, 1.6, -5)
    expect(extra()).toBeLessThanOrEqual(2500)
    expect(holds(-2.5, 1.6, -5)).toBe(true)
    system.dispose()
  })

  it('lamps that night lights with it all over the house bring no extra rays of their own', async () => {
    const { system, s, u, holds } = await shown(new Vector3(-4, 1.6, 0))
    s.engaged = true
    s.clock = 10
    s.catchUp()
    s.reset(box(3, 5), 'lamp')
    system.frame()
    expect([holds(-4, 1, 0), holds(4, 1, 0)]).toEqual([true, false])
    expect(u.hysteresis.value).toBeCloseTo(Math.exp(-0.025 / 0.045), 9)
    // A lamp alone has them, and the quickest blend.
    s.clock = 20
    s.reset(box(3, 5), 'lamp')
    system.frame()
    expect([holds(-4, 1, 0), holds(4, 1, 0)]).toEqual([false, true])
    expect(u.fastHysteresis.value).toBeCloseTo(Math.exp(-0.025 / system.tauFast), 9)
    system.dispose()
  })

  it('a catch-up keeps the extra rays and the quickest blend where an edit changed the house, whichever came first', async () => {
    const { system, s, u, holds } = await shown(new Vector3(-4, 1.6, 0))
    s.engaged = true
    const seen = () => {
      system.frame()
      return [holds(4, 1, 0), holds(-4, 1, 0), holds(8, 1, 0)]
    }
    s.clock = 10
    s.catchUp()
    s.reset(box(3, 5))
    expect(seen()).toEqual([true, true, false])
    expect(u.fastHysteresis.value).toBeCloseTo(Math.exp(-0.025 / system.tauFast), 9)
    s.clock = 20
    s.reset(box(3, 5))
    system.frame()
    s.catchUp()
    expect(seen()).toEqual([true, true, false])
    // The next jump has nothing left of it.
    s.clock = 30
    s.catchUp()
    expect(seen()).toEqual([false, true, false])
    system.dispose()
  })

  it('a camera far off the house (Orbit) brings no extra rays, nor widens what an edit has', async () => {
    const { system, s, u, holds } = await shown(new Vector3(20, 16, 24))
    s.engaged = true
    s.clock = 10
    s.catchUp()
    system.frame()
    expect([holds(0, 1, 0), holds(4, 1, 0)]).toEqual([false, false])
    expect([...u.fastMin.value.toArray(), ...u.fastMax.value.toArray()].every(Number.isFinite)).toBe(true)
    s.reset(box(3, 5))
    system.frame()
    expect([u.fastMin.value.toArray(), u.fastMax.value.toArray()]).toEqual([[3, 0, -1], [5, 2, 1]])
    system.dispose()
  })

  it('v57: a small edit has four times the rays, one round all of a large house no more in all than a reset of the fullest grid', async () => {
    // Bounds of a large house, 24 x 20 m: most of the probes there can be.
    const { system, s, u, holds } = await shown(new Vector3(0, 1.6, 0), [[-11.5, -10], [11.5, 10]])
    s.engaged = true
    expect(system.probes).toBeGreaterThan(8192)
    let clock = 0
    const rays = (region: Box3, kind?: string) => {
      s.clock = clock += 10
      s.reset(region, kind)
      system.frame()
      return u.rayCount.value / u.baseRays.value
    }
    const inside = () => {
      const [origin, spacing, counts] = [u.probeOrigin.value, u.probeSpacing.value, u.probeCounts.value]
      let n = 0
      for (let x = 0; x < counts.x; x++)
        for (let y = 0; y < counts.y; y++) for (let z = 0; z < counts.z; z++) if (holds(origin.x + x * spacing.x, origin.y + y * spacing.y, origin.z + z * spacing.z)) n++
      return n
    }
    // A wall and a lamp, with the 6 m round them.
    expect(rays(box(3, 5).expandByScalar(6))).toBe(4)
    expect(inside()).toBeGreaterThan(1000)
    expect(rays(box(3, 5).expandByScalar(6), 'lamp')).toBe(4)
    // A street: its meshes run round the house.
    const street = rays(new Box3(new Vector3(-80, -2, -80), new Vector3(80, 12, 80)))
    expect(inside()).toBe(system.probes)
    expect(street).toBeGreaterThanOrEqual(2)
    expect(street).toBeLessThan(4)
    expect(street * system.probes).toBeLessThanOrEqual(2 * 16384)
    expect(street * system.probes).toBeGreaterThan(0.98 * 2 * 16384)
    system.dispose()
  })

  it('an edit keeps its own region wherever the camera is, and a new extent every probe', async () => {
    const { system, s, u, holds } = await shown(new Vector3(-4, 1.6, 0))
    s.engaged = true
    s.clock = 10
    s.reset(box(3, 5))
    system.frame()
    expect([u.fastMin.value.toArray(), u.fastMax.value.toArray()]).toEqual([[3, 0, -1], [5, 2, 1]])
    s.clock = 20
    s.reset()
    system.frame()
    expect(holds(500, 0, 500)).toBe(true)
    system.dispose()
  })

  /** The house shown and at rest, a wall's top at 2.2 m (probes 0.45 m apart upward), to be lifted by so many metres. */
  async function lifted() {
    const house = await shown(new Vector3(0, 1.6, 0))
    const { system, s, u, holds, root, build } = house
    s.engaged = true
    const last = root.children[2]
    const lift = async (by: number) => {
      last.position.y += by
      await build(false)
    }
    /** nothing left of the changes before: a window long past */
    const rest = () => {
      s.clock += 10
      system.frame()
    }
    await lift(0.2)
    system.frame()
    rest()
    /** what the next frame keeps of a probe far from the wall, and whether it has the extra rays there */
    const far = () => {
      system.frame()
      return { keeps: u.hysteresis.value, extra: holds(500, 0, 500) }
    }
    /** what the blend is given in the next frame, as its pass runs: the first and last probes' ways, and whether it asks and keeps */
    const given = () => {
      const { renderer } = system as unknown as { renderer: { compute(): void } }
      let of = { first: [0], last: [0], now: 0, keep: 0, blend: 0 }
      renderer.compute = () => (of = { first: u.moved.value.toArray(), last: u.movedLast.value.toArray(), now: u.movedNow.value, keep: u.movedKeep.value, blend: u.movedHysteresis.value })
      system.frame()
      return of
    }
    return { ...house, lift, rest, far, given }
  }
  const NOWHERE = [0, 0, 0]
  const at = (y: number) => [0, expect.closeTo(y, 9), 0]

  it('a grid moved by less than a probe can tell keeps their light: only what changed is lit anew', async () => {
    const { system, u, lift, far } = await lifted()
    const counts = u.probeCounts.value.toArray()
    const spacing = u.probeSpacing.value.y
    const maps = system.resets
    await lift(0.01)
    // The probes stand where today's house wants them, not where they stood.
    expect(u.probeCounts.value.toArray()).toEqual(counts)
    expect(u.probeSpacing.value.y).toBeCloseTo(spacing + 0.01 / (counts[1] - 1), 9)
    expect(u.spacing.value.toArray()).toEqual(u.probeSpacing.value.toArray())
    expect(system.resets).toBe(maps + 1)
    expect(far()).toEqual({ keeps: Math.exp(-0.025 / system.tauSlow), extra: false })
    expect(u.fastHysteresis.value).toBeCloseTo(Math.exp(-0.025 / system.tauFast), 9)
    system.dispose()
  })

  it('the blend looks for the probes a surface passed in the first frame after a move, and keeps them quick for a window', async () => {
    const { system, s, lift, rest, given, passes } = await lifted()
    const quick = expect.closeTo(Math.exp(-0.025 / 0.045), 9)
    expect(given()).toMatchObject({ first: NOWHERE, last: NOWHERE, now: 0, keep: 0 })
    await lift(0.004)
    expect(given()).toEqual({ first: NOWHERE, last: at(0.004), now: 1, keep: 0, blend: quick })
    expect([given(), given()]).toEqual(Array(2).fill({ first: NOWHERE, last: at(0.004), now: 0, keep: 1, blend: quick }))
    // Another move meanwhile, down again: how far it went counts, and those marked before stay so.
    await lift(-0.003)
    expect(given()).toEqual({ first: NOWHERE, last: at(0.007), now: 1, keep: 1, blend: quick })
    // The window runs from the last move.
    s.clock += 0.7
    expect(given()).toMatchObject({ now: 0, keep: 1 })
    s.clock += 0.1
    expect(given()).toMatchObject({ last: NOWHERE, now: 0, keep: 0 })
    // Its passes still being made, no light runs: the question waits for the first frame that does.
    await lift(0.004)
    s.kernels = { ...(s.kernels as object), ready: false }
    for (let n = 0; n < 50; n++) system.frame()
    s.kernels = passes(s)
    // Nor is it lost when a pass fails.
    ;(system as unknown as { renderer: { compute(): void } }).renderer.compute = () => {
      throw new Error('no card')
    }
    system.frame()
    expect(given()).toMatchObject({ last: at(0.004), now: 1, keep: 0 })
    expect(given()).toMatchObject({ last: at(0.004), now: 0, keep: 1 })
    // The next begins anew, also when no frame saw the window close and a lamp has opened one of its own since.
    rest()
    await lift(0.004)
    given()
    s.clock += 0.9
    s.reset(box(3, 5), 'lamp')
    await lift(0.004)
    expect(given()).toMatchObject({ last: at(0.004), now: 1, keep: 0 })
    system.dispose()
  })

  it('a grid moved further, or of another number of probes, is lit anew all over', async () => {
    // A fortieth of the spacing is 11.25 mm here.
    for (const [by, kept] of [[0.011, true], [-0.011, true], [0.0125, false], [-0.0125, false], [0.02, false], [0.4, false]] as const) {
      const { system, lift, far } = await lifted()
      const probes = system.probes
      await lift(by)
      expect(system.probes === probes).toBe(by < 0.4)
      expect(far()).toEqual(kept ? { keeps: Math.exp(-0.025 / system.tauSlow), extra: false } : { keeps: 0, extra: true })
      system.dispose()
    }
  })

  it('the first build starts from nothing, also when its grid moves a little before the first frame, and the wait for it is not lengthened', async () => {
    for (const by of [0, 0.01]) {
      const { system, u, holds } = await shown(new Vector3(0, 1.6, 0), [], async (root, build) => {
        root.children[2].position.y += 0.2
        await build(false)
        root.children[2].position.y += by
        await build(false)
      })
      expect([u.hysteresis.value, u.fastHysteresis.value, u.movedHysteresis.value, holds(500, 0, 500)]).toEqual([0, 0, 0, true])
      system.dispose()
    }
    // Not shown yet: what it has blended so far counts on over a small move, and not over a large one.
    const { system, s, lift } = await lifted()
    s.engaged = false
    for (const [by, counts] of [[0.005, true], [0.1, false]] as const) {
      s.warm = 0.5
      await lift(by)
      expect(s.warm).toBe(counts ? 0.5 : 0)
    }
    system.dispose()
  })

  it('small moves one after another count together, up or down; after a rest they start from nothing again', async () => {
    const { system, u, lift, rest, far } = await lifted()
    const kept = async (by: number) => {
      await lift(by)
      return far().keeps > 0
    }
    expect([await kept(0.004), await kept(-0.004), await kept(0.004)]).toEqual([true, true, false])
    expect(u.movedLast.value.toArray()).toEqual(NOWHERE)
    rest()
    expect([await kept(0.004), await kept(0.004)]).toEqual([true, true])
    rest()
    expect(await kept(0.004)).toBe(true)
    system.dispose()
  })

  it.each(['x', 'z'] as const)('a side wall moved outwards along %s moves the near end of the grid alone, and only that way is counted', async (axis) => {
    const { system, root, build, u, rest, far, given } = await lifted()
    const out = async (by: number) => {
      root.children[0].position[axis] -= by
      await build(false)
    }
    const along = (by: number) => ['x', 'y', 'z'].map((of) => expect.closeTo(of === axis ? by : 0, 9))
    // Off the round lengths, where a millimetre more would ask for one probe more.
    await out(0.2)
    far()
    rest()
    const [counts, limit] = [u.probeCounts.value.toArray(), 0.025 * u.probeSpacing.value[axis]]
    const step = 0.3 * limit
    for (const n of [1, 2, 3]) {
      await out(step)
      expect(given()).toMatchObject({ first: along(n * step), last: along(0) })
      expect(u.hysteresis.value).toBeGreaterThan(0)
    }
    await out(step)
    expect(far()).toEqual({ keeps: 0, extra: true })
    expect(u.probeCounts.value.toArray()).toEqual(counts)
    system.dispose()
  })

  it('a grid that keeps its light asks the plan for the rooms where the probes stand now, and lights a repaint of the same commit anew too', async () => {
    const { system, root, camera, lift, rest, far, holds } = await lifted()
    // The wall to paint out of reach of the one lifted (an edit's region reaches 6 m past it).
    root.children[0].position.x = -14
    await lift(0)
    far()
    rest()
    const asked: number[] = []
    system.setSources({ content: () => root, camera: () => camera, rooms: (layout) => asked.push(layout.spacing.y) })
    ;((root.children[0] as Mesh).material as MeshStandardMaterial).color.setRGB(1, 0, 0)
    await lift(0.01)
    expect(far()).toMatchObject({ extra: false })
    expect(asked).toEqual([system.hook().spacing[1]])
    expect([holds(-14, 1, 0), holds(4, 1, 0)]).toEqual([true, true])
    system.dispose()
  })

  it('after a build that failed the probes start from nothing on a moved grid, however little it moved', async () => {
    for (const fails of ['tracing', 'rooms'] as const) {
      const { system, s, root, camera, lift, far, passes } = await lifted()
      const inside = inner(system) as unknown as { bvh: { refresh(): Promise<boolean> } }
      if (fails === 'tracing') inside.bvh.refresh = () => Promise.reject(new Error('no memory'))
      const rooms = () => {
        if (fails === 'rooms') throw new Error('no plan')
      }
      system.setSources({ content: () => root, camera: () => camera, rooms })
      await lift(0.005)
      expect(system.lastError).toMatch(/no/)
      system.setSources({ content: () => root, camera: () => camera })
      await lift(fails === 'tracing' ? 0.005 : 0)
      s.kernels = passes(s)
      expect(far(), fails).toEqual({ keeps: 0, extra: true })
      system.dispose()
    }
  })

  it("the probes' and the glass rays' object records differ only in the proxy's visible word (0 against PROXY_VISIBLE)", async () => {
    const { system, build } = house()
    await build(true)
    const bvh = inner(system).bvh!
    const probes = kept(bvh).objects!.attribute.array
    const glass = kept(bvh).glassObjects!.attribute.array
    const length = recordLength(bvh)
    const objects = bvh.getAllObjectInfo().length
    // v36: a box of one material is one object (one BVH root, its groups ignored), the proxy one.
    expect(objects).toBe(3 + 1)
    const differ: number[] = []
    for (let i = 0; i < objects * length; i++) if (probes[i] !== glass[i]) differ.push(i)
    expect(bvh.proxyObject).toBe(bvh.getAllObjectInfo().find((info) => bvh.extra.includes(info.object))!.objectIndex)
    expect(differ).toEqual([bvh.proxyObject * length + OBJECT_VISIBLE_WORD])
    expect([probes[differ[0]], glass[differ[0]]]).toEqual([0, PROXY_VISIBLE])
    expect(system.views()!.proxyObject.value).toBe(bvh.proxyObject)
    // One per BVH buffer: the glass buffers are bound by the glass rays only, and the probes' trace is not built again.
    expect(bvh.generation).toBe(3)
    system.dispose()
  })

  it('a plant is solid to the glass rays and not there for the probes, whose light a planted or moved one leaves as it is (SPEC v52 rule 14)', async () => {
    const { root, system, build } = house()
    await build(true)
    const resets = system.resets
    const plant = wall(1)
    plant.geometry.userData[TRACED_AS] = new BoxGeometry(0.5, 1, 0.5)
    root.add(plant)
    await build(true)
    const bvh = inner(system).bvh!
    const infos = bvh.getAllObjectInfo()
    expect(infos).toHaveLength(3 + 1 + 1)
    const { objectIndex } = infos.find((info) => (info.object as Mesh).geometry === plant.geometry.userData[TRACED_AS])!
    const word = objectIndex * recordLength(bvh) + OBJECT_VISIBLE_WORD
    expect([kept(bvh).objects!.attribute.array[word], kept(bvh).glassObjects!.attribute.array[word]]).toEqual([0, 1])
    expect(system.views()!.proxyObject.value).toBe(infos.find((info) => bvh.extra.includes(info.object))!.objectIndex)
    plant.position.x = 2
    await build(true)
    expect(system.resets).toBe(resets)
    // Nor do they spread to reach one far out in the garden, at once or with the next edit of the house.
    const { layout } = inner(system)
    plant.position.x = 30
    await build(true)
    ;(system as unknown as { clock: number }).clock = 10
    root.children[1].position.x += 0.3
    await build(true)
    expect(inner(system).layout).toBe(layout)
    expect(system.resets).toBe(resets + 1)
    expect(inner(system).fastRegion.max.x).toBeLessThan(20)
    // One mirrored as a wall is painted resets round that wall alone.
    ;(system as unknown as { clock: number }).clock = 20
    plant.scale.x = -1
    ;((root.children[1] as Mesh).material as MeshStandardMaterial).color.set('#803010')
    await build(true)
    expect(system.resets).toBe(resets + 2)
    expect(inner(system).fastRegion.max.x).toBeLessThan(20)
    // Without traced glass nothing meets it, so it is not packed at all.
    await build(false)
    expect(inner(system).bvh!.getAllObjectInfo()).toHaveLength(3)
    system.dispose()
  })

  it("every object's shading entries sit at its hit record's offset, in the order its vertices are packed", async () => {
    const { system, build } = house()
    await build(true)
    const bvh = inner(system).bvh!
    const shading = kept(bvh).shading!.attribute.array
    const shadingF32 = new Float32Array(shading.buffer)
    const records = new Uint32Array(kept(bvh).glassData!.attribute.array.buffer)
    const geometryF32 = new Float32Array(kept(bvh).geometry!.attribute.array.buffer)
    for (const info of bvh.getAllObjectInfo()) {
      const offset = bvh.shadingOffsetOf(info.objectIndex)
      expect(records[info.objectIndex * HIT_WORDS + HIT.shadingOffset]).toBe(offset)
      const geometry = (info.object as Mesh).geometry
      const proxy = info.object === bvh.extra[0]
      expect(records[info.objectIndex * HIT_WORDS + HIT.flags] & HIT_FLAGS.proxy).toBe(proxy ? HIT_FLAGS.proxy : 0)
      for (let i = 0; i < geometry.attributes.position.count; i++) {
        const at = (offset + i) * SHADING_WORDS
        expect(shadingF32[at + SHADING.uvX]).toBe(Math.fround(geometry.attributes.uv.getX(i)))
        // The geometry buffer's vertex i (position, vec4f) is the same vertex.
        expect(geometryF32[info.attributesOffset + i * 4]).toBe(Math.fround(geometry.attributes.position.getX(i)))
        if (proxy) expect(shading[at + SHADING.paneIndex]).toBe(geometry.getAttribute('paneIndex').getX(i))
      }
    }
    system.dispose()
  })

  it('paneIndex finds a remounted mesh by its paneKey, and gives -1 for a pane not in the live proxy or without unit data', async () => {
    const { root, system, build } = house()
    await build(true)
    const second = root.children[4] as Mesh
    expect(system.paneIndex(second)).toBe(1)
    const remounted = pane('p1', 9)
    expect(system.paneIndex(remounted)).toBe(1)
    expect(system.paneIndex(pane('new', 0))).toBe(-1)
    expect(system.paneIndex(new Mesh(new BoxGeometry(), clear))).toBe(-1)
    await build(false)
    expect(system.paneIndex(second)).toBe(-1)
    system.dispose()
  })

  it('each glass buffer grows in place: the same node and views, a larger attribute, no new trace', async () => {
    const { root, system, build } = house(2, 2)
    await build(true)
    const bvh = inner(system).bvh!
    const views = system.views()!
    const keys = ['glassObjects', 'glassData', 'shading'] as const
    const nodes = keys.map((key) => bvh.keptNode(key))
    const lengths = keys.map((key) => kept(bvh)[key]!.attribute.array.length)
    for (let i = 0; i < 40; i++) root.add(wall(10 + i * 2), pane(`more${i}`, 10 + i * 2))
    await build(true)
    expect(system.views()).toBe(views)
    keys.forEach((key, i) => {
      expect(bvh.keptNode(key)).toBe(nodes[i])
      expect(kept(bvh)[key]!.attribute.array.length).toBeGreaterThan(lengths[i])
      expect(nodes[i]!.value).toBe(kept(bvh)[key]!.attribute)
    })
    expect(views.paneBase.value).toBe(paneBaseOf(Math.ceil(bvh.getAllObjectInfo().length * 1.5)))
    expect(bvh.generation).toBe(3)
    system.dispose()
  })

  it('glass wanted in a scene without glass adds no object; not wanted, nothing of the glass is made', async () => {
    const empty = house(3, 0)
    await empty.build(true)
    const bvh = inner(empty.system).bvh!
    expect(bvh.extra).toEqual([])
    expect(bvh.getAllObjectInfo()).toHaveLength(3)
    expect(empty.system.views()!.proxyObject.value).toBe(0xffffffff)
    expect(empty.system.hook().glassPanes).toBe(0)
    empty.system.dispose()
    const off = house()
    await off.build(false)
    const plain = inner(off.system).bvh!
    expect(plain.getAllObjectInfo()).toHaveLength(3)
    for (const key of ['glassObjects', 'glassData', 'shading'] as const) expect(plain.keptNode(key)).toBeNull()
    expect(off.system.views()).toBeNull()
    off.system.dispose()
  })

  it('a repaint rewrites the hit records without a rebuild or a reset', async () => {
    const { root, system, build } = house()
    await build(true)
    const bvh = inner(system).bvh!
    const resets = system.resets
    const target = root.children[1] as Mesh
    const index = bvh.getAllObjectInfo().find((info) => info.object === target)!.objectIndex
    const records = () => new Float32Array(kept(bvh).glassData!.attribute.array.buffer)
    expect(records()[index * HIT_WORDS]).toBe(1)
    ;(target.material as MeshStandardMaterial).color.setRGB(0.25, 0.5, 1)
    inner(system).refreshGlass()
    expect([...records().slice(index * HIT_WORDS, index * HIT_WORDS + 3)]).toEqual([0.25, 0.5, 1])
    expect(system.resets).toBe(resets)
    expect(system.hook().flatRecords).toBe(0)
    system.dispose()
  })
})

describe('the GlassHost (v35 P1)', () => {
  it("runs compile tasks one at a time, and holds DDGI's own compile back while one runs", async () => {
    const { system } = hook()
    const order: string[] = []
    let release = () => {}
    const first = system.runCompile(
      () =>
        new Promise<void>((resolve) => {
          order.push('a')
          release = () => {
            order.push('a done')
            resolve()
          }
        }),
    )
    const second = system.runCompile(async () => {
      order.push('b')
    })
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(order).toEqual(['a'])
    expect((system as unknown as { compiling: boolean }).compiling).toBe(true)
    release()
    await Promise.all([first, second])
    expect(order).toEqual(['a', 'a done', 'b'])
    expect((system as unknown as { compiling: boolean }).compiling).toBe(false)
    system.dispose()
  })

  it("makes queued meshes' render data again a batch a frame once on, and at once while off", () => {
    const scene = new Scene()
    const meshes = Array.from({ length: 70 }, () => new Mesh(new BoxGeometry()))
    scene.add(...meshes)
    const system = new DDGISystem(stubRenderer() as never, scene, { content: () => null })
    let refreshed = 0
    for (const mesh of meshes) mesh.addEventListener('dispose', () => refreshed++)
    system.queueRefresh(meshes.slice(0, 5))
    expect(refreshed).toBe(5)
    system.setEnabled(true)
    ;(system as unknown as { phase: string }).phase = 'on'
    refreshed = 0
    system.queueRefresh(meshes)
    system.frame()
    expect(refreshed).toBe(60)
    system.frame()
    expect(refreshed).toBe(70)
    expect(system.lampData).toBe((system as unknown as { lamps: { array: Float32Array } }).lamps.array)
    system.dispose()
  })

  it('v57: the next batch waits until the outlines and the shadow are drawn again with the last one, and not for ever', () => {
    const scene = new Scene()
    const meshes = Array.from({ length: 130 }, () => new Mesh(new BoxGeometry(), new MeshStandardMaterial()))
    for (const mesh of meshes) mesh.frustumCulled = false
    scene.add(...meshes)
    const system = new DDGISystem(stubRenderer() as never, scene, { content: () => null })
    const outlines = { soft: { selectedObjects: [], whole: false }, strong: { selectedObjects: [], whole: false } }
    let refreshed = 0
    for (const mesh of meshes) mesh.addEventListener('dispose', () => refreshed++)
    system.setEnabled(true)
    ;(system as unknown as { phase: string }).phase = 'on'
    const picture = (of: Scene) => {
      system.frame()
      drawWithOutline(outlines, of, new PerspectiveCamera(), () => undefined)
      return refreshed
    }
    system.queueRefresh(meshes)
    expect([1, 2, 3, 4, 5].map(() => picture(scene))).toEqual([60, 60, 60, 60, 120])
    // An outline with nothing in view to draw goes on waiting; the batch does not.
    const nothing = new Scene()
    expect([1, 2, 3, 4, 5].map(() => picture(nothing))).toEqual([120, 120, 120, 120, 130])
    for (let i = 0; i < 4; i++) picture(scene)
    system.dispose()
  })

  it.each(['on', 'being turned on'])('has both outlines make theirs again too, unseen, after every batch and only then, while %s', (when) => {
    const scene = new Scene()
    const meshes = Array.from({ length: 70 }, () => new Mesh(new BoxGeometry(), new MeshStandardMaterial()))
    for (const mesh of meshes) mesh.frustumCulled = false
    scene.add(...meshes)
    const outlines = { soft: { selectedObjects: [], whole: false }, strong: { selectedObjects: [], whole: false } }
    /** how many of the next pictures have an outline in them */
    const drawn = () => {
      let count = 0
      for (let i = 0; i < 4; i++) drawWithOutline(outlines, scene, new PerspectiveCamera(), () => (count += outlines.soft.selectedObjects.length + outlines.strong.selectedObjects.length))
      return count
    }
    drawn()
    const system = new DDGISystem(stubRenderer() as never, scene, { content: () => null })
    system.setEnabled(true)
    const inner = system as unknown as { phase: string; startSwitch(): void; advanceSwitch(): void }
    if (when === 'on') {
      inner.phase = 'on'
      system.queueRefresh(meshes)
    } else inner.startSwitch()
    for (const expected of [2, 2, 0]) {
      if (when === 'on') system.frame()
      else inner.advanceSwitch()
      expect(drawn()).toBe(expected)
    }
    system.dispose()
  })

  it('forgets the layers its records held when given other texture layers (their numbers name other pictures)', () => {
    const { system } = hook()
    const memoryOf = () => (system as unknown as { layerMemory: unknown }).layerMemory
    const client = { frame() {}, beforeLeave() {}, afterEngage() {}, dispose() {} }
    const first = { ...noLayers }
    system.attachGlass(client, first)
    const memory = memoryOf()
    system.attachGlass(client, first)
    expect(memoryOf()).toBe(memory)
    system.attachGlass(client, { ...noLayers })
    expect(memoryOf()).not.toBe(memory)
    system.dispose()
  })
})

describe('pattern facades in the BVH (v36, SPEC v36 rule 9)', () => {
  type Built = { bvh: MeshBVH & { indirect: boolean; _roots: ArrayBuffer[] }; version: string }
  const built = (bvh: GIBVH, geometry: BufferGeometry) =>
    (bvh as unknown as { built: WeakMap<BufferGeometry, { indirect?: Built; grouped?: Built }> }).built.get(geometry)
  const several = () => Array.from({ length: 6 }, () => new MeshStandardMaterial())
  async function traced(meshes: Mesh[]) {
    for (const mesh of meshes) mesh.updateMatrixWorld()
    const bvh = new GIBVH(meshes, { attributes: { position: 'vec4f' } })
    bvh.allowed = new Set(meshes)
    expect(await bvh.refresh()).toBe(true)
    return bvh
  }
  const recordsOf = (bvh: GIBVH, object: Mesh) => bvh.getAllObjectInfo().filter((info) => info.object === object)
  /** the triangles of the packed index of one record, each as its sorted vertex ids, sorted */
  function packedTriangles(bvh: GIBVH, info: ReturnType<GIBVH['getAllObjectInfo']>[number]) {
    const geometry = (bvh as unknown as { kept: Record<string, { attribute: { array: Uint32Array } }> }).kept.geometry.attribute.array
    const triangles: string[] = []
    for (let t = 0; t < info.primitiveCount; t++) {
      const at = info.indexOffset + (info.primitiveOffset + t) * 3
      triangles.push([geometry[at], geometry[at + 1], geometry[at + 2]].sort((a, b) => a - b).join(','))
    }
    return triangles.sort()
  }
  function geometryTriangles(geometry: BufferGeometry) {
    const index = geometry.index!
    const triangles: string[] = []
    for (let i = 0; i < index.count; i += 3) triangles.push([index.getX(i), index.getX(i + 1), index.getX(i + 2)].sort((a, b) => a - b).join(','))
    return triangles.sort()
  }

  it('a mesh of one material is one object over its whole grouped geometry (one root); a mesh of several keeps one per group', async () => {
    const single = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial())
    const grouped = new Mesh(new BoxGeometry(1, 1, 1), several())
    grouped.position.x = 3
    const copies = new InstancedMesh(new BoxGeometry(0.2, 0.06, 0.1), new MeshStandardMaterial(), 50)
    for (let i = 0; i < 50; i++) copies.setMatrixAt(i, new Matrix4().makeTranslation(-3, i * 0.08, 0))
    const bvh = await traced([single, grouped, copies])
    const one = built(bvh, single.geometry)!
    expect(one.indirect?.bvh.indirect).toBe(true)
    expect(one.indirect?.bvh._roots).toHaveLength(1)
    expect(one.grouped).toBeUndefined()
    expect(built(bvh, grouped.geometry)!.grouped?.bvh._roots).toHaveLength(6)
    expect(built(bvh, grouped.geometry)!.indirect).toBeUndefined()
    expect(recordsOf(bvh, single).map((info) => [info.group, info.primitiveCount])).toEqual([[0, 12]])
    expect(recordsOf(bvh, grouped).map((info) => info.group).sort()).toEqual([0, 1, 2, 3, 4, 5])
    // One object per copy, not six: the TLAS of a facade of N copies has N primitives.
    expect(recordsOf(bvh, copies)).toHaveLength(50)
    expect(new Set(recordsOf(bvh, copies).map((info) => info.instanceId)).size).toBe(50)
    // The packed index of a one-root object is its whole geometry; the index itself is left as it was.
    expect(packedTriangles(bvh, recordsOf(bvh, single)[0])).toEqual(geometryTriangles(single.geometry))
    expect(Array.from(single.geometry.index!.array)).toEqual(Array.from(new BoxGeometry(1, 1, 1).index!.array))
    bvh.dispose()
  })

  it('keeps a BVH per geometry and build: a geometry shared by a mesh of one material and one of several is traced right by both', async () => {
    // Faces of many triangles, so that a one-root BVH left over a re-sorted index would show in its bounds.
    const shared = new BoxGeometry(1, 1, 1, 6, 6, 6)
    const single = new Mesh(shared, new MeshStandardMaterial())
    const bvh = await traced([single])
    const first = built(bvh, shared)!.indirect!
    expect(validateBounds(first.bvh)).toBe(true)
    // A mesh of several materials on the same geometry: its grouped build sorts the index, so the one-root BVH is built
    // again after it.
    const grouped = new Mesh(shared, several())
    grouped.position.x = 2
    grouped.updateMatrixWorld()
    bvh.objects = [single, grouped]
    bvh.allowed = new Set([single, grouped])
    expect(await bvh.refresh()).toBe(true)
    const both = built(bvh, shared)!
    expect(both.indirect).toBeDefined()
    expect(both.indirect).not.toBe(first)
    expect(both.indirect!.bvh._roots).toHaveLength(1)
    expect(both.grouped!.bvh._roots).toHaveLength(6)
    expect(validateBounds(both.indirect!.bvh)).toBe(true)
    expect(validateBounds(both.grouped!.bvh)).toBe(true)
    expect(recordsOf(bvh, single)).toHaveLength(1)
    expect(recordsOf(bvh, grouped)).toHaveLength(6)
    expect(packedTriangles(bvh, recordsOf(bvh, single)[0])).toEqual(geometryTriangles(shared))
    // Nothing changed: neither is built again.
    const kept = { ...both }
    expect(await bvh.refresh()).toBe(true)
    expect(built(bvh, shared)!.indirect).toBe(kept.indirect)
    expect(built(bvh, shared)!.grouped).toBe(kept.grouped)
    bvh.dispose()
  })

  type Inner = {
    checkScene(now: number): void
    refreshSurfaces(): void
    refreshGlass(): void
    rebuild(meshes: Mesh[], panes: Mesh[] | null, giSignature?: string): Promise<void>
    building: boolean
    fastRegion: Box3
    bvh: GIBVH | null
    surfaces: { array: Float32Array } | null
    clock: number
  }
  const inner = (system: DDGISystem) => system as unknown as Inner

  function facadeHouse() {
    const scene = new Scene()
    const root = new Group()
    scene.add(root)
    const wall = new Mesh(new BoxGeometry(4, 3, 0.2), new MeshStandardMaterial())
    wall.position.set(0, 1.5, 0)
    wall.castShadow = true
    const bricks = new InstancedMesh(new BoxGeometry(0.2, 0.06, 0.1), new MeshStandardMaterial(), 100)
    for (let i = 0; i < 100; i++) bricks.setMatrixAt(i, new Matrix4().makeTranslation((i % 10) * 0.25 - 1.2, 0.1 + Math.floor(i / 10) * 0.08, 0.2))
    bricks.castShadow = true
    root.add(wall, bricks)
    const system = new DDGISystem(stubRenderer() as never, scene, { content: () => root })
    let now = 0
    /** a scene check, then another once a settled edit would be rebuilt; resolves when the rebuild (if any) is done */
    const settle = async () => {
      inner(system).checkScene((now += 1000))
      inner(system).checkScene((now += 300))
      await vi.waitFor(() => expect(inner(system).building).toBe(false))
    }
    return { scene, wall, bricks, system, settle }
  }

  it("asks the plan which probes are in a room at each rebuild, of the probes it then has, and not for a repaint", async () => {
    const { wall, bricks, system, settle } = facadeHouse()
    const asked: string[] = []
    let word = 1
    system.setSources({
      content: () => bricks.parent,
      rooms: (layout, into) => {
        asked.push(layout.counts.join('x'))
        into.fill(word)
      },
    })
    const { rooms } = (system as unknown as { maps: { rooms: { array: Float32Array; version: number } } }).maps
    system.setEnabled(true)
    await settle()
    expect(asked).toEqual([system.hook().counts.join('x')])
    expect(rooms.array[0]).toBe(1)
    word = 0
    const { version } = rooms
    wall.position.x = 9
    wall.updateMatrixWorld()
    await settle()
    expect(asked).toEqual([asked[0], system.hook().counts.join('x')])
    expect(asked[1]).not.toBe(asked[0])
    expect(rooms.array[0]).toBe(0)
    expect(rooms.version).toBeGreaterThan(version)
    ;(wall.material as MeshStandardMaterial).color.set('#884422')
    await settle()
    expect(asked.length).toBe(2)
    system.dispose()
  })

  it("a same-count edit of the copies' matrices or colours is rebuilt, and resets the probes round where the copies are now", async () => {
    const { bricks, system, settle } = facadeHouse()
    system.setEnabled(true)
    await settle()
    expect(system.bvhBuilds).toBe(1)
    await settle()
    expect(system.bvhBuilds).toBe(1)
    // Past the first build's fast window (a reset inside an open one widens its region).
    inner(system).clock = 10
    bricks.setMatrixAt(7, new Matrix4().makeTranslation(30, 1, 0.2))
    bricks.instanceMatrix.needsUpdate = true
    await settle()
    expect(system.bvhBuilds).toBe(2)
    // The copy's new place is inside the reset: the instanced bounds were computed again.
    expect(inner(system).fastRegion.containsPoint(new Vector3(30, 1, 0.2))).toBe(true)
    inner(system).clock = 20
    bricks.setColorAt(3, new Color(0.4, 0.2, 0.1))
    await settle()
    expect(system.bvhBuilds).toBe(3)
    bricks.setColorAt(3, new Color(0.1, 0.2, 0.4))
    bricks.instanceColor!.needsUpdate = true
    await settle()
    expect(system.bvhBuilds).toBe(4)
    // The copy's colour is in its surface.
    const index = inner(system).bvh!.getAllObjectInfo().find((info) => info.object === bricks && info.instanceId === 3)!.objectIndex
    expect(inner(system).surfaces!.array[index * 4 + 2]).toBeCloseTo(0.4)
    system.dispose()
  })

  it('a scene check that finds nothing changed writes no surfaces or glass records; a repaint writes them once', async () => {
    const { scene, wall, system, settle } = facadeHouse()
    const pane = new Mesh(new BoxGeometry(0.8, 1, 0.01), glassMaterial(DEFAULT_GLASS))
    pane.position.set(0, 1, 0.5)
    pane.userData = unitUserData(onePaneUnit('p0', 0.01))
    scene.children[0].add(pane)
    system.setEnabled(true)
    system.setGlassWanted(true)
    await settle()
    expect(system.views()).not.toBeNull()
    const bvh = inner(system).bvh!
    const walk = vi.spyOn(bvh, 'getAllObjectInfo')
    const refreshes = system.hook().surfaceRefreshes
    for (let i = 0; i < 5; i++) {
      inner(system).refreshSurfaces()
      inner(system).refreshGlass()
    }
    expect(walk).not.toHaveBeenCalled()
    expect(system.hook().surfaceRefreshes).toBe(refreshes)
    ;(wall.material as MeshStandardMaterial).color.setRGB(0.25, 0.5, 1)
    inner(system).refreshSurfaces()
    inner(system).refreshGlass()
    expect(walk).toHaveBeenCalledTimes(2)
    expect(system.hook().surfaceRefreshes).toBe(refreshes + 2)
    const index = bvh.getAllObjectInfo().find((info) => info.object === wall)!.objectIndex
    expect([...inner(system).surfaces!.array.slice(index * 4, index * 4 + 3)]).toEqual([0.25, 0.5, 1])
    walk.mockClear()
    inner(system).refreshSurfaces()
    inner(system).refreshGlass()
    expect(walk).not.toHaveBeenCalled()
    system.dispose()
  })

  /** facadeHouse with a mesh far from the wall, for an edit whose changed region does not reach the wall */
  function farHouse() {
    const house = facadeHouse()
    const far = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial())
    far.position.set(0, 1, 30)
    far.castShadow = true
    house.scene.children[0].add(far)
    return { ...house, far }
  }
  const sameBricks = (bricks: InstancedMesh) => {
    const matrix = new Matrix4()
    for (let i = 0; i < bricks.count; i++) bricks.setMatrixAt(i, bricks.getMatrixAt(i, matrix))
    bricks.instanceMatrix.needsUpdate = true
  }

  it('the same matrices set again (the repeat copies and roof beams at every commit) are no rebuild; a copy really moved is', async () => {
    const { bricks, system, settle } = facadeHouse()
    system.setEnabled(true)
    await settle()
    for (let i = 0; i < 3; i++) {
      sameBricks(bricks)
      await settle()
    }
    expect(system.bvhBuilds).toBe(1)
    bricks.setMatrixAt(7, new Matrix4().makeTranslation(-1, 2, 0.2))
    bricks.instanceMatrix.needsUpdate = true
    await settle()
    expect(system.bvhBuilds).toBe(2)
    system.dispose()
  })

  it('a repaint in the same commit as copies set again in place resets the probes round the repainted wall', async () => {
    const { wall, bricks, system, settle } = farHouse()
    system.setEnabled(true)
    await settle()
    inner(system).clock = 10
    ;(wall.material as MeshStandardMaterial).color.setRGB(1, 0, 0)
    sameBricks(bricks)
    await settle()
    expect(system.bvhBuilds).toBe(1)
    const index = inner(system).bvh!.getAllObjectInfo().find((info) => info.object === wall)!.objectIndex
    expect(inner(system).surfaces!.array[index * 4]).toBeCloseTo(1)
    expect(inner(system).fastRegion.containsPoint(new Vector3(0, 1.5, 0))).toBe(true)
    system.dispose()
  })

  it('a repaint in the same commit as a rebuild elsewhere resets the probes round both', async () => {
    const { wall, far, system, settle } = farHouse()
    system.setEnabled(true)
    await settle()
    inner(system).clock = 10
    ;(wall.material as MeshStandardMaterial).color.setRGB(1, 0, 0)
    // A quarter turn of a cube: rebuilt, and the house's bounds (so the probes' layout) stay as they were.
    far.rotation.y = Math.PI / 2
    await settle()
    expect(system.bvhBuilds).toBe(2)
    const { fastRegion } = inner(system)
    expect(fastRegion.containsBox(new Box3(new Vector3(-1e8, -1e8, -1e8), new Vector3(1e8, 1e8, 1e8)))).toBe(false)
    expect(fastRegion.containsPoint(new Vector3(0, 1, 30))).toBe(true)
    expect(fastRegion.containsPoint(new Vector3(0, 1.5, 0))).toBe(true)
    const index = inner(system).bvh!.getAllObjectInfo().find((info) => info.object === wall)!.objectIndex
    expect(inner(system).surfaces!.array[index * 4]).toBeCloseTo(1)
    // Written with the rebuild: the next check finds nothing to write.
    const refreshes = system.hook().surfaceRefreshes
    await settle()
    expect(system.hook().surfaceRefreshes).toBe(refreshes)
    system.dispose()
  })

  it("a pane's material edited in place (its colour, opacity or roughness) writes the glass records again", async () => {
    const { scene, system, settle } = facadeHouse()
    const material = glassMaterial(DEFAULT_GLASS)
    const pane = new Mesh(new BoxGeometry(0.8, 1, 0.01), material)
    pane.position.set(0, 1, 0.5)
    pane.userData = unitUserData(onePaneUnit('p0', 0.01))
    scene.children[0].add(pane)
    const { roughness } = material
    try {
      system.setEnabled(true)
      system.setGlassWanted(true)
      await settle()
      const paneRecord = () => {
        const { records } = (system as unknown as { liveGlass: { records: Float32Array } }).liveGlass
        return records.subarray(system.views()!.paneBase.value * VEC4, system.views()!.paneBase.value * VEC4 + PANE_WORDS)
      }
      expect(paneRecord()[PANE.roughness]).toBeCloseTo(roughness)
      const refreshes = system.hook().surfaceRefreshes
      inner(system).refreshGlass()
      expect(system.hook().surfaceRefreshes).toBe(refreshes)
      material.roughness = roughness + 0.25
      inner(system).refreshGlass()
      expect(system.hook().surfaceRefreshes).toBe(refreshes + 1)
      expect(paneRecord()[PANE.roughness]).toBeCloseTo(roughness + 0.25)
    } finally {
      material.roughness = roughness
      system.dispose()
    }
  })
})

describe('the compile-ahead copy keys as its material once marked (glass lens review, 2026-12-17)', () => {
  // three's own key for a material, as a WebGPU draw takes it (RenderObject.getMaterialCacheKey).
  const keyOf = (material: object): number =>
    RenderObject.prototype.getMaterialCacheKey.call({
      object: {},
      material,
      renderer: { backend: { isWebGPUBackend: true } },
      scene: {},
      _nodes: { getCustomProgramCacheKey: (m: { customProgramCacheKey: () => string }) => m.customProgramCacheKey() },
      clippingContextCacheKey: '',
      context: { stateKey: '' },
    })

  it('for lens glass of each pattern, frosted glass and a plain lit material', () => {
    const materials = [
      ...(['ribs', 'blocks', 'hammered'] as const).map((pattern) => glassMaterial({ ...DEFAULT_GLASS, pattern, roughness: 0.05 })),
      glassMaterial({ ...DEFAULT_GLASS, roughness: 0.6 }),
      new MeshStandardMaterial(),
    ]
    for (const material of materials) {
      const copy = probeMarkedCopy(material, 'volume')
      const marked = material as unknown as Record<string, unknown>
      marked[PROBE_MARK] = 'volume' // as the switch marks the material in place
      try {
        expect(keyOf(copy)).toBe(keyOf(material))
      } finally {
        delete marked[PROBE_MARK] // the glass is the shared cached one
      }
    }
  })
})
