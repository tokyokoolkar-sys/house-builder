import { describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { FloorShape, HouseDoc, Railing, Vec2, Wall } from '../../core/types'
import { freeEdgeRailings, freeRuns, snapRailingPoint, SNAP_CORNER } from './railingPlace'

const square = (size: number): Vec2[] => [
  { x: 0, z: 0 },
  { x: size, z: 0 },
  { x: size, z: size },
  { x: 0, z: size },
]

function floorOf(nodes: Vec2[], height = 0): FloorShape {
  return { id: 'f', levelId: GROUND_LEVEL_ID, nodes, finish: { kind: 'oak', color: 'chalk' }, height, sideFinish: { kind: 'plaster', color: 'chalk' } }
}

function wallAlong(id: string, a: Vec2, b: Vec2): Wall {
  return { id, levelId: GROUND_LEVEL_ID, a, b, bulge: 0, finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } } }
}

function houseWith(floor: FloorShape, extra: Partial<HouseDoc> = {}): HouseDoc {
  return { ...emptyDoc(), floors: { f: floor }, ...extra }
}

describe('freeRuns', () => {
  it('is the whole outline as one open polyline when no wall or railing runs along it', () => {
    const chains = freeRuns(houseWith(floorOf(square(4))), GROUND_LEVEL_ID, square(4))
    expect(chains).toHaveLength(1)
    expect(chains[0]).toHaveLength(5)
  })

  it('leaves out an edge that a wall of the level runs along', () => {
    const doc = houseWith(floorOf(square(4)), { walls: { w: wallAlong('w', { x: 0, z: 0 }, { x: 4, z: 0 }) } })
    const chains = freeRuns(doc, GROUND_LEVEL_ID, square(4))
    expect(chains).toHaveLength(1)
    // Three free edges: from (4,0) round to (0,0).
    expect(chains[0][0]).toEqual({ x: 4, z: 0 })
    expect(chains[0].at(-1)).toEqual({ x: 0, z: 0 })
  })

  it('leaves out an edge that a railing already runs along', () => {
    const railing: Railing = { id: 'r', levelId: GROUND_LEVEL_ID, nodes: [{ x: 4, z: 0 }, { x: 4, z: 4 }], kind: 'bars', height: 1, finish: { kind: 'metal', color: 'ink' } }
    const doc = houseWith(floorOf(square(4)), { railings: { r: railing } })
    const chains = freeRuns(doc, GROUND_LEVEL_ID, square(4))
    expect(chains.some((chain) => chain.every((p) => p.x === 4))).toBe(false)
    expect(chains.flat().length).toBeGreaterThan(0)
  })
})

describe('freeRuns: a run through the first corner is one run', () => {
  it('a 4 x 3 outline with a wall on edge 1 only: free edges 2, 3 and 0 come back as one run', () => {
    const outline = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }, { x: 0, z: 3 }]
    const wall: Wall = { id: 'w', levelId: GROUND_LEVEL_ID, a: { x: 4, z: 0 }, b: { x: 4, z: 3 }, bulge: 0, finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } } }
    const runs = freeRuns(houseWith(floorOf(outline), { walls: { w: wall } }), GROUND_LEVEL_ID, outline)
    expect(runs).toHaveLength(1)
    expect(runs[0]).toEqual([{ x: 4, z: 3 }, { x: 0, z: 3 }, { x: 0, z: 0 }, { x: 4, z: 0 }])
  })
})

describe('freeEdgeRailings', () => {
  it('adds bars on a platform, at the platform top', () => {
    const doc = houseWith(floorOf(square(4), 1.2))
    const made = freeEdgeRailings(doc, { kind: 'floor', id: 'f' }, () => 'new')
    expect(made).toHaveLength(1)
    expect(made[0]).toMatchObject({ kind: 'bars', base: 1.2, levelId: GROUND_LEVEL_ID })
  })

  it('adds nothing once every edge is walled', () => {
    const corners = square(4)
    const walls: Record<string, Wall> = {}
    corners.forEach((p, i) => {
      const id = 'w' + i
      walls[id] = wallAlong(id, p, corners[(i + 1) % 4])
    })
    const doc = houseWith(floorOf(square(4)), { walls })
    expect(freeEdgeRailings(doc, { kind: 'floor', id: 'f' }, () => 'new')).toEqual([])
  })
})

describe('snapRailingPoint', () => {
  const doc = houseWith(floorOf(square(4)))

  it('snaps to a corner within reach', () => {
    expect(snapRailingPoint({ x: 0.1, z: 0.05 }, doc, GROUND_LEVEL_ID)).toEqual({ x: 0, z: 0 })
  })

  it('snaps to the nearest point of an edge within reach', () => {
    const p = snapRailingPoint({ x: 2, z: 0.1 }, doc, GROUND_LEVEL_ID)
    expect(p.x).toBeCloseTo(2)
    expect(p.z).toBeCloseTo(0)
  })

  it('leaves a point out of reach where it is', () => {
    const far = { x: 10, z: 10 }
    expect(Math.hypot(far.x, far.z)).toBeGreaterThan(SNAP_CORNER)
    expect(snapRailingPoint(far, doc, GROUND_LEVEL_ID)).toEqual(far)
  })
})
