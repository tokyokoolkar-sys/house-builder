// v35 traced glass (design E): the lamp maths is shared with the traced glass (lampLightFn); the probes' trace kernel
// must be the very shader it was before, so its generated WGSL is compared with the text it had before the split.
import { CubeTexture, Mesh, BoxGeometry, MeshStandardMaterial } from 'three'
import { StorageBufferAttribute, StorageTexture } from 'three/webgpu'
import { describe, expect, it } from 'vitest'
import { GIBVH } from './ddgiSystem'
import { lampBuffer, traceKernel, volumeUniforms, type ProbeMaps } from './ddgiKernels'
import { computeWgsl } from './glass/shaderTestKit'

const small = () => new StorageBufferAttribute(new Float32Array(16), 4)

describe("the probes' trace kernel", () => {
  it('generates the same WGSL as before the lamp maths was shared', async () => {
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
    await expect(computeWgsl(node)).toMatchFileSnapshot('./__snapshots__/traceKernel.wgsl')
  })
})
