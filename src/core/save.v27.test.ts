// v45 (save v27), v53 (save v34, SPEC v53 rule 21): the street's style is saved with its context, the suburb as no style;
// the styles of older files each became one of today's, and one not known reads as the suburb, never refused.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from './doc'
import { docText, parseDoc } from './save'
import { STREET_STYLES, styleOf } from './streetStyle'
import type { HouseDoc, StreetContext } from './types'

type Raw = Record<string, unknown>
const raw = (doc: HouseDoc): Raw => JSON.parse(docText(doc)) as Raw
const read = (value: unknown): HouseDoc => {
  const doc = parseDoc(JSON.stringify(value))
  if (doc instanceof Error) throw doc
  return doc
}
function house(context: StreetContext): HouseDoc {
  const doc = emptyDoc()
  doc.site = { ...doc.site, context }
  return doc
}
const contextOf = (value: Raw) => (value.site as Raw).context as Raw

/** A street as a file of that version has it. */
const file = (version: number, style?: unknown): Raw => {
  const value = { ...raw(house({ streets: ['top', 'right'], seed: 5, wind: 90 })), version }
  if (style !== undefined) contextOf(value).style = style
  return value
}
const REST = { streets: ['top', 'right'], seed: 5, wind: 90 }

describe('save v34: the kind of street (SPEC v53 rule 21)', () => {
  it('a new house is of the newest version, and every kind round-trips, the suburb as no style', () => {
    expect(emptyDoc().version).toBe(37)
    for (const style of STREET_STYLES) {
      const context = { ...REST, ...(style === 'suburb' ? {} : { style }) } as StreetContext
      const value = raw(house(context))
      expect(value.version).toBe(37)
      expect(contextOf(value).style).toBe(style === 'suburb' ? undefined : style)
      expect(read(value).site.context).toEqual(context)
      expect(styleOf(read(value).site.context!)).toBe(style)
      expect(raw(read(value))).toEqual(value)
    }
  })

  it('a style written out as the suburb, one of before, or one not known, is the suburb; the rest of the street stays', () => {
    for (const style of ['suburb', 'nordic', 'mixed', 'modern', 'brutalist', 'constructor', 7, null, ['village']]) expect(read(file(34, style)).site.context, String(style)).toEqual(REST)
  })

  it('in files v27 to v33 Japanese stays, Nordic becomes the village lane, and every other street the suburb', () => {
    for (let version = 27; version <= 33; version += 1) {
      const kind = (style?: unknown) => {
        const back = read(file(version, style))
        const now = styleOf(back.site.context!)
        expect([back.version, back.site.context]).toEqual([37, { ...REST, ...(now === 'suburb' ? {} : { style: now }) }])
        return now
      }
      expect(['japanese', 'nordic', 'modern', 'midCentury', 'tropical', 'mixed'].map(kind)).toEqual(['japanese', 'village', 'suburb', 'suburb', 'suburb', 'suburb'])
      expect(kind()).toBe('suburb')
      // names those versions did not have
      for (const style of ['dutch', 'village', 'suburb', 'constructor', 7, null]) expect(kind(style)).toBe('suburb')
    }
  })

  it('a street of files v18 to v26 is the suburb, even with a style in them', () => {
    for (let version = 18; version <= 26; version += 1) for (const style of [undefined, 'japanese', 'nordic', 'village']) expect(read(file(version, style)).site.context).toEqual(REST)
  })

  it('keeps the hex switch beside a style', () => {
    const value = file(33, 'nordic')
    contextOf(value).hex = false
    expect(read(value).site.context).toEqual({ ...REST, hex: false, style: 'village' })
  })
})
