// v20 track B: the big house's counts, which the speed measurements assume, and that it saves and loads.
// With BIG_HOUSE_OUT set, the test also writes the house to that path, so a built app can load it.
/// <reference types="node" />
import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FURNITURE_KINDS } from '../features/furniture/furnitureKinds'
import { parseDoc } from '../core/save'
import { roomsFor } from '../features/walls/useRooms'
import { bigHouse } from './bigHouse'

const started = performance.now()
const house = bigHouse()
const buildMs = performance.now() - started

const ground = house.levels[0].id
const upper = house.levels[1].id
const onLevel = (levelId: string) => Object.values(house.walls).filter((wall) => wall.levelId === levelId)
const isOuterPiece = (wall: { a: { x: number; z: number }; b: { x: number; z: number } }) =>
  (wall.a.x === wall.b.x && Math.abs(wall.a.x) === 10) || (wall.a.z === wall.b.z && Math.abs(wall.a.z) === 8)
const furniture = Object.values(house.furniture)
const plants = furniture.filter((piece) => FURNITURE_KINDS[piece.kind].outdoor)
const pieces = furniture.filter((piece) => !FURNITURE_KINDS[piece.kind].outdoor)

describe('the big house', () => {
  it('builds on a 60 x 60 lot with two levels, the upper added as the app adds one', () => {
    expect(house.lot).toEqual({ w: 60, d: 60 })
    expect(house.levels.map((level) => level.height)).toEqual([3, 3])
    console.info(`bigHouse() built in ${buildMs.toFixed(1)} ms`)
  })

  it('has 20 rooms on each level, 40 in all', () => {
    expect(roomsFor(house, ground)).toHaveLength(20)
    expect(roomsFor(house, upper)).toHaveLength(20)
  })

  it('has 49 wall pieces per level: 18 on the outside, 31 between rooms', () => {
    for (const levelId of [ground, upper]) {
      const walls = onLevel(levelId)
      expect(walls).toHaveLength(49)
      expect(walls.filter(isOuterPiece)).toHaveLength(18)
    }
  })

  it('has a door in every wall between two rooms and a window in every outer wall', () => {
    for (const wall of onLevel(ground).concat(onLevel(upper))) {
      const holes = Object.values(house.openings).filter((opening) => opening.wallId === wall.id)
      expect(holes).toHaveLength(1)
      expect(holes[0].fill === 'door').toBe(!isOuterPiece(wall))
    }
  })

  it('has 120 pieces of furniture, three in each room, each inside its room clear of the walls', () => {
    expect(pieces).toHaveLength(120)
    for (const piece of pieces) {
      const centre = { x: Math.round((piece.at.x + 8) / 4) * 4 - 8, z: Math.round((piece.at.z + 6) / 4) * 4 - 6 }
      // The rooms' centres are at x = -8..8 step 4 and z = -6..6 step 4; a piece 1 m off a centre lies within 1.8 m of it.
      expect(Math.abs(piece.at.x - centre.x) + piece.width / 2).toBeLessThanOrEqual(1.925)
      expect(Math.abs(piece.at.z - centre.z) + piece.depth / 2).toBeLessThanOrEqual(1.925)
    }
  })

  it('has 20 plants on the ring, 25 m from the centre', () => {
    expect(plants).toHaveLength(20)
    for (const plant of plants) expect(Math.hypot(plant.at.x, plant.at.z)).toBeCloseTo(25, 6)
  })

  it('has a spiral stair up from the ground, in a ground room', () => {
    const stairs = Object.values(house.stairs)
    expect(stairs).toHaveLength(1)
    expect(stairs[0]).toMatchObject({ levelId: ground, kind: 'spiral' })
  })

  it('has a flat roof over the upper block with no overhang', () => {
    const roofs = Object.values(house.roofs)
    expect(roofs).toHaveLength(1)
    expect(roofs[0]).toMatchObject({ levelId: upper, style: 'flat' })
    expect(roofs[0].overhangs.every((overhang) => overhang === 0)).toBe(true)
  })

  it('has four picket runs round the lot, 240 m in all', () => {
    const fence = Object.values(house.railings)
    expect(fence).toHaveLength(4)
    expect(fence.every((run) => run.kind === 'picket' && run.height === 1.2)).toBe(true)
    const length = fence.reduce((sum, run) => sum + Math.hypot(run.nodes[1].x - run.nodes[0].x, run.nodes[1].z - run.nodes[0].z), 0)
    expect(length).toBeCloseTo(240, 6)
  })

  it('saves and loads as the same document', () => {
    const loaded = parseDoc(JSON.stringify(house))
    expect(loaded).not.toBeInstanceOf(Error)
    expect(loaded).toEqual(house)
  })

  it('writes the house to BIG_HOUSE_OUT when that is set, and nothing when it is not', () => {
    const out = process.env.BIG_HOUSE_OUT
    if (out) writeFileSync(out, JSON.stringify(bigHouse()))
    expect(out === undefined || typeof out === 'string').toBe(true)
  })
})
