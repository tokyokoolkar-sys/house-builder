import { describe, expect, it, vi } from 'vitest'
import { byList } from './byList'

describe('byList', () => {
  const [a, b, c] = [{ n: 1 }, { n: 2 }, { n: 3 }]
  const summing = (keep?: number) => {
    const make = vi.fn((list: readonly { n: number }[]) => list.reduce((sum, { n }) => sum + n, 0))
    return { make, sum: byList(make, keep) }
  }

  it('works once for the same things in the same order, whatever list they come in', () => {
    const { make, sum } = summing()
    expect([sum([a, b]), sum([a, b]), sum([a, b])]).toEqual([3, 3, 3])
    expect(make).toHaveBeenCalledTimes(1)
  })

  it('works anew for one changed, added, gone or moved', () => {
    const { make, sum } = summing()
    expect([sum([a, b]), sum([a, { n: 5 }]), sum([a, b, c]), sum([a]), sum([b, a]), sum([])]).toEqual([3, 6, 6, 1, 3, 0])
    expect(make).toHaveBeenCalledTimes(6)
  })

  it('is not fooled by a list changed after it was given', () => {
    const { sum } = summing()
    const list = [a, b]
    sum(list)
    list[1] = c
    expect(sum(list)).toBe(4)
    expect(sum([a, b])).toBe(3)
  })

  it('forgets the list longest unused', () => {
    const { make, sum } = summing(2)
    sum([a])
    sum([b])
    sum([a])
    sum([c])
    expect(make).toHaveBeenCalledTimes(3)
    sum([a])
    expect(make).toHaveBeenCalledTimes(3)
    sum([b])
    expect(make).toHaveBeenCalledTimes(4)
  })
})
