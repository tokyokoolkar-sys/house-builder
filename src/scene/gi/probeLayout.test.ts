import { Box3, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { probeLayout, sameLayout } from './probeLayout'

const box = (min: [number, number, number], max: [number, number, number]) => new Box3(new Vector3(...min), new Vector3(...max))
const total = ({ counts }: { counts: [number, number, number] }) => counts[0] * counts[1] * counts[2]

describe('probeLayout', () => {
  it('puts a small house in a 1 m grid with a metre round it, from the ground to half a metre over the top', () => {
    const layout = probeLayout(box([-4, 0, -3], [4, 3, 3]))
    expect(layout.origin.toArray()).toEqual([-5, 0, -4])
    // 10 x 3.5 x 8 m
    expect(layout.counts).toEqual([11, 5, 9])
    expect(layout.spacing.x).toBeCloseTo(1)
    expect(layout.spacing.y).toBeCloseTo(0.875)
    expect(layout.spacing.z).toBeCloseTo(1)
    const last = layout.origin.clone().add(new Vector3(10 * layout.spacing.x, 4 * layout.spacing.y, 8 * layout.spacing.z))
    expect(last.x).toBeCloseTo(5)
    expect(last.y).toBeCloseTo(3.5)
    expect(last.z).toBeCloseTo(4)
  })

  it('keeps the 40-room house (20 x 6 x 16 m) at 1 m, under the cap', () => {
    const layout = probeLayout(box([-10, 0, -8], [10, 6, 8]))
    expect(layout.counts).toEqual([23, 8, 19])
    expect(total(layout)).toBe(3496)
    expect(layout.spacing.x).toBeCloseTo(1)
    expect(layout.spacing.z).toBeCloseTo(1)
  })

  it('grows the spacing in 1.25 steps on a huge site until the grid fits the cap', () => {
    const layout = probeLayout(box([-100, 0, -100], [100, 20, 100]))
    expect(total(layout)).toBeLessThanOrEqual(4096)
    // 202 x 20.5 x 202 m: the first power of 1.25 whose grid fits, and the one before it does not
    const countsAt = (step: number) => [202, 20.5, 202].map((length) => Math.max(2, Math.ceil(length / step - 1e-9) + 1))
    let k = 0
    while (countsAt(1.25 ** k).reduce((a, b) => a * b) > 4096) k++
    expect(k).toBeGreaterThan(0)
    expect(layout.counts).toEqual(countsAt(1.25 ** k))
    expect(layout.spacing.x).toBeLessThanOrEqual(1.25 ** k + 1e-9)
    expect(layout.spacing.x).toBeGreaterThan(1.25 ** (k - 1))
  })

  it('keeps at least two probes on every axis', () => {
    const layout = probeLayout(box([0, 0, 0], [0.1, 0.1, 0.1]), 8)
    expect(layout.counts.every((n) => n >= 2)).toBe(true)
    const flat = probeLayout(box([-50, 0, -50], [50, 0.1, 50]), 64)
    expect(flat.counts[1]).toBe(2)
    expect(total(flat)).toBeLessThanOrEqual(64)
  })

  it('gives an empty lot a small grid round the centre', () => {
    const layout = probeLayout(new Box3())
    expect(layout.origin.toArray()).toEqual([-1, 0, -1])
    expect(layout.counts).toEqual([3, 5, 3])
  })

  it('tells the same layout from a moved one', () => {
    const a = probeLayout(box([-4, 0, -3], [4, 3, 3]))
    expect(sameLayout(a, probeLayout(box([-4, 0, -3], [4, 3, 3])))).toBe(true)
    expect(sameLayout(a, probeLayout(box([-4, 0, -3], [5, 3, 3])))).toBe(false)
  })
})
