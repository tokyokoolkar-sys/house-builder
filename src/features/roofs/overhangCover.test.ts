// The overhung outline must always contain the roof it grows from, however sharp its curves meet.
import { describe, expect, it } from 'vitest'
import { isSimplePolygon } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { isSimpleOutline, offsetOutline, pointInPolygon, sampleOutline } from './outline'

const at = (x: number, z: number): Vec2 => ({ x, z })

function distanceToRing(p: Vec2, ring: readonly Vec2[]): number {
  return Math.min(
    ...ring.map((a, i) => {
      const b = ring[(i + 1) % ring.length]
      const dx = b.x - a.x
      const dz = b.z - a.z
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)))
      return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
    }),
  )
}

/** Outline points left outside the overhung roof by more than a centimetre. */
function uncovered(nodes: Vec2[], bulges: number[], overhang: number): Vec2[] {
  const grown = offsetOutline(nodes, bulges, overhang)
  return sampleOutline(nodes, bulges).filter((p) => !pointInPolygon(p, grown) && distanceToRing(p, grown) > 0.01)
}

describe('overhang over sharp inward corners', () => {
  // Two outward half circles meeting in a cusp on the bottom edge.
  const nodes = [at(0, 0), at(2, 0), at(4, 0), at(4, 4), at(0, 4)]
  const bulges = [1, 1, 0, 0, 0]

  it.each([0.3, 1])('keeps %f m clear of a cusp between two half circles', (overhang) => {
    const grown = offsetOutline(nodes, bulges, overhang)
    expect(isSimplePolygon(grown)).toBe(true)
    expect(uncovered(nodes, bulges, overhang)).toEqual([])
    const ring = sampleOutline(nodes, bulges)
    for (const p of ring) expect(distanceToRing(p, grown)).toBeGreaterThan(overhang * 0.9)
    // Nothing is thrown out far either: the miter stays within twice the overhang.
    for (const p of grown) expect(distanceToRing(p, ring)).toBeLessThanOrEqual(2 * overhang + 1e-6)
  })

  it('covers a spiky curved outline', () => {
    const spiky = [at(2, 0.5), at(1, 1.5), at(-2.5, 2.5), at(-2.5, -0.5), at(-1, -1), at(2, -3.5), at(0.5, 0)]
    const bends = [0, -0.5, 0, 0, 0.5, 0, 0.75]
    expect(uncovered(spiky, bends, 1)).toEqual([])
    expect(isSimplePolygon(offsetOutline(spiky, bends, 1))).toBe(true)
  })

  it('covers every one of many random curved outlines', () => {
    let seed = 7
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    const failures: unknown[] = []
    for (let tried = 0; tried < 600; ) {
      const count = 2 + Math.floor(random() * 6)
      const corners = Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * 2 * Math.PI + random() * 0.8
        const r = 0.5 + random() * 4
        return at(Math.round(Math.cos(angle) * r * 2) / 2, Math.round(Math.sin(angle) * r * 2) / 2)
      })
      const bends = corners.map((a, i) => {
        const b = corners[(i + 1) % count]
        const half = Math.hypot(b.x - a.x, b.z - a.z) / 2
        return random() < 0.5 ? 0 : Math.max(-half, Math.min(half, Math.round((random() * 4 - 2) * 4) / 4))
      })
      if (!isSimpleOutline(corners, bends)) continue
      tried++
      const overhang = [0.05, 0.3, 0.6, 1][Math.floor(random() * 4)]
      const grown = offsetOutline(corners, bends, overhang)
      if (!isSimplePolygon(grown) || uncovered(corners, bends, overhang).length) failures.push({ corners, bends, overhang })
    }
    expect(failures).toEqual([])
  })
})
