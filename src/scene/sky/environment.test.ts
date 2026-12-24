// What stands under the environment map's sky and in front of it (SPEC v50 rule 1).
import { BackSide, Color, MultiplyBlending, PMREMGenerator, Vector3, type Mesh, type MeshBasicMaterial, type Scene, type WebGLRenderer } from 'three'
import { PMREMGenerator as PMREMGeneratorGPU } from 'three/webgpu'
import { describe, expect, it, vi } from 'vitest'
import { GRASS } from '../Lights'
import { createEnvironmentBuilder, createGround, NIGHT_GROUND } from './environment'
import { WEBGPU_SKY } from './skyGPU'
import { skyLight } from './sunLight'

const colour = (mesh: Mesh) => (mesh.material as MeshBasicMaterial).color

describe("the environment map's ground and veil", () => {
  it('leave the lawn as bright as it was, whatever the sky is multiplied by', () => {
    const ground = createGround()
    const [lawn, veil] = ground.meshes
    const grass = new Color(GRASS)
    for (const sky of [skyLight(10, false), skyLight(40, false), skyLight(78, false), skyLight(40, true)])
      for (const daylight of [0, 0.5, 1]) {
        ground.set(daylight, sky)
        const seen = colour(lawn).clone().multiply(colour(veil))
        const lit = NIGHT_GROUND + (1 - NIGHT_GROUND) * daylight
        expect(seen.r).toBeCloseTo(grass.r * lit, 6)
        expect(seen.g).toBeCloseTo(grass.g * lit, 6)
        expect(seen.b).toBeCloseTo(grass.b * lit, 6)
      }
    ground.dispose()
  })

  it('multiply the sky behind the veil, which is drawn after it', () => {
    const ground = createGround()
    const veil = ground.meshes[1].material as MeshBasicMaterial
    expect(veil.blending).toBe(MultiplyBlending)
    // three refuses MultiplyBlending without it, and draws what is see-through last.
    expect(veil.premultipliedAlpha).toBe(true)
    expect(veil.transparent).toBe(true)
    // Seen from inside it.
    expect(veil.side).toBe(BackSide)
    ground.dispose()
  })

  it.each([
    ['WebGL', PMREMGenerator, createEnvironmentBuilder],
    ['WebGPU', PMREMGeneratorGPU, WEBGPU_SKY.createEnvironmentBuilder],
  ] as const)('both stand in the scene %s makes its map from', (_, generator, create) => {
    let drawn: Scene | undefined
    const fromScene = vi.spyOn(generator.prototype as PMREMGenerator, 'fromScene').mockImplementation((scene) => {
      drawn = scene
      return { texture: {} } as never
    })
    const builder = create({} as WebGLRenderer)
    const sky = skyLight(60, false)
    builder.build(new Vector3(0, 1, 0), 1, sky, { night: 0, overcast: false, cloudDay: 1 })
    const veil = (drawn!.children as Mesh[]).filter((mesh) => (mesh.material as MeshBasicMaterial | undefined)?.blending === MultiplyBlending)
    expect(veil).toHaveLength(1)
    expect(colour(veil[0]).toArray()).toEqual(sky.toArray())
    // The sky, what hangs over it (v51), the lawn and the veil.
    expect(drawn!.children).toHaveLength(4)
    fromScene.mockRestore()
  })
})
