// v23 (save v18): the site's street context (SPEC v23 X1).
import { describe, expect, it } from 'vitest'
import { emptyDoc } from './doc'
import { docText, parseDoc } from './save'
import type { HouseDoc, StreetContext } from './types'

const context = (fields: Partial<StreetContext> = {}): StreetContext => ({ streets: ['top', 'left'], seed: 1234, wind: 225, ...fields })

function streetHouse(): HouseDoc {
  const doc = emptyDoc()
  doc.site = { latitude: 40, north: 30, context: context() }
  return doc
}

type Raw = Record<string, unknown> & { site?: Record<string, unknown> }
const raw = (doc: HouseDoc): Raw => JSON.parse(docText(doc)) as Raw
const read = (value: unknown): HouseDoc => {
  const doc = parseDoc(JSON.stringify(value))
  if (doc instanceof Error) throw doc
  return doc
}
/** The file's site with this value as its context. */
const siteWith = (value: unknown) => read({ ...raw(streetHouse()), site: { latitude: 40, north: 30, context: value } }).site

describe('the street context in the save (SPEC v23 X1)', () => {
  it('is version 18 and reads a house with a context back unchanged', () => {
    const doc = streetHouse()
    expect(doc.version).toBe(31)
    expect(read(raw(doc))).toEqual(doc)
    expect(raw(doc).site).toEqual({ latitude: 40, north: 30, context: context() })
  })

  it('writes the site when only the context differs from the default site', () => {
    const doc = emptyDoc()
    doc.site = { ...doc.site, context: context() }
    expect(raw(doc).site).toEqual({ ...emptyDoc().site, context: context() })
    expect(read(raw(doc)).site).toEqual(doc.site)
    expect(raw(emptyDoc()).site).toBeUndefined()
  })

  it('reads a version 17 file with no context, whatever its site holds', () => {
    const old = { ...raw(streetHouse()), version: 17 }
    const doc = read(old)
    expect(doc.version).toBe(31)
    expect(doc.site).toEqual({ latitude: 40, north: 30 })
    expect('context' in doc.site).toBe(false)
  })

  it('reads a version 18 site without the field as one with no context', () => {
    const site = siteWith(undefined)
    expect(site).toEqual({ latitude: 40, north: 30 })
  })

  it.each([
    ['not an object', 'top'],
    ['null', null],
    ['a list', ['top']],
    ['no street list', { seed: 1, wind: 0 }],
    ['an empty street list', context({ streets: [] })],
    ['three streets', context({ streets: ['top', 'left', 'right'] })],
    ['an unknown side', { ...context(), streets: ['north'] }],
    ['a side twice', context({ streets: ['top', 'top'] })],
    ['a seed that is not a number', { ...context(), seed: '7' }],
    ['a non-finite seed', { ...context(), seed: null }],
    ['no wind', { streets: ['top'], seed: 1 }],
    ['a wind that is not a number', { ...context(), wind: 'SW' }],
  ])('drops a context that is %s, keeping latitude and north', (_name, value) => {
    const site = siteWith(value)
    expect(site).toEqual({ latitude: 40, north: 30 })
  })

  it('drops infinite numbers (as JSON cannot hold them, a hand-built value is read)', () => {
    // JSON turns Infinity into null; the reader sees the same as a file with null in it.
    expect(siteWith({ ...context(), wind: Infinity })).toEqual({ latitude: 40, north: 30 })
  })

  it('rounds and clamps the seed to 0..2^31-1 and turns the wind into [0, 360)', () => {
    expect(siteWith(context({ seed: 12.6 })).context?.seed).toBe(13)
    expect(siteWith(context({ seed: -5 })).context?.seed).toBe(0)
    expect(siteWith(context({ seed: 2 ** 40 })).context?.seed).toBe(2 ** 31 - 1)
    expect(siteWith(context({ wind: 360 })).context?.wind).toBe(0)
    expect(siteWith(context({ wind: -45 })).context?.wind).toBe(315)
    expect(siteWith(context({ wind: 765 })).context?.wind).toBe(45)
  })

  it('keeps one street, two adjacent and two opposite, in their order', () => {
    expect(siteWith(context({ streets: ['bottom'] })).context?.streets).toEqual(['bottom'])
    expect(siteWith(context({ streets: ['right', 'bottom'] })).context?.streets).toEqual(['right', 'bottom'])
    expect(siteWith(context({ streets: ['left', 'right'] })).context?.streets).toEqual(['left', 'right'])
  })

  it('drops unknown fields of the context', () => {
    expect(siteWith({ ...context(), extra: 1 }).context).toEqual(context())
  })
})
