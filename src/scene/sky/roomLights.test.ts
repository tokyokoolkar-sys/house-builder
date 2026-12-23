// v51: the soft light of a room without a lamp at night (SPEC v51 rule 8).
import { describe, expect, it } from 'vitest'
import { levelBase } from '../../core/levels'
import type { HouseDoc } from '../../core/types'
import { newFurniture } from '../../features/furniture/furnitureKinds'
import { flatRoof, p } from '../../features/shapes/knife/testFloors'
import { docWith } from '../../features/walls/testDocs'
import { shownFixtures } from './lightAssign'
import { roomLights } from './roomLights'

/** two rooms side by side, 4 x 4 and 6 x 4 m */
const two = (): HouseDoc => docWith({ n: [0, 0, 10, 0], e: [10, 0, 10, 4], s: [10, 4, 0, 4], w: [0, 4, 0, 0], mid: [4, 0, 4, 4] })
const roofed = (doc: HouseDoc, x0 = 0, x1 = 10): HouseDoc => {
  doc.roofs.r = flatRoof('r', [p(x0, 0), p(x1, 0), p(x1, 4), p(x0, 4)])
  return doc
}
const lights = (doc: HouseDoc, active = 'ground') => roomLights(doc, active, shownFixtures(doc, active))
const lamp = (doc: HouseDoc, x: number, z: number) => {
  doc.furniture.l = { ...newFurniture('floor-lamp', { x, z }, 'ground'), id: 'l' }
  return doc
}

