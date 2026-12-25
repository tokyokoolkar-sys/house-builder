// v35 traced glass (design E): the lamp maths is shared with the traced glass (lampLightFn); the probes' trace kernel
// must be the very shader it was before, so its generated WGSL is compared with the text it had before the split
// (v51: and with the rays' new order, ddgi_raySlot; v54: and with a room's sky, ddgi_skyFor).
import { CubeTexture, Mesh, BoxGeometry, MeshStandardMaterial } from 'three'
import { Fn, vec3, vec4 } from 'three/tsl'
import { MeshBasicNodeMaterial, StorageBufferAttribute, StorageTexture } from 'three/webgpu'
import { describe, expect, it } from 'vitest'
import { GIBVH } from './ddgiSystem'
import { volumeIrradiance, type DDGIVolume } from './DDGIVolume'
import { blendKernel, lampBuffer, traceKernel, volumeUniforms, type ProbeMaps } from './ddgiKernels'
import { computeWgsl, fragmentWgsl } from './glass/shaderTestKit'
import { runWgsl, type Given } from './glass/wgslRunner'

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
const close = (got: number[], wanted: number[], within = 1e-5) => got.forEach((x, i) => expect(Math.abs(x - wanted[i]), `${got} for ${wanted}`).toBeLessThan(within))

describe("the blend of a probe's rays (v54)", () => {
  const maps = { irradiance: small(), distance: small(), rooms: new StorageBufferAttribute(new Float32Array(4), 1) } as unknown as ProbeMaps
  const wgsl = computeWgsl(blendKernel(maps, small(), volumeUniforms()))
  const named = (words: RegExp) => words.exec(wgsl)![1]
  const [LIGHT, DIRECTIONS] = [named(/let ray = (WorkgroupArray_\d+)\[ r \];/), named(/dot\( texelDirection, (WorkgroupArray_\d+)\[ r \]/)]

  /** the light the first probe keeps from these rays, all from straight ahead, when it had none before */
  function kept(rays: { light: number[]; distance: number; fromSky: number }[], sky = [1, 1, 1]) {
    const given: Given = Object.fromEntries([...wgsl.matchAll(/var<workgroup> (\w+)/g)].map((of) => [of[1], Array<number>(256).fill(0)]))
    given[LIGHT] = rays.map((ray) => [...ray.light, ray.distance])
    given[DIRECTIONS] = rays.map((ray) => [0, 0, 1, ray.fromSky])
    given.ddgi_octDecode = () => [0, 0, 1]
    given.ddgi_finite4 = () => true
    given[named(/let previous = (\w+)\.value\[ ddgi_slotIrradiance/)] = { value: [[0, 0, 0, 0]] }
    given.ddgi_slotIrradiance = () => 0n
    const run = runWgsl(wgsl, given)
    for (let local = 0n; local < 256n; local++) run('ddgi_quarterIrradiance', local, BigInt(rays.length), sky)
    return run<number[]>('ddgi_blendIrradiance', 0n, 0)
  }

  it("keeps the rays' mean light, and beside it how bright the part is that began as the sky's, over all its rays", () => {
    // Four rays, one for each quarter of the workgroup's threads: each must count once.
    const rays = [0.1, 0.5, 0.9, 0.3].map((fromSky, i) => ({ light: [i + 1, i + 1, i + 1], distance: 2, fromSky }))
    close(kept(rays), grey((1 + 2 + 3 + 4) / 4, (0.1 * 1 + 0.5 * 2 + 0.9 * 3 + 0.3 * 4) / 4))
  })

  it("gives a room's sky to the rays that met nothing but the sky: not to a hit, nor under the horizon, where the map has its lawn", () => {
    const [seen, lawn, hit] = [{ distance: 1e27, fromSky: 1 }, { distance: 1e27, fromSky: 0 }, { distance: 2, fromSky: 1 }].map((of) => ({ light: [1, 1, 1], ...of }))
    close(kept([seen], ROOM_SKY), [...ROOM_SKY, 0.2126 * 3 + 0.7152 * 2 + 0.0722 * 0.7])
    close(kept([lawn], ROOM_SKY), grey(1, 0))
    close(kept([hit], ROOM_SKY), grey(1, 1))
    expect(wgsl).toMatch(/let lawn = hit\.x > 1e\+26 && direction\.y < 0\.0;/)
  })

  it('asks for the room of the probe itself, and passes it on as the plan has it, not blended: a roof laid counts at once', () => {
    const asked: number[][] = []
    const rooms = named(/ddgi_blendDistance\([^;]* (\w+)\.value\[/)
    const given: Given = {
      ...Object.fromEntries([...wgsl.matchAll(/var<storage, \w+> (\w+) :/g)].map((of) => [of[1], { value: of[1] === rooms ? [0, 0, 1, 0] : [] }])),
      object: Object.fromEntries([...wgsl.matchAll(/\t(nodeUniform\d+) : vec3<f32>/g)].map((of) => [of[1], ROOM_SKY])),
      ...Object.fromEntries(['ddgi_probeRays', 'ddgi_loadRays', 'ddgi_probeHysteresis', 'ddgi_slotDistance', 'ddgi_slotIrradiance', 'ddgi_blendIrradiance', 'workgroupBarrier'].map((name) => [name, () => 0])),
      ddgi_blendDistance: (...of: number[]) => (asked.push([of.at(-1)!]), 0),
      ddgi_quarterIrradiance: (_index: bigint, _count: bigint, sky: number[]) => (asked.push(sky), 0),
    }
    for (const name of wgsl.matchAll(/\t(nodeUniform\d+) : (?:f32|u32|mat3x3<f32>)/g)) (given.object as Record<string, number>)[name[1]] = 0
    for (const probe of [1n, 2n]) runWgsl(wgsl, given)('main', [probe * 256n + 37n, 0n, 0n], [0n, 0n, 0n], [0n, 0n, 0n], [4n, 1n, 1n])
    expect(asked).toEqual([[0], [1, 1, 1], [1], ROOM_SKY])
    expect(wgsl).toMatch(/return vec4f\( next\.xy, inRoom, 1\.0 \);/)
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
    close(withSky(grey(1, 1), ROOM_SKY), [...ROOM_SKY, 0.2126 * 3 + 0.7152 * 2 + 0.0722 * 0.7])
    close(withSky(grey(1, 0), ROOM_SKY), grey(1, 0))
    expect(withSky([0, 0, 0, 0], ROOM_SKY).every(Number.isFinite)).toBe(true)
  })
})
