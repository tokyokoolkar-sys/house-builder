import { describe, expect, it } from 'vitest'
import { signedArea } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { circleOf, isSimpleOutline, isStraightRectangle, joinBulges, offsetOutline, pointInPolygon, sampleOutline } from './outline'

const at = (x: number, z: number): Vec2 => ({ x, z })
const rectangle = [at(0, 0), at(4, 0), at(4, 3), at(0, 3)]
/** two half circles of radius 2 about the origin */
const tower = { nodes: [at(-2, 0), at(2, 0)], bulges: [2, 2] }

describe('sampleOutline', () => {
  it('leaves straight edges as their nodes', () => {
    expect(sampleOutline(rectangle, [0, 0, 0, 0])).toEqual(rectangle)
  })

  it('follows a round outline with many points, all on the circle, each once', () => {
    const ring = sampleOutline(tower.nodes, tower.bulges)
    expect(ring.length).toBeGreaterThanOrEqual(48)
    for (const p of ring) expect(Math.hypot(p.x, p.z)).toBeCloseTo(2, 9)
    expect(Math.abs(signedArea(ring))).toBeGreaterThan(Math.PI * 4 * 0.99)
    expect(new Set(ring.map((p) => `${p.x.toFixed(6)},${p.z.toFixed(6)}`)).size).toBe(ring.length)
  })

  it('bows a positive bulge to the left of the edge, as walls do', () => {
    // Left of +x, seen from above, is -z.
    const ring = sampleOutline([at(0, 0), at(4, 0), at(4, 3), at(0, 3)], [1, 0, 0, 0])
    expect(Math.min(...ring.map((p) => p.z))).toBeCloseTo(-1, 2)
  })

  it('does not repeat a point when two nodes coincide', () => {
    expect(sampleOutline([at(0, 0), at(0, 0), at(4, 3)], [0, 0, 0])).toEqual([at(0, 0), at(4, 3)])
  })
})

describe('isSimpleOutline', () => {
  it('accepts a rectangle and a round outline of two nodes', () => {
    expect(isSimpleOutline(rectangle, [0, 0, 0, 0])).toBe(true)
    expect(isSimpleOutline(tower.nodes, tower.bulges)).toBe(true)
  })

  it('refuses two nodes unless both edges curve', () => {
    expect(isSimpleOutline(tower.nodes, [2, 0])).toBe(false)
    expect(isSimpleOutline(tower.nodes, [0, 0])).toBe(false)
  })

  it('refuses two edges that run back along the same arc', () => {
    expect(isSimpleOutline(tower.nodes, [1, -1])).toBe(false)
  })

  it('refuses a curve that bows across the opposite edge', () => {
    expect(isSimpleOutline(rectangle, [-2, 0, -2, 0])).toBe(false)
  })

  it('accepts a curved edge on three collinear nodes', () => {
    expect(isSimpleOutline([at(-2, 0), at(2, 0), at(0, 0)], [2, 0, 0])).toBe(true)
  })

  it('refuses a bulge beyond a half circle', () => {
    expect(isSimpleOutline(rectangle, [2.5, 0, 0, 0])).toBe(false)
  })
})

describe('isStraightRectangle', () => {
  it('needs four right corners and no curved edge', () => {
    expect(isStraightRectangle(rectangle, [0, 0, 0, 0])).toBe(true)
    expect(isStraightRectangle(rectangle, [0, 0.25, 0, 0])).toBe(false)
    expect(isStraightRectangle(rectangle.slice(0, 3), [0, 0, 0])).toBe(false)
  })
})

describe('circleOf', () => {
  it('finds the circle of two half circles', () => {
    const circle = circleOf(tower.nodes, tower.bulges)!
    expect(circle.center.x).toBeCloseTo(0, 9)
    expect(circle.center.z).toBeCloseTo(0, 9)
    expect(circle.radius).toBeCloseTo(2, 9)
  })

  it('finds the circle whichever way round it is walked', () => {
    expect(circleOf(tower.nodes, [-2, -2])!.radius).toBeCloseTo(2, 9)
  })

  it('finds the circle of unequal arcs: a quarter and three quarters', () => {
    const quarter = 2 * (1 - Math.cos(Math.PI / 4))
    const rest = 2 * (1 - Math.cos((3 * Math.PI) / 4))
    // (2, 0) → (0, 2) is a quarter turn of increasing angle, which is a negative bulge.
    const circle = circleOf([at(2, 0), at(0, 2)], [-quarter, -rest])
    expect(circle?.radius).toBeCloseTo(2, 9)
  })

  it('allows a centimetre of slack and no more', () => {
    expect(circleOf(tower.nodes, [2, 1.995])).not.toBeNull()
    expect(circleOf(tower.nodes, [2, 1.75])).toBeNull()
  })

  it('refuses a straight edge', () => {
    expect(circleOf(tower.nodes, [2, 0])).toBeNull()
    expect(circleOf(rectangle, [0, 0, 0, 0])).toBeNull()
  })

  it('refuses arcs of one circle that double back instead of going round', () => {
    expect(circleOf(tower.nodes, [2, -2])).toBeNull()
  })
})

describe('joinBulges', () => {
  it('makes the two edges at a removed node one straight edge', () => {
    expect(joinBulges([0.1, 0.2, 0.3, 0.4], 2)).toEqual([0.1, 0, 0.4])
    expect(joinBulges([0.1, 0.2, 0.3, 0.4], 0)).toEqual([0.2, 0.3, 0])
  })
})

describe('offsetOutline', () => {
  it('offsets a round outline as a larger round outline', () => {
    const ring = offsetOutline(tower.nodes, tower.bulges, 0.5)
    expect(ring.length).toBeGreaterThanOrEqual(48)
    for (const p of ring) expect(Math.hypot(p.x, p.z)).toBeCloseTo(2.5, 2)
  })

  it('leaves the outline alone at no overhang', () => {
    expect(offsetOutline(rectangle, [0, 0, 0, 0], 0)).toEqual(rectangle)
  })

  it('keeps a slot narrower than twice the overhang from folding over itself', () => {
    // A U with a 1 m wide notch, overhung by 1 m.
    const u = [at(0, 0), at(5, 0), at(5, 4), at(3, 4), at(3, 1), at(2, 1), at(2, 4), at(0, 4)]
    const ring = offsetOutline(u, u.map(() => 0), 1)
    expect(isSimpleOutline(ring, ring.map(() => 0))).toBe(true)
    expect(Math.min(...ring.map((p) => p.x))).toBeCloseTo(-1, 9)
    expect(Math.max(...ring.map((p) => p.z))).toBeCloseTo(5, 9)
  })

  it('stays simple around a tight inward curve', () => {
    // A 0.5 m half circle cut into the top of a square, overhung by 1 m.
    const nodes = [at(0, 0), at(1.5, 0), at(2.5, 0), at(4, 0), at(4, 4), at(0, 4)]
    const ring = offsetOutline(nodes, [0, -0.5, 0, 0, 0, 0], 1)
    expect(isSimpleOutline(ring, ring.map(() => 0))).toBe(true)
  })
})

describe('pointInPolygon', () => {
  it('tells inside from outside', () => {
    expect(pointInPolygon(at(1, 1), rectangle)).toBe(true)
    expect(pointInPolygon(at(5, 1), rectangle)).toBe(false)
    expect(pointInPolygon(at(-1, 1), rectangle)).toBe(false)
  })
})
