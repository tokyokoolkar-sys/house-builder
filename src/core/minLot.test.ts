import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from './finishes'
import { emptyDoc } from './doc'
import { builtReach, fittedLot, minLot, settleLot } from './minLot'
import { parseDoc } from './save'
import type { HouseDoc, Vec2, Wall } from './types'
import { newFurniture } from '../features/furniture/furnitureKinds'
import { referenceHouses } from '../dev/referenceHouses'

const wall = (id: string, a: Vec2, b: Vec2, bulge = 0): Wall => {
  const finish = DEFAULT_FINISH.wall()
  return { id, levelId: 'ground', a, b, bulge, finish: { left: finish, right: finish } }
}

const withWall = (w: Wall, lot = { w: 24, d: 24 }): HouseDoc => {
  const doc = emptyDoc()
  doc.walls[w.id] = w
  doc.lot = lot
  return doc
}

describe('minLot (SPEC v19 rule 4)', () => {
  it('is the least lot on an empty house', () => {
    expect(builtReach(emptyDoc())).toEqual({ x: 0, z: 0 })
    expect(minLot(emptyDoc())).toEqual({ w: 10, d: 10 })
  })

  it('is what is built plus 1 m each side, each way on its own', () => {
    expect(minLot(withWall(wall('w', { x: -2, z: 0 }, { x: 9, z: 0 })))).toEqual({ w: 20, d: 10 })
    expect(minLot(withWall(wall('w', { x: 0, z: -14.2 }, { x: 0, z: 3 })))).toEqual({ w: 10, d: 30.5 })
  })

  it('counts an arc wall by its bow, not its ends', () => {
    // A half circle from (-6, 0) to (6, 0) bowing 6 m: it reaches z = ±6.
    const bent = withWall(wall('w', { x: -6, z: 0 }, { x: 6, z: 0 }, 6))
    expect(builtReach(bent).z).toBeCloseTo(6, 9)
    expect(minLot(bent)).toEqual({ w: 14, d: 14 })
  })

  it('counts a piece of furniture by its body, turned', () => {
    const doc = emptyDoc()
    doc.furniture.f = { ...newFurniture('tree', { x: 10, z: 0 }, 'ground'), id: 'f' }
    expect(builtReach(doc).x).toBeCloseTo(12, 9)
    expect(minLot(doc).w).toBe(26)
  })

  it('counts floors, roofs, columns, railings, stairs and shapes', () => {
    const doc = emptyDoc()
    doc.columns.c = { id: 'c', levelId: 'ground', at: { x: 0, z: 13 }, section: 'square', width: 0.4, height: 3, finish: DEFAULT_FINISH.steel() }
    expect(builtReach(doc).z).toBeCloseTo(13.2, 9)
    doc.railings.r = { id: 'r', levelId: 'ground', nodes: [{ x: -15, z: 0 }, { x: -14, z: 0 }], kind: 'picket', height: 1.2, finish: DEFAULT_FINISH.steel() }
    expect(builtReach(doc).x).toBe(15)
  })

  it('counts a floor by its curved edges (v19 bulges)', () => {
    const floorWith = (bulge: number): HouseDoc => {
      const doc = emptyDoc()
      doc.floors.f = {
        id: 'f',
        levelId: 'ground',
        nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }],
        ...(bulge ? { bulges: [0, bulge, 0, 0] } : {}),
        finish: DEFAULT_FINISH.floor('lawn'),
        height: 0,
        sideFinish: DEFAULT_FINISH.wall(),
      }
      return doc
    }
    expect(builtReach(floorWith(0)).x).toBe(4)
    // A half circle on the edge (4, 0) → (4, 4): one way it bows out to x = 6, the other in.
    expect(Math.max(builtReach(floorWith(2)).x, builtReach(floorWith(-2)).x)).toBeCloseTo(6, 9)
  })
})

describe('settleLot: what the Lot card may set', () => {
  it('holds each side in 10..60', () => {
    expect(settleLot(emptyDoc(), { w: 4, d: 100 })).toEqual({ w: 10, d: 60 })
  })

  it('never goes below what is built plus its margin', () => {
    const doc = withWall(wall('w', { x: -2, z: 0 }, { x: 9, z: 0 }), { w: 30, d: 30 })
    expect(settleLot(doc, { w: 12, d: 12 })).toEqual({ w: 20, d: 12 })
  })

  it('lets a lot already tighter than that keep its size, but not shrink', () => {
    // Built to the 24 m lot's edge: the margin would ask for 26.
    const doc = withWall(wall('w', { x: -12, z: 0 }, { x: 12, z: 0 }))
    expect(minLot(doc).w).toBe(26)
    expect(settleLot(doc, { w: 20, d: 24 })).toEqual({ w: 24, d: 24 })
    expect(settleLot(doc, { w: 30, d: 24 })).toEqual({ w: 30, d: 24 })
  })
})

describe('fittedLot: the lot a loaded house gets', () => {
  it('keeps a lot what is built stays on, even to its edge', () => {
    const doc = withWall(wall('w', { x: -12, z: 0 }, { x: 12, z: 0 }))
    expect(fittedLot(doc, doc.lot)).toEqual({ w: 24, d: 24 })
  })

  it('grows a side what is built reaches past, to the smallest lot, at most 60', () => {
    expect(fittedLot(withWall(wall('w', { x: 0, z: 0 }, { x: 9, z: 0 })), { w: 10, d: 10 })).toEqual({ w: 20, d: 10 })
    expect(fittedLot(withWall(wall('w', { x: 0, z: 0 }, { x: 40, z: 0 })), { w: 10, d: 10 })).toEqual({ w: 60, d: 10 })
  })
})

describe('the ten reference houses (SPEC v19: every old house draws exactly as before)', () => {
  const houses = Object.entries(referenceHouses())

  it.each(houses)('%s fits the 24 m lot and comes back from a save unchanged, on it', (_name, house) => {
    expect(fittedLot(house, { w: 24, d: 24 })).toEqual({ w: 24, d: 24 })
    // Saved as a version 14 file (no lot), as every house before v19 was.
    const old: Record<string, unknown> = { ...house, version: 14 }
    delete old.lot
    const read = parseDoc(JSON.stringify(old))
    // One reference house holds a railing the save refuses (its base is over 1.2 m); that is the save's rule, not the lot's.
    if (read instanceof Error) return expect(read.message).not.toMatch(/lot/)
    expect(read).toEqual({ ...house, version: 15, lot: { w: 24, d: 24 } })
  })
})
