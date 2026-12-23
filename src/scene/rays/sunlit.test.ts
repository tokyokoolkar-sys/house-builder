// When the sun rays show, and what counts as a roof over the air (SPEC v51 rule 12).
import { Group, Mesh } from 'three'
import { describe, expect, it } from 'vitest'
import { pickData } from '../../core/pick'
import { docWith, wall } from '../../features/walls/testDocs'
import { covers, rayStrength, roomFloors } from './sunlit'

describe('the rays', () => {
  it('are light at noon and strongest at golden hour', () => {
    expect(rayStrength(56, false)).toBeGreaterThan(0)
    expect(rayStrength(8, false)).toBeGreaterThan(rayStrength(20, false))
    expect(rayStrength(20, false)).toBeGreaterThan(rayStrength(56, false))
  })

  it.each([0, -2, -5, -11, -40])('are none with the sun %d degrees high, while the sky still glows or the moon lights', (elevation) => {
    expect(rayStrength(elevation, false)).toBe(0)
  })

  it('are none under cloud', () => {
    expect(rayStrength(56, true)).toBe(0)
    expect(rayStrength(8, true)).toBe(0)
  })
})

describe('what can be over a room', () => {
  const inside = (userData: Record<string, unknown>) => {
    const group = new Group()
    group.userData = userData
    const mesh = new Mesh()
    group.add(mesh)
    return mesh
  }

  it('is any part of the house', () => {
    expect(covers(inside({}))).toBe(true)
    expect(covers(inside(pickData({ selection: { kind: 'roof', id: 'r' } })))).toBe(true)
    expect(covers(inside(pickData({ room: { levelId: 'ground' } })))).toBe(true)
  })

  it('is neither a tree, nor the street', () => {
    expect(covers(inside(pickData({ selection: { kind: 'furniture', id: 'tree' } })))).toBe(false)
    expect(covers(inside({ scenery: true }))).toBe(false)
  })
})

describe('the rooms\' floors', () => {
  it('are none in a house without a closed room, nor on an empty lot', () => {
    expect(roomFloors(docWith({}))).toBeNull()
    expect(roomFloors(docWith({ n: [0, 0, 4, 0], e: [4, 0, 4, 3] }))).toBeNull()
  })

  it('lie at each level\'s height, the lowest last, so it is the one kept where rooms stand over each other', () => {
    const doc = docWith({ n: [0, 0, 4, 0], e: [4, 0, 4, 3], s: [4, 3, 0, 3], w: [0, 3, 0, 0] })
    doc.levels = [{ id: 'ground', height: 3 }, { id: 'l1', height: 2.8 }]
    // The room upstairs reaches 2 m further out, over a porch.
    for (const [id, ends] of Object.entries({ n: [0, 0, 6, 0], e: [6, 0, 6, 3], s: [6, 3, 0, 3], w: [0, 3, 0, 0] } as const)) doc.walls[`u${id}`] = { ...wall(`u${id}`, [...ends]), levelId: 'l1' }
    const at = roomFloors(doc)!.getAttribute('position')
    const heights = Array.from({ length: at.count }, (_, i) => +at.getY(i).toFixed(3))
    expect(heights).toHaveLength(12)
    expect(new Set(heights.slice(6))).toEqual(new Set([0]))
    expect(new Set(heights.slice(0, 6)).size).toBe(1)
    expect(heights[0]).toBeGreaterThan(3)
  })
})
