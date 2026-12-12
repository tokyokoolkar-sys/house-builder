import { describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { parseDoc } from '../../core/save'
import type { HouseDoc, Railing } from '../../core/types'
import { houseView } from '../../core/view'
import { overlaps } from '../../scene/walk/plan'
import { meetings } from '../../scene/walk/meets'

const railing: Railing = {
  id: 'r',
  levelId: GROUND_LEVEL_ID,
  nodes: [{ x: 0, z: 0 }, { x: 2, z: 0 }],
  kind: 'solid',
  height: 1.2,
  finish: { kind: 'metal', color: 'ink' },
}

/** A railing repeated three times in a row, 3 m apart: the member and two copies. */
function repeated(): HouseDoc {
  return {
    ...emptyDoc(),
    railings: { r: railing },
    repeats: { p: { id: 'p', members: [{ kind: 'railing', id: 'r' }], along: { x: 3, y: 0, z: 0 }, count: 3 } },
  }
}

describe('a repeated railing (SPEC v15 rule 12)', () => {
  it('draws two copies, each 3 m further along, as ordinary railings in the view', () => {
    const view = houseView(repeated())
    const copies = Object.values(view.railings).filter((r) => r.id !== 'r')
    expect(copies).toHaveLength(2)
    expect(copies.map((r) => r.nodes[0].x).sort((a, b) => a - b)).toEqual([3, 6])
  })

  it('is saved with its repeat, and read back as a railing member', () => {
    const doc = repeated()
    const read = parseDoc(JSON.stringify(doc))
    expect(read instanceof Error).toBe(false)
    if (read instanceof Error) return
    expect(read.repeats.p.members).toEqual([{ kind: 'railing', id: 'r' }])
    expect(read.railings.r).toEqual(railing)
  })

  it('the walker meets each copy, not only the member', () => {
    const { blockers } = meetings(repeated())
    expect(blockers.some((b) => overlaps(b, { x: 1, z: 0 }, 0))).toBe(true)
    expect(blockers.some((b) => overlaps(b, { x: 7, z: 0 }, 0))).toBe(true)
  })
})
