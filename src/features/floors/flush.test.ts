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
    expect(b.minX).toBeCloseTo(-0.077, 9)
    expect(b.maxX).toBeCloseTo(4.077, 9)
    // The edge along the wall stays on its line, hidden in the wall; the far edge stays put.
    expect(b.minZ).toBeCloseTo(3, 9)
    expect(b.maxZ).toBeCloseTo(5, 9)
  })

  it('wound the other way round, the same', () => {
    const b = box(house(), pts([0, 5], [4, 5], [4, 3], [0, 3]))
    expect([b.minX, b.maxX]).toEqual([expect.closeTo(-0.077, 9), expect.closeTo(4.077, 9)])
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
    expect(b.minX).toBeCloseTo(7.923, 9)
  })

  it('a partition meeting the outer wall in a T does not pull the floor edge out', () => {
    const doc = house()
    doc.walls.p = { ...doc.walls.n, id: 'p', a: { x: 2, z: 0 }, b: { x: 2, z: 3 } }
    // The terrace edge x = 2 carries on the partition's line, but the partition ends inside wall s.
    const b = box(doc, pts([2, 3], [4, 3], [4, 5], [2, 5]))
    expect(b.minX).toBeCloseTo(2, 9)
    expect(b.maxX).toBeCloseTo(4.077, 9)
  })

  it('an edge that only nearly lines up (more than 1 cm off) is left alone', () => {
    const walls = Object.values(house().walls)
    expect(edgeGrowth(walls, { x: 0.02, z: 3 }, { x: 0.02, z: 5 })).toBe(0)
    expect(edgeGrowth(walls, { x: 0.005, z: 3 }, { x: 0.005, z: 5 })).toBeCloseTo(0.077, 9)
  })

  it('gives exact vertices: only the grown edges move, the corners slide along the edges beside them', () => {
    const out = flushOutline(house(), 'ground', pts([0, 3], [4, 3], [4, 5], [0, 5]))
    const r = (v: number) => Math.round(v * 1e6) / 1e6
    expect(out.map((p) => [r(p.x), r(p.z)])).toEqual([
      [-0.077, 3],
      [4.077, 3],
      [4.077, 5],
      [-0.077, 5],
    ])
  })

  it('a slanted far edge keeps its line while the side edge moves out along it', () => {
    // The far edge runs from (4, 5) to (0, 6): the grown side x = 0 meets it further along its own line.
    const out = flushOutline(house(), 'ground', pts([0, 3], [4, 3], [4, 5], [0, 6]))
    const far = out.find((p) => p.z > 5.5)!
    expect(far.x).toBeCloseTo(-0.077, 9)
    // Still on the line through (4, 5) and (0, 6): z = 6 - x / 4.
    expect(far.z).toBeCloseTo(6 + 0.077 / 4, 9)
  })

  it('an edge that carries on one wall but lies along the next one in line stays (the house at (-3, 3))', () => {
    const doc = docWith({ a: [-3, 1, -3, 3], b: [-3, 3, -3, 5] })
    expect(edgeGrowth(Object.values(doc.walls), { x: -3, z: 3 }, { x: -3, z: 5 })).toBe(0)
    // Past the end of b it grows.
    expect(edgeGrowth(Object.values(doc.walls), { x: -3, z: 5 }, { x: -3, z: 7 })).toBeCloseTo(0.077, 9)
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
