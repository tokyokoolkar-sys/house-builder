// v40 (save v25): a finish may carry a Poly Haven texture (SPEC v40 rule 2).
import { describe, expect, it } from 'vitest'
import { referenceHouses } from '../dev/referenceHouses'
import { emptyDoc } from './doc'
import { docText, parseDoc } from './save'
import type { CatalogTexture, HouseDoc } from './types'

type Raw = Record<string, unknown>
type Things = Record<string, Record<string, Raw>>

const raw = (doc: HouseDoc): Raw => JSON.parse(docText(doc)) as Raw
const read = (value: unknown): HouseDoc => {
  const doc = parseDoc(JSON.stringify(value))
  if (doc instanceof Error) throw doc
  return doc
}
const failure = (value: unknown): string => {
  const doc = parseDoc(JSON.stringify(value))
  if (!(doc instanceof Error)) throw new Error('expected the load to fail')
  return doc.message
}

const BRICK: CatalogTexture = { id: 'red_brick', scale: 1, turn: 0 }

/** v15, with a texture on a finish of each kind of reader: a wall side, a floor, a roof's slopes and ends, a stair, a frame, a column. */
function textured(): HouseDoc {
  const doc = structuredClone(referenceHouses().v15)
  const first = <T,>(table: Record<string, T>): T => Object.values(table)[0]
  first(doc.walls).finish.left.texture = BRICK
  first(doc.floors).finish.texture = { id: 'wood_floor', scale: 2.5, turn: 1 }
  first(doc.roofs).slopes.texture = { id: 'grey_roof_tiles_02', scale: 0.5, turn: 2 }
  first(doc.roofs).ends.texture = { id: 'leather_red_02:coll1', scale: 1, turn: 3 }
  first(doc.stairs).finish.texture = { id: 'plank_flooring', scale: 1, turn: 0 }
  first(doc.openings).frame.texture = { id: 'oak_veneer_01', scale: 1, turn: 1 }
  const column = first(doc.columns)
  if (column) column.finish.texture = { id: 'metal_plate', scale: 1, turn: 0 }
  return doc
}

const firstOf = (value: Raw, name: string) => Object.values(value[name] as Things)[0]

describe('save v25: catalog textures (SPEC v40 rule 2)', () => {
  it('a new house is the current version (v26 since v42), and textures round-trip on every kind of finish', () => {
    expect(emptyDoc().version).toBe(33)
    const doc = textured()
    const value = raw(doc)
    expect(value.version).toBe(33)
    expect(((firstOf(value, 'walls').finish as Raw).left as Raw).texture).toEqual(BRICK)
    const back = read(value)
    expect(raw(back)).toEqual(value)
    expect(Object.values(back.floors)[0].finish.texture).toEqual({ id: 'wood_floor', scale: 2.5, turn: 1 })
    expect(Object.values(back.roofs)[0].ends.texture).toEqual({ id: 'leather_red_02:coll1', scale: 1, turn: 3 })
    expect(Object.values(back.stairs)[0].finish.texture).toEqual({ id: 'plank_flooring', scale: 1, turn: 0 })
  })

  it('a finish without a texture has no texture field', () => {
    const value = raw(textured())
    const right = (firstOf(value, 'walls').finish as Raw).right as Raw
    expect(right).not.toHaveProperty('texture')
    expect(Object.values(read(value).walls)[0].finish.right).not.toHaveProperty('texture')
  })

  it('a v24 file loads unchanged, and a texture in one is not read', () => {
    const plain = raw(structuredClone(referenceHouses().v15))
    expect(raw(read({ ...plain, version: 24 }))).toEqual(plain)
    const value = raw(textured())
    const back = read({ ...value, version: 24 })
    expect(back.version).toBe(33)
    expect(Object.values(back.walls)[0].finish.left).not.toHaveProperty('texture')
    expect(Object.values(back.floors)[0].finish).not.toHaveProperty('texture')
  })

  it('keeps an id the list does not hold (it draws as the fallback)', () => {
    const doc = textured()
    Object.values(doc.walls)[0].finish.left.texture = { id: 'not_in_any_list_09', scale: 1, turn: 0 }
    expect(Object.values(read(raw(doc)).walls)[0].finish.left.texture?.id).toBe('not_in_any_list_09')
  })

  it('keeps only id, scale and turn', () => {
    const value = raw(textured())
    const left = (firstOf(value, 'walls').finish as Raw).left as Raw
    left.texture = { ...BRICK, url: 'https://example.com/x.jpg', extra: 1 }
    expect(Object.values(read(value).walls)[0].finish.left.texture).toEqual(BRICK)
  })

  it('fails the load on a malformed texture, naming where', () => {
    const bad: unknown[] = [
      'red_brick',
      null,
      { ...BRICK, id: 'Red Brick' },
      { ...BRICK, id: '../x' },
      { ...BRICK, id: 'https://evil.example/a' },
      { scale: 1, turn: 0 },
      { ...BRICK, scale: 0.05 },
      { ...BRICK, scale: 10.5 },
      { ...BRICK, scale: '1' },
      { ...BRICK, scale: Number.NaN },
      { ...BRICK, turn: 4 },
      { ...BRICK, turn: 1.5 },
      { ...BRICK, turn: -1 },
      { id: 'red_brick', scale: 1 },
    ]
    for (const texture of bad) {
      const value = raw(textured())
      ;((firstOf(value, 'walls').finish as Raw).left as Raw).texture = texture
      expect(failure(value)).toContain('.finish.left.texture')
    }
  })

  it('takes the scale and turn at their limits', () => {
    for (const [scale, turn] of [[0.1, 0], [10, 3]] as const) {
      const value = raw(textured())
      ;((firstOf(value, 'walls').finish as Raw).left as Raw).texture = { id: 'red_brick', scale, turn }
      expect(Object.values(read(value).walls)[0].finish.left.texture).toEqual({ id: 'red_brick', scale, turn })
    }
  })
})
