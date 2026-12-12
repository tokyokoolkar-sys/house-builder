// The flat ceiling under a pitched roof and its beams: which rooms it covers, and the roof with either changed (SPEC v17 rules 5-6).
import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { docWith } from '../walls/testDocs'
import type { HouseDoc, RoofShape } from '../../core/types'
import { BEAM_STYLES, CEILING_STYLES, defaultBeams, flatCeilingRooms, withBeams, withCeiling } from './roofCeiling'

const outline = [
  { x: 0, z: 0 },
  { x: 6, z: 0 },
  { x: 6, z: 4 },
  { x: 0, z: 4 },
]

function houseWithRoof(nodes = outline, patch: Partial<RoofShape> = {}): HouseDoc {
  const doc = docWith({ n: [0, 0, 6, 0], e: [6, 0, 6, 4], s: [6, 4, 0, 4], w: [0, 4, 0, 0] })
  doc.roofs.r = {
    id: 'r',
    levelId: 'ground',
    nodes,
    bulges: nodes.map(() => 0),
    style: 'gable',
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: nodes.map(() => 0),
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: DEFAULT_FINISH.slopes(false),
    ends: DEFAULT_FINISH.ends(false),
    ...patch,
  }
  return doc
}

const roofOf = (doc: HouseDoc) => doc.roofs.r

describe('the flat ceiling', () => {
  it('gives one ceiling for the room under a gable that is flat', () => {
    const doc = houseWithRoof(outline, { ceiling: 'flat' })
    expect(flatCeilingRooms(doc, roofOf(doc))).toHaveLength(1)
  })

  it('gives none while the ceiling is open', () => {
    const doc = houseWithRoof()
    expect(flatCeilingRooms(doc, roofOf(doc))).toEqual([])
  })

  it('gives none for a room only half inside the roof outline', () => {
    const half = [
      { x: 0, z: 0 },
      { x: 3, z: 0 },
      { x: 3, z: 4 },
      { x: 0, z: 4 },
    ]
    const doc = houseWithRoof(half, { ceiling: 'flat' })
    expect(flatCeilingRooms(doc, roofOf(doc))).toEqual([])
  })

  it('gives none when a level stands on the roof\'s level', () => {
    const doc = houseWithRoof(outline, { ceiling: 'flat' })
    doc.levels.push({ id: 'up', height: 2.6 })
    expect(flatCeilingRooms(doc, roofOf(doc))).toEqual([])
  })

  it('is a choice on every pitched style, and beams only on gable, shed and butterfly', () => {
    expect(CEILING_STYLES).not.toContain('flat')
    expect(BEAM_STYLES).toEqual(['gable', 'shed', 'butterfly'])
  })

  it('withCeiling leaves the key out for open, and sets it for flat', () => {
    const doc = houseWithRoof()
    const flat = withCeiling(roofOf(doc), true)
    expect(flat.ceiling).toBe('flat')
    expect('ceiling' in withCeiling(flat, false)).toBe(false)
  })

  it('withBeams sets the beams and removes them', () => {
    const doc = houseWithRoof()
    const with_ = withBeams(roofOf(doc), defaultBeams())
    expect(with_.beams?.spacing).toBe(0.6)
    expect('beams' in withBeams(with_, undefined)).toBe(false)
  })
})
