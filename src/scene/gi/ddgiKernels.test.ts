// v35 traced glass (design E): the lamp maths is shared with the traced glass (lampLightFn); the probes' trace kernel
// must be the very shader it was before, so its generated WGSL is compared with the text it had before the split
// (v51: and with the rays' new order, ddgi_raySlot).
import { CubeTexture, Mesh, BoxGeometry, MeshStandardMaterial } from 'three'
import { StorageBufferAttribute, StorageTexture } from 'three/webgpu'
import { describe, expect, it } from 'vitest'
import { GIBVH } from './ddgiSystem'
import { lampBuffer, traceKernel, volumeUniforms, type ProbeMaps } from './ddgiKernels'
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
