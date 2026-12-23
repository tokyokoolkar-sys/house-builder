import { Matrix4 } from 'three'
import { describe, expect, it } from 'vitest'
import { TREE_SIZES, type GardenTree, type Street, type StreetLot } from '../site/street'
import { gardenPlants } from './gardenPlants'

const street = (trees: GardenTree[]): Pick<Street, 'lots' | 'trees'> => ({ lots: [{ trees } as StreetLot], trees: [] })
const many: GardenTree[] = Array.from({ length: 60 }, (_, i) => ({ kind: i % 2 ? 'tree' : 'small-tree', x: i * 1.37 - 40, z: i * 0.71 }))

describe('the street\'s garden trees (SPEC v52 rule 16)', () => {
  it('stand where the street has them, within the ground each was given', () => {
    const plants = gardenPlants(street(many))
    expect(plants.map(({ x, z }) => ({ x, z }))).toEqual(many.map(({ x, z }) => ({ x, z })))
    plants.forEach(({ geometry, turn }, i) => {
      // As it stands, turned.
      const { min, max } = geometry.boundingBox!.clone().applyMatrix4(new Matrix4().makeRotationY(turn))
      const half = TREE_SIZES[many[i].kind] / 2 + 1e-4
      expect(Math.max(-min.x, max.x, -min.z, max.z)).toBeLessThanOrEqual(half)
      expect(max.y).toBeGreaterThan(1.5)
    })
  })

  it('are the same every time, and many different ones', () => {
    const [a, b] = [gardenPlants(street(many)), gardenPlants(street(many))]
    // The very same geometries: another street, or the same one shown again, grows nothing twice.
    a.forEach((plant, i) => expect(plant.geometry).toBe(b[i].geometry))
    expect(a.map((p) => p.turn)).toEqual(b.map((p) => p.turn))
    expect(new Set(a.map((p) => p.geometry)).size).toBeGreaterThan(15)
  })

  it('a street with no trees has none', () => expect(gardenPlants(street([]))).toEqual([]))
})
