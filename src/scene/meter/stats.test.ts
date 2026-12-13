// The meter's numbers (SPEC v21 rule 2): the window of samples, the median and the 95th percentile.
import { describe, expect, it } from 'vitest'
import { METER_FRAMES, median, percentile, SampleWindow, summarise } from './stats'

describe('SampleWindow', () => {
  it('keeps the last 120 frames, oldest first, and drops the rest', () => {
    const window = new SampleWindow()
    expect(METER_FRAMES).toBe(120)
    for (let i = 0; i < 125; i++) window.push(i)
    expect(window.count).toBe(120)
    const values = window.values()
    expect(values).toHaveLength(120)
    expect(values[0]).toBe(5)
    expect(values[119]).toBe(124)
  })

  it('holds what it has, oldest first, before it is full', () => {
    const window = new SampleWindow(4)
    window.push(1)
    window.push(2)
    window.push(3)
    expect(window.values()).toEqual([1, 2, 3])
  })
})

describe('median and percentile', () => {
  it('the middle sample, or the mean of the two in the middle', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 3, 2])).toBe(2.5)
    expect(median([])).toBeUndefined()
  })

  it('the nearest rank for the 95th percentile', () => {
    const hundred = Array.from({ length: 100 }, (_, i) => i + 1)
    expect(percentile(hundred, 0.95)).toBe(95)
    const twenty = Array.from({ length: 20 }, (_, i) => i + 1)
    expect(percentile(twenty, 0.95)).toBe(19)
    expect(percentile([], 0.95)).toBeUndefined()
  })

  it('summarises a window, and says nothing of an empty one', () => {
    expect(summarise([2, 4, 6])).toEqual({ median: 4, p95: 6 })
    expect(summarise([])).toBeNull()
  })
})
