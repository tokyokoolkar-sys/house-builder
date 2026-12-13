// v25 (save v20): fixed or sliding glass in an opening, and a stair's going (SPEC v25 V5, V20).
import { describe, expect, it } from 'vitest'
import { STAIR_TREAD } from './constants'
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

/** The first glass opening of the v21 reference house, with its id. */
const glassOpening = () => {
  const doc = referenceHouses().v21
  const id = Object.values(doc.openings).find((o) => o.fill === 'glass')!.id
  return { doc, id }
}
/** The first stair of the reference houses, with its id. */
const stairOf = () => {
  const doc = Object.values(referenceHouses()).find((h) => Object.keys(h.stairs).length > 0)!
  return { doc, id: Object.keys(doc.stairs)[0] }
}

describe('fixed or sliding glass in the save (SPEC v25 V5, save v20)', () => {
  it.each(['fixed', 'sliding'] as const)('reads %s glass back unchanged', (glazing) => {
    const { doc, id } = glassOpening()
    doc.openings[id].glazing = glazing
    expect(read(raw(doc)).openings[id].glazing).toBe(glazing)
  })

  it('refuses any other glazing', () => {
    const { doc, id } = glassOpening()
    const value = raw(doc)
    things(value, 'openings')[id].glazing = 'open'
    expect(refused(value)).toBe(true)
    things(value, 'openings')[id].glazing = true
    expect(refused(value)).toBe(true)
  })

  it('is not read in a version 19 file', () => {
    const { doc, id } = glassOpening()
    doc.openings[id].glazing = 'fixed'
    expect(read({ ...raw(doc), version: 19 }).openings[id]).not.toHaveProperty('glazing')
  })

  it('writes no glazing when none is set', () => {
    const { doc, id } = glassOpening()
    delete doc.openings[id].glazing
    expect(things(raw(doc), 'openings')[id]).not.toHaveProperty('glazing')
  })
})

describe("a stair's going in the save (SPEC v25 V20, save v20)", () => {
  it('reads a going of 0.25 back unchanged', () => {
    const { doc, id } = stairOf()
    doc.stairs[id].going = 0.25
    expect(read(raw(doc)).stairs[id].going).toBe(0.25)
  })

  it.each([
    [0.2, 0.23],
    [0.35, 0.3],
    [0.234, 0.23],
    [0.256, 0.26],
  ])('pulls a going of %s into the range, rounded to 0.01: %s', (given, kept) => {
    const { doc, id } = stairOf()
    const value = raw(doc)
    things(value, 'stairs')[id].going = given
    expect(read(value).stairs[id].going).toBe(kept)
  })

  it('drops a going that rounds to the tread', () => {
    const { doc, id } = stairOf()
    const value = raw(doc)
    things(value, 'stairs')[id].going = 0.2801
    expect(read(value).stairs[id]).not.toHaveProperty('going')
    expect(STAIR_TREAD).toBe(0.28)
  })

  it('refuses a going that is not a number', () => {
    const { doc, id } = stairOf()
    const value = raw(doc)
    things(value, 'stairs')[id].going = '0.25'
    expect(refused(value)).toBe(true)
  })

  it('is not read in a version 19 file', () => {
    const { doc, id } = stairOf()
    doc.stairs[id].going = 0.25
    expect(read({ ...raw(doc), version: 19 }).stairs[id]).not.toHaveProperty('going')
  })

  it('writes no going when none is set', () => {
    const { doc, id } = stairOf()
    delete doc.stairs[id].going
    expect(things(raw(doc), 'stairs')[id]).not.toHaveProperty('going')
  })
})

describe('the reference houses and the old saves', () => {
  const houses = referenceHouses()

  it.each(Object.keys(houses))('%s is version 20', (name) => {
    expect(raw(houses[name]).version).toBe(20)
  })

  // A version 19 save carries neither new field, so each reference house reads back as the same house (now version 20).
  it.each(Object.keys(houses))('%s as a version 19 save reads back as the same house', (name) => {
    const current = raw(houses[name])
    expect(JSON.parse(docText(read({ ...current, version: 19 })))).toEqual(current)
  })
})
