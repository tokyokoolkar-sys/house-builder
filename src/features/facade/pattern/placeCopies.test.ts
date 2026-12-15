import { describe, expect, it } from 'vitest'
import { PATTERN_COPIES_MAX } from '../../../core/constants'
import { defaultPattern } from '../../../core/facadePattern'
import type { FacadePattern, FacadeRule } from '../../../core/types'
import { placeCopies } from './placeCopies'

/** A 1 m square cell with no joints, fixed size, no offsets, no rules, unless changed. */
const pattern = (over: Partial<FacadePattern> = {}): FacadePattern => ({
  ...defaultPattern(),
  cell: { w: 1, h: 1, d: 0.1, parts: defaultPattern().cell.parts },
  fit: 'fixed',
  rowOffset: 0,
  ...over,
})
const face = (length: number, height: number, openings: { x0: number; y0: number; x1: number; y1: number }[] = []) => ({ length, height, openings })
const row = (copies: { x: number; y: number }[], y: number) => copies.filter((c) => Math.abs(c.y - y) < 1e-9).map((c) => c.x)
const constant = (property: FacadeRule['property'], value: number, min = 0, max = 1): FacadeRule => ({ property, driver: { kind: 'constant', value }, min, max, ease: 'linear' })

describe('placeCopies: fits (SPEC v36 rule 6)', () => {
  it('fixed: 1 m cells fill a 4 × 2 face from its start, none clipped', () => {
    const copies = placeCopies(pattern(), face(4, 2))
    expect(copies).toHaveLength(8)
    expect(row(copies, 0.5)).toEqual([0.5, 1.5, 2.5, 3.5])
    expect(copies.every((c) => !c.clipped && c.scaleX === 1 && c.scaleY === 1)).toBe(true)
  })

  it('fixed: the copy crossing the face’s end is trimmed there (clipped)', () => {
    const copies = placeCopies(pattern(), face(4.5, 1))
    expect(row(copies, 0.5)).toEqual([0.5, 1.5, 2.5, 3.5, 4.5])
    expect(copies.map((c) => c.clipped)).toEqual([false, false, false, false, true])
  })

  it('stretch: a whole number of cells, each stretched to fit', () => {
    const copies = placeCopies(pattern({ fit: 'stretch' }), face(4.4, 1))
    expect(copies).toHaveLength(4)
    expect(copies[0].scaleX).toBeCloseTo(1.1, 9)
    expect(copies[0].scaleY).toBeCloseTo(1, 9)
    expect(copies.every((c) => !c.clipped)).toBe(true)
  })

  it('count: countX × countY cells over the face', () => {
    const copies = placeCopies(pattern({ fit: 'count', countX: 3, countY: 2 }), face(4, 2))
    expect(copies).toHaveLength(6)
    expect(copies[0].scaleX).toBeCloseTo(4 / 3, 9)
    expect(row(copies, 0.5).map((x) => +x.toFixed(6))).toEqual([0.666667, 2, 3.333333])
  })

  it('joints: the pitch is the cell and its joint, per axis', () => {
    const copies = placeCopies(pattern({ jointX: 0.25, jointY: 0.5 }), face(5, 3))
    expect(row(copies, 0.75)).toEqual([0.625, 1.875, 3.125, 4.375])
    expect([...new Set(copies.map((c) => c.y))]).toEqual([0.75, 2.25])
  })
})

describe('placeCopies: offsets and the band', () => {
  it('a row offset of a half shifts every other row by half a pitch, a part copy at each end', () => {
    const copies = placeCopies(pattern({ rowOffset: 0.5 }), face(4, 2))
    expect(row(copies, 0.5)).toEqual([0.5, 1.5, 2.5, 3.5])
    expect(row(copies, 1.5)).toEqual([0, 1, 2, 3, 4])
    const ends = copies.filter((c) => c.y === 1.5 && (c.x === 0 || c.x === 4))
    expect(ends.every((c) => c.clipped)).toBe(true)
  })

  it('a column offset of a half shifts every other column up by half a pitch', () => {
    const copies = placeCopies(pattern({ colOffset: 0.5 }), face(2, 2))
    const column = (x: number) => copies.filter((c) => c.x === x).map((c) => c.y)
    expect(column(0.5)).toEqual([0.5, 1.5])
    expect(column(1.5)).toEqual([0, 1, 2])
  })

  it('offsets move the layout’s start', () => {
    expect(row(placeCopies(pattern({ offsetX: 0.25 }), face(2, 1)), 0.5)).toEqual([-0.25, 0.75, 1.75])
    expect([...new Set(placeCopies(pattern({ offsetY: 0.5 }), face(1, 2)).map((c) => c.y))]).toEqual([0, 1, 2])
  })

  it('a band limits the copies to it, the layout fitted to the band', () => {
    const copies = placeCopies(pattern({ fit: 'stretch', band: { x0: 1, x1: 3.2, y0: 0.5, y1: 1.5 } }), face(4, 3))
    expect(copies).toHaveLength(2)
    expect(copies.map((c) => +c.x.toFixed(6))).toEqual([1.55, 2.65])
    expect(copies.every((c) => c.y === 1 && !c.clipped)).toBe(true)
  })

  it('copies crossing the band’s edge are clipped; a band wholly off the face has none', () => {
    const copies = placeCopies(pattern({ band: { x0: 0.5, x1: 2, y0: 0, y1: 1 } }), face(4, 1))
    expect(copies.map((c) => [c.x, c.clipped])).toEqual([[1, false], [2, true]])
    expect(placeCopies(pattern({ band: { x0: 5, x1: 6, y0: 0, y1: 1 } }), face(4, 1))).toEqual([])
  })
})

