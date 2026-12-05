import { describe, expect, it } from 'vitest'
import { signedArea } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { floorTriangles } from './triangulate'

const at = (x: number, z: number): Vec2 => ({ x, z })

/** The 2D (x, z) area of each triangle, signed by its winding as seen from above. */
const triangleAreas = (nodes: readonly Vec2[]) => {
  const { positions, indices } = floorTriangles(nodes, 0)
  const areas: number[] = []
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]].map((v) => ({
      x: positions[v * 3],
      z: positions[v * 3 + 2],
    }))
    areas.push(signedArea([a, b, c]))
  }
  return areas
}

const L_SHAPE = [at(0, 0), at(4, 0), at(4, 1), at(1, 1), at(1, 3), at(0, 3)]

describe('floorTriangles', () => {
  it('covers the whole area of a concave outline, in either winding', () => {
    for (const nodes of [L_SHAPE, [...L_SHAPE].reverse()]) {
      const total = triangleAreas(nodes).reduce((sum, area) => sum + Math.abs(area), 0)
      expect(total).toBeCloseTo(Math.abs(signedArea(L_SHAPE)), 9)
    }
  })

  it('faces every triangle upwards, whatever the input winding', () => {
    for (const nodes of [L_SHAPE, [...L_SHAPE].reverse()]) {
      // Upward faces have a 3D normal with y > 0, which is a negative 2D (x, z) signed area.
      for (const area of triangleAreas(nodes)) expect(area).toBeLessThan(0)
    }
  })

  it('puts the outline at the given height, with UVs in metres', () => {
    const { positions, uvs } = floorTriangles([at(2, 3), at(5, 3), at(5, 6)], 0.02)
    expect(positions.length).toBe(3 * 3)
    for (let i = 0; i < 3; i++) {
      // Float32 storage: 0.02 is not exact.
      expect(positions[i * 3 + 1]).toBeCloseTo(0.02, 6)
      expect(uvs[i * 2]).toBe(positions[i * 3])
      expect(uvs[i * 2 + 1]).toBe(positions[i * 3 + 2])
    }
  })
})
