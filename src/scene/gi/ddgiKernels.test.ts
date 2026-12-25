// v35 traced glass (design E): the lamp maths is shared with the traced glass (lampLightFn); the probes' trace kernel
// must be the very shader it was before, so its generated WGSL is compared with the text it had before the split
// (v51: and with the rays' new order, ddgi_raySlot; v54: and with a room's sky, ddgi_skyFor).
import { CubeTexture, Mesh, BoxGeometry, MeshStandardMaterial } from 'three'
import { StorageBufferAttribute, StorageTexture } from 'three/webgpu'
import { describe, expect, it } from 'vitest'
import { GIBVH } from './ddgiSystem'
import { blendKernel, lampBuffer, traceKernel, volumeUniforms, type ProbeMaps } from './ddgiKernels'
import { computeWgsl } from './glass/shaderTestKit'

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
    // The shader's own words, run as JavaScript: whole-number division is the only difference.
    const body = /fn ddgi_raySlot\([^{]*\{([\s\S]*?)\n {2}\}/.exec(await traceWgsl())![1]
    const raySlot = new Function('index', 'probes', 'rayCount', 'baseRays', 'whole', body.replace(/\blet\b/g, 'const').replace(/vec2u\(/g, 'whole(')) as (
      ...of: [number, number, number, number, (...v: number[]) => number[]]
    ) => number[]
    for (const [probes, rayCount, baseRays] of [[6, 8, 8], [6, 16, 8], [6, 32, 8], [5, 7, 3]]) {
      const slots = Array.from({ length: probes * rayCount }, (_, i) => raySlot(i, probes, rayCount, baseRays, (...v) => v.map(Math.floor)))
      expect(new Set(slots.map(([probe, slot]) => probe * rayCount + slot)).size).toBe(probes * rayCount)
      expect(slots.every(([probe, slot]) => probe < probes && slot < rayCount)).toBe(true)
      expect(slots.every(([, slot], i) => slot < baseRays === i < probes * baseRays)).toBe(true)
    }
  })
})

describe("the sky a probe takes (v54)", () => {
  const maps = { irradiance: small(), distance: small(), rooms: new StorageBufferAttribute(new Float32Array(4), 1) } as unknown as ProbeMaps
  const wgsl = computeWgsl(blendKernel(maps, small(), volumeUniforms()))

  it("is a room's among a room's probes and the map's own out of doors, whatever a wall lets through from the other side", () => {
    // The shader's own words, run as JavaScript, for one channel.
    const body = /fn ddgi_skyFor\([^{]*\{([\s\S]*?)\n {2,}\}/.exec(wgsl)![1]
    const smoothstep = (low: number, high: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - low) / (high - low)))
      return t * t * (3 - 2 * t)
    }
    const run = new Function('inRoom', 'roomSky', 'vec3f', 'mix', 'smoothstep', body) as (inRoom: number, roomSky: number, ...of: unknown[]) => number
    const skyFor = (inRoom: number, roomSky: number) => run(inRoom, roomSky, (x: number) => x, (a: number, b: number, t: number) => a + (b - a) * t, smoothstep)
    for (const outdoors of [0, 0.1, 0.25]) expect(skyFor(outdoors, 3)).toBe(1)
    for (const room of [0.75, 0.9, 1]) expect(skyFor(room, 3)).toBe(3)
    // Every view but Walk: nothing changes anywhere.
    for (const any of [0, 0.5, 1]) expect(skyFor(any, 1)).toBe(1)
  })

  it("is given to the rays that met nothing but the sky: not to a hit, nor under the horizon, where the map has its lawn", () => {
    expect(wgsl).toMatch(/ray\.xyz \* select\( vec3f\( 1\.0 \), sky, ray\.w > 1e\+26 && \w+\[ r \]\.w > 0\.0 \)/)
    expect(wgsl).toMatch(/let lawn = hit\.x > 1e\+26 && direction\.y < 0\.0;/)
    expect(wgsl).toMatch(/= vec4f\( direction, select\( hit\.y, 0\.0, lawn \) \);/)
  })

  it('is passed on as the plan has it, not blended: a roof laid counts at once', () => {
    expect(wgsl).toMatch(/return vec4f\( next\.xy, inRoom, 1\.0 \);/)
  })

  it("holds a hit's distance and the sky's part of its light in one number, and leaves a miss and a back face as they are", async () => {
    const words = (from: string, name: string) => new RegExp(`fn ddgi_${name}\\([^{]*\\{([\\s\\S]*?)\\n {2}\\}`).exec(from)![1]
    const { floor } = Math
    const pack = new Function('distance', 'fromSky', 'floor', words(await traceWgsl(), 'packHit')) as (...of: unknown[]) => number
    const unpack = new Function('packed', 'floor', 'fract', 'vec2f', 'select', words(wgsl, 'unpackHit')) as (...of: unknown[]) => number[]
    const read = (packed: number) => unpack(packed, floor, (x: number) => x - floor(x), (...v: number[]) => v, (no: number, yes: number, which: boolean) => (which ? yes : no))
    for (const distance of [0, 0.001, 0.3, 4.0019, 27.5, 120])
      for (const fromSky of [0, 0.4, 1]) {
        // as the card keeps it, in 32 bits
        const [d, s] = read(Math.fround(pack(distance, fromSky, floor)))
        expect(Math.abs(d - distance)).toBeLessThan(0.0021)
        expect(Math.abs(s - fromSky)).toBeLessThan(0.005)
      }
    expect(read(1e27)).toEqual([1e27, 1])
    expect(read(-0.8)).toEqual([-0.8, 0])
  })
})
