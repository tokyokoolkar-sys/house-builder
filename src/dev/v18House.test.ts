import { describe, expect, it } from 'vitest'
import { parseDoc } from '../core/save'
import type { HouseDoc } from '../core/types'
import { clashesOf } from '../features/furniture/clashes'
import { referenceHouses } from './referenceHouses'

describe('the v18 reference house', () => {
  const doc = referenceHouses().v18
  const levelId = doc.levels[0].id
  const pieces = Object.values(doc.furniture)
  const kinds = new Set(pieces.map((p) => p.kind))

  it('comes after v17, and v19 comes after it', () => {
    const keys = Object.keys(referenceHouses())
    expect(keys[keys.indexOf('v17') + 1]).toBe('v18')
    expect(keys.at(-2)).toBe('v19')
  })

  it('saves and loads as the same document', () => {
    expect(parseDoc(JSON.stringify(doc))).toEqual(doc)
  })

  it('has at least 20 pieces, and each kind of its rooms', () => {
    expect(pieces.length).toBeGreaterThanOrEqual(20)
    for (const kind of ['bed-queen', 'bedside-table', 'wardrobe', 'wc', 'basin', 'shower', 'washing-machine', 'kitchen-run', 'wall-cabinet', 'fridge', 'dining-table-6', 'dining-chair', 'sofa-3', 'sofa-l', 'coffee-table', 'tv-unit', 'bookshelf']) {
      expect(kinds.has(kind as never), kind).toBe(true)
    }
  })

  it('has one mirrored piece, the L-sofa', () => {
    const mirrored = pieces.filter((p) => p.mirrored)
    expect(mirrored.map((p) => p.kind)).toEqual(['sofa-l'])
  })

  it('has pieces at angles that are not a multiple of 90°, and one with its own finish', () => {
    expect(pieces.some((p) => p.rotationDeg % 90 !== 0)).toBe(true)
    expect(pieces.filter((p) => p.finish)).toHaveLength(1)
  })

  it('has a sink and a hob on the kitchen run', () => {
    const run = pieces.find((p) => p.kind === 'kitchen-run')!
    expect(run.width).toBe(3)
    expect(run.marks?.map((m) => m.kind)).toEqual(['sink', 'hob'])
  })

  it('has no red body and no red zone on Clearances', () => {
    const clashes = clashesOf(doc, levelId)
    expect([...clashes.bodies]).toEqual([])
    expect([...clashes.zones.values()].every((sides) => sides.size === 0)).toBe(true)
  })

  it('is built the same every time', () => {
    // Walls take fresh ids from insertWalls, as in the other reference houses; the rest has the counter's ids.
    const counted = (house: HouseDoc) =>
      JSON.stringify({
        ...house,
        walls: Object.values(house.walls).map((wall) => ({ ...wall, id: '' })),
        openings: Object.values(house.openings).map((o) => ({ ...o, wallId: '' })),
      })
    expect(counted(referenceHouses().v18)).toBe(counted(doc))
  })
})
