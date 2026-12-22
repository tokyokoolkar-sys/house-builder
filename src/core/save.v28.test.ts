// v46 (save v28, SPEC v46 rule 2): a floor's and a roof's Smooth points, Smooth blend and Roundness are saved with
// them; a file before v28 reads with every point Sharp and Smooth blend off; bad values are dropped or pulled into
// their limits, never refused.
import { describe, expect, it } from 'vitest'
import { referenceHouses } from '../dev/referenceHouses'
import { emptyDoc } from './doc'
import { docText, parseDoc } from './save'
import type { FloorShape, HouseDoc } from './types'

type Raw = Record<string, unknown>
const raw = (doc: HouseDoc): Raw => JSON.parse(docText(doc)) as Raw
const read = (value: unknown): HouseDoc => {
  const doc = parseDoc(JSON.stringify(value))
  if (doc instanceof Error) throw doc
  return doc
}

const P = (x: number, z: number) => ({ x, z })
const floor: FloorShape = {
  id: 'f',
  levelId: 'ground',
  nodes: [P(1, 1), P(5, 1), P(5, 4), P(1, 4)],
  finish: { kind: 'oak', color: '#b98a5e' },
  height: 0,
  sideFinish: { kind: 'plaster', color: 'chalk' },
}

/** A house with one floor and one flat roof, both with these v46 fields. */
function house(fields: Partial<FloorShape>): HouseDoc {
  const doc = emptyDoc()
  doc.floors = { f: { ...floor, ...fields } }
  const roof = Object.values(referenceHouses()['glass-box'].roofs)[0]
  doc.roofs = { r: { ...roof, id: 'r', levelId: 'ground', style: 'flat', nodes: floor.nodes, bulges: [0, 0, 0, 0], overhangs: [0, 0, 0, 0], dormers: undefined, ...fields } }
  return doc
}
const floorOf = (value: Raw) => (value.floors as Raw).f as Raw
const roofOf = (value: Raw) => (value.roofs as Raw).r as Raw

describe('save v28: Smooth points, Smooth blend and Roundness (SPEC v46 rule 2)', () => {
  it('round-trip on a floor and a roof', () => {
    const value = raw(house({ smooth: [true, false, true, false], smoothBlend: true, roundness: 1.25 }))
    expect(value.version).toBe(32)
    const back = read(value)
    for (const part of [back.floors.f, back.roofs.r]) expect(part).toMatchObject({ smooth: [true, false, true, false], smoothBlend: true, roundness: 1.25 })
    expect(raw(back)).toEqual(value)
  })

  it('a part without them reads without them', () => {
    const back = read(raw(house({})))
    for (const part of [back.floors.f, back.roofs.r]) {
      expect(part.smooth).toBeUndefined()
      expect(part.smoothBlend).toBeUndefined()
      expect(part.roundness).toBeUndefined()
    }
  })

  it('files before v28 read with every point Sharp and Smooth blend off, even with the fields in them', () => {
    for (const version of [24, 26, 27]) {
      const value = { ...raw(house({ smooth: [true, true, true, true], smoothBlend: true, roundness: 2 })), version }
      const back = read(value)
      expect(back.version).toBe(32)
      for (const part of [back.floors.f, back.roofs.r]) expect([part.smooth, part.smoothBlend, part.roundness]).toEqual([undefined, undefined, undefined])
    }
  })

  it('drops a Smooth list that is not one boolean per point, or has no Smooth point; pulls the Roundness into 0..3', () => {
    for (const smooth of [[true, false], [true, 1, false, false], 'yes', [false, false, false, false]]) {
      const value = raw(house({}))
      floorOf(value).smooth = smooth
      roofOf(value).smooth = smooth
      const back = read(value)
      expect(back.floors.f.smooth).toBeUndefined()
      expect(back.roofs.r.smooth).toBeUndefined()
    }
    for (const [given, held] of [[-1, 0], [7, 3], [0.4, 0.4]] as const) {
      const value = raw(house({}))
      floorOf(value).roundness = given
      expect(read(value).floors.f.roundness).toBe(held)
    }
    for (const given of ['1', null, Number.NaN]) {
      const value = raw(house({}))
      floorOf(value).roundness = given
      floorOf(value).smoothBlend = 'on'
      expect([read(value).floors.f.roundness, read(value).floors.f.smoothBlend]).toEqual([undefined, undefined])
    }
  })
})
