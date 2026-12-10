import { describe, expect, it } from 'vitest'
import { holedFloorGeometry } from './ceilingGeometry'

const square = (h: number) => [{ x: -h, z: -h }, { x: h, z: -h }, { x: h, z: h }, { x: -h, z: h }]

describe('a room floor with a sunken floor in it (v13 rule 16)', () => {
  it('faces up at its height and leaves the pit open', () => {
    const geometry = holedFloorGeometry(square(3), [square(1)], 0.01)
    const p = geometry.attributes.position
    let area = 0
    for (let i = 0; i < p.count; i += 3) {
      expect(p.getY(i)).toBeCloseTo(0.01)
      const ax = p.getX(i + 1) - p.getX(i), az = p.getZ(i + 1) - p.getZ(i)
      const bx = p.getX(i + 2) - p.getX(i), bz = p.getZ(i + 2) - p.getZ(i)
      area += (az * bx - ax * bz) / 2
    }
    // 36 m² less the 4 m² pit, wound to face up
    expect(area).toBeCloseTo(32)
    geometry.computeVertexNormals()
    expect(geometry.attributes.normal.getY(0)).toBeCloseTo(1)
  })
})
