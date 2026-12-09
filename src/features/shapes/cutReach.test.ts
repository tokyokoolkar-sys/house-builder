import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { FloorShape, FreeShape, HouseDoc } from '../../core/types'
import { newRoof } from '../roofs/room'
import { docWith } from '../walls/testDocs'
import { reachesRoofOrSlab } from './cutReach'
import { newShape } from './shapeRules'

const square = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }]

/** A 4 × 4 room on each of two 3 m levels: the upper slab hangs from 3 to 3.2 m. */
function house(): HouseDoc {
  const ends: Record<string, [number, number, number, number]> = { n: [0, 0, 4, 0], e: [4, 0, 4, 4], s: [4, 4, 0, 4], w: [0, 4, 0, 0] }
  const doc = docWith(ends)
  doc.levels.push({ id: 'up', height: 3 })
  for (const wall of Object.values(doc.walls)) doc.walls[`up-${wall.id}`] = { ...structuredClone(wall), id: `up-${wall.id}`, levelId: 'up' }
  return doc
}

/** A 1 m cut with its bottom `lift` above the ground. */
const cut = (lift: number, patch: Partial<FreeShape> = {}): FreeShape => ({ ...newShape('c', 'ground', 'box', 'cut', { x: 2, z: 2 }), lift, ...patch })

const flat = (levelId: string, height: number): FloorShape => ({
  id: 'f',
  levelId,
  nodes: square.map(({ x, z }) => ({ x: x + 6, z })),
  height,
  finish: { kind: 'oak', color: 'oak' } as never,
  sideFinish: { kind: 'plaster', color: 'chalk' },
})

describe('whether a cut reaches what cuts leave whole', () => {
  it('does where it overlaps a room’s slab above the ground, and not where it only touches', () => {
    const doc = house()
    expect(reachesRoofOrSlab(doc, cut(2.5))).toBe(true)
    expect(reachesRoofOrSlab(doc, cut(2))).toBe(false)
    expect(reachesRoofOrSlab(doc, cut(0))).toBe(false)
  })

  it('does not for a solid', () => {
    expect(reachesRoofOrSlab(house(), cut(2.5, { mode: 'solid' }))).toBe(false)
  })

  it('does where it overlaps a flat drawn floor of an upper level, but not a ground floor or a platform up there', () => {
    const beside = cut(2.5, { at: { x: 8, z: 2 } })
    const doc = house()
    expect(reachesRoofOrSlab(doc, beside)).toBe(false)
    doc.floors.f = flat('up', 0)
    expect(reachesRoofOrSlab(doc, beside)).toBe(true)
    // A platform stands on the level (3.2 m up) and cuts carve it.
    doc.floors.f = flat('up', 0.4)
    expect(reachesRoofOrSlab(doc, beside)).toBe(false)
    doc.floors.f = flat('ground', 0)
    expect(reachesRoofOrSlab(doc, cut(0, { at: { x: 8, z: 2 } }))).toBe(false)
  })

  it('does where it overlaps a roof', () => {
    const doc = emptyDoc()
    doc.roofs.r = newRoof(
      'r',
      { nodes: square, bulges: [0, 0, 0, 0] },
      { levelId: 'ground', style: 'flat', pitchDeg: 35, pitchDegB: 35, ridgeAlongFirstEdge: true, overhang: 0, baseOffset: 0, slabThickness: 0.2 },
    )
    expect(reachesRoofOrSlab(doc, cut(2.8))).toBe(true)
    expect(reachesRoofOrSlab(doc, cut(0))).toBe(false)
  })
})
