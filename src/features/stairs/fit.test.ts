import { describe, expect, it } from 'vitest'
import type { Stair } from '../../core/types'
import { docWith } from '../walls/testDocs'
import { fitStair } from './fit'

// Climbing +z (dir 1): right is -x. Walls run along z, so their faces are parallel to the climb.
const stair = (x: number, width = 1): Pick<Stair, 'levelId' | 'at' | 'dir' | 'width'> => ({ levelId: 'ground', at: { x, z: 0 }, dir: 1, width })
const RUN = 4

describe('fitting a stair between walls (SPEC v11 Q11)', () => {
  it('snaps a side onto a wall face in reach, keeping the width when nothing is opposite', () => {
    // A wall along x = 0: its faces at x = ±0.075. A stair centred at x = 0.62, width 1: left side (+x) at 1.12,
    // right side (-x) at 0.12, 4.5 cm from the face at 0.075.
    const fitted = fitStair(docWith({ w: [0, -1, 0, 6] }), stair(0.62), RUN, 0.1)
    expect(fitted).toEqual({ width: 1, at: { x: 0.575, z: 0 } })
  })

  it('widens to fill a gap of 0.6–2.0 m, centred', () => {
    // Faces at 0.075 and 1.125: a 1.05 m gap.
    const doc = docWith({ w: [0, -1, 0, 6], v: [1.2, -1, 1.2, 6] })
    expect(fitStair(doc, stair(0.6), RUN, 0.1)).toEqual({ width: 1.05, at: { x: 0.6, z: 0 } })
  })

  it('v12: narrows to a gap of 0.8 m, and widens to one of 1.85 m', () => {
    // Faces at 0.075 and 0.875; then at 0.075 and 1.925.
    expect(fitStair(docWith({ w: [0, -1, 0, 6], v: [0.95, -1, 0.95, 6] }), stair(0.5), RUN, 0.1)).toEqual({ width: 0.8, at: { x: 0.475, z: 0 } })
    expect(fitStair(docWith({ w: [0, -1, 0, 6], v: [2, -1, 2, 6] }), stair(0.6), RUN, 0.1)).toEqual({ width: 1.85, at: { x: 1, z: 0 } })
  })

  it('a gap wider than 2.0 m leaves the width as it is, against the first wall', () => {
    const doc = docWith({ w: [0, -1, 0, 6], v: [2.5, -1, 2.5, 6] })
    expect(fitStair(doc, stair(0.6), RUN, 0.1)).toEqual({ width: 1, at: { x: 0.575, z: 0 } })
  })

  it('v12: a gap narrower than 0.6 m fits nothing and refuses nothing: the stair stays as it is', () => {
    // Faces at 0.075 and 0.625: 0.55 m.
    const doc = docWith({ w: [0, -1, 0, 6], v: [0.7, -1, 0.7, 6] })
    expect(fitStair(doc, stair(0.5, 0.9), RUN, 0.1)).toBeNull()
  })

  it('a wall only beside the landing beyond the run, or across the climb, does not catch', () => {
    expect(fitStair(docWith({ w: [0, 5, 0, 8] }), stair(0.62), RUN, 0.1)).toBeNull()
    expect(fitStair(docWith({ w: [-3, 2, 3, 2] }), stair(0.62), RUN, 0.1)).toBeNull()
  })

  it('works for the other side and the other climb direction', () => {
    // Climbing -z (dir 3): right is +x. A wall at x = 2 has its face at 1.925; the stair at x 1.4 has its right side at 1.9.
    const fitted = fitStair(docWith({ w: [2, -6, 2, 1] }), { levelId: 'ground', at: { x: 1.4, z: 0 }, dir: 3, width: 1 }, RUN, 0.1)
    expect(fitted).toEqual({ width: 1, at: { x: 1.425, z: 0 } })
  })
})
