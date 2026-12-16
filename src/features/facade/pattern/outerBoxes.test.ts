import { describe, expect, it } from 'vitest'
import { FACADE_CLEAR } from '../../../core/constants'
import { layerDepth, outerBoxes } from './outerBoxes'
import { placeCopies } from './placeCopies'
import { constant, copy, pattern } from './patternTestKit'

const face = { length: 4, height: 3, openings: [{ x0: 1, y0: 1, x1: 2, y1: 2 }] }

describe('a pattern’s outer boxes (SPEC v36 rule 8)', () => {
  it('one per run of the face, broken at each opening’s clear span, gap + depth + the most push deep', () => {
    const p = pattern({ rules: [{ property: 'push', driver: { kind: 'height' }, min: 0, max: 0.2, ease: 'linear' }] })
    const copies = placeCopies(p, face)
    const most = Math.max(...copies.map((c) => c.push))
    expect(most).toBeGreaterThan(0.15)
    const boxes = outerBoxes(p, face, copies, 0.05)
    expect(boxes.map(({ x0, x1 }) => [x0, x1])).toEqual([
      [0, 1 - FACADE_CLEAR],
      [2 + FACADE_CLEAR, 4],
    ])
    expect(boxes.every((b) => b.y0 === 0 && b.y1 === 3)).toBe(true)
    expect(boxes[0].depth).toBeCloseTo(0.05 + 0.1 + most, 12)
  })

  it('a band’s boxes run its height within the face, broken only by openings reaching into it', () => {
    const low = pattern({ band: { x0: 0.5, x1: 9, y0: 0, y1: 0.8 } })
    expect(outerBoxes(low, face, placeCopies(low, face), 0)).toEqual([{ x0: 0.5, x1: 4, y0: 0, y1: 0.8, depth: 0.1 }])
  })

  it('cut at openings breaks the same way; nothing shown, no boxes', () => {
    const cut = pattern({ atOpenings: 'cut' })
    expect(outerBoxes(cut, face, placeCopies(cut, face), 0)).toHaveLength(2)
    const away = pattern({ band: { x0: 5, x1: 6, y0: 0, y1: 1 } })
    expect(outerBoxes(away, face, [], 0)).toEqual([])
  })

  it('copies pushed into the face still leave a layer; no copies, the cell’s depth', () => {
    expect(layerDepth(pattern(), [copy({ push: -1 })], 0)).toBe(0.005)
    expect(layerDepth(pattern({ rules: [constant('push', 1, 0, 0.3)] }), [], 0.05)).toBeCloseTo(0.15, 12)
  })
})
