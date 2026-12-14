// v34 (save v21): an opening's glass unit (SPEC v34 rule 2).
import { describe, expect, it } from 'vitest'
import { docText, parseDoc } from './save'
import { referenceHouses } from '../dev/referenceHouses'
import type { GlassUnit, HouseDoc } from './types'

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
/** The saved text of that house with the opening's unit set to `unit`, as data. */
const savedWith = (unit: unknown) => {
  const { doc, id } = glassOpening()
  const value = raw(doc)
  things(value, 'openings')[id].unit = unit
  return { value, id }
}

describe('the glass unit in the save (SPEC v34 rule 2, save v21)', () => {
  it.each<GlassUnit>([
    { kind: 'thin' },
    { kind: 'single' },
    { kind: 'laminated' },
    { kind: 'double' },
    { kind: 'triple' },
    { kind: 'block' },
    { kind: 'custom', mm: 32 },
  ])('reads %o back unchanged', (unit) => {
    const { doc, id } = glassOpening()
    doc.openings[id].unit = unit
    expect(read(raw(doc)).openings[id].unit).toEqual(unit)
  })

  it('refuses an unknown kind, a unit that is not an object, and a missing kind', () => {
    for (const unit of [{ kind: 'quad' }, 'double', 24, true, null, [], {}]) expect(refused(savedWith(unit).value), JSON.stringify(unit)).toBe(true)
  })

  it('refuses a custom unit whose mm is missing or not a number', () => {
    for (const unit of [{ kind: 'custom' }, { kind: 'custom', mm: '24' }, { kind: 'custom', mm: null }]) {
      expect(refused(savedWith(unit).value), JSON.stringify(unit)).toBe(true)
    }
  })

  it.each([
    [23.4, 23],
    [23.5, 24],
    [2, 4],
    [3.6, 4],
    [100.4, 100],
    [250, 100],
    [-8, 4],
  ])('rounds a custom %s mm to whole millimetres and pulls it into 4-100: %s', (given, kept) => {
    const { value, id } = savedWith({ kind: 'custom', mm: given })
    expect(read(value).openings[id].unit).toEqual({ kind: 'custom', mm: kept })
  })

  it('keeps only the kind of a preset', () => {
    const { value, id } = savedWith({ kind: 'double', mm: 50 })
    expect(read(value).openings[id].unit).toEqual({ kind: 'double' })
  })

  it('is not read in a version 20 file', () => {
    const { doc, id } = glassOpening()
    doc.openings[id].unit = { kind: 'triple' }
    expect(read({ ...raw(doc), version: 20 }).openings[id]).not.toHaveProperty('unit')
  })

  it('writes no unit when none is set', () => {
    const { doc, id } = glassOpening()
    delete doc.openings[id].unit
    expect(things(raw(doc), 'openings')[id]).not.toHaveProperty('unit')
  })

  it('round-trips a house whose openings have units', () => {
    const { doc, id } = glassOpening()
    doc.openings[id].unit = { kind: 'custom', mm: 57 }
    const other = Object.keys(doc.openings).find((each) => each !== id)!
    doc.openings[other].unit = { kind: 'block' }
    const back = read(raw(doc))
    expect(back).toEqual(doc)
    expect(raw(back)).toEqual(raw(doc))
  })
})

describe('the reference houses and the old saves', () => {
  const houses = referenceHouses()

  it.each(Object.keys(houses))('%s is version 21', (name) => {
    expect(raw(houses[name]).version).toBe(21)
  })

  // Neither a version 19 save (no glazing, no going) nor a version 20 one (no unit) carries a field these houses use,
  // so each reference house reads back as the same house (now version 21).
  it.each(Object.keys(houses).flatMap((name) => [19, 20].map((version) => [name, version] as const)))(
    '%s as a version %i save reads back as the same house',
    (name, version) => {
      const current = raw(houses[name])
      expect(JSON.parse(docText(read({ ...current, version })))).toEqual(current)
    },
  )
})
