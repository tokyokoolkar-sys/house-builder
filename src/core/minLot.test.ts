import { describe, expect, it } from 'vitest'
import { DEFAULT_SITE } from './constants'
import { DEFAULT_FINISH } from './finishes'
import { emptyDoc } from './doc'
import { builtReach, fittedLot, lotFloor, minLot, settleLot } from './minLot'
import { parseDoc } from './save'
import type { HouseDoc, Vec2, Wall } from './types'
import { newFurniture } from '../features/furniture/furnitureKinds'
import { newShape } from '../features/shapes/shapeRules'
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

describe('minLot (SPEC v19 rule 4): what the tools hold to the lot', () => {
  it('is the least lot on an empty house', () => {
    expect(builtReach(emptyDoc())).toEqual({ x: 0, z: 0 })
    expect(minLot(emptyDoc())).toEqual({ w: 10, d: 10 })
  })

  it('is the measured reach, both ways from 0, up to the half metre, with no margin', () => {
    expect(minLot(withWall(wall('w', { x: -2, z: 0 }, { x: 9, z: 0 })))).toEqual({ w: 18, d: 10 })
    expect(minLot(withWall(wall('w', { x: 0, z: -14.2 }, { x: 0, z: 3 })))).toEqual({ w: 10, d: 28.5 })
    expect(minLot(withWall(wall('w', { x: -12, z: 0 }, { x: 12, z: 0 })))).toEqual({ w: 24, d: 10 })
  })

  it('counts an arc wall by its bow, as the wall tool does', () => {
    const bent = withWall(wall('w', { x: -6, z: 0 }, { x: 6, z: 0 }, 6))
    expect(builtReach(bent).z).toBeCloseTo(6, 9)
    expect(minLot(bent)).toEqual({ w: 12, d: 12 })
  })

  it('counts centres of columns, furniture and shapes, not their bodies', () => {
    const doc = emptyDoc()
    doc.columns.c = { id: 'c', levelId: 'ground', at: { x: 12, z: 12 }, section: 'square', width: 0.3, height: 3, finish: DEFAULT_FINISH.steel() }
    doc.furniture.f = { ...newFurniture('sofa-3', { x: 12, z: 0 }, 'ground'), id: 'f' }
    doc.shapes.s = newShape('s', 'ground', 'box', 'solid', { x: -12, z: 0 })
    expect(builtReach(doc)).toEqual({ x: 12, z: 12 })
    expect(minLot(doc)).toEqual({ w: 24, d: 24 })
  })

  it('counts floor, roof and railing points, not curves or overhangs', () => {
    const doc = emptyDoc()
    doc.railings.r = { id: 'r', levelId: 'ground', nodes: [{ x: -15, z: 0 }, { x: -14, z: 0 }], kind: 'picket', height: 1.2, finish: DEFAULT_FINISH.steel() }
    doc.floors.f = {
      id: 'f',
      levelId: 'ground',
      nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }],
      bulges: [0, 2, 0, 0],
      finish: DEFAULT_FINISH.floor('lawn'),
      height: 0,
      sideFinish: DEFAULT_FINISH.wall(),
    }
    expect(builtReach(doc)).toEqual({ x: 15, z: 4 })
  })

  it('leaves out repeat copies', () => {
    const doc = withWall(wall('w', { x: 6, z: 0 }, { x: 8, z: 0 }))
    doc.repeats.p = { id: 'p', members: [{ kind: 'wall', id: 'w' }], along: { x: 3, y: 0, z: 0 }, count: 4 }
    expect(builtReach(doc).x).toBe(8)
  })
})

