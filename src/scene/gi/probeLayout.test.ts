import { Box3, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import type { Lot } from '../../core/types'
import { MAX_PROBES } from './ddgiKernels'
import { probeLayout, sameLayout, type ProbeLayout } from './probeLayout'

const box = (min: [number, number, number], max: [number, number, number]) => new Box3(new Vector3(...min), new Vector3(...max))
const total = ({ counts }: { counts: [number, number, number] }) => counts[0] * counts[1] * counts[2]

describe('probeLayout', () => {
  it('puts a small house in a 0.5 m grid with a metre round it, from the ground to half a metre over the top', () => {
    const layout = probeLayout(box([-4, 0, -3], [4, 3, 3]))
    expect(layout.origin.x).toBeCloseTo(-5, 2)
    expect([layout.origin.y, layout.origin.z]).toEqual([0, -4])
    // 10 x 3.5 x 8 m
    expect(layout.counts).toEqual([21, 8, 17])
    expect(layout.spacing.x).toBeCloseTo(0.5)
    expect(layout.spacing.y).toBeCloseTo(0.5)
    expect(layout.spacing.z).toBeCloseTo(0.5)
    const last = layout.origin.clone().add(new Vector3(20 * layout.spacing.x, 7 * layout.spacing.y, 16 * layout.spacing.z))
    expect(last.x).toBeCloseTo(5, 2)
    expect(last.y).toBeCloseTo(3.5)
    expect(last.z).toBeCloseTo(4)
  })

  it('grows the 40-room house (20 x 6 x 16 m) one step, to about 0.6 m, to stay under the cap', () => {
    const layout = probeLayout(box([-10, 0, -8], [10, 6, 8]))
    // 22 x 6.5 x 18 m: at 0.5 m 45 x 14 x 37 = 23 310 probes, over 16 384; at 0.625 m it fits
    expect(layout.counts).toEqual([37, 12, 30])
    expect(total(layout)).toBe(13320)
    expect(layout.spacing.x).toBeCloseTo(22 / 36)
    expect(layout.spacing.z).toBeCloseTo(18 / 29)
  })

  it('grows the spacing in 1.25 steps on a huge site until the grid fits the cap', () => {
    const layout = probeLayout(box([-100, 0, -100], [100, 20, 100]))
    expect(total(layout)).toBeLessThanOrEqual(MAX_PROBES)
    // 202 x 20.5 x 202 m: the first power of 1.25 whose grid fits, and the one before it does not
    const countsAt = (step: number) => [202, 20.5, 202].map((length) => Math.max(2, Math.ceil(length / step - 1e-9) + 1))
    let k = 0
    const step = (k: number) => 0.5 * 1.25 ** k
    while (countsAt(step(k)).reduce((a, b) => a * b) > MAX_PROBES) k++
    expect(k).toBeGreaterThan(0)
    expect(layout.counts).toEqual(countsAt(step(k)))
    expect(layout.spacing.x).toBeLessThanOrEqual(step(k) + 1e-9)
    expect(layout.spacing.x).toBeGreaterThan(step(k - 1))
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
    expect(layout.origin.x).toBeCloseTo(-1, 2)
    expect(layout.origin.z).toBe(-1)
    expect(layout.counts).toEqual([5, 8, 5])
  })

  it('has no probe on the edge between the two triangles of the lawn, where a ray slips through to the soil', () => {
    // From the lot's corner on the left in front to the one on the right behind.
    const fromSeam = ({ origin, spacing, counts }: ProbeLayout, { w, d }: Lot) => {
      let least = Infinity
      for (let i = 0; i < counts[0]; i++)
        for (let k = 0; k < counts[2]; k++) least = Math.min(least, Math.abs((origin.x + i * spacing.x) * d + (origin.z + k * spacing.z) * w) / Math.hypot(w, d))
      return least
    }
    for (const lot of [{ w: 24, d: 24 }, { w: 40, d: 20 }, { w: 16, d: 24 }])
      for (const bounds of [new Box3(), box([-4, 0, -3], [4, 3, 3]), box([-2, 0, -2], [2, 3, 2]), box([0, 0, 0], [6, 3, 4])]) expect(fromSeam(probeLayout(bounds, MAX_PROBES, lot), lot)).toBeGreaterThan(0.0005)
  })

  it('has none there for a house of any size, to the centimetre: moved aside, a grid is looked at again', () => {
    const onSeam: string[] = []
    for (let x = 3; x <= 6; x += 0.01)
      for (const [near, far] of [[4, 4], [3, 4], [2.5, 3.5]]) {
        const { origin, spacing, counts } = probeLayout(box([-near, 0, -far], [x, 3, far]))
        for (let i = 0; i < counts[0]; i++)
          for (let k = 0; k < counts[2]; k++) if (Math.abs(origin.x + i * spacing.x + origin.z + k * spacing.z) < 5e-5) onSeam.push(`${near} ${x.toFixed(2)} ${far}`)
      }
    expect(onSeam).toEqual([])
  })

  it('leaves a grid that has none there where it is', () => {
    expect(probeLayout(box([-4.1, 0, -3], [4, 3, 3])).origin.toArray()).toEqual([-5.1, 0, -4])
  })

  it('tells the same layout from a moved one', () => {
    const a = probeLayout(box([-4, 0, -3], [4, 3, 3]))
    expect(sameLayout(a, probeLayout(box([-4, 0, -3], [4, 3, 3])))).toBe(true)
    expect(sameLayout(a, probeLayout(box([-4, 0, -3], [5, 3, 3])))).toBe(false)
  })
})
