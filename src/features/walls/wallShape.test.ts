import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS, WALL_CUT_HEIGHT, WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import type { Opening, OpeningPreset } from '../../core/types'
import { faceFinishes, wallBoxes, wallEnds, type WallBox } from './wallShape'
import { wall, type Ends } from './testDocs'

const opening = (preset: OpeningPreset, offset: number): Opening => ({
  id: preset,
  wallId: 'w',
  offset,
  flip: false,
  frame: { kind: 'painted', color: '#f6f1e7' },
  leaf: { kind: 'wood', color: '#b98a5e' },
  ...structuredClone(OPENING_PRESETS[preset]),
})

/** Boxes as [from, to, bottom, top], rounded. */
const rounded = (boxes: WallBox[]) =>
  boxes.map((b) => [b.from, b.to, b.bottom, b.top].map((v) => Math.round(v * 1000) / 1000))

const flush: [number, number] = [0, 0]

describe('wallBoxes', () => {
  it('is one box for a solid wall', () => {
    expect(rounded(wallBoxes(4, [], WALL_HEIGHT, flush))).toEqual([[0, 4, 0, 3]])
  })

  it('leaves the hole of a door', () => {
    expect(rounded(wallBoxes(4, [opening('door', 2)], WALL_HEIGHT, flush))).toEqual([
      [0, 1.55, 0, 3],
      [1.55, 2.45, 2.1, 3],
      [2.45, 4, 0, 3],
    ])
  })

  it('fills below the sill and above the head of a window', () => {
    expect(rounded(wallBoxes(4, [opening('windowSmall', 2)], WALL_HEIGHT, flush))).toEqual([
      [0, 1.6, 0, 3],
      [1.6, 2.4, 0, 1.2],
      [1.6, 2.4, 2, 3],
      [2.4, 4, 0, 3],
    ])
  })

  it('handles two openings given out of order', () => {
    const openings = [opening('windowTall', 4.5), opening('door', 1.5)]
    expect(rounded(wallBoxes(6, openings, WALL_HEIGHT, flush))).toEqual([
      [0, 1.05, 0, 3],
      [1.05, 1.95, 2.1, 3],
      [1.95, 4.1, 0, 3],
      [4.1, 4.9, 0, 0.6],
      [4.1, 4.9, 2.2, 3],
      [4.9, 6, 0, 3],
    ])
  })

  it('clips every piece to a cut wall, leaving a door gap', () => {
    const openings = [opening('door', 1), opening('windowSmall', 3)]
    expect(rounded(wallBoxes(4, openings, WALL_CUT_HEIGHT, flush))).toEqual([
      [0, 0.55, 0, 0.3],
      [1.45, 2.6, 0, 0.3],
      [2.6, 3.4, 0, 0.3],
      [3.4, 4, 0, 0.3],
    ])
  })

  it('stretches or trims the outer pieces at the ends', () => {
    expect(rounded(wallBoxes(4, [], WALL_HEIGHT, [0.075, -0.075]))).toEqual([[-0.075, 3.925, 0, 3]])
  })

  it('stays sensible for openings that overlap or overrun (a hand-edited file)', () => {
    const boxes = wallBoxes(2, [opening('doubleDoor', 0.5), opening('door', 1)], WALL_HEIGHT, flush)
    expect(boxes.every((b) => b.to > b.from && b.top > b.bottom)).toBe(true)
  })
})

describe('wallEnds', () => {
  const ends = (list: Record<string, Ends>) =>
    Object.fromEntries(wallEnds(Object.entries(list).map(([id, e]) => wall(id, e))))
  const half = WALL_THICKNESS / 2

  it('leaves a free-standing wall alone', () => {
    expect(ends({ w: [0, 0, 4, 0] })).toEqual({ w: [0, 0] })
  })

  it('fills an L corner with exactly one of the two walls', () => {
    expect(ends({ x: [0, 0, 4, 0], z: [4, 0, 4, 3] })).toEqual({
      x: [0, half],
      z: [-half, 0],
    })
  })

  it('reaches the faces of walls of their own thickness and offset (v12)', () => {
    // x: 0.3 centred (0.15 each side). z: 0.4 with its body 0.1 towards its left (+x): 0.3 on +x, 0.1 on -x.
    const x = { ...wall('x', [0, 0, 4, 0]), thickness: 0.3 }
    const z = { ...wall('z', [0, 0, 0, 3]), thickness: 0.4, offset: 0.1 }
    const result = Object.fromEntries(wallEnds([x, z]))
    // x runs through to z's outer face (0.1 on -x); z stops at x's face towards it (0.15 on +z).
    expect(result.x[0]).toBeCloseTo(0.1)
    expect(result.z[0]).toBeCloseTo(-0.15)
  })

  it('butts the stem of a T against the straight run', () => {
    expect(ends({ a: [0, 0, 0, 2], b: [0, 2, 0, 4], stem: [3, 2, 0, 2] })).toEqual({
      a: [0, 0],
      b: [0, 0],
      stem: [0, -half],
    })
  })

  it('runs one direction through a cross', () => {
    const cross = ends({
      w: [0, 0, 2, 0],
      e: [2, 0, 4, 0],
      n: [2, -2, 2, 0],
      s: [2, 0, 2, 2],
    })
    expect(cross).toEqual({
      w: [0, 0],
      e: [0, 0],
      n: [0, -half],
      s: [-half, 0],
    })
  })

  it('does nothing where a straight run continues', () => {
    expect(ends({ a: [0, 0, 2, 0], b: [2, 0, 4, 0] })).toEqual({
      a: [0, 0],
      b: [0, 0],
    })
  })
})

describe('faceFinishes', () => {
  it('finishes -z with the left side and +z with the right, chalk plaster elsewhere', () => {
    const plaster = (color: 'chalk' | 'sage' | 'ink') => ({ kind: 'plaster', color }) as const
    // BoxGeometry's material order is +x, -x, +y, -y, +z, -z.
    expect(faceFinishes({ left: plaster('sage'), right: plaster('ink') })).toEqual([
      ...Array(4).fill(plaster('chalk')),
      plaster('ink'),
      plaster('sage'),
    ])
  })
})
