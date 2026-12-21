// v48 (SPEC v48 rules 12, 13): outlines of straight and curved edges pushed sideways exactly, and a floor's rounded
// corners stored as curved edges.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { distance } from '../../core/geometry'
import type { FloorShape, Vec2 } from '../../core/types'
import { floorOutline } from '../floors/floorOutline'
import { roundFloor } from '../floors/roundness'
import { sampleOutline } from '../roofs/outline'
import { arcLength, arcOf, pointAt } from '../walls/arc'
import { bulgeThrough, floorAlone, insetOutline, offsetPath, outlineArea, type Outline } from './path'

const at = (x: number, z: number): Vec2 => ({ x, z })
const floor = (nodes: Vec2[], patch: Partial<FloorShape> = {}): FloorShape =>
  ({ id: 'f', levelId: 'ground', nodes, finish: { kind: 'oak', color: '#b98a5e' }, height: 0, sideFinish: { kind: 'plaster', color: 'chalk' }, ...patch }) as FloorShape

/** The farthest any point of one sampled outline is from the other's edges: within it, they are the same shape. */
function apart(a: readonly Vec2[], b: readonly Vec2[]): number {
  const toRing = (p: Vec2, ring: readonly Vec2[]) =>
    Math.min(
      ...ring.map((q, i) => {
        const r = ring[(i + 1) % ring.length]
        const [dx, dz] = [r.x - q.x, r.z - q.z]
        const l2 = dx * dx + dz * dz
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - q.x) * dx + (p.z - q.z) * dz) / l2)) : 0
        return Math.hypot(p.x - q.x - dx * t, p.z - q.z - dz * t)
      }),
    )
  return Math.max(...a.map((p) => toRing(p, b)), ...b.map((p) => toRing(p, a)))
}

const ring = (outline: Outline) => sampleOutline(outline.nodes, outline.bulges)

describe('bulgeThrough', () => {
  it.each([0.3, -0.5, 1, -1, 0.05])('reads back the bulge of the arc through its middle (%s)', (bulge) => {
    const curve = { a: at(0, 0), b: at(2, 0), bulge }
    expect(bulgeThrough(curve.a, pointAt(curve, arcLength(curve) / 2), curve.b)).toBeCloseTo(bulge, 9)
  })

  it('is 0 for three points in line', () => {
    expect(bulgeThrough(at(0, 0), at(1, 0), at(2, 0))).toBe(0)
  })
})

describe('offsetPath', () => {
  const rectangle: Outline = { nodes: [at(0, 0), at(4, 0), at(4, 3), at(0, 3)], bulges: [0, 0, 0, 0] }

  it('pulls a rectangle in to the rectangle inside it, its corners met square', () => {
    const inset = insetOutline(rectangle, 0.5)!
    expect(inset.nodes).toEqual([at(0.5, 0.5), at(3.5, 0.5), at(3.5, 2.5), at(0.5, 2.5)].map((p) => expect.objectContaining({ x: expect.closeTo(p.x, 9), z: expect.closeTo(p.z, 9) })))
    expect(inset.bulges).toEqual([0, 0, 0, 0])
  })

  it('reads its side from the winding: the same inset either way round', () => {
    const turned = { nodes: [...rectangle.nodes].reverse(), bulges: [0, 0, 0, 0] }
    expect(Math.abs(outlineArea(insetOutline(turned, 0.5)!))).toBeCloseTo(6, 9)
    expect(Math.abs(outlineArea(insetOutline(rectangle, -0.5)!))).toBeCloseTo(20, 9)
  })

  it('keeps a curved edge a curve, every point of it the inset from the old one', () => {
    const bowed: Outline = { nodes: rectangle.nodes, bulges: [0, 0.8, 0, 0] }
    const inset = insetOutline(bowed, 0.3)!
    expect(inset.nodes).toHaveLength(4)
    expect(arcOf({ a: inset.nodes[1], b: inset.nodes[2], bulge: inset.bulges[1] })).not.toBeNull()
    // The curve's circle is the old one's, its radius less the inset.
    const old = arcOf({ a: bowed.nodes[1], b: bowed.nodes[2], bulge: 0.8 })!
    const now = arcOf({ a: inset.nodes[1], b: inset.nodes[2], bulge: inset.bulges[1] })!
    expect(distance(old.center, now.center)).toBeLessThan(1e-9)
    expect(now.radius).toBeCloseTo(old.radius - 0.3, 9)
  })

  it('is null when the inset leaves nothing (SPEC v48 rule 13)', () => {
    expect(insetOutline(rectangle, 1.6)).toBeNull()
  })

  it('pushes an open line to its left, its ends square', () => {
    const line = offsetPath({ nodes: [at(0, 0), at(4, 0)], bulges: [0] }, false, 1)!
    // The left normal of +x is -z.
    expect(line.nodes).toEqual([at(0, -1), at(4, -1)])
  })

  it('is the outline itself at 0', () => {
    expect(insetOutline(rectangle, 0)).toEqual(rectangle)
  })
})

describe('floorAlone', () => {
  const doc = emptyDoc()

  it('is the stored outline when the floor does not round', () => {
    const f = floor([at(0, 0), at(4, 0), at(4, 3), at(0, 3)], { bulges: [0, 0.5, 0, 0] })
    expect(floorAlone(doc, f)).toEqual({ nodes: f.nodes, bulges: [0, 0.5, 0, 0] })
  })

  it('stores each rounded corner as a curved edge, drawing as roundFloor draws it (within 1 mm)', () => {
    const f = floor([at(0, 0), at(4, 0), at(4, 4), at(0, 4)], { smoothBlend: true, roundness: 0.8 })
    const alone = floorAlone(doc, f)
    expect(alone.nodes).toHaveLength(8)
    expect(alone.bulges.filter((b) => b !== 0)).toHaveLength(4)
    expect(apart(ring(alone), roundFloor(doc, f, floorOutline(f)))).toBeLessThan(1e-3)
  })

  it('rounds a corner beside a curved edge the same way (within 1 mm)', () => {
    const f = floor([at(0, 0), at(5, 0), at(5, 4), at(0, 4)], { bulges: [0, 0.7, 0, 0], smoothBlend: true, roundness: 0.6 })
    const alone = floorAlone(doc, f)
    expect(apart(ring(alone), roundFloor(doc, f, floorOutline(f)))).toBeLessThan(1e-3)
  })

  it('works out Smooth points first', () => {
    const f = floor([at(0, 0), at(4, 0), at(5, 2), at(4, 4), at(0, 4)], { smooth: [false, false, true, false, false] })
    expect(apart(ring(floorAlone(doc, f)), floorOutline(f))).toBeLessThan(1e-9)
  })
})
