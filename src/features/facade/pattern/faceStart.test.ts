// v38 (SPEC v38 rule 13): a face that starts anywhere (a wrap's), and a window with its own top.
import { describe, expect, it } from 'vitest'
import { defaultPattern } from '../../../core/facadePattern'
import type { FacadePattern } from '../../../core/types'
import { shownRect } from './outerBoxes'
import { placeCopies } from './placeCopies'
import { windowed } from './windowLayout'

const brick = (fit: FacadePattern['fit']): FacadePattern => ({ ...defaultPattern(), fit })
const xs = (pattern: FacadePattern, face: Parameters<typeof placeCopies>[1], from: number, to: number) =>
  [...new Set(placeCopies(pattern, face).filter((c) => c.y < 0.1 && c.x > from && c.x < to).map((c) => c.x.toFixed(9)))].sort()

describe('a face starting anywhere (SPEC v38 rule 13)', () => {
  it('fixed-size columns over a whole face stand from face metre 0, wherever the face starts', () => {
    const pattern = brick('fixed')
    const own = { length: 4, height: 2, openings: [] }
    const earlier = { length: 6.13, height: 2, openings: [], start: -2.13 }
    expect(xs(pattern, earlier, 0.5, 3.5)).toEqual(xs(pattern, own, 0.5, 3.5))
    const later = { length: 3, height: 2, openings: [], start: 7.07 }
    const long = { length: 11, height: 2, openings: [] }
    expect(xs(pattern, later, 7.5, 9.5)).toEqual(xs(pattern, long, 7.5, 9.5))
  })

  it('a refit layout stands from the face’s start: the same copies, moved with it', () => {
    for (const fit of ['stretch', 'count'] as const) {
      const pattern = brick(fit)
      const at0 = placeCopies(pattern, { length: 6, height: 2, openings: [] })
      const moved = placeCopies(pattern, { length: 6, height: 2, openings: [], start: -2.5 })
      expect(moved.map((c) => [c.x + 2.5, c.y, c.clipped])).toEqual(at0.map((c) => [expect.closeTo(c.x, 9), c.y, c.clipped]))
    }
  })

  it('nothing is drawn outside the face, before its start or past its end', () => {
    const pattern = brick('fixed')
    const face = { length: 3, height: 2, openings: [], start: -1 }
    const half = pattern.cell.w / 2
    for (const copy of placeCopies(pattern, face)) {
      expect(copy.x + half).toBeGreaterThan(-1)
      expect(copy.x - half).toBeLessThan(2)
    }
    expect(shownRect(pattern, face)).toEqual({ x0: -1, y0: 0, x1: 2, y1: 2 })
  })

  it('a window narrows the face to its stretch and, with a top, its height', () => {
    const face = { length: 6, height: 3, openings: [], start: -2 }
    expect(windowed(brick('fixed'), face, { x0: -1, x1: 1 }).band).toEqual({ x0: -1, x1: 1, y0: 0, y1: 3 })
    expect(windowed(brick('fixed'), face, { x0: -3, x1: 1, y1: 2 }).band).toEqual({ x0: -2, x1: 1, y0: 0, y1: 2 })
  })
})

describe('column offsets on a face starting anywhere (C2 review)', () => {
  it('a column keeps its rise wherever the face starts', () => {
    const pattern = { ...brick('fixed'), colOffset: 0.3, rowOffset: 0, offsetX: 0.07 }
    const at = (face: Parameters<typeof placeCopies>[1]) =>
      Object.fromEntries(placeCopies(pattern, face).filter((c) => c.x > 1 && c.x < 3 && c.y < 0.2).map((c) => [c.x.toFixed(6), c.y.toFixed(9)]))
    const own = at({ length: 4, height: 2, openings: [] })
    expect(Object.keys(own).length).toBeGreaterThan(3)
    for (const start of [-0.3, -1.3, -4.25, 0.6]) expect(at({ length: 4 - start, height: 2, openings: [], start }), String(start)).toEqual(own)
  })
})
