import { describe, expect, it, vi } from 'vitest'
import { byText } from './byText'

describe('byText', () => {
  const adding = (keep?: number) => {
    const make = vi.fn((ring: { x: number }[], by: number) => ring.map(({ x }) => x + by))
    return { make, add: byText(make, keep) }
  }

  it('works once for what says the same, whatever objects it comes in', () => {
    const { make, add } = adding()
    const first = add([{ x: 1 }, { x: 2 }], 1)
    expect(first).toEqual([2, 3])
    expect(add([{ x: 1 }, { x: 2 }], 1)).toBe(first)
    expect(make).toHaveBeenCalledTimes(1)
  })

  it('works anew for one number changed, added, gone or moved, in any of what it is given', () => {
    const { make, add } = adding()
    expect([add([{ x: 1 }, { x: 2 }], 1), add([{ x: 1 }, { x: 2.0000001 }], 1), add([{ x: 2 }, { x: 1 }], 1), add([{ x: 1 }], 1), add([{ x: 1 }, { x: 2 }], 2), add([], 1)]).toEqual([[2, 3], [2, 3.0000001], [3, 2], [2], [3, 4], []])
    expect(make).toHaveBeenCalledTimes(6)
  })

  it('is not fooled by a ring changed after it was given', () => {
    const { add } = adding()
    const ring = [{ x: 1 }]
    add(ring, 1)
    ring[0].x = 5
    expect(add(ring, 1)).toEqual([6])
    expect(add([{ x: 1 }], 1)).toEqual([2])
  })

  it('holds no more than it may, and lets go of the one longest unasked for', () => {
    const { make, add } = adding(2)
    for (const x of [1, 2, 1, 3]) add([{ x }], 0)
    expect(make).toHaveBeenCalledTimes(3)
    add([{ x: 1 }], 0)
    expect(make).toHaveBeenCalledTimes(3)
    add([{ x: 2 }], 0)
    expect(make).toHaveBeenCalledTimes(4)
  })

  it('cannot be written to, as all who ask share one answer', () => {
    const { add } = adding()
    expect(() => add([{ x: 1 }], 1).push(9)).toThrow()
    expect(add([{ x: 1 }], 1)).toEqual([2])
  })

  it('keeps an answer of nothing too', () => {
    const make = vi.fn((): null => null)
    const none = byText(make)
    expect([none(), none()]).toEqual([null, null])
    expect(make).toHaveBeenCalledTimes(1)
  })
})
