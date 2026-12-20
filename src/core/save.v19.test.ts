// v24 (save v19): glass blocks, glass floors and walls whose bottom is raised (SPEC v24 rules 2-4), and the old saves.
import { describe, expect, it } from 'vitest'
import { DEFAULT_GLASS, GROUND_LEVEL_ID } from './constants'
import { emptyDoc } from './doc'
import { wallBaseMax } from './levels'
import { docText, parseDoc } from './save'
import { referenceHouses } from '../dev/referenceHouses'
import type { HouseDoc } from './types'

type Raw = Record<string, unknown>
type Things = Record<string, Record<string, unknown>>

const raw = (doc: HouseDoc): Raw => JSON.parse(docText(doc)) as Raw
const read = (value: unknown): HouseDoc => {
  const doc = parseDoc(JSON.stringify(value))
  if (doc instanceof Error) throw doc
  return doc
}
const refused = (value: unknown): boolean => parseDoc(JSON.stringify(value)) instanceof Error
const things = (value: Raw, key: string): Things => value[key] as Things

const block = { w: 0.235, h: 0.05, joint: 0.006 }
/** The reference house's first glass-block opening, with its id. */
const blockOpening = () => {
  const doc = referenceHouses().v21
  const id = Object.values(doc.openings).find((o) => o.fill === 'glass' && o.glass?.pattern === 'blocks')!.id
  return { doc, id }
}

const finish = (kind: string) => ({ kind, color: '#9fd8e6' })
const plaster = { kind: 'plaster', color: '#f2f2f2' }
/** A version 19 house with one drawn floor, its finish of this kind (and a version of its own). */
const floorDoc = (kind: string, version = 19): Raw => ({
  ...raw(emptyDoc()),
  version,
  floors: {
    f1: {
      id: 'f1',
      levelId: GROUND_LEVEL_ID,
      nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }],
      finish: finish(kind),
      height: 0,
      sideFinish: plaster,
    },
  },
})
/** A house with one wall on the ground (a 3.3 m level), its base as given. */
const wallDoc = (base: unknown, version = 19): Raw => {
  const value = raw(emptyDoc())
  const wall: Record<string, unknown> = {
    id: 'w1',
    levelId: GROUND_LEVEL_ID,
    a: { x: 0, z: 0 },
    b: { x: 4, z: 0 },
    bulge: 0,
    finish: { left: plaster, right: plaster },
  }
  if (base !== undefined) wall.base = base
  return { ...value, version, levels: [{ id: GROUND_LEVEL_ID, height: 3.3 }], walls: { w1: wall } }
}

describe('glass blocks in the save (SPEC v24 G1, save v19)', () => {
  it('reads a glass block back unchanged', () => {
    const { doc, id } = blockOpening()
    doc.openings[id].glass = { ...doc.openings[id].glass!, block }
    expect(read(raw(doc)).openings[id].glass).toEqual({ ...doc.openings[id].glass, block })
  })

  it('pulls the width into 0.02..0.4 m and the joint into 0..0.02 m', () => {
    const { doc, id } = blockOpening()
    const value = raw(doc)
    things(value, 'openings')[id].glass = { ...(things(value, 'openings')[id].glass as object), block: { w: 0.5, h: 0.05, joint: 0.05 } }
    expect(read(value).openings[id].glass?.block).toEqual({ w: 0.4, h: 0.05, joint: 0.02 })
  })

  it('refuses a block that is not an object, or a number that is not one', () => {
    const { doc, id } = blockOpening()
    const text = raw(doc)
    things(text, 'openings')[id].glass = { ...(things(text, 'openings')[id].glass as object), block: 'x' }
    expect(refused(text)).toBe(true)
    things(text, 'openings')[id].glass = { ...(things(text, 'openings')[id].glass as object), block: { w: '0.2', h: 0.05, joint: 0 } }
    expect(refused(text)).toBe(true)
  })

  it('ignores a block in a version 18 file', () => {
    const { doc, id } = blockOpening()
    const value = raw(doc)
    things(value, 'openings')[id].glass = { ...(things(value, 'openings')[id].glass as object), block }
    expect(read({ ...value, version: 18 }).openings[id].glass).not.toHaveProperty('block')
  })

  it('keeps a glass that is otherwise the default when it has a block, and leaves out the plain default', () => {
    const { doc, id } = blockOpening()
    doc.openings[id].glass = { ...DEFAULT_GLASS, block }
    expect(things(raw(doc), 'openings')[id].glass).toEqual({ ...DEFAULT_GLASS, block })
    doc.openings[id].glass = { ...DEFAULT_GLASS }
    expect(things(raw(doc), 'openings')[id].glass).toBeUndefined()
  })
})