describe('placeCopies: openings', () => {
  const hole = [{ x0: 1.2, y0: 0.2, x1: 1.8, y1: 0.8 }]

  it('skip drops a copy meeting an opening’s clear rectangle', () => {
    const copies = placeCopies(pattern(), face(4, 2, hole))
    expect(copies).toHaveLength(7)
    expect(copies.some((c) => c.x === 1.5 && c.y === 0.5)).toBe(false)
  })

  it('the clear rectangle is FACADE_CLEAR round the opening', () => {
    // 0.97..2.03 grows to 0.92..2.08, which meets the copies either side too.
    expect(placeCopies(pattern(), face(4, 1, [{ x0: 0.97, y0: 0.2, x1: 2.03, y1: 0.8 }])).map((c) => c.x)).toEqual([3.5])
  })

  it('cut keeps it, clipped', () => {
    const copies = placeCopies(pattern({ atOpenings: 'cut' }), face(4, 2, hole))
    expect(copies).toHaveLength(8)
    expect(copies.filter((c) => c.clipped).map((c) => [c.x, c.y])).toEqual([[1.5, 0.5]])
  })

  it('cut leaves out a copy wholly inside a clear rectangle', () => {
    expect(placeCopies(pattern({ atOpenings: 'cut' }), face(3, 1, [{ x0: 0.9, y0: -0.1, x1: 2.1, y1: 1.1 }])).map((c) => c.x)).toEqual([0.5, 2.5])
  })

  it('skip tests the copy’s box after its own scale', () => {
    const small = placeCopies(pattern({ rules: [constant('size', 1, 0.5, 0.5)] }), face(4, 1, [{ x0: 2.8, y0: 0.2, x1: 2.9, y1: 0.8 }]))
    // Halved, the copy at 2.5 spans 2.25..2.75 and misses the clear rectangle 2.75..2.95.
    expect(small.map((c) => c.x)).toEqual([0.5, 1.5, 2.5, 3.5])
  })
})

describe('placeCopies: rules, limits and determinism', () => {
  it('stops at PATTERN_COPIES_MAX copies', () => {
    const copies = placeCopies(pattern({ cell: { w: 0.02, h: 0.02, d: 0.01, parts: [] }, fit: 'count', countX: 400, countY: 400 }), face(8, 8))
    expect(copies).toHaveLength(PATTERN_COPIES_MAX)
  })

  it('omit drops the copies where its eased value is at least a half', () => {
    expect(placeCopies(pattern({ rules: [constant('omit', 0.5)] }), face(4, 2))).toEqual([])
    expect(placeCopies(pattern({ rules: [constant('omit', 0.49)] }), face(4, 2))).toHaveLength(8)
  })

  it('carries push, turn, tilt, shade and open; no rule leaves open null', () => {
    const rules = [constant('push', 1, 0, 0.1), constant('turn', 0.5, 0, 40), constant('tilt', 1, 0, -10), constant('shade', 1, -0.5, -0.2), constant('open', 0.5, 0, 0.8)]
    const [copy] = placeCopies(pattern({ rules }), face(1, 1))
    expect(copy).toMatchObject({ push: 0.1, turn: 20, tilt: -10, shade: -0.2, open: 0.4, scale: 1 })
    expect(placeCopies(pattern(), face(1, 1))[0].open).toBeNull()
  })

  it('the same pattern and face give the same copies', () => {
    const p = pattern({ fit: 'stretch', rowOffset: 0.5, rules: [{ property: 'push', driver: { kind: 'noise', scale: 0.7, seed: 9 }, min: 0, max: 0.05, ease: 'inOut' }] })
    expect(placeCopies(p, face(6.3, 2.7))).toEqual(placeCopies(structuredClone(p), face(6.3, 2.7)))
  })

  it('an empty face or band gives none', () => {
    expect(placeCopies(pattern(), face(0, 3))).toEqual([])
    expect(placeCopies(pattern({ band: { x0: 1, x1: 1, y0: 0, y1: 1 } }), face(4, 3))).toEqual([])
  })
})
