import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../core/types'
import { docWith } from '../walls/testDocs'
import { edgeGrowth, flushOutline, overlapsRoom } from './flush'

const pts = (...xz: [number, number][]): Vec2[] => xz.map(([x, z]) => ({ x, z }))
const box = (doc: ReturnType<typeof docWith>, nodes: Vec2[]) => {
  const out = flushOutline(doc, 'ground', nodes)
  return {
    minX: Math.min(...out.map((p) => p.x)),
    maxX: Math.max(...out.map((p) => p.x)),
    minZ: Math.min(...out.map((p) => p.z)),
    maxZ: Math.max(...out.map((p) => p.z)),
  }
}
// The measured test house (2026-12-10): four walls round 0..4 × 0..3, faces 7.5 cm either side.
const house = () => docWith({ n: [0, 0, 4, 0], e: [4, 0, 4, 3], s: [4, 3, 0, 3], w: [0, 3, 0, 0] })

describe('flush floors (SPEC v11 Q6)', () => {
  it('a terrace snapped to the corners reaches the house outer corners, 7.5 cm out on each side', () => {
    const b = box(house(), pts([0, 3], [4, 3], [4, 5], [0, 5]))
    expect(b.minX).toBeCloseTo(-0.075, 9)
    expect(b.maxX).toBeCloseTo(4.075, 9)
    // The edge along the wall stays on its line, hidden in the wall; the far edge stays put.
    expect(b.minZ).toBeCloseTo(3, 9)
    expect(b.maxZ).toBeCloseTo(5, 9)
  })

  it('wound the other way round, the same', () => {
    const b = box(house(), pts([0, 5], [4, 5], [4, 3], [0, 3]))
    expect([b.minX, b.maxX]).toEqual([expect.closeTo(-0.075, 9), expect.closeTo(4.075, 9)])
  })

  it('a floor inside the room, or along a wall, keeps its outline', () => {
    const inside = pts([0, 0], [4, 0], [4, 3], [0, 3])
    expect(flushOutline(house(), 'ground', inside)).toEqual(inside)
    const along = pts([1, 3], [3, 3], [3, 5], [1, 5])
    expect(flushOutline(house(), 'ground', along)).toEqual(along)
  })

  it('a floor beside a free wall end meets that wall face', () => {
    const doc = docWith({ free: [8, 0, 8, 3] })
    const b = box(doc, pts([8, 3], [10, 3], [10, 5], [8, 5]))
    expect(b.minX).toBeCloseTo(7.925, 9)
  })

  it('a partition meeting the outer wall in a T does not pull the floor edge out', () => {
    const doc = house()
    doc.walls.p = { ...doc.walls.n, id: 'p', a: { x: 2, z: 0 }, b: { x: 2, z: 3 } }
    // The terrace edge x = 2 carries on the partition's line, but the partition ends inside wall s.
    const b = box(doc, pts([2, 3], [4, 3], [4, 5], [2, 5]))
    expect(b.minX).toBeCloseTo(2, 9)
    expect(b.maxX).toBeCloseTo(4.075, 9)
  })

  it('an edge that only nearly lines up (more than 1 cm off) is left alone', () => {
    const walls = Object.values(house().walls)
    expect(edgeGrowth(walls, { x: 0.02, z: 3 }, { x: 0.02, z: 5 })).toBe(0)
    expect(edgeGrowth(walls, { x: 0.005, z: 3 }, { x: 0.005, z: 5 })).toBe(0.075)
  })

  it('a balcony covers no room; a floor inside a room does', () => {
    const rooms = [{ polygon: pts([0, 0], [4, 0], [4, 3], [0, 3]) }]
    expect(overlapsRoom(rooms, pts([0, 3], [4, 3], [4, 4.5], [0, 4.5]))).toBe(false)
    expect(overlapsRoom(rooms, pts([1, 1], [2, 1], [2, 2], [1, 2]))).toBe(true)
    // A floor larger than the room, around it, covers it.
    expect(overlapsRoom(rooms, pts([-1, -1], [5, -1], [5, 4], [-1, 4]))).toBe(true)
    // The exact room outline.
    expect(overlapsRoom(rooms, pts([0, 0], [4, 0], [4, 3], [0, 3]))).toBe(true)
  })
})
