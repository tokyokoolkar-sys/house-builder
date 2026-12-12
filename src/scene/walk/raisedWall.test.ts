// The walker meets an "up to roof" wall as drawn, raised part and all (SPEC v15 rule 20).
import { describe, expect, it } from 'vitest'
import type { HouseDoc } from '../../core/types'
import { roofSurfaceAt } from '../../features/roofs/surface'
import { at, docWith } from '../../features/walls/testDocs'
import { meetings } from './meets'

function house(raised: boolean): HouseDoc {
  const doc = docWith({ s: [0, 0, 4, 0], e: [4, 0, 4, 3], n: [4, 3, 0, 3], w: [0, 3, 0, 0] })
  doc.roofs.r = {
    id: 'r',
    levelId: 'ground',
    nodes: [at(0, 0), at(4, 0), at(4, 3), at(0, 3)],
    bulges: [0, 0, 0, 0],
    style: 'gable',
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: [0.3, 0.3, 0.3, 0.3],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'shingle', color: 'sage' },
    ends: { kind: 'plaster', color: 'chalk' },
  }
  if (raised) doc.walls.e.toRoof = true
  return doc
}

/** The highest blocker standing over the east wall's line. */
const highestOnEast = (doc: HouseDoc) =>
  Math.max(...meetings(doc).blockers.filter((b) => b.outline.every((p) => Math.abs(p.x - 4) < 0.2)).map((b) => b.top))

describe('an "up to roof" wall in the walk', () => {
  it('stops the walker up to the roof, not only to its own top', () => {
    expect(highestOnEast(house(false))).toBeCloseTo(3, 9)
    const doc = house(true)
    expect(highestOnEast(doc)).toBeCloseTo(roofSurfaceAt(doc, doc.roofs.r, at(4, 1.5))!.under, 6)
  })
})
