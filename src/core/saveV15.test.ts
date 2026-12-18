// v19 (save v15): the lot, floor bulges, ground finishes, fences and plants (SPEC v19 rules 4-8).
import { describe, expect, it } from 'vitest'
import { DEFAULT_SITE } from './constants'
import { emptyDoc } from './doc'
import { DEFAULT_FINISH } from './finishes'
import { parseDoc } from './save'
import type { FloorShape, HouseDoc, Railing } from './types'
import { newFurniture } from '../features/furniture/furnitureKinds'
import { newShape } from '../features/shapes/shapeRules'

const wall = (x: number) => {
  const finish = DEFAULT_FINISH.wall()
  return { id: 'w', levelId: 'ground', a: { x: 0, z: 0 }, b: { x, z: 0 }, bulge: 0, finish: { left: finish, right: finish } }
}

const floor = (fields: Partial<FloorShape> = {}): FloorShape => ({
  id: 'f',
  levelId: 'ground',
  nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }],
  finish: DEFAULT_FINISH.floor('oak'),
  height: 0,
  sideFinish: DEFAULT_FINISH.wall(),
  ...fields,
})

const railing = (fields: Partial<Railing> = {}): Railing => ({
  id: 'r',
  levelId: 'ground',
  nodes: [{ x: 0, z: 0 }, { x: 3, z: 0 }],
  kind: 'bars',
  height: 1,
  finish: DEFAULT_FINISH.steel(),
  ...fields,
})

/** The house as a file without the lot field, as every save before v15 was. */
const withoutLot = (doc: object): Record<string, unknown> => {
  const copy: Record<string, unknown> = { ...doc }
  delete copy.lot
  return copy
}

const read = (value: unknown): HouseDoc => {
  const doc = parseDoc(JSON.stringify(value))
  if (doc instanceof Error) throw doc
  return doc
}

describe('the lot in the save', () => {
  it('reads an old v14 file on the 24 m lot, nothing else changed', () => {
    const house = { ...emptyDoc(), walls: { w: wall(6) } }
    expect(read(withoutLot({ ...house, version: 14 }))).toEqual({ ...house, version: 24, lot: { w: 24, d: 24 }, site: DEFAULT_SITE })
  })

  it('round-trips a v15 lot of 40 × 30', () => {
    const house = { ...emptyDoc(), walls: { w: wall(6) }, lot: { w: 40, d: 30 } }
    const once = read(house)
    expect(once.lot).toEqual({ w: 40, d: 30 })
    expect(read(once)).toEqual(once)
  })

  it('reads a v15 file with no lot as the 24 m lot', () => {
    expect(read(withoutLot(emptyDoc())).lot).toEqual({ w: 24, d: 24 })
  })

  it('grows a lot what is built reaches past, and never moves the object', () => {
    const doc = read({ ...emptyDoc(), walls: { w: wall(9) }, lot: { w: 10, d: 10 } })
    expect(doc.lot).toEqual({ w: 18, d: 10 })
    expect(doc.walls.w.b).toEqual({ x: 9, z: 0 })
  })

  it('pulls a side out of range into 10..60', () => {
    expect(read({ ...emptyDoc(), lot: { w: 100, d: 4 } }).lot).toEqual({ w: 60, d: 10 })
  })

  it('refuses a lot that is not two numbers', () => {
    expect(parseDoc(JSON.stringify({ ...emptyDoc(), lot: { w: 'big', d: 20 } }))).toBeInstanceOf(Error)
    expect(parseDoc(JSON.stringify({ ...emptyDoc(), lot: 20 }))).toBeInstanceOf(Error)
  })

  it('ignores a lot in a file older than v15', () => {
    expect(read({ ...emptyDoc(), version: 14, lot: { w: 40, d: 40 } }).lot).toEqual({ w: 24, d: 24 })
  })

  it('keeps a piece of furniture where it is, the lot grown round it', () => {
    const piece = { ...newFurniture('sofa-3', { x: 20, z: 0 }, 'ground'), id: 'p' }
    const doc = read({ ...emptyDoc(), furniture: { p: piece } })
    expect(doc.furniture.p.at).toEqual({ x: 20, z: 0 })
    // Its centre is measured, not its body.
    expect(doc.lot.w).toBe(40)
    expect(doc.lot.d).toBe(24)
  })
})

describe('floor bulges in the save', () => {
  it('round-trips them, one per edge', () => {
    const doc = read({ ...emptyDoc(), floors: { f: floor({ bulges: [0, 1, 0, -0.5] }) } })
    expect(doc.floors.f.bulges).toEqual([0, 1, 0, -0.5])
    expect(read(doc)).toEqual(doc)
  })

  it('leaves them out when every edge is straight, or none is given', () => {
    expect(read({ ...emptyDoc(), floors: { f: floor({ bulges: [0, 0, 0, 0] }) } }).floors.f).not.toHaveProperty('bulges')
    expect(read({ ...emptyDoc(), floors: { f: floor() } }).floors.f).not.toHaveProperty('bulges')
  })

  it('refuses a list of the wrong length, as a roof does', () => {
    const bad = parseDoc(JSON.stringify({ ...emptyDoc(), floors: { f: floor({ bulges: [0, 1] }) } }))
    expect(bad).toBeInstanceOf(Error)
    expect((bad as Error).message).toMatch(/floors\.f\.bulges/)
  })

  it('ignores them in a file older than v15', () => {
    expect(read({ ...emptyDoc(), version: 14, floors: { f: floor({ bulges: [0, 1, 0, 0] }) } }).floors.f).not.toHaveProperty('bulges')
  })
})