describe('settleLot: what the Lot card may set', () => {
  it('holds each side in the smallest lot..60, on the 0.5 m steps', () => {
    expect(settleLot(emptyDoc(), { w: 4, d: 100 })).toEqual({ w: 10, d: 60 })
    expect(settleLot(emptyDoc(), { w: 20.3, d: 31.26 })).toEqual({ w: 20.5, d: 31.5 })
  })

  it('never goes below what the tools hold to the lot', () => {
    const doc = withWall(wall('w', { x: -2, z: 0 }, { x: 9, z: 0 }), { w: 30, d: 30 })
    expect(settleLot(doc, { w: 12, d: 12 })).toEqual({ w: 18, d: 12 })
  })

  it('sets a lot raised to 30 back to 24 for a house reaching 12', () => {
    const doc = withWall(wall('w', { x: -12, z: 0 }, { x: 12, z: 0 }), { w: 30, d: 30 })
    expect(settleLot(doc, { w: 24 })).toEqual({ w: 24, d: 30 })
  })

  it('ignores a side given as no number', () => {
    const doc = withWall(wall('w', { x: 0, z: 0 }, { x: 3, z: 0 }), { w: 30, d: 30 })
    expect(settleLot(doc, { w: Number.NaN })).toEqual({ w: 30, d: 30 })
    expect(settleLot(doc, {})).toEqual({ w: 30, d: 30 })
  })

  it('has a lower bound never above the lot as it is', () => {
    // An old house reaching past its 24 m lot: "Smallest" shows the lot, not more.
    const doc = withWall(wall('w', { x: -15, z: 0 }, { x: 15, z: 0 }))
    expect(minLot(doc).w).toBe(30)
    expect(lotFloor(doc)).toEqual({ w: 24, d: 10 })
    expect(settleLot(doc, { w: 20 })).toEqual({ w: 24, d: 24 })
  })
})

describe('fittedLot: the lot a loaded v15 house gets', () => {
  it('keeps a lot what is built stays on, even to its edge', () => {
    const doc = withWall(wall('w', { x: -12, z: 0 }, { x: 12, z: -12 }))
    expect(fittedLot(doc, doc.lot)).toEqual({ w: 24, d: 24 })
  })

  it('grows a side a measured point lies strictly past, to the smallest lot, at most 60', () => {
    expect(fittedLot(withWall(wall('w', { x: 0, z: 0 }, { x: 9, z: 0 })), { w: 10, d: 10 })).toEqual({ w: 18, d: 10 })
    expect(fittedLot(withWall(wall('w', { x: 0, z: 0 }, { x: 40, z: 0 })), { w: 10, d: 10 })).toEqual({ w: 60, d: 10 })
  })
})

describe('the reference houses (SPEC v19: every old house draws exactly as before)', () => {
  // v19 is checked on its own 30 x 40 lot below: it does not fit 24 m, and it is saved as v15 content, so no v14 round trip.
  // v21 is saved as v16 content (its glass and its deck), so it has no v14 round trip either: it is checked just below.
  // optical-glass is v19 content (glass blocks, a hung wall, a glass floor) on its own 23.5 x 10.5 lot: checked below too.
  it.each(Object.entries(referenceHouses()).filter(([name]) => name !== 'v19' && name !== 'v21' && name !== 'optical-glass'))('%s fits the 24 m lot and comes back from a v14 save unchanged, on it', (_name, house) => {
    expect(fittedLot(house, { w: 24, d: 24 })).toEqual({ w: 24, d: 24 })
    const old: Record<string, unknown> = { ...house, version: 14 }
    delete old.lot
    const read = parseDoc(JSON.stringify(old))
    // Every reference house reads back (the parapet hotfix lets a railing stand on a roof's top).
    expect(read).not.toBeInstanceOf(Error)
    if (read instanceof Error) return
    expect(read).toEqual({ ...house, version: 25, lot: { w: 24, d: 24 }, site: DEFAULT_SITE })
  })

  it('v21 fits the 24 m lot and reads back as the version 16 save it is', () => {
    const house = referenceHouses().v21
    expect(fittedLot(house, { w: 24, d: 24 })).toEqual({ w: 24, d: 24 })
    expect(parseDoc(JSON.stringify(house))).not.toBeInstanceOf(Error)
  })

  it('optical-glass keeps its own 23.5 x 10.5 lot and reads back as the version 19 save it is', () => {
    const house = referenceHouses()['optical-glass']
    expect(fittedLot(house, house.lot)).toEqual({ w: 23.5, d: 10.5 })
    expect(parseDoc(JSON.stringify(house))).toEqual(house)
  })

  it('v19 is built on its own 30 x 40 lot: the lot is what it fits, and it does not fit 24 m', () => {
    const house = referenceHouses().v19
    expect(house.lot).toEqual({ w: 30, d: 40 })
    expect(minLot(house)).toEqual({ w: 30, d: 40 })
    expect(fittedLot(house, house.lot)).toEqual({ w: 30, d: 40 })
    expect(minLot(house).d).toBeGreaterThan(24)
  })
})