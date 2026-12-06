import { describe, expect, it } from 'vitest'
import { pointInPolygon } from '../../core/geometry'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { HouseDoc, RoomFinish, Vec2, Wall } from '../../core/types'
import { docWith } from '../walls/testDocs'
import { interiorPoint, roomLook, slabEdgeFinish } from './roomFinishes'
import { roomsFor } from '../walls/useRooms'

const sq = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]

describe('interiorPoint', () => {
  it('is inside a convex room', () => {
    const polygon = sq(0, 0, 4, 2)
    expect(pointInPolygon(interiorPoint(polygon), polygon)).toBe(true)
  })

  it('is inside an L-shaped room whose centroid is not', () => {
    // The L's corner square is cut away from the bounding box's middle.
    const polygon: Vec2[] = [
      { x: 0, z: 0 },
      { x: 10, z: 0 },
      { x: 10, z: 1 },
      { x: 1, z: 1 },
      { x: 1, z: 10 },
      { x: 0, z: 10 },
    ]
    expect(pointInPolygon(interiorPoint(polygon), polygon)).toBe(true)
  })

  it('is inside a U with its open side up', () => {
    const polygon: Vec2[] = [
      { x: 0, z: 0 },
      { x: 9, z: 0 },
      { x: 9, z: 9 },
      { x: 6, z: 9 },
      { x: 6, z: 3 },
      { x: 3, z: 3 },
      { x: 3, z: 9 },
      { x: 0, z: 9 },
    ]
    expect(pointInPolygon(interiorPoint(polygon), polygon)).toBe(true)
  })
})

const wallsOf = (levelId: string, [x0, z0, x1, z1]: [number, number, number, number]): Wall[] =>
  sq(x0, z0, x1, z1).map((a, i, ring) => ({
    id: `${levelId}${i}`,
    levelId,
    a,
    b: ring[(i + 1) % 4],
    bulge: 0,
    finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() },
  }))

const pinned = (id: string, at: Vec2): RoomFinish => ({
  id,
  levelId: 'ground',
  at,
  floor: { kind: 'tile', color: 'sand' },
  ceiling: { kind: 'wood', color: 'olive' },
})

/** A ground room of 8 x 8, and above it a room that overlaps its east half and reaches out of it. */
function house(finishes: RoomFinish[]): HouseDoc {
  const doc = docWith({})
  doc.levels = [
    { id: 'ground', height: 3 },
    { id: 'l1', height: 3 },
  ]
  for (const wall of [...wallsOf('ground', [-4, -4, 4, 4]), ...wallsOf('l1', [0, -2, 12, 2])]) doc.walls[wall.id] = wall
  for (const finish of finishes) doc.rooms[finish.id] = finish
  return doc
}

describe('roomLook', () => {
  it('is the room finish pinned in it', () => {
    const doc = house([pinned('f', { x: 1, z: 1 })])
    const [room] = roomsFor(doc, 'ground')
    expect(roomLook(doc, 'ground', room)).toEqual({
      floor: { kind: 'tile', color: 'sand' },
      ceiling: { kind: 'wood', color: 'olive' },
    })
  })

  it('is oak under chalk for a room with none', () => {
    const doc = house([])
    const [room] = roomsFor(doc, 'ground')
    expect(roomLook(doc, 'ground', room)).toEqual({ floor: DEFAULT_FINISH.floor('oak'), ceiling: DEFAULT_FINISH.wall() })
  })
})

describe('slabEdgeFinish', () => {
  const upper = sq(0, -2, 12, 2)

  it("is the ceiling of the room below that holds a point of the upper room", () => {
    expect(slabEdgeFinish(house([pinned('f', { x: -2, z: 0 })]), 'l1', upper)).toEqual({ kind: 'wood', color: 'olive' })
  })

  it('is chalk when the room below has no finish', () => {
    expect(slabEdgeFinish(house([]), 'l1', upper)).toEqual(DEFAULT_FINISH.wall())
  })

  it('ignores a finish pinned where no room stands', () => {
    expect(slabEdgeFinish(house([pinned('f', { x: 30, z: 30 })]), 'l1', upper)).toEqual(DEFAULT_FINISH.wall())
  })

  it('is chalk when the point lies over no room below', () => {
    const away = sq(20, 20, 24, 24)
    expect(slabEdgeFinish(house([pinned('f', { x: 1, z: 1 })]), 'l1', away)).toEqual(DEFAULT_FINISH.wall())
  })

  it('is chalk on the ground, which has no level below', () => {
    expect(slabEdgeFinish(house([]), 'ground', upper)).toEqual(DEFAULT_FINISH.wall())
  })
})
