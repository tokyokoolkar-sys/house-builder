// v22 (save v17): room names, each pinned by a point (SPEC v22 N1).
import { describe, expect, it } from 'vitest'
import { LOT_MAX } from './constants'
import { docText, parseDoc } from './save'
import type { HouseDoc, RoomLabel } from './types'
import { docWith } from '../features/walls/testDocs'

const label = (fields: Partial<RoomLabel> = {}): RoomLabel => ({ id: 'n1', levelId: 'ground', at: { x: 1, z: 1 }, name: 'Kitchen', ...fields })

/** A 4 x 4 room with a name in it. */
function namedHouse(): HouseDoc {
  const doc = docWith({ n: [0, 0, 4, 0], e: [4, 0, 4, 4], s: [4, 4, 0, 4], w: [0, 4, 0, 0] })
  doc.roomLabels.n1 = label()
  return doc
}

type Raw = Record<string, unknown> & { roomLabels?: Record<string, unknown> }
const raw = (doc: HouseDoc): Raw => JSON.parse(docText(doc)) as Raw
const read = (value: unknown): HouseDoc => {
  const doc = parseDoc(JSON.stringify(value))
  if (doc instanceof Error) throw doc
  return doc
}
/** The file with this one label in place of the house's. */
const withLabel = (value: unknown) => read({ ...raw(namedHouse()), roomLabels: { n1: value } }).roomLabels

describe('room names in the save (SPEC v22 N1)', () => {
  it('is version 18 (v23) and reads a house with names back unchanged', () => {
    const doc = namedHouse()
    expect(doc.version).toBe(28)
    expect(read(raw(doc))).toEqual(doc)
    expect(raw(doc).roomLabels).toEqual({ n1: label() })
  })

  it('reads a version 16 file with no names, whatever it holds under roomLabels', () => {
    const old = { ...raw(namedHouse()), version: 16 }
    expect(read(old).roomLabels).toEqual({})
    delete old.roomLabels
    const doc = read(old)
    expect(doc.roomLabels).toEqual({})
    expect(doc.version).toBe(28)
  })

  it('reads a version 17 file without the field as one with no names', () => {
    const file = raw(namedHouse())
    delete file.roomLabels
    expect(read(file).roomLabels).toEqual({})
  })

  it('trims a name and clips it to 40 characters', () => {
    expect(withLabel(label({ name: '  Living room  ' })).n1.name).toBe('Living room')
    const long = withLabel(label({ name: 'x'.repeat(60) })).n1.name
    expect(long).toBe('x'.repeat(40))
  })

  it('drops a label whose name is empty or not text, whose level is gone, or whose point or id is wrong', () => {
    expect(withLabel(label({ name: '   ' }))).toEqual({})
    expect(withLabel({ ...label(), name: 7 })).toEqual({})
    expect(withLabel(label({ levelId: 'gone' }))).toEqual({})
    expect(withLabel({ ...label(), at: { x: 'a', z: 1 } })).toEqual({})
    expect(withLabel({ ...label(), at: null })).toEqual({})
    expect(withLabel(label({ id: 'other' }))).toEqual({})
    expect(withLabel('Kitchen')).toEqual({})
  })

  it('holds a point onto the largest lot, as furniture is', () => {
    expect(withLabel(label({ at: { x: 1000, z: -1000 } })).n1.at).toEqual({ x: LOT_MAX / 2, z: -LOT_MAX / 2 })
  })

  it('reads a roomLabels field that is null, an array or text as no names, and keeps the house', () => {
    for (const roomLabels of [null, [], 'Kitchen']) {
      const doc = read({ ...raw(namedHouse()), roomLabels })
      expect(doc.roomLabels).toEqual({})
      expect(Object.keys(doc.walls)).toHaveLength(4)
    }
  })

  it('never makes a room finish from a name', () => {
    expect(read(raw(namedHouse())).rooms).toEqual({})
  })
})
