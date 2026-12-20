// v44 (SPEC v44 D1): a wall cut round holes one above another, column by column.
import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import type { Opening, OpeningSpec } from '../../core/types'
import { wallBoxes, type WallBox } from './wallShape'

const hole = (id: string, offset: number, spec: Partial<OpeningSpec> & Partial<Opening> = {}): Opening => ({
  id,
  wallId: 'w',
  offset,
  flip: false,
  frame: { kind: 'painted', color: '#ffffff' },
  leaf: { kind: 'wood', color: '#b98a5e' },
  ...structuredClone(OPENING_PRESETS.windowSmall),
  ...spec,
})

/** Whether a point (x along, y up) is in one of the boxes, a sloped one read along its lines. */
function inBoxes(boxes: readonly WallBox[], x: number, y: number): boolean {
  return boxes.some((box) => {
    if (x <= box.from || x >= box.to) return false
    const f = (x - box.from) / (box.to - box.from)
    const bottom = box.bottomAt ? box.bottomAt[0] + (box.bottomAt[1] - box.bottomAt[0]) * f : box.bottom
    const top = box.topAt ? box.topAt[0] + (box.topAt[1] - box.topAt[0]) * f : box.top
    return y > bottom && y < top
  })
}
const inHole = (holes: readonly Opening[], x: number, y: number) =>
  holes.some((h) => Math.abs(x - h.offset) < h.width / 2 && y > h.sill && y < h.sill + h.height)

/** Every sample of a 6 x 6 m wall is wall or hole, never both, never neither. */
function covers(holes: Opening[], height = 6): void {
  const boxes = wallBoxes(6, holes, height, [0, 0])
  for (let x = 0.013; x < 6; x += 0.037) {
    for (let y = 0.011; y < height; y += 0.041) expect(inBoxes(boxes, x, y)).toBe(!inHole(holes, x, y))
  }
}

describe('holes one above another', () => {
  it('cuts two stacked windows of one width', () => {
    covers([hole('a', 3, { sill: 0.5, height: 1, width: 1.2 }), hole('b', 3, { sill: 3.5, height: 1, width: 1.2 })])
  })

  it('cuts stacked holes of different widths and places, and three high', () => {
    covers([
      hole('a', 2.5, { sill: 0.5, height: 1, width: 2 }),
      hole('b', 3, { sill: 2, height: 1, width: 1 }),
      hole('c', 3.3, { sill: 4, height: 1.2, width: 1.5 }),
      hole('d', 5.2, { sill: 1, height: 1, width: 0.8 }),
    ])
  })

  it('leaves no wall inside holes that overlap in height, one inside another or partly', () => {
    covers([hole('a', 3, { sill: 1, height: 3, width: 2 }), hole('b', 3.2, { sill: 2, height: 1, width: 1 })])
    covers([hole('a', 2.5, { sill: 1, height: 2, width: 2 }), hole('b', 3.5, { sill: 2.5, height: 2, width: 2 })])
  })

  it('cuts a round window over a round window, each piece between them following both curves', () => {
    const low = hole('l', 3, { sill: 0.5, height: 1.2, width: 1.2, shape: 'round' })
    const high = hole('h', 3, { sill: 2.2, height: 1.2, width: 1.2, shape: 'round' })
    const boxes = wallBoxes(6, [low, high], 6, [0, 0])
    expect(boxes.some((box) => box.bottomAt && box.topAt)).toBe(true)
    // Between the two circles at the middle (1.7 to 2.2 m), and near an edge under, in and over the lower one.
    expect(inBoxes(boxes, 3.01, 1.95)).toBe(true)
    expect(inBoxes(boxes, 3.01, 1.6)).toBe(false)
    expect(inBoxes(boxes, 3.01, 2.3)).toBe(false)
    expect(inBoxes(boxes, 2.45, 0.7)).toBe(true)
    expect(inBoxes(boxes, 2.45, 1.1)).toBe(false)
    expect(inBoxes(boxes, 2.45, 1.5)).toBe(true)
  })

  it('cuts a window over a door', () => {
    covers([hole('d', 2, { ...OPENING_PRESETS.door }), hole('w', 2.2, { sill: 2.4, height: 0.8, width: 1.4 })])
  })

  it('cuts an arch under a rectangle, along its curve', () => {
    const arch = hole('a', 3, { sill: 0.5, height: 2, width: 1.6, shape: 'arch', rise: 0.5 })
    const top = hole('t', 3, { sill: 3, height: 1, width: 1.2 })
    const boxes = wallBoxes(6, [arch, top], 6, [0, 0])
    // Over the arch's shoulders the wall comes down to its curve; above the crown, up to the window's sill.
    expect(inBoxes(boxes, 2.25, 2.45)).toBe(true)
    expect(inBoxes(boxes, 3.01, 2.45)).toBe(false)
    expect(inBoxes(boxes, 3.01, 2.7)).toBe(true)
    expect(inBoxes(boxes, 3.01, 3.5)).toBe(false)
    expect(inBoxes(boxes, 3.01, 4.5)).toBe(true)
    // The piece under the arch is one again, joined across the columns the window above cut it into.
    expect(boxes.filter((box) => box.bottom === 0 && box.top === 0.5)).toEqual([{ from: 2.2, to: 3.8, bottom: 0, top: 0.5, overOpening: true, bent: true }])
  })

  it('wears each hole\'s reveal on the faces round it', () => {
    const boxes = wallBoxes(6, [hole('a', 3, { sill: 0.5, height: 1, depth: 'left' }), hole('b', 3, { sill: 3, height: 1, depth: 'right' })], 6, [0, 0])
    const between = boxes.find((box) => box.bottom === 1.5 && box.top === 3)!
    expect(between.reveal).toEqual({ bottom: 'right', top: 'left' })
  })

  it('cuts holes that share no stretch into the same boxes as before, in the same order', () => {
    // Given in the wrong order, as a save may hold them.
    const apart = [hole('b', 4, { sill: 2, width: 1.5, depth: 'left' }), hole('a', 1, { width: 1 })]
    expect(wallBoxes(6, apart, 3, [0.1, 0.1])).toEqual([
      { from: -0.1, to: 0.5, bottom: 0, top: 3 },
      { from: 0.5, to: 1.5, bottom: 0, top: 1.2, overOpening: true, bent: true },
      { from: 0.5, to: 1.5, bottom: 2, top: 3, overOpening: true, bent: true },
      { from: 1.5, to: 3.25, bottom: 0, top: 3, reveal: { plus: 'right' } },
      { from: 3.25, to: 4.75, bottom: 0, top: 2, overOpening: true, bent: true, reveal: { top: 'right' } },
      { from: 3.25, to: 4.75, bottom: 2.8, top: 3, overOpening: true, bent: true, reveal: { bottom: 'right' } },
      { from: 4.75, to: 6.1, bottom: 0, top: 3, reveal: { minus: 'right' } },
    ])
  })
})
