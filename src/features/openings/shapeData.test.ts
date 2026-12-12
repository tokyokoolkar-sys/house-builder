// v16 (SPEC rule 5): a round door is read as a rectangle; a semicircle arch stays one as it is widened.
import { describe, expect, it } from 'vitest'
import { archRise } from '../../core/openingShape'
import { parseDoc } from '../../core/save'
import type { HouseDoc } from '../../core/types'
import { addOpening, docWith } from '../walls/testDocs'
import { patchSpec, withShape } from './spec'

describe('a saved round door', () => {
  it('is read as a rectangle', () => {
    const doc = docWith({ w: [0, 0, 6, 0] })
    addOpening(doc, 'd', 'w', 1.2, 'door')
    Object.assign(doc.openings.d, { shape: 'round', width: 0.9, height: 0.9 })
    const read = parseDoc(JSON.stringify(doc)) as HouseDoc
    expect(read.openings.d).not.toHaveProperty('shape')
    expect(read.openings.d).toMatchObject({ fill: 'door', width: 0.9 })
  })
})

describe('a semicircle arch', () => {
  const semicircle = () => withShape({ width: 1, height: 2.1, sill: 0, fill: 'none', style: 'classic', panes: { across: 1, down: 1 } }, 'arch')

  it('has no rise of its own', () => {
    expect(semicircle()).not.toHaveProperty('rise')
  })

  it('stays a semicircle when widened from 1 to 1.6 m', () => {
    const wider = patchSpec(semicircle(), { width: 1.6 })
    expect(wider).not.toHaveProperty('rise')
    expect(archRise(wider)).toBeCloseTo(0.8)
  })

  it('keeps a rise the user set, pulled back into its limits', () => {
    const set = patchSpec(semicircle(), { rise: 0.3 })
    expect(patchSpec(set, { width: 0.4 }).rise).toBe(0.2)
  })
})
