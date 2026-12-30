// v35 traced glass (design E): the lamp maths is shared with the traced glass (lampLightFn); the probes' trace kernel
// must be the very shader it was before, so its generated WGSL is compared with the text it had before the split
// (v51: and with the rays' new order, ddgi_raySlot; v54: and with a room's sky, ddgi_skyFor).
import { CubeTexture, Mesh, BoxGeometry, MeshStandardMaterial } from 'three'
import { float, Fn, vec3, vec4 } from 'three/tsl'
import { MeshBasicNodeMaterial, StorageBufferAttribute, StorageTexture } from 'three/webgpu'
import { describe, expect, it } from 'vitest'
import { GIBVH } from './ddgiSystem'
import { volumeIrradiance, type DDGIVolume } from './DDGIVolume'
import { blendKernel, copyKernel, lampBuffer, ProbeMaps, traceKernel, volumeUniforms } from './ddgiKernels'
import { computeWgsl, fragmentWgsl } from './glass/shaderTestKit'
import { runWgsl, type Given, type Value } from './glass/wgslRunner'

const small = () => new StorageBufferAttribute(new Float32Array(16), 4)

async function traceWgsl() {
  const boxes = [0, 1].map((i) => {
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial())
    mesh.position.set(i * 2, 0, 0)
    mesh.updateMatrixWorld()
    return mesh
  })
  const bvh = new GIBVH(boxes, { attributes: { position: 'vec4f' } })
  bvh.allowed = new Set(boxes)
  expect(await bvh.refresh()).toBe(true)
  const maps = { irradiance: small(), distance: small(), irradianceTexture: new StorageTexture(4, 4), distanceTexture: new StorageTexture(4, 4) } as unknown as ProbeMaps
  const { node } = traceKernel({ bvh, surfaces: small(), maps, environment: new CubeTexture(), uniforms: volumeUniforms(), rays: small(), lamps: lampBuffer() })
  return computeWgsl(node)
}

describe("the probes' trace kernel", () => {
  it('generates the WGSL on record', async () => {
    await expect(await traceWgsl()).toMatchFileSnapshot('./__snapshots__/traceKernel.wgsl')
  })

  it("gives every ray one thread, the probes' own rays first and the extra ones after them", async () => {
    const run = runWgsl(await traceWgsl())
    const raySlot = (...of: number[]) => run<bigint[]>('ddgi_raySlot', ...of.map(BigInt)).map(Number)
    for (const [probes, rayCount, baseRays] of [[6, 8, 8], [6, 16, 8], [6, 32, 8], [5, 7, 3]]) {
      const slots = Array.from({ length: probes * rayCount }, (_, i) => raySlot(i, probes, rayCount, baseRays))
      expect(new Set(slots.map(([probe, slot]) => probe * rayCount + slot)).size).toBe(probes * rayCount)
      expect(slots.every(([probe, slot]) => probe < probes && slot < rayCount)).toBe(true)
      expect(slots.every(([, slot], i) => slot < baseRays === i < probes * baseRays)).toBe(true)
    }
  })
})

const ROOM_SKY = [3, 2, 0.7]
/** a light of this strength in each channel, and how bright the sky's part of it is */
const grey = (light: number, sky: number) => [light, light, light, sky]
const bright = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b
const close = (got: number[], wanted: number[], within = 1e-5) => got.forEach((x, i) => expect(Math.abs(x - wanted[i]), `${got} for ${wanted}`).toBeLessThan(within))

