import { Matrix4, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { TREE_SIZES, type GardenTree, type Street, type StreetLot } from '../site/street'
import { gardenPlants } from './gardenPlants'
import { FRUIT_TREE, HEDGE, type HousePlant } from './neighbours/neighbour'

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

  it('grow a hedge along the front of its lot, whichever way that looks, each piece as long, as deep and as high as its place', () => {
    const kinds: HousePlant['kind'][] = ['hedge', 'short-hedge', 'fruit-tree']
    const plants: HousePlant[] = Array.from({ length: 12 }, (_, i) => ({ kind: kinds[i % 3], x: i * 2.1 - 12, y: 0, z: -0.4 }))
    for (const facing of [0, 90, 180, 270] as const) {
      const lot = { trees: [], facing, neighbour: { x: 3, z: -7, house: { plants } } } as unknown as StreetLot
      gardenPlants({ lots: [lot], trees: [] }).forEach(({ geometry, turn }, i) => {
        const size = geometry.boundingBox!.clone().applyMatrix4(new Matrix4().makeRotationY(turn)).getSize(new Vector3())
        const kind = plants[i].kind
        // there are very many of these: few leaves, and large ones
        expect(geometry.index!.count / 3, kind).toBeLessThan(kind === 'short-hedge' ? 4500 : 8000)
        if (kind === 'fruit-tree') return expect(Math.max(size.x, size.z)).toBeLessThanOrEqual(FRUIT_TREE + 1e-4)
        const [along, deep] = facing % 180 === 0 ? [size.x, size.z] : [size.z, size.x]
        const long = kind === 'hedge' ? HEDGE.long : HEDGE.short
        expect(Math.abs(along - long), `${kind} ${facing}`).toBeLessThan(0.12)
        expect(Math.abs(deep - HEDGE.deep), `${kind} ${facing}`).toBeLessThan(0.12)
        expect(Math.abs(size.y - HEDGE.high), `${kind} ${facing}`).toBeLessThan(0.12)
      })
    }
  })

  it('a street with no trees has none', () => expect(gardenPlants(street([]))).toEqual([]))
})
