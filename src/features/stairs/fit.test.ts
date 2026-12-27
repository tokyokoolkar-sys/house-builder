import { describe, expect, it } from 'vitest'
import type { Stair } from '../../core/types'
import { docWith } from '../walls/testDocs'
import { fitStair } from './fit'
import { fitAt } from './stairRules'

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

describe('fitting a stair with landings (SPEC v55 rule 33)', () => {
  // Climbing +x from the origin and turning right: 9 + 9 steps, so its landing is the square x 2.24 to 3.24, z -0.5 to 0.5, and
  // its last flight goes +z from there.
  const bends = [{ steps: 9, turn: 'right' as const }]
  const fit = (walls: Record<string, [number, number, number, number]>, shape: Partial<Stair> = { bends }, at = { x: 0, z: 0 }) =>
    fitAt(docWith(walls), 'ground', at, 0, 1, 0.1, false, shape)

  it('its landing goes into a corner, both ways at once', () => {
    // Faces at x 3.325 and z -0.565, neither beside the first flight.
    const corner = { w: [3.4, -2, 3.4, 0.4], v: [2.4, -0.64, 5, -0.64] } satisfies Record<string, [number, number, number, number]>
    expect(fit(corner)).toEqual({ width: 1, at: { x: 0.085, z: -0.065 } })
    // An old L does so too.
    expect(fit(corner, { kind: 'l', turn: 'right', split: 9 })).toEqual({ width: 1, at: { x: 0.085, z: -0.065 } })
    // A straight one has nothing that looks at the wall across its way.
    expect(fit({ w: corner.w }, {})).toBeNull()
  })

  it('the last flight catches with its own sides', () => {
    // Beside the last flight only, on its outer side: the face at x 3.29.
    expect(fit({ w: [3.365, 1, 3.365, 6] })).toEqual({ width: 1, at: { x: 0.05, z: 0 } })
    // Behind the landing's inner corner nothing of it looks that way.
    expect(fit({ w: [2.1, 3.2, 2.1, 6] })).toBeNull()
  })

  it('a gap beside the first flight sets the width, and the landing then stands against the wall ahead', () => {
    // Faces at z 0.45 and -0.45 beside the first flight, and at x 3.225 across its way.
    const doc = { a: [-1, 0.525, 2, 0.525], b: [-1, -0.525, 3.3, -0.525], c: [3.3, -0.525, 3.3, 5] } satisfies Record<string, [number, number, number, number]>
    const fitted = fit(doc)!
    expect(fitted.width).toBe(0.9)
    // 0.9 m wide, the landing ends at 3.14.
    expect(fitted.at).toEqual({ x: 0.085, z: 0 })
  })

  it('a gap beside the last flight does not change the width', () => {
    // Faces at x 2.2 and 3.3 round a flight 1 m wide.
    expect(fit({ w: [2.125, 1, 2.125, 6], v: [3.375, 1, 3.375, 6] })?.width).toBe(1)
  })
})