describe('the lights of rooms without a lamp', () => {
  it('has none in the open: a room needs something over it', () => {
    expect(lights(two())).toEqual([])
  })

  it('is one in each roofed room, in it, under its walls\' tops', () => {
    const found = lights(roofed(two())).sort((a, b) => a.position.x - b.position.x)
    expect(found).toHaveLength(2)
    expect(found[0].position.x).toBeGreaterThan(0.5)
    expect(found[0].position.x).toBeLessThan(3.5)
    expect(found[1].position.x).toBeGreaterThan(4.5)
    for (const light of found) {
      expect(light.position.y).toBeGreaterThan(1.8)
      expect(light.position.y).toBeLessThan(2.7)
    }
    expect(new Set(found.map((light) => light.id)).size).toBe(2)
    // the larger one has the stronger light, which reaches farther
    expect(found[1].candela).toBeGreaterThan(found[0].candela)
    expect(found[1].reach).toBeGreaterThan(found[0].reach)
  })

  it('reaches its farthest corner and no farther', () => {
    for (const { position, reach } of lights(roofed(two()))) {
      const [x0, x1] = position.x < 4 ? [0, 4] : [4, 10]
      const far = Math.max(...[[x0, 0], [x1, 0], [x1, 4], [x0, 4]].map(([x, z]) => Math.hypot(x - position.x, z - position.z, position.y)))
      expect(reach).toBeLessThanOrEqual(far + 0.01)
      expect(reach).toBeGreaterThan(far - 0.3)
    }
  })

  it('gives way to a lamp placed in the room, and comes back when it is hidden', () => {
    const doc = lamp(roofed(two()), 2, 2)
    expect(lights(doc)).toHaveLength(1)
    expect(lights(doc)[0].position.x).toBeGreaterThan(4)
    doc.furniture.l.hidden = true
    expect(lights(doc)).toHaveLength(2)
  })

  it("gives way in a tall room to a lamp hung from the ceiling of the level above, not to one over a stair's hole", () => {
    const doc = two()
    doc.levels = [{ id: 'ground', height: 2.7 }, { id: 'up', height: 2.7 }]
    for (const wall of Object.values(doc.walls)) doc.walls[`u${wall.id}`] = { ...wall, id: `u${wall.id}`, levelId: 'up' }
    doc.roofs.r = { ...flatRoof('r', [p(0, 0), p(10, 0), p(10, 4), p(0, 4)]), levelId: 'up' }
    const hole = (x0: number, z0: number, x1: number, z1: number) => (doc.voids.v = { id: 'v', levelId: 'up', nodes: [p(x0, z0), p(x1, z0), p(x1, z1), p(x0, z1)] } as never)
    const lit = () => lights(doc, 'up').map((light) => `${light.levelId} ${light.position.x < 4 ? 'small' : 'large'}`).sort()
    hole(0.1, 0.1, 3.9, 3.9)
    expect(lit()).toEqual(['ground large', 'ground small', 'up large'])
    doc.furniture.l = { ...newFurniture('pendant', { x: 2, z: 2 }, 'up'), id: 'l' }
    expect(lit()).toEqual(['ground large', 'up large'])
    // Beside the hole it hangs over the upper floor.
    hole(0.1, 0.1, 3.9, 2.5)
    doc.furniture.l.at = { x: 2, z: 3.5 }
    expect(lit()).toEqual(['ground large', 'ground small', 'up large'])
    // A stair's hole does not make the room under it a tall one.
    hole(0.1, 0.1, 3.9, 1.2)
    doc.furniture.l.at = { x: 2, z: 0.6 }
    expect(lit()).toEqual(['ground large', 'ground small', 'up large'])
  })

  it('needs half of the room covered', () => {
    expect(lights(roofed(two(), 0, 4)).map((light) => light.position.x < 4)).toEqual([true])
    expect(lights(roofed(two(), 0, 6))).toHaveLength(1)
    expect(lights(roofed(two(), 0, 8))).toHaveLength(2)
  })

  it('stands clear of the rooms inside it, not in their walls', () => {
    const doc = docWith({ n: [0, 0, 10, 0], e: [10, 0, 10, 10], s: [10, 10, 0, 10], w: [0, 10, 0, 0], cn: [4, 4, 6, 4], ce: [6, 4, 6, 6], cs: [6, 6, 4, 6], cw: [4, 6, 4, 4] })
    doc.roofs.r = flatRoof('r', [p(0, 0), p(10, 0), p(10, 10), p(0, 10)])
    const found = lights(doc)
    expect(found).toHaveLength(2)
    const outer = found.find(({ position: { x, z } }) => x < 4 || x > 6 || z < 4 || z > 6)!.position
    expect(Math.hypot(Math.max(4 - outer.x, 0, outer.x - 6), Math.max(4 - outer.z, 0, outer.z - 6))).toBeGreaterThan(1)
    expect(Math.min(outer.x, 10 - outer.x, outer.z, 10 - outer.z)).toBeGreaterThan(1)
  })

  it('hangs under a roof set lower than the walls\' tops', () => {
    const doc = roofed(two())
    const plain = lights(doc)[0].position.y
    doc.roofs.r.baseOffset = -1
    for (const { position } of lights(doc)) {
      expect(position.y).toBeCloseTo(doc.levels[0].height - 1.4)
      expect(position.y).toBeLessThan(plain)
    }
    doc.roofs.r.baseOffset = 0.5
    expect(lights(doc)[0].position.y).toBe(plain)
  })

  it('is one for a tall room, open through the level above, and its lamp stands for both', () => {
    const doc = two()
    doc.levels.push({ ...doc.levels[0], id: 'up' })
    for (const wall of Object.values(two().walls)) doc.walls['u' + wall.id] = { ...wall, id: 'u' + wall.id, levelId: 'up' }
    doc.roofs.r = { ...flatRoof('r', [p(0, 0), p(10, 0), p(10, 4), p(0, 4)]), levelId: 'up' }
    expect(lights(doc, 'up')).toHaveLength(4)
    doc.voids.v = { id: 'v', levelId: 'up', nodes: [p(0.1, 0.1), p(3.9, 0.1), p(3.9, 3.9), p(0.1, 3.9)] } as never
    expect(lights(doc, 'up').filter((light) => light.position.x < 4)).toHaveLength(1)
    expect(lights(lamp(doc, 2, 2), 'up').filter((light) => light.position.x < 4)).toHaveLength(0)
  })

  it('is not covered by a split level that starts under its walls\' tops', () => {
    const doc = two()
    doc.levels.push({ ...doc.levels[0], id: 'up', base: 1.2 })
    for (const wall of Object.values(two().walls)) doc.walls['u' + wall.id] = { ...wall, id: 'u' + wall.id, levelId: 'up' }
    expect(lights(doc)).toEqual([])
  })

  it('counts a room above as cover, and shows no light of a level that is not shown', () => {
    const doc = two()
    const up = { ...doc.levels[0], id: 'up' }
    doc.levels.push(up)
    for (const wall of Object.values(two().walls)) doc.walls['u' + wall.id] = { ...wall, id: 'u' + wall.id, levelId: 'up' }
    expect(lights(doc)).toHaveLength(2)
    doc.roofs.r = { ...flatRoof('r', [p(0, 0), p(10, 0), p(10, 4), p(0, 4)]), levelId: 'up' }
    const base = levelBase(doc, 'up')
    expect(lights(doc, 'up').filter((light) => light.position.y > base)).toHaveLength(2)
    expect(lights(doc, 'ground').filter((light) => light.position.y > base)).toHaveLength(0)
  })
})
