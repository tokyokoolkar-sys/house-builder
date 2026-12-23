// The WebGPU trial's sky (ROADMAP B4): the node sky is made and pointed without a GPU, as WebGL's Sky is.
import { Color, DirectionalLight, Vector3, type WebGLRenderer } from 'three'
import { CubeRenderTarget, PMREMGenerator, type Node } from 'three/webgpu'
import { describe, expect, it, vi } from 'vitest'
import { WEBGPU_SKY } from './skyGPU'
import { createStreetLight } from './streetShadow'

describe('WEBGPU_SKY', () => {
  it("points the node sky's sun", () => {
    const sky = WEBGPU_SKY.createSky()
    sky.setSun(new Vector3(0.2, 0.5, -0.8))
    expect((sky.mesh as unknown as { sunPosition: { value: Vector3 } }).sunPosition.value.toArray()).toEqual([0.2, 0.5, -0.8])
    sky.dispose()
  })

  it("keeps the clouds still, as WebGL's Sky does", () => {
    const sky = WEBGPU_SKY.createSky()
    expect((sky.mesh as unknown as { cloudSpeed: { value: number } }).cloudSpeed.value).toBe(0)
    sky.dispose()
  })
})

describe('the environment map on WebGPU', () => {
  it('is drawn over as the light changes, not made anew: a new texture has every shader in view made again', () => {
    // Drawing needs a GPU: three's part is its promise to draw into the target it is given, else into a new one.
    const drawn = vi.spyOn(PMREMGenerator.prototype, 'fromScene').mockImplementation((...args) => (args[4]?.renderTarget ?? new CubeRenderTarget(1)) as never)
    const builder = WEBGPU_SKY.createEnvironmentBuilder({} as WebGLRenderer)
    const domes = { night: 0, overcast: false, cloudDay: 1 }
    const noon = builder.build(new Vector3(0, 1, 0), 1, new Color(1, 1, 1), domes)
    const dusk = builder.build(new Vector3(1, 0.1, 0), 0.2, new Color(1, 0.8, 0.6), domes)
    expect(dusk).toBe(noon)
    expect(dusk.texture).toBe(noon.texture)
    // What frees it by its picture alone (afterCompile.ts) needs the way back to its target.
    expect((noon.texture as { renderTarget?: unknown }).renderTarget).toBe(noon)
    expect(drawn).toHaveBeenCalledTimes(2)
    drawn.mockRestore()
  })
})

it("gives the sun a shadow of two maps, its own and the street's (SPEC v53 rule 2)", () => {
  const [sun, street] = [new DirectionalLight(), createStreetLight()]
  WEBGPU_SKY.joinStreet!(sun, street)
  const maps: unknown[] = []
  ;(sun.shadow as unknown as { shadowNode: Node }).shadowNode.traverse((node) => {
    const { light } = node as unknown as { light?: unknown }
    if (light) maps.push(light)
  })
  expect(maps).toEqual([sun, street])
})

it('lets go of both maps with the sun, each time (a node of two passes on no dispose of its own)', () => {
  const [sun, street] = [new DirectionalLight(), createStreetLight()]
  WEBGPU_SKY.joinStreet!(sun, street)
  const joined = (sun.shadow as unknown as { shadowNode: Node }).shadowNode
  const gone: unknown[] = []
  ;(sun.shadow as unknown as { shadowNode: Node }).shadowNode.traverse((node) => {
    const { light } = node as unknown as { light?: unknown }
    if (light) node.addEventListener('dispose', () => gone.push(light))
  })
  // React may run the effect that joins them again, with the light drawn already.
  WEBGPU_SKY.joinStreet!(sun, street)
  expect((sun.shadow as unknown as { shadowNode: Node }).shadowNode).toBe(joined)
  sun.dispose()
  expect(gone).toEqual([sun, street])
  // A compile still going on in the background makes them again, and the sun is disposed of once more as it ends.
  sun.dispose()
  expect(gone).toEqual([sun, street, sun, street])
})
