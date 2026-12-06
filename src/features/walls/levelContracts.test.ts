// The contracts phase A gives other features: rooms, cut height and the wall pointer, per level.
import { beforeEach, describe, expect, it } from 'vitest'
import { WALL_CUT_HEIGHT } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { HouseDoc, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { cutHeight, useCutStore } from './cutStore'
import { roomsFor } from './useRooms'
import { onActiveLevel } from './wallPointer'
import type { WallHit } from './wallMath'

const at = (x: number, z: number) => ({ x, z })
const square = (prefix: string, levelId: string, size = 4): Wall[] =>
  [at(0, 0), at(size, 0), at(size, size), at(0, size)].map((a, i, all) => ({
    id: `${prefix}${i}`,
    levelId,
    a,
    b: all[(i + 1) % 4],
    bulge: 0,
    finish: {
      left: { kind: 'plaster', color: 'chalk' },
      right: { kind: 'plaster', color: 'chalk' },
    },
  }))

/** Ground 3 m (level 1's floor at 3.2 m) with a 4 m square room; l1 2.7 m with the same square plus a 2 m one. */
function twoStoreys(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 2.7 })
  for (const wall of [...square('g', 'ground'), ...square('u', 'l1'), ...square('s', 'l1', 2)]) doc.walls[wall.id] = wall
  return doc
}

beforeEach(() => {
  useHouse.getState().load(twoStoreys())
  useUI.setState({ activeLevelId: 'ground', cutaway: 'up' })
  useCutStore.setState({ cut: new Set() })
})

describe('roomsFor per level', () => {
  it('closes rooms from one level only', () => {
    const doc = twoStoreys()
    expect(roomsFor(doc, 'ground')).toHaveLength(1)
    expect(roomsFor(doc, 'l1').length).toBeGreaterThan(1)
    expect(roomsFor(doc, 'l1').flatMap((room) => room.wallIds).every((id) => !id.startsWith('g'))).toBe(true)
  })

  it('finds nothing on a level without walls', () => {
    const doc = twoStoreys()
    doc.levels.push({ id: 'l2', height: 3 })
    expect(roomsFor(doc, 'l2')).toEqual([])
  })

  it("does not recompute one level's rooms when another level's walls change", () => {
    const doc = twoStoreys()
    const ground = roomsFor(doc, 'ground')
    const moved = structuredClone(doc)
    moved.walls.u0.bulge = 0.5
    roomsFor(moved, 'l1')
    expect(roomsFor(moved, 'ground')).toBe(ground)
  })
})

describe('cutHeight per level', () => {
  it("draws every wall at its own level's height when nothing is cut", () => {
    expect(cutHeight('g0')).toBe(3)
    expect(cutHeight('u0')).toBe(2.7)
  })

  it('cuts only the active level under Down', () => {
    useUI.setState({ cutaway: 'down' })
    expect(cutHeight('g0')).toBe(WALL_CUT_HEIGHT)
    expect(cutHeight('u0')).toBe(2.7)
    useUI.setState({ activeLevelId: 'l1' })
    expect(cutHeight('g0')).toBe(3)
    expect(cutHeight('u0')).toBe(WALL_CUT_HEIGHT)
  })

  it("cuts the camera's set only on the active level under Cutaway", () => {
    useUI.setState({ cutaway: 'cutaway', activeLevelId: 'l1' })
    useCutStore.setState({ cut: new Set(['g0', 'u0']) })
    expect(cutHeight('g0')).toBe(3)
    expect(cutHeight('u0')).toBe(WALL_CUT_HEIGHT)
    expect(cutHeight('u1')).toBe(2.7)
  })

  it('leaves everything full height under Roof off', () => {
    useUI.setState({ cutaway: 'roofOff' })
    expect(cutHeight('g0')).toBe(3)
  })
})

describe('the wall pointer per level', () => {
  const hit = (wallId: string, y: number): WallHit => ({
    wallId,
    along: 1,
    y,
    side: 'left',
    point: at(1, 0),
  })

  it('reports active-level walls with y from that level’s floor', () => {
    useUI.setState({ activeLevelId: 'l1' })
    expect(onActiveLevel(hit('u0', 4.4))).toMatchObject({
      wallId: 'u0',
      y: expect.closeTo(1.2),
    })
  })

  it('ignores walls of other levels', () => {
    useUI.setState({ activeLevelId: 'l1' })
    expect(onActiveLevel(hit('g0', 1))).toBeNull()
    useUI.setState({ activeLevelId: 'ground' })
    expect(onActiveLevel(hit('u0', 4))).toBeNull()
    expect(onActiveLevel(hit('g0', 1))).toMatchObject({ y: 1 })
  })
})
