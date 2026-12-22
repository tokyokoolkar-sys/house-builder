// v45 (save v27, SPEC v45 D1): the street's style is saved with its context; Mixed is no style; a file before v27, or a
// style not known, reads as Mixed, never refused.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from './doc'
import { docText, parseDoc } from './save'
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

describe('save v27: the street style (SPEC v45 D1)', () => {
  it('a new house is version 27, and a street style round-trips', () => {
    expect(emptyDoc().version).toBe(32)
    const value = raw(house({ streets: ['top'], seed: 3, wind: 225, style: 'nordic' }))
    expect(value.version).toBe(32)
    expect(contextOf(value).style).toBe('nordic')
    expect(read(value).site.context).toEqual({ streets: ['top'], seed: 3, wind: 225, style: 'nordic' })
    expect(raw(read(value))).toEqual(value)
  })

  it('every style reads back', () => {
    for (const style of ['modern', 'midCentury', 'nordic', 'tropical', 'japanese'] as const) {
      expect(read(raw(house({ streets: ['left'], seed: 1, wind: 0, style }))).site.context?.style).toBe(style)
    }
  })

  it('Mixed, or a style not known, reads as no style; the rest of the street stays', () => {
    for (const style of ['mixed', 'brutalist', 7, null]) {
      const value = raw(house({ streets: ['top', 'right'], seed: 5, wind: 90 }))
      contextOf(value).style = style
      expect(read(value).site.context).toEqual({ streets: ['top', 'right'], seed: 5, wind: 90 })
    }
  })

  it('files v18 to v26 read as Mixed, even with a style in them', () => {
    for (let version = 18; version <= 26; version++) {
      const value = { ...raw(house({ streets: ['bottom'], seed: 8, wind: 45, style: 'modern' })), version }
      const back = read(value)
      expect(back.version).toBe(32)
      expect(back.site.context).toEqual({ streets: ['bottom'], seed: 8, wind: 45 })
    }
  })
})