describe('glass floors (SPEC v24 F1)', () => {
  it('reads a drawn floor with a glass finish back', () => {
    expect(read(floorDoc('glass')).floors.f1.finish).toEqual(finish('glass'))
  })

  it('refuses a glass finish in a version 18 file', () => {
    expect(refused(floorDoc('glass', 18))).toBe(true)
  })

  it('refuses a glass finish on a room', () => {
    const value = raw(emptyDoc())
    value.rooms = { r1: { id: 'r1', levelId: GROUND_LEVEL_ID, at: { x: 1, z: 1 }, floor: finish('glass'), ceiling: plaster } }
    expect(refused(value)).toBe(true)
    things(value, 'rooms').r1.floor = finish('oak')
    expect(read(value).rooms.r1.floor).toEqual(finish('oak'))
  })
})

describe('a wall that hangs (SPEC v24 H1, H2)', () => {
  it('reads a wall base of 2.3 on a 3.3 m level back unchanged', () => {
    expect(read(wallDoc(2.3)).walls.w1.base).toBe(2.3)
  })

  it('pulls a base above the level bound (3.3 less 0.3) in to 3.0', () => {
    expect(read(wallDoc(3.05)).walls.w1.base).toBe(3)
  })

  it('refuses a negative base', () => {
    expect(refused(wallDoc(-0.1))).toBe(true)
  })

  it('loads a version 18 file with a wall base of 2.3', () => {
    expect(read(wallDoc(2.3, 18)).walls.w1.base).toBe(2.3)
  })

  it('bounds a wall by its own level, and a wall on no level by the ground', () => {
    const doc = read(wallDoc(2.3))
    expect(wallBaseMax(doc, { levelId: GROUND_LEVEL_ID })).toBe(3)
    expect(wallBaseMax(doc, { levelId: 'gone' })).toBe(3)
  })

  it.each(['columns', 'stairs'] as const)('still refuses a %s base above 1.2 m', (key) => {
    const house = Object.values(referenceHouses()).find((h) => Object.keys(h[key]).length > 0)
    expect(house).toBeDefined()
    const value = raw(house!)
    Object.values(things(value, key))[0].base = 1.3
    expect(refused(value)).toBe(true)
  })
})

describe('the reference houses and the old saves', () => {
  const houses = referenceHouses()

  // Key order is not part of a house: the reader lists some fields in its own order, as before v24.
  it.each(Object.keys(houses))('%s reads back to the same house', (name) => {
    const text = docText(houses[name])
    expect(JSON.parse(docText(read(JSON.parse(text))))).toEqual(JSON.parse(text))
  })

  // A v18 save of each reference house (the version 18 writer's text, which is the house at version 18): it reads
  // back as the same house, with only the version changed. optical-glass is not one: its glass blocks and glass floor
  // are read from version 19 only.
  it.each(Object.keys(houses).filter((name) => name !== 'optical-glass'))('%s as a version 18 save reads back apart from the version', (name) => {
    const old = JSON.parse(docText(houses[name])) as Raw
    const v18 = { ...old, version: 18 }
    expect(JSON.parse(docText(read(v18)))).toEqual({ ...old, version: 28 })
  })
})
