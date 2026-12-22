// What stands under the environment map's sky and in front of it (SPEC v50 rule 1).
import { Color, MultiplyBlending, type Mesh, type MeshBasicMaterial } from 'three'
import { describe, expect, it } from 'vitest'
import { GRASS } from '../Lights'
import { createGround, NIGHT_GROUND } from './environment'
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
    ground.dispose()
  })
})
