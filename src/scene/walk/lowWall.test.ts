// v17: the walker meets a low wall as drawn, up to its own top (SPEC v17 rule 10).
import { describe, expect, it } from 'vitest'
import type { HouseDoc } from '../../core/types'
import { docWith } from '../../features/walls/testDocs'
import { meetings } from './meets'

/** A 2.7 m ground with a tall wall along z = 0 and `l` at x = 4 from z = 0 to 3, low when given. */
function house(low?: number): HouseDoc {
  const doc = docWith({ t: [0, 0, 4, 0], l: [4, 0, 4, 3] })
  doc.levels[0].height = 2.7
  if (low !== undefined) doc.walls.l.low = low
  return doc
}

/**
 * The blockers standing over the low wall's line, past the tall wall (which reaches back to x = 0, and whose free end
 * above the low wall reaches half a wall past x = 4, v42 rule F6: neither is one).
 */
const onLow = (doc: HouseDoc) => meetings(doc).blockers.filter((b) => b.outline.every((p) => Math.abs(p.x - 4) < 0.2) && b.maxZ > 0.1)

describe('a low wall in the walk', () => {
  it('blocks up to its top, 1.1, not the level height', () => {
    expect(Math.max(...onLow(house()).map((b) => b.top))).toBeCloseTo(2.7, 9)
    const blockers = onLow(house(1.1))
    expect(blockers.length).toBeGreaterThan(0)
    expect(Math.max(...blockers.map((b) => b.top))).toBeCloseTo(1.1, 9)
  })

  it('the tall wall still blocks to its full height at the corner', () => {
    const tall = meetings(house(1.1)).blockers.filter((b) => b.outline.every((p) => Math.abs(p.z) < 0.2))
    expect(Math.max(...tall.map((b) => b.top))).toBeCloseTo(2.7, 9)
  })
})
