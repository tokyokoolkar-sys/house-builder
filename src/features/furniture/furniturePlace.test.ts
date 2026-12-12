import { describe, expect, it } from 'vitest'
import type { Furniture, HouseDoc, Vec2 } from '../../core/types'
import { docWith } from '../walls/testDocs'
import { snapPlacement, snapWithTurn, turnMemoryOf, type Placed } from './furniturePlace'
import { furnitureCorners } from './furniturePose'

// Walls: n runs along +x from (0, 0) to (4, 0), w along +z from (0, 0) to (0, 3); faces 7.5 cm either side.
// A double bed is 1.2 wide and 2 deep.
const BED = { width: 1.2, depth: 2 }
const corners = (placed: Placed, size = BED) => furnitureCorners({ ...placed, ...size })
const minZ = (points: Vec2[]) => Math.min(...points.map((p) => p.z))
const minX = (points: Vec2[]) => Math.min(...points.map((p) => p.x))
const bed = (doc: HouseDoc, point: Vec2, rotationDeg = 0) => snapPlacement(doc, 'ground', 'bed-double', point, rotationDeg)

describe('placing furniture against walls (SPEC v18 rule 7)', () => {
  it('a bed near a straight wall turns to face away from it and sits flush', () => {
    const doc = docWith({ n: [0, 0, 4, 0] })
    // Below the wall (z < 0): its front must face -z, a half turn.
    const placed = bed(doc, { x: 2, z: -0.9 }, 90)
    expect(placed.snapped).toEqual({ back: 'n' })
    expect(placed.rotationDeg).toBe(180)
    expect(placed.at.x).toBeCloseTo(2, 9)
    const back = Math.max(...corners(placed).map((p) => p.z))
    expect(Math.abs(back - -0.075)).toBeLessThan(0.001)
    // Above it (z > 0) it faces +z.
    const above = bed(doc, { x: 1.5, z: 1.2 }, 90)
    expect(above.rotationDeg).toBe(0)
    expect(Math.abs(minZ(corners(above)) - 0.075)).toBeLessThan(0.001)
  })

  it('a bed in a corner is flush on both walls', () => {
    const doc = docWith({ n: [0, 0, 4, 0], w: [0, 0, 0, 3] })
    const placed = bed(doc, { x: 0.8, z: 1.1 })
    expect(placed.snapped).toEqual({ back: 'n', side: 'w' })
    expect(placed.rotationDeg).toBe(0)
    expect(Math.abs(minZ(corners(placed)) - 0.075)).toBeLessThan(0.001)
    expect(Math.abs(minX(corners(placed)) - 0.075)).toBeLessThan(0.001)
  })

  it('ignores a curved wall', () => {
    const doc = docWith({ n: [0, 0, 4, 0] })
    doc.walls.n.bulge = 0.5
    expect(bed(doc, { x: 2, z: 1.1 }, 30)).toEqual({ at: { x: 2, z: 1.1 }, rotationDeg: 30, snapped: {} })
  })

  it('does not snap to a wall 0.31 m from the back', () => {
    const doc = docWith({ n: [0, 0, 4, 0] })
    const point = { x: 2, z: 0.075 + 1 + 0.31 }
    expect(bed(doc, point)).toEqual({ at: point, rotationDeg: 0, snapped: {} })
    // 0.29 m does.
    expect(bed(doc, { x: 2, z: 0.075 + 1 + 0.29 }).snapped.back).toBe('n')
  })

  it('snaps to a low wall, and to a hidden one', () => {
    const doc = docWith({ n: [0, 0, 4, 0] })
    doc.walls.n.low = 1
    expect(bed(doc, { x: 2, z: 1.2 }).snapped.back).toBe('n')
    doc.walls.n.hidden = true
    expect(bed(doc, { x: 2, z: 1.2 }).snapped.back).toBe('n')
  })

  it('a 0.3 m thick wall: flush with its face, not its centre line', () => {
    const doc = docWith({ n: [0, 0, 4, 0] })
    doc.walls.n.thickness = 0.3
    const placed = bed(doc, { x: 2, z: 1.2 })
    expect(placed.at.z).toBeCloseTo(1.15, 6)
    expect(Math.abs(minZ(corners(placed)) - 0.15)).toBeLessThan(0.001)
  })

  it('leaves out walls of other levels', () => {
    const doc = docWith({ n: [0, 0, 4, 0] })
    doc.walls.n.levelId = 'l1'
    expect(bed(doc, { x: 2, z: 1.2 }).snapped).toEqual({})
  })

  it('a drag uses the piece\'s own size and never meets itself', () => {
    const doc = docWith({ n: [0, 0, 4, 0] })
    const self: Furniture = { id: 'me', levelId: 'ground', kind: 'bed-double', at: { x: 2, z: 1.2 }, rotationDeg: 0, width: 1.4, depth: 2.1, height: 1 }
    doc.furniture.me = self
    const placed = snapPlacement(doc, 'ground', 'bed-double', { x: 2, z: 1.2 }, 0, 'me', { size: { width: 1.4, depth: 2.1 } })
    expect(placed.snapped).toEqual({ back: 'n' })
    expect(placed.at.z).toBeCloseTo(0.075 + 1.05, 6)
  })

  it('free placement returns the input', () => {
    const doc = docWith({})
    expect(bed(doc, { x: 1.37, z: -2.11 }, 37)).toEqual({ at: { x: 1.37, z: -2.11 }, rotationDeg: 37, snapped: {} })
  })

  it('a turn of its own: the bed stays flush on its side, until it leaves that wall', () => {
    const doc = docWith({ n: [0, 0, 4, 0] })
    const turned = snapWithTurn(doc, 'ground', 'bed-double', { x: 2, z: 0.7 }, 0, { back: 'n', turnDeg: 90 })
    expect(turned.placed.rotationDeg).toBe(90)
    expect(turned.memory).toEqual({ back: 'n', turnDeg: 90 })
    expect(Math.abs(minZ(corners(turned.placed)) - 0.075)).toBeLessThan(0.001)
    const away = snapWithTurn(doc, 'ground', 'bed-double', { x: 2, z: 2.5 }, 0, turned.memory)
    expect(away.placed).toEqual({ at: { x: 2, z: 2.5 }, rotationDeg: 0, snapped: {} })
    expect(away.memory).toEqual({ back: undefined, turnDeg: 0 })
  })

  it('a placed piece the user turned starts its drag with that turn', () => {
    const doc = docWith({ n: [0, 0, 4, 0] })
    const piece: Furniture = { id: 'b', levelId: 'ground', kind: 'bed-double', at: { x: 2, z: 0.675 }, rotationDeg: 90, width: 1.2, depth: 2, height: 1 }
    expect(turnMemoryOf(doc, piece)).toEqual({ back: 'n', turnDeg: 90 })
  })
})
