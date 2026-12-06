import { describe, expect, it } from 'vitest'
import { isSimplePolygon, signedArea } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { circleOf, isSimpleOutline, isStraightRectangle, joinBulges, joinOverhangs, offsetOutline, pointInPolygon, sampleOutline } from './outline'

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

describe('joinOverhangs', () => {
  it("joins the two edges at a removed node into one that keeps the earlier edge's overhang", () => {
    expect(joinOverhangs([0.1, 0.2, 0.3, 0.4], 2)).toEqual([0.1, 0.2, 0.4])
    expect(joinOverhangs([0.1, 0.2, 0.3, 0.4], 1)).toEqual([0.1, 0.3, 0.4])
  })

  it('at the first node, the last edge is the earlier one and keeps its place at the end', () => {
    expect(joinOverhangs([0.1, 0.2, 0.3, 0.4], 0)).toEqual([0.2, 0.3, 0.4])
  })

  it("keeps the earlier edge's overhang where joinBulges puts the joined edge", () => {
    const marked = [10, 20, 30, 40, 50]
    for (let i = 0; i < marked.length; i++) {
      const kept = joinOverhangs(marked, i)
      expect(kept).toHaveLength(4)
      expect(kept[(i - 1 + kept.length) % kept.length]).toBe(marked[(i - 1 + marked.length) % marked.length])
    }
  })
})

describe('offsetOutline with an overhang per edge', () => {
  const box = (ring: Vec2[]) => ({
    x0: Math.min(...ring.map((p) => p.x)),
    x1: Math.max(...ring.map((p) => p.x)),
    z0: Math.min(...ring.map((p) => p.z)),
    z1: Math.max(...ring.map((p) => p.z)),
  })

  it('pushes out only the side whose edge has the larger distance', () => {
    const ring = offsetOutline(rectangle, [0, 0, 0, 0], [0.8, 0.3, 0.3, 0.3])
    expect(ring).toHaveLength(4)
    const { x0, x1, z0, z1 } = box(ring)
    // Edge 0 runs along z = 0, so it is the one that reaches 0.8; the others reach 0.3.
    expect(z0).toBeCloseTo(-0.8, 9)
    expect(z1).toBeCloseTo(3.3, 9)
    expect(x0).toBeCloseTo(-0.3, 9)
    expect(x1).toBeCloseTo(4.3, 9)
  })

  it('meets the two pushed-out sides where they cross, so every side keeps its own distance', () => {
    const ring = offsetOutline(rectangle, [0, 0, 0, 0], [0.8, 0.3, 0.3, 0.3])
    expect(ring).toContainEqual(at(-0.3, -0.8))
    expect(ring).toContainEqual(at(4.3, -0.8))
  })

  it('takes the same distance on every edge as one distance for the whole outline', () => {
    expect(offsetOutline(rectangle, [0, 0, 0, 0], [0.5, 0.5, 0.5, 0.5])).toEqual(offsetOutline(rectangle, [0, 0, 0, 0], 0.5))
  })

  it('makes a square step instead of a far-off meeting at a corner under 45°', () => {
    // The corner at (4, 0) turns by about 14°: pushed by 0.8 and 0.3, the lines would meet far away.
    const shallow = [at(0, 0), at(4, 0), at(8, 1), at(8, 5), at(0, 5)]
    const ring = offsetOutline(shallow, shallow.map(() => 0), [0.8, 0.3, 0.3, 0.3, 0.3])
    expect(ring).toHaveLength(6)
    expect(ring).toContainEqual(at(4, -0.8))
    const turn = Math.hypot(1, 4)
    const out = { x: 1 / turn, z: -4 / turn }
    const second = ring.find((p) => Math.abs(p.x - (4 + out.x * 0.3)) < 1e-9)
    expect(second?.z).toBeCloseTo(0 + out.z * 0.3, 9)
  })

  it("gives every sample of a curved edge that edge's distance", () => {
    // The first edge bows out to z = -1 and is pushed 0.8; the other three, 0.3.
    const ring = offsetOutline(rectangle, [1, 0, 0, 0], [0.8, 0.3, 0.3, 0.3])
    expect(Math.min(...ring.map((p) => p.z))).toBeCloseTo(-1.8, 2)
    expect(Math.max(...ring.map((p) => p.z))).toBeCloseTo(3.3, 9)
    expect(isSimpleOutline(ring, ring.map(() => 0))).toBe(true)
  })

  it('draws an outline that is already invalid as it is', () => {
    const bow = [at(0, 0), at(4, 4), at(4, 0), at(0, 4)]
    expect(offsetOutline(bow, [0, 0, 0, 0], [0.5, 0.5, 0.5, 0.5])).toEqual(bow)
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

describe('offsetOutline with uneven overhangs', () => {
  const square: Vec2[] = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }]
  const ell: Vec2[] = [{ x: 0, z: 0 }, { x: 6, z: 0 }, { x: 6, z: 3 }, { x: 3, z: 3 }, { x: 3, z: 6 }, { x: 0, z: 6 }]
  const pushes = [0.075, 0.575, 1.075]

  it('never crosses itself when a curved edge meets straight edges pushed by other amounts', () => {
    for (const nodes of [square, ell, [...square].reverse(), [...ell].reverse()]) {
      for (const bulge of [-0.7, -0.4, 0.35, 0.5, 0.7]) {
        for (let edge = 0; edge < nodes.length; edge++) {
          for (const p of pushes) {
            for (const q of pushes) {
              const bulges = nodes.map((_, i) => (i === edge ? bulge : 0))
              const reach = nodes.map((_, i) => (i === edge ? p : q))
              expect(isSimplePolygon(offsetOutline(nodes, bulges, reach))).toBe(true)
            }
          }
        }
      }
    }
  })

  it('bevels a sharp corner as an even push does, so a small change gives no spike', () => {
    const triangle: Vec2[] = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10 * Math.cos(Math.PI / 6), z: 10 * Math.sin(Math.PI / 6) }]
    // How far the outline reaches from the 30° corner at the origin (the other corners are 8 m off).
    const far = (reach: number[]) =>
      Math.max(...offsetOutline(triangle, [0, 0, 0], reach).map((p) => Math.hypot(p.x, p.z)).filter((d) => d < 6))
    expect(far([1.075, 1.075, 1.025])).toBeLessThan(2 * 1.075 + 1e-9)
  })
})
