// v47 (save v29, SPEC v47 rules 1-2): a texture's hex tiling as the user set it, and the street's switch while off. A
// file before v29 reads with every surface at its default and the street's switch on; other values are dropped, never
// refused.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from './doc'
import { docText, parseDoc } from './save'
import type { HouseDoc, Wall } from './types'

type Raw = Record<string, unknown>
const raw = (doc: HouseDoc): Raw => JSON.parse(docText(doc)) as Raw
const read = (value: unknown): HouseDoc => {
  const doc = parseDoc(JSON.stringify(value))
  if (doc instanceof Error) throw doc
  return doc
}

const wall = (hex: unknown): Wall =>
  ({
    id: 'w',
    levelId: 'ground',
    a: { x: 0, z: 0 },
    b: { x: 4, z: 0 },
    bulge: 0,
    finish: { left: { kind: 'plaster', color: '#a0a0a0', texture: { id: 'cracked_concrete', scale: 1, turn: 0, hex } }, right: { kind: 'plaster', color: 'chalk' } },
  }) as Wall

function house(hex: unknown, streetHex?: unknown): HouseDoc {
  const doc = emptyDoc()
  doc.walls = { w: wall(hex) }
  doc.site = { ...doc.site, context: { streets: ['top'], seed: 3, wind: 225, ...(streetHex === undefined ? {} : { hex: streetHex }) } as HouseDoc['site']['context'] }
  return doc
}
const textureOf = (doc: HouseDoc) => doc.walls.w.finish.left.texture

describe('save v29: hex tiling (SPEC v47 rule 2)', () => {
  it('a new house is v29', () => {
    expect(emptyDoc().version).toBe(34)
  })

  it.each([true, false])('a texture with hex %s round-trips', (hex) => {
    const back = read(raw(house(hex)))
    expect(back.version).toBe(34)
    expect(textureOf(back)).toEqual({ id: 'cracked_concrete', scale: 1, turn: 0, hex })
  })

  it('a texture without hex reads without it (its default)', () => {
    const doc = house(undefined)
    delete doc.walls.w.finish.left.texture!.hex
    expect(textureOf(read(raw(doc)))).toEqual({ id: 'cracked_concrete', scale: 1, turn: 0 })
  })

  it.each(['yes', 1, null, {}])('drops a hex of %j and keeps the texture', (hex) => {
    expect(textureOf(read(raw(house(hex))))).toEqual({ id: 'cracked_concrete', scale: 1, turn: 0 })
  })

  it('a v28 file reads no hex, whatever it holds', () => {
    const file = { ...raw(house(false, false)), version: 28 }
    const back = read(file)
    expect(textureOf(back)).toEqual({ id: 'cracked_concrete', scale: 1, turn: 0 })
    expect(back.site.context).not.toHaveProperty('hex')
  })

  it("the street's switch is kept while off and round-trips", () => {
    const back = read(raw(house(undefined, false)))
    expect(back.site.context?.hex).toBe(false)
    expect(read(raw(back)).site.context?.hex).toBe(false)
  })

  it.each([true, 'off', 0, null])("drops a street hex of %j (on is stored as none)", (streetHex) => {
    expect(read(raw(house(undefined, streetHex))).site.context).not.toHaveProperty('hex')
  })
})
