// v53: the neighbours' houses as meshes (SPEC v53 rules 10 to 12).
import { Color, type BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { dutch } from './dutch'
import { litNeighbours, litRooms, neighbourGeometry, paint, placed, type PlacedNeighbour } from './neighbourGeometry'
import { PALETTES, WALLS } from './paints'

const houses: PlacedNeighbour[] = Array.from({ length: 8 }, (_, i) => ({
  house: dutch({ w: 5.5, d: 20, seed: i, left: 'house', right: 'house', before: null }),
  seed: i,
  x: i * 5.5,
  z: -20,
  facing: ([0, 90, 180, 270] as const)[i % 4],
}))

describe("the neighbours' meshes", () => {
  it('turn a house to face its road, and its normals with it', () => {
    expect(([0, 90, 180, 270] as const).map((facing) => placed({ x: 10, z: 20, facing }, 0, 1))).toEqual([[10, 21], [11, 20], [10, 19], [9, 20]])
    for (const facing of [0, 90, 180, 270] as const) {
      const { solid } = neighbourGeometry([{ ...houses[0], facing, x: 0, z: 0 }])
      const [position, normal] = [solid.getAttribute('position'), solid.getAttribute('normal')]
      const [ox, oz] = placed({ x: 0, z: 0, facing }, 0, 1)
      // the step before the door: a face that looks at the road stands on the road's side
      let facing1 = 0
      for (let i = 0; i < position.count; i += 1) if (normal.getX(i) * ox + normal.getZ(i) * oz > 0.99) facing1 += 1
      expect(facing1).toBeGreaterThan(300)
      expect(Math.max(...Array.from({ length: position.count }, (_, i) => position.getX(i) * ox + position.getZ(i) * oz))).toBeLessThanOrEqual(1e-6)
    }
  })

  it('takes both sets of colours without a change of shape', () => {
    const { solid } = neighbourGeometry(houses)
    const shape = (g: BufferGeometry) => Array.from(g.getAttribute('position').array)
    const before = shape(solid)
    const colours = (set: keyof typeof PALETTES) => {
      paint(solid, PALETTES[set])
      const at = solid.getAttribute('color')
      return new Set(Array.from({ length: at.count / 3 }, (_, i) => new Color(at.getX(i * 3), at.getY(i * 3), at.getZ(i * 3)).getHexString()))
    }
    const [clay, colour] = [colours('clay'), colours('colour')]
    for (const name of new Set(houses.map(({ house }) => house.worn.wall))) {
      expect(clay).toContain(new Color(PALETTES.clay[name]).getHexString())
      expect(colour).toContain(new Color(PALETTES.colour[name]).getHexString())
    }
    expect(shape(solid)).toEqual(before)
  })

  it('has five walls that differ in each set', () => {
    for (const set of Object.values(PALETTES)) expect(new Set(WALLS.map((name) => set[name])).size).toBe(5)
  })

  it('lights whole rooms, at least half of every house, the same ones each night', () => {
    const lit = houses.map(litRooms)
    houses.forEach(({ house }, i) => {
      const rooms = new Set(house.glass.rooms.filter((room) => room >= 0))
      expect(lit[i].size * 2).toBeGreaterThanOrEqual(rooms.size)
    })
    expect(houses.map(litRooms)).toEqual(lit)
    const panes = litNeighbours(houses)!
    const wanted = houses.reduce((sum, { house }, i) => sum + house.glass.rooms.filter((room) => lit[i].has(room)).length, 0)
    expect(panes.getAttribute('position').count).toBe(wanted * 3)
    expect(panes.getAttribute('color').count).toBe(wanted * 3)
    const all = houses.reduce((sum, { house }) => sum + house.glass.count, 0)
    expect(wanted).toBeLessThan(all)
    expect(litNeighbours([])).toBeNull()
  })
})
