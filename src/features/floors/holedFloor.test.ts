import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { holedFloorGeometry } from './ceilingGeometry'
import { pitsInRoom } from './groundPits'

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

describe('pits in a room (review of v13)', () => {
  const room = square(2)
  const withPit = (nodes: { x: number; z: number }[]) => {
    const doc = emptyDoc()
    doc.floors.p = { id: 'p', levelId: 'ground', nodes, finish: DEFAULT_FINISH.floor('oak'), height: -0.4, sideFinish: DEFAULT_FINISH.wall('chalk') }
    return doc
  }
  it('counts a pit flush to any side of the room, or filling it, as in the room', () => {
    for (const nodes of [
      [{ x: 0, z: -1 }, { x: 2, z: -1 }, { x: 2, z: 1 }, { x: 0, z: 1 }],
      [{ x: -2, z: -1 }, { x: 0, z: -1 }, { x: 0, z: 1 }, { x: -2, z: 1 }],
      [{ x: -1, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 2 }, { x: -1, z: 2 }],
      [{ x: -1, z: -2 }, { x: 1, z: -2 }, { x: 1, z: 0 }, { x: -1, z: 0 }],
      square(2),
    ]) {
      expect(pitsInRoom(withPit(nodes), room)).toHaveLength(1)
    }
    // A whole-room pit leaves no room floor, and the triangulation copes.
    expect(() => holedFloorGeometry(room, [square(2)], 0.01)).not.toThrow()
  })
  it('leaves out a pit that crosses the room edge or lies outside', () => {
    expect(pitsInRoom(withPit([{ x: 1, z: -1 }, { x: 3, z: -1 }, { x: 3, z: 1 }, { x: 1, z: 1 }]), room)).toHaveLength(0)
    expect(pitsInRoom(withPit([{ x: 5, z: 5 }, { x: 6, z: 5 }, { x: 6, z: 6 }, { x: 5, z: 6 }]), room)).toHaveLength(0)
  })
})