describe('ground finishes, fences and plants in the save', () => {
  it('reads the ground finishes from v15', () => {
    for (const kind of ['lawn', 'gravel', 'paving', 'deck', 'water'] as const) {
      expect(read({ ...emptyDoc(), floors: { f: floor({ finish: DEFAULT_FINISH.floor(kind) }) } }).floors.f.finish.kind).toBe(kind)
    }
    expect(parseDoc(JSON.stringify({ ...emptyDoc(), version: 14, floors: { f: floor({ finish: DEFAULT_FINISH.floor('lawn') }) } }))).toBeInstanceOf(Error)
  })

  it('reads the fences from v15, up to 1.8 m; the other kinds stop at 1.5', () => {
    for (const kind of ['picket', 'slatted', 'panel', 'wire'] as const) {
      expect(read({ ...emptyDoc(), railings: { r: railing({ kind, height: 3 }) } }).railings.r).toMatchObject({ kind, height: 1.8 })
    }
    expect(read({ ...emptyDoc(), railings: { r: railing({ height: 3 }) } }).railings.r.height).toBe(1.5)
    expect(parseDoc(JSON.stringify({ ...emptyDoc(), version: 14, railings: { r: railing({ kind: 'picket' }) } }))).toBeInstanceOf(Error)
  })

  it('lets a tree be up to 8 m tall, and keeps other pieces at 3 m', () => {
    const tree = { ...newFurniture('tree', { x: 0, z: 0 }, 'ground'), id: 't', height: 20 }
    const shrub = { ...newFurniture('shrub', { x: 5, z: 0 }, 'ground'), id: 's', height: 20 }
    const doc = read({ ...emptyDoc(), furniture: { t: tree, s: shrub } })
    expect(doc.furniture.t.height).toBe(8)
    expect(doc.furniture.s.height).toBe(3)
  })
})

describe('an old save (before v15) loads exactly as before (orchestrator, 2026-12-13)', () => {
  const old = (doc: HouseDoc) => withoutLot({ ...doc, version: 14 })
  const sameAs = (doc: HouseDoc) => ({ ...doc, version: 24, lot: { w: 24, d: 24 }, site: DEFAULT_SITE })

  it('a column at the corner (12, 12)', () => {
    const doc = emptyDoc()
    doc.columns.c = { id: 'c', levelId: 'ground', at: { x: 12, z: 12 }, section: 'square', width: 0.3, height: 3, finish: DEFAULT_FINISH.steel() }
    expect(read(old(doc))).toEqual(sameAs(doc))
  })

  it('a 3-seat sofa at (12, 0)', () => {
    const doc = emptyDoc()
    doc.furniture.f = { ...newFurniture('sofa-3', { x: 12, z: 0 }, 'ground'), id: 'f' }
    expect(read(old(doc))).toEqual(sameAs(doc))
  })

  it('a 1 m box at (12, 0)', () => {
    const doc = emptyDoc()
    doc.shapes.s = newShape('s', 'ground', 'box', 'solid', { x: 12, z: 0 })
    expect(read(old(doc))).toEqual(sameAs(doc))
  })

  it('a wall (6, 0) → (8, 0) repeated every 3 m, 4 times', () => {
    const doc = { ...emptyDoc(), walls: { w: { ...wall(8), a: { x: 6, z: 0 } } } }
    doc.repeats.p = { id: 'p', members: [{ kind: 'wall', id: 'w' }], along: { x: 3, y: 0, z: 0 }, count: 4 }
    expect(read(old(doc))).toEqual(sameAs(doc))
  })

  it('pulls a hand-edited sofa at x = 20 to 12, and a shape at x = 1e5 to 12, as the old clamps did', () => {
    const doc = emptyDoc()
    doc.furniture.f = { ...newFurniture('sofa-3', { x: 20, z: 0 }, 'ground'), id: 'f' }
    doc.shapes.s = newShape('s', 'ground', 'box', 'solid', { x: 1e5, z: 0 })
    const back = read(old(doc))
    expect(back.lot).toEqual({ w: 24, d: 24 })
    expect(back.furniture.f.at).toEqual({ x: 12, z: 0 })
    expect(back.shapes.s.at).toEqual({ x: 12, z: 0 })
  })
})

describe('a v15 save', () => {
  it('does not grow the lot for content the tools allow at its edge', () => {
    const doc = emptyDoc()
    doc.columns.c = { id: 'c', levelId: 'ground', at: { x: 12, z: 12 }, section: 'square', width: 0.3, height: 3, finish: DEFAULT_FINISH.steel() }
    doc.furniture.f = { ...newFurniture('sofa-3', { x: 12, z: 0 }, 'ground'), id: 'f' }
    doc.shapes.s = newShape('s', 'ground', 'box', 'solid', { x: -12, z: 0 })
    doc.walls.w = { ...wall(8), a: { x: 6, z: 0 } }
    doc.repeats.p = { id: 'p', members: [{ kind: 'wall', id: 'w' }], along: { x: 3, y: 0, z: 0 }, count: 4 }
    expect(read(doc)).toEqual(doc)
  })

  it('holds furniture and shapes past 30 m to ±30, on a lot grown to 60; walls past it stay where they are', () => {
    const doc = emptyDoc()
    doc.furniture.f = { ...newFurniture('sofa-3', { x: 40, z: 0 }, 'ground'), id: 'f' }
    doc.shapes.s = newShape('s', 'ground', 'box', 'solid', { x: 0, z: -1e5 })
    doc.walls.w = wall(45)
    const back = read(doc)
    expect(back.lot).toEqual({ w: 60, d: 60 })
    expect(back.furniture.f.at).toEqual({ x: 30, z: 0 })
    expect(back.shapes.s.at).toEqual({ x: 0, z: -30 })
    expect(back.walls.w.b).toEqual({ x: 45, z: 0 })
  })
})