describe("the blend of a probe's rays (v54)", () => {
  const maps = { irradiance: small(), distance: small(), rooms: new StorageBufferAttribute(new Float32Array(4), 1) } as unknown as ProbeMaps
  const wgsl = computeWgsl(blendKernel(maps, small(), volumeUniforms()))
  const named = (words: RegExp) => words.exec(wgsl)![1]
  /** a ray as the trace leaves it: its light and its fourth number, and how far up it goes */
  interface Ray {
    light: number[]
    packed: number
    up?: number
  }
  /** the fourth number of a hit 2 m away */
  const hitOf = (fromSky: number) => 2 * 256 + 0.99 * fromSky
  const MISS = 1e27

  /** the light the first probe keeps from these rays, all as good as straight ahead, when it had `before`, of which it keeps `h` */
  function kept(rays: Ray[], sky = [1, 1, 1], before = [0, 0, 0, 0], h = 0) {
    const given: Given = Object.fromEntries([...wgsl.matchAll(/var<workgroup> (\w+)/g)].map((of) => [of[1], Array<number>(256).fill(0)]))
    given[named(/let ray = (\w+)\.value\[ probe/)] = { value: rays.map((ray) => [...ray.light, ray.packed]) }
    given.ddgi_rayDirection = (ray: bigint) => [0, rays[Number(ray)].up ?? 0, 1]
    given.ddgi_octDecode = () => [0, 0, 1]
    given.ddgi_finite4 = () => true
    given[named(/let previous = (\w+)\.value\[ ddgi_slotIrradiance/)] = { value: [before] }
    given.ddgi_slotIrradiance = () => 0n
    const [run, count] = [runWgsl(wgsl, given), BigInt(rays.length)]
    for (let local = 0n; local < 256n; local++) run('ddgi_loadRays', local, count, count, 0)
    for (let local = 0n; local < 256n; local++) run('ddgi_quarterIrradiance', local, count, sky)
    return run<number[]>('ddgi_blendIrradiance', 0n, h)
  }

  it("keeps the rays' mean light, and beside it how bright the part is that began as the sky's, over all its rays", () => {
    // Four rays, one for each quarter of the workgroup's threads: each must count once.
    const rays = [0.1, 0.5, 0.9, 0.3].map((fromSky, i) => ({ light: [i + 1, i + 1, i + 1], packed: hitOf(fromSky) }))
    close(kept(rays), grey((1 + 2 + 3 + 4) / 4, (0.1 * 1 + 0.5 * 2 + 0.9 * 3 + 0.3 * 4) / 4))
  })

  it("gives a room's sky to the rays that met nothing but the sky: not to a hit, nor under the horizon, where the map has its lawn", () => {
    const light = [1, 1, 1]
    close(kept([{ light, packed: MISS, up: 0.5 }], ROOM_SKY), [...ROOM_SKY, bright(ROOM_SKY)])
    close(kept([{ light, packed: MISS, up: -0.5 }], ROOM_SKY), grey(1, 0))
    for (const up of [0.5, -0.5]) close(kept([{ light, packed: hitOf(1), up }], ROOM_SKY), grey(1, 1))
  })

  it("lets the sky's part settle over the frames as the light itself does", () => {
    close(kept([{ light: [1, 1, 1], packed: hitOf(1) }], [1, 1, 1], [3, 5, 7, 2], 0.75), [2.5, 4, 5.5, 1.75])
  })

  /** the 256 directions of a distance map, thread by thread */
  const TEXELS = Array.from({ length: 256 }, (_, i) => runWgsl(wgsl)<number[]>('ddgi_octDecode', [((i % 16) + 0.5) / 8 - 1, (Math.floor(i / 16) + 0.5) / 8 - 1]))
  const dot3 = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const [passed, distances] = [named(/atomicStore\( &(\w+)\[/), named(/let before = (\w+)\.value\[ ddgi_slotDistance/)]
  /** the probe's thread asks, after the last picture's map (`before`, thread by thread): the mark all of them then have */
  function markOf(before: number[][], { probe = 0n, counts = [2, 3, 2], first = [0, 0, 0], last = [0, 0, 0], now = 1, keep = 0, inRoom = 0 }) {
    // Whatever the other probes' maps hold, all marked and right at a surface or none of it, is nothing to this one.
    const [mark, same] = [[0, 0, 0, 2], [4, 16, 0, 1]].map((other) => {
      const given: Given = { [passed]: [0], [distances]: { value: before }, ddgi_slotDistance: (of: bigint, local: bigint) => (of === probe ? local : 256n) }
      ;(given[distances] as { value: number[][] }).value = [...before, other]
      const run = runWgsl(wgsl, given)
      for (let local = 0n; local < 256n; local++) run('ddgi_passedBy', probe * 256n + local, counts, first, last, now, inRoom)
      return run<number>('ddgi_mark', probe * 256n + 9n, keep)
    })
    expect(same).toBe(mark)
    return mark
  }

  it('a probe that kept its light over a move is marked where a surface lies within its own way, whatever the slope, and only there', () => {
    /** in this cell of a 2 x 3 x 2 grid, a flat surface so far off along its normal */
    const marked = (cell: number[], normal: number[], distance: number, first: number[], last: number[], more = {}) =>
      markOf(
        TEXELS.map((to) => [Math.min(4, distance / Math.max(dot3(to, normal), 1e-9)), 0, 0, 1]),
        { probe: BigInt(cell[0] + 2 * (cell[1] + 3 * cell[2])), first, last, ...more },
      ) === 2
    const [up, down, still, by] = [[0, 1, 0], [0, -1, 0], [0, 0, 0], [0, 0.02, 0]]
    // The top layer moved 2 cm, the one under it 1 cm, the lowest not at all.
    for (const way of [up, down]) expect([0.02, 0.06].map((at) => marked([1, 2, 1], way, at, still, by))).toEqual([true, false])
    expect([0.01, 0.03].map((at) => marked([1, 1, 1], up, at, still, by))).toEqual([true, false])
    expect(marked([1, 0, 1], down, 0, still, by)).toBe(false)
    expect(marked([1, 2, 1], [1, 0, 0], 0.04, still, by)).toBe(false)
    // A roof: the probe passes it once its way up, along the roof's normal, is as long as the roof is far.
    for (const slope of [35, 45, 60, 70, 80, 85]) {
      const [sin, cos] = [Math.sin((slope * Math.PI) / 180), Math.cos((slope * Math.PI) / 180)]
      expect(marked([1, 2, 1], [sin, cos, 0], 0.02 * cos, still, by), `${slope} degrees`).toBe(true)
    }
    // The near end of the grid moved sideways, the far end not.
    expect([[0, 1, 0], [1, 1, 0]].map((cell) => marked(cell, [-1, 0, 0], 0.01, [0.01, 0, 0], still))).toEqual([true, false])
    // A probe that is in a room now and was not.
    expect([0, 1].map((inRoom) => marked([1, 2, 1], up, 3, still, by, { inRoom }))).toEqual([false, true])
    // Asked in one frame; after it, and only while the move's window is open, the mark stays.
    const close = TEXELS.map(() => [0.001, 0, 0, 1])
    expect(markOf(close, { probe: 11n, last: by, now: 0, keep: 1 })).toBe(1)
    const far = TEXELS.map(() => [3, 9, 0, 2])
    expect([markOf(far, { now: 0, keep: 1 }), markOf(far, { now: 1, keep: 1 }), markOf(far, { now: 0 }), markOf(far, { now: 1 })]).toEqual([2, 2, 1, 1])
  })

  it('what a probe that came out of a slab held is gone in 0.23 s, at 5 and at 17 ms a frame, after 4 mm and under a steep roof', () => {
    const sphere = Array.from({ length: 1500 }, (_, i) => runWgsl(wgsl)<number[]>('ddgi_fibonacci', BigInt(i), 1500n))
    /** the mean distance each texel's cone of rays meets, from a point so far over the upper face of a slab 0.2 m thick (under it: inside) */
    const seen = (normal: number[], over: number) => {
      const rays = sphere.map((to) => {
        const rise = dot3(to, normal)
        const back = 0.2 * (rise > 0 ? -over / rise : (0.2 + over) / -rise)
        const hit = rise < 0 ? Math.floor((over / -rise) * 256 + 0.5) / 256 : 4
        return Math.min(4, over < 0 ? back : hit)
      })
      return TEXELS.map((texel) => {
        let [sum, total] = [0, 0]
        for (let r = 0; r < rays.length; r++) {
          const c = dot3(texel, sphere[r])
          if (c > 0.8) [sum, total] = [sum + c ** 50 * rays[r], total + c ** 50]
        }
        return sum / total
      })
    }
    /** the share of its old light a probe still holds 0.23 s after it moved up through the slab's upper face, by the shader's own blend */
    const left = (move: number, dt: number, slope: number, start = -move / 2) => {
      const normal = [Math.sin((slope * Math.PI) / 180), Math.cos((slope * Math.PI) / 180), 0]
      const [before, after] = [seen(normal, start * normal[1]), seen(normal, (start + move) * normal[1])]
      const map = before.map((x) => [x, x * x, 0, 1])
      const [light, directions] = ['light', 'directions'].map((_, i) => named(i ? /(\w+)\[ local \] = vec4f\( direction,/ : /(\w+)\[ local \] = vec4f\( ray\.xyz/))
      const given: Given = { [passed]: [0], [light]: [[0, 0, 0, 0]], [directions]: [[0, 0, 0, 0]], [distances]: { value: map }, ddgi_slotDistance: (_probe: bigint, local: bigint) => local, ddgi_finite4: () => true }
      const run = runWgsl(wgsl, given)
      const probe = 4n
      // The threads that look at the slab: the others' texels only carry the mark on.
      const near = TEXELS.map((to, i) => [Math.abs(dot3(to, normal)), i]).filter(([c]) => c > 0.93).map(([, i]) => i)
      let held = 1
      for (let t = 0, frame = 0; t < 0.23; t += dt, frame++) {
        ;(given[passed] as number[])[0] = 0
        // As the system says it (ddgiSystem.test.ts): asked in the first frame, kept from the second on.
        for (let local = 0n; local < 256n; local++) run('ddgi_passedBy', probe * 256n + local, [2, 6, 2], [0, 0, 0], [0, move * 2.5, 0], frame ? 0 : 1, 0)
        const mark = run<number>('ddgi_mark', probe * 256n + BigInt(near[0]), frame ? 1 : 0)
        const h = run<number>('ddgi_probeHysteresis', probe, [0, 0, 0], [1, 1, 1], [2, 6, 2], Math.exp(-dt), Math.exp(-dt / 0.045), 0.1, [1, 1, 1], [-1, -1, -1], mark)
        for (const i of near) {
          ;(given[light] as number[][])[0] = [0, 0, 0, after[i]]
          ;(given[directions] as number[][])[0] = [...TEXELS[i], 0]
          map[i] = run<number[]>('ddgi_blendDistance', probe * 256n + BigInt(i), 1n, h, 4, 0, mark)
        }
        held *= h
      }
      return held
    }
    for (const [move, dt, slope] of [[0.004, 0.005, 0], [0.004, 0.017, 0], [0.01, 0.005, 0], [0.01, 0.017, 35], [0.01, 0.017, 60], [0.01, 0.005, 60], [0.01, 0.017, 80]])
      expect(left(move, dt, slope), `${move * 1000} mm, ${dt * 1000} ms, ${slope} degrees`).toBeLessThan(0.01)
    // One that stood 10 cm over it all along keeps its light.
    expect(left(0.01, 0.017, 0, 0.1)).toBeGreaterThan(0.75)
  })

  it("an edit's own region blends at the edit's pace, whether a surface passed the probe or not", () => {
    const pace = (inside: boolean, mark: number) => runWgsl(wgsl)<number>('ddgi_probeHysteresis', 0n, [0, 0, 0], [1, 1, 1], [2, 6, 2], 0.9, 0.5, 0.1, inside ? [-1, -1, -1] : [1, 1, 1], inside ? [1, 1, 1] : [-1, -1, -1], mark)
    expect([pace(true, 1), pace(true, 2), pace(false, 2), pace(false, 1)]).toEqual([0.1, 0.1, 0.5, 0.9])
  })

  it('asks before any thread writes, of the move the system gives, and hands the answer to the blend and on to the next frame', () => {
    const set = { ...volumeUniforms(), moved: vec3(1, 2, 3), movedLast: vec3(4, 5, 6), movedNow: float(7), movedKeep: float(8), hysteresis: float(9), movedHysteresis: float(10), fastHysteresis: float(11) } as unknown as Parameters<typeof blendKernel>[2]
    const text = computeWgsl(blendKernel(maps, small(), set))
    const calls: [string, unknown[]][] = []
    const note = (name: string, answer: Value = 0) => [name, (...of: Value[]) => (calls.push([name, of]), answer)]
    const given = {
      ...Object.fromEntries([...text.matchAll(/var<storage, \w+> (\w+) :/g)].map((of) => [of[1], { value: [1] }])),
      object: Object.fromEntries([...text.matchAll(/\t(nodeUniform\d+) : (vec3<f32>)?/g)].map((of) => [of[1], of[2] ? [0, 0, 0] : 0])),
      ...Object.fromEntries(['ddgi_probeRays', 'ddgi_loadRays', 'ddgi_slotDistance', 'ddgi_slotIrradiance', 'ddgi_blendIrradiance', 'ddgi_quarterIrradiance', 'ddgi_passedBy', 'workgroupBarrier', 'ddgi_blendDistance'].map((name) => note(name))),
      ...Object.fromEntries([note('ddgi_mark', 2), note('ddgi_probeHysteresis', 0.5)]),
    } as Given
    runWgsl(text, given)('main', [37n, 0n, 0n], [0n, 0n, 0n], [0n, 0n, 0n], [1n, 1n, 1n])
    const order = calls.map(([name]) => name)
    expect(order.indexOf('ddgi_passedBy')).toBeGreaterThan(-1)
    expect(order.indexOf('ddgi_passedBy')).toBeLessThan(order.indexOf('workgroupBarrier'))
    expect(order.indexOf('ddgi_mark')).toBeGreaterThan(order.indexOf('workgroupBarrier'))
    const args = (name: string) => calls.find(([of]) => of === name)![1]
    expect(args('ddgi_passedBy').slice(2)).toEqual([[1, 2, 3], [4, 5, 6], 7, 1])
    expect(args('ddgi_mark')[1]).toBe(8)
    expect(args('ddgi_probeHysteresis').slice(4, 7)).toEqual([9, 10, 11])
    expect(args('ddgi_probeHysteresis').at(-1)).toBe(2)
    // The light goes at the pace of its probe, as the distances do.
    expect(args('ddgi_blendDistance')[2]).toBe(0.5)
    expect(args('ddgi_blendIrradiance')).toEqual([37n, 0.5])
    expect(args('ddgi_blendDistance').at(-1)).toBe(2)
    expect(runWgsl(text, { ddgi_finite4: () => true })('ddgi_settle', [1, 1, 0, 1], [3, 3, 0, 1], true, 0.5)).toEqual([2, 2, 0, 1])
  })

  it('hands all four numbers of both maps on to the textures the surfaces read', () => {
    for (const [which, name] of [['irradiance', 'Irradiance'], ['distance', 'Distance']] as const) {
      const text = computeWgsl(copyKernel(which, { ...maps, irradianceTexture: new StorageTexture(4, 4), distanceTexture: new StorageTexture(4, 4) } as ProbeMaps, volumeUniforms()))
      const [, buffer, width] = /return (\w+)\.value\[ source\.y \* (\d+)u/.exec(text)!
      const run = runWgsl(text, { [buffer]: { value: Array(2 * Number(width)).fill([1, 2, 3, 4]) } })
      expect(run(`ddgi_copy${name}`, BigInt(width) + 1n, 1n)).toEqual([1, 2, 3, 4])
    }
  })

  it('asks for the room of the probe itself, and passes it on as the plan has it, not blended: a roof laid counts at once', () => {
    const asked: number[][] = []
    const rooms = named(/ddgi_blendDistance\([^;]* (\w+)\.value\[/)
    const given: Given = {
      ...Object.fromEntries([...wgsl.matchAll(/var<storage, \w+> (\w+) :/g)].map((of) => [of[1], { value: of[1] === rooms ? [0, 0, 1, 0] : [] }])),
      object: Object.fromEntries([...wgsl.matchAll(/\t(nodeUniform\d+) : vec3<f32>/g)].map((of) => [of[1], ROOM_SKY])),
      ...Object.fromEntries(['ddgi_probeRays', 'ddgi_loadRays', 'ddgi_passedBy', 'ddgi_mark', 'ddgi_probeHysteresis', 'ddgi_slotDistance', 'ddgi_slotIrradiance', 'ddgi_blendIrradiance', 'workgroupBarrier'].map((name) => [name, () => 0])),
      ddgi_blendDistance: (...of: number[]) => (asked.push([of.at(-2)!]), 0),
      ddgi_quarterIrradiance: (_index: bigint, _count: bigint, sky: number[]) => (asked.push(sky), 0),
    }
    for (const name of wgsl.matchAll(/\t(nodeUniform\d+) : (?:f32|u32|mat3x3<f32>)/g)) (given.object as Record<string, number>)[name[1]] = 0
    for (const probe of [1n, 2n]) runWgsl(wgsl, given)('main', [probe * 256n + 37n, 0n, 0n], [0n, 0n, 0n], [0n, 0n, 0n], [4n, 1n, 1n])
    expect(asked).toEqual([[0], [1, 1, 1], [1], ROOM_SKY])
    expect(wgsl).toMatch(/return vec4f\( next\.xy, inRoom, mark \);/)
  })

  it("holds a hit's distance and the sky's part of its light in one number, and leaves a miss and a back face as they are", async () => {
    const pack = runWgsl(await traceWgsl())
    const unpack = runWgsl(wgsl)
    for (const distance of [0, 0.001, 0.3, 4.0019, 27.5, 120])
      for (const fromSky of [0, 0.4, 1]) {
        // as the card keeps it, in 32 bits
        const [d, s] = unpack<number[]>('ddgi_unpackHit', Math.fround(pack<number>('ddgi_packHit', distance, fromSky)))
        expect(Math.abs(d - distance)).toBeLessThan(0.0021)
        expect(Math.abs(s - fromSky)).toBeLessThan(0.005)
      }
    expect(unpack('ddgi_unpackHit', 1e27)).toEqual([1e27, 1])
    expect(unpack('ddgi_unpackHit', -0.8)).toEqual([-0.8, 0])
  })

  it("keeps beside a ray's hit how much of what leaves it began as the sky's: all, none, or half where the sun gives as much", async () => {
    const trace = (await traceWgsl()).replace(/bvh_RaycastFirstHit\([^&]*&hit \);/, 'hit = found;')
    const surfaces = trace.match(/let surface = (\w+)\.value/)![1]
    const unpack = runWgsl(wgsl)
    /** a grey floor 4 m under an outdoor probe, in this light and this much sun: how much leaves it, and the sky's part */
    const leaves = (light: number[], sun: number) => {
      const run = runWgsl(trace, {
        found: { didHit: true, objectIndex: 0n, side: 1, dist: 4, normal: [0, 1, 0] },
        [surfaces]: { value: [[0.5, 0.5, 0.5, 0]] },
        Ray: () => 0,
        bvh_RaycastAnyHit: () => false,
        ddgi_lampLight: () => [0, 0, 0],
        ddgi_sampleIrradiance: () => light,
        ddgi_sampleDistance: () => [100, 1e4, 0, 1],
        ddgi_fetchDistance: () => [100, 1e4, 0, 1],
      })
      const [red, , , packed] = run<number[]>('ddgi_trace', 0n, [0, -1, 0], [0, 4, 0], [1, 1, 1], [2, 2, 2], [0, 1, 0], [sun, sun, sun], 0n, ROOM_SKY)
      return [red, ...unpack<number[]>('ddgi_unpackHit', packed)]
    }
    close(leaves(grey(1, 1), 0), [0.5, 4, 1])
    close(leaves(grey(1, 0), 0), [0.5, 4, 0])
    close(leaves(grey(1, 1), Math.PI), [1, 4, 0.5])
  })
})

it('v57: the maps have no smaller sizes of themselves, and what reads them reads the full one', () => {
  const maps = new ProbeMaps()
  expect([maps.irradianceTexture, maps.distanceTexture].map(({ generateMipmaps, mipmaps }) => [generateMipmaps, mipmaps?.length ?? 0])).toEqual([[false, 0], [false, 0]])
  const material = new MeshBasicNodeMaterial()
  material.colorNode = Fn(() => vec4(volumeIrradiance({ volume: volumeUniforms(), maps } as DDGIVolume, vec3(0.5), vec3(0, 1, 0), vec3(0, 1, 0)), 1))()
  const read = fragmentWgsl(new Mesh(new BoxGeometry(), material)).split('\n').filter((line) => /textureSample|textureLoad/.test(line))
  // Eight probes, two maps.
  expect(read).toHaveLength(16)
  for (const line of read) expect(line).toMatch(/textureSampleLevel\(.*, 0\.0 \)/)
  maps.dispose()
})

/** eight probes round a point, each with its light and whether it is in a room */
interface Round {
  light: number[][]
  rooms: number[]
}

/** the light a lit surface takes of them: the material's own shader, run over textures that hold them */
function onSurface({ light, rooms }: Round, roomSky = ROOM_SKY): number[] {
  // The volume's values as constants, so that the shader's text has them. A new text for every sky: three keeps none.
  const values = { origin: vec3(0), spacing: vec3(1), counts: vec3(2), roomSky: vec3(...(roomSky as [number, number, number])) }
  const volume = { volume: values, maps: { irradianceTexture: new StorageTexture(4, 4), distanceTexture: new StorageTexture(4, 4) } } as unknown as DDGIVolume
  const material = new MeshBasicNodeMaterial()
  material.colorNode = Fn(() => vec4(volumeIrradiance(volume, vec3(0.5), vec3(0, 1, 0), vec3(0, 1, 0)), 1))()
  const wgsl = fragmentWgsl(new Mesh(new BoxGeometry(), material))
  // Both maps are 64 probes wide, whatever a probe's own size there. The distances are the ones read by their .y.
  const distances = [...wgsl.matchAll(/(nodeVar\d+) = textureSampleLevel\( (\w+)/g)].find((of) => wgsl.includes(`${of[1]}.y`))![2]
  const names = [...new Set([...wgsl.matchAll(/textureSampleLevel\( (\w+), (\w+)/g)].flatMap((of) => [of[1], of[2]]))]
  const given: Given = {
    ...Object.fromEntries(names.map((name) => [name, { name }])),
    output: {},
    object: Object.fromEntries([...wgsl.matchAll(/object\.(\w+)/g)].map((of) => [of[1], 1])),
    textureSampleLevel: (map: { name: string }, _sampler: unknown, [u]: number[]) => (map.name === distances ? [100, 1e4, rooms[Math.floor(u * 64)], 1] : light[Math.floor(u * 64)]),
  }
  return (runWgsl(wgsl, given)('main') as { color: number[] }).color.slice(0, 3).map((x) => x / Math.PI)
}

describe('the sky a point takes (v54)', () => {
  const ALL = Array.from({ length: 8 }, (_, i) => i)
  const light = ALL.map((i) => [0.2 + i * 0.1, 0.9 - i * 0.07, 0.3 + (i % 3) * 0.2, 0.1 + i * 0.03])
  /** how much of the point's light each probe gives */
  const weights = ALL.map((probe) => onSurface({ light: ALL.map((i) => grey(i === probe ? 1 : 0, 0)), rooms: ALL.map(() => 0) })[0])
  const mean = (of: number[][]) => [0, 1, 2].map((c) => of.reduce((sum, x, i) => sum + weights[i] * x[c], 0))
  /** only the first probe, one of the four behind the surface, which count for little */
  const first = (of: number[]) => ALL.map((i) => (i === 0 ? of : grey(0, 0)))
  const but = (first: number) => ALL.map((i) => (i === 0 ? first : 1 - first))

  it('changes nothing in every view but Walk, where a room has the map\'s own sky', () => {
    expect(weights.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6)
    for (const rooms of [ALL.map(() => 0), ALL.map((i) => i % 2), ALL.map(() => 1)]) close(onSurface({ light, rooms }, [1, 1, 1]), mean(light))
  })

  it("leaves a probe's light as it keeps it, on both sides: out of doors under the map's sky, in a room under the room's", () => {
    for (const side of [0, 1]) close(onSurface({ light, rooms: ALL.map(() => side) }), mean(light))
  })

  it("takes what comes in from an outdoor probe under the room's sky, as far as it began as the sky's", () => {
    const inside = (of: number[]) => onSurface({ light: first(of), rooms: but(0) }).map((x) => x / weights[0])
    close(inside(grey(1, 1)), ROOM_SKY)
    close(inside(grey(1, 0)), [1, 1, 1])
    // Half of its brightness: little of the red, most of the blue, as the sky is bluer than what the sun lights.
    close(inside(grey(1, 0.5)), [1 + 2 / 3, 1 + 0.6 / 1.1, 1 - 0.3 * (2.5 / 3)])
  })

  it("takes what comes out from a room's probe under the map's sky", () => {
    close(onSurface({ light: first(grey(1, 1)), rooms: but(1) }).map((x) => x / weights[0]), ROOM_SKY.map((of) => 1 / of))
  })

  it('turns from one to the other where a point has as much from both sides', () => {
    // The probes on one side of it: half of the weight, so half of the way.
    const [r] = onSurface({ light: ALL.map((i) => grey(i % 2 ? 0 : 1, i % 2 ? 0 : 1)), rooms: ALL.map((i) => i % 2) })
    expect(r).toBeCloseTo(0.5 * (1 + (ROOM_SKY[0] - 1) / 2), 5)
  })

  it('is wholly the one or the other unless a quarter to three quarters of its light comes from rooms', async () => {
    const run = runWgsl(await traceWgsl())
    const red = [0, 0.25, 0.4, 0.75, 1].map((inRoom) => run<number[]>('ddgi_skyFor', inRoom, ROOM_SKY)[0])
    close(red, [1, 1, 1 + 0.216 * 2, 3, 3])
  })

  it("is the same to a ray's hit as to a surface there", async () => {
    const wgsl = await traceWgsl()
    for (const rooms of [ALL.map(() => 0), ALL.map(() => 1), but(0), but(1), ALL.map((i) => i % 2)]) {
      const run = runWgsl(wgsl, { ddgi_sampleIrradiance: (probe: bigint) => light[Number(probe)], ddgi_sampleDistance: (probe: bigint) => [100, 1e4, rooms[Number(probe)], 1] })
      const inRoom = rooms.reduce((sum, of, i) => sum + of * weights[i], 0)
      const sky = run('ddgi_skyFor', inRoom, ROOM_SKY)
      const at = [[0.5, 0.5, 0.5], [0, 1, 0], [0, 1, 0], [0, 0, 0], [1, 1, 1], [2, 2, 2]]
      close(run<number[]>('ddgi_volumeIrradiance', ...at, ROOM_SKY, sky).slice(0, 3), onSurface({ light, rooms }))
    }
  })

  it("keeps the sky's part of a light through a bounce: all of it, none of it, and as bright as it was under another sky", async () => {
    const run = runWgsl(await traceWgsl())
    const withSky = (of: number[], times: number[]) => run<number[]>('ddgi_withSky', of, times)
    close(withSky([0.4, 0.5, 0.2, 0.1], [1, 1, 1]), [0.4, 0.5, 0.2, 0.1])
    close(withSky(grey(1, 1), ROOM_SKY), [...ROOM_SKY, bright(ROOM_SKY)])
    close(withSky(grey(1, 0), ROOM_SKY), grey(1, 0))
    // A blue light, and one said to have more of the sky than it is bright: both are all sky.
    const blue = [0.1, 0.2, 0.9]
    const under = blue.map((x, i) => x * ROOM_SKY[i])
    close(withSky([...blue, bright(blue)], ROOM_SKY), [...under, bright(under)])
    close(withSky([...blue, 1.5 * bright(blue)], ROOM_SKY).slice(0, 3), under)
    expect(withSky([0, 0, 0, 0], ROOM_SKY).every(Number.isFinite)).toBe(true)
  })
})
