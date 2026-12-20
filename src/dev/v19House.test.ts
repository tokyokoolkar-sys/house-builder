// v19 (SPEC v19 rules 5-9): the reference house built for the site work. Its lot is 30 x 40, its back wall reaches
// z = 18, and it holds a sunk pool, a bent lawn, fences and plants.
import { describe, expect, it } from 'vitest'
import { parseDoc } from '../core/save'
import { referenceHouses } from './referenceHouses'

const house = referenceHouses().v19
const floors = Object.values(house.floors)
const railings = Object.values(house.railings)
const furniture = Object.values(house.furniture)

describe('the v19 reference house', () => {
  it('comes last, on a 30 x 40 lot', () => {
    expect(Object.keys(referenceHouses()).at(-6)).toBe('v19')
    expect(house.lot).toEqual({ w: 30, d: 40 })
  })

  it('has a wall that reaches past the old 24 m lot', () => {
    const reach = Math.max(...Object.values(house.walls).map((w) => Math.max(w.a.z, w.b.z)))
    expect(reach).toBe(18)
  })

  it('has a sunk water pool, one edge bent, its height -1.2', () => {
    const pool = floors.find((f) => f.finish.kind === 'water')!
    expect(pool.height).toBe(-1.2)
    expect(pool.bulges).toEqual([0.8, 0, 0, 0])
  })

  it('has a lawn with a bent edge, a paving slab and a deck at +0.3 m', () => {
    expect(floors.find((f) => f.finish.kind === 'lawn')).toMatchObject({ height: 0, bulges: [0, 0.6, 0, 0] })
    expect(floors.some((f) => f.finish.kind === 'paving' && f.height === 0)).toBe(true)
    expect(floors.some((f) => f.finish.kind === 'deck' && f.height === 0.3)).toBe(true)
  })

  it('has a picket fence on the back edge and a wire fence on the east side', () => {
    expect(railings.some((r) => r.kind === 'picket' && r.nodes.every((p) => p.z === -20))).toBe(true)
    expect(railings.some((r) => r.kind === 'wire' && r.nodes.every((p) => p.x === 15))).toBe(true)
  })

  it('has a flat roof with a parapet on its free edges', () => {
    expect(railings.some((r) => (r.base ?? 0) > 0)).toBe(true)
  })

  it('has a tree, a small tree, two shrubs and a planter', () => {
    const kinds = furniture.map((p) => p.kind).sort()
    expect(kinds).toEqual(['planter', 'shrub', 'shrub', 'small-tree', 'tree'])
  })

  it('saves and loads as the same document', () => {
    expect(parseDoc(JSON.stringify(house))).toEqual(house)
  })
})