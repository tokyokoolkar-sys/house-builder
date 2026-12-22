// A roof hole's frame and panes (SPEC v50 rule 15): inside the hole whatever its outline, thin, and following the roof.
import { Box3, Ray, Vector2, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { signedArea } from '../../../core/geometry'
import type { FreeShape, HouseDoc, Vec2 } from '../../../core/types'
import { faceOf, flatHit } from '../knife/face'
import { prismOutline, shapePose } from '../geometry'
import { circleOutline } from '../knife/outline'
import { flatRoof, HOOK, knifed, lot, p, PLATE } from '../knife/testFloors'
import { innerRings, isGlazed, SKYLIGHT_DEPTH, SKYLIGHT_FRAME, skylightParts } from './skylight'

const area = (ring: readonly Vector2[]) => Math.abs(signedArea(ring.map(({ x, y }) => p(x, y))))
const vectors = (points: readonly Vec2[]) => points.map(({ x, z }) => new Vector2(x, z))

describe('the inside of an outline', () => {
  it('is as far in on every side, corners that point in too', () => {
    const [box] = innerRings(vectors([p(0, 0), p(1, 0), p(1, 2), p(0, 2)]), 0.1)
    expect(area(box)).toBeCloseTo(0.8 * 1.8, 9)
    const [hook] = innerRings(vectors(HOOK), 0.05)
    // The L less a band all round it: its six edges, a square off each outer corner twice, one on the inner once more.
    expect(area(hook)).toBeCloseTo(1.4 * 0.4 + 0.4 * 1, 9)
    expect(hook).toHaveLength(6)
    const [round] = innerRings(vectors(circleOutline(p(0, 0), 0.5)), 0.05)
    expect(Math.sqrt(area(round) / Math.PI)).toBeCloseTo(0.45, 2)
  })

  it('is the same whichever way the outline runs, comes apart at a neck, and is none for one all too narrow', () => {
    const dumbbell = [p(0, 0), p(1, 0), p(1, 0.47), p(2, 0.47), p(2, 0), p(3, 0), p(3, 1), p(2, 1), p(2, 0.53), p(1, 0.53), p(1, 1), p(0, 1)]
    for (const points of [dumbbell, [...dumbbell].reverse()]) {
      const rings = innerRings(vectors(points), 0.04)
      expect(rings).toHaveLength(2)
      for (const one of rings) expect(area(one)).toBeCloseTo(0.92 * 0.92, 6)
    }
    expect(innerRings(vectors([p(0, 0), p(1, 0), p(1, 0.07), p(0, 0.07)]), 0.04)).toEqual([])
  })
})

describe('the frame and panes', () => {
  const holed = (style: 'flat' | 'gable', points: readonly Vec2[], patch: Partial<FreeShape> = {}): [HouseDoc, FreeShape] => {
    const doc = lot([], [flatRoof('r', PLATE, { style })])
    const { ref } = flatHit(doc, 'ground', new Ray(new Vector3(0.4, 20, -1.2), new Vector3(0, -1, 0)))!
    doc.shapes.k = { ...knifed(doc, ref, points, { mode: 'cut', depth: 0.1, through: 'slab' }), ...patch }
    return [doc, doc.shapes.k]
  }

  it.each(['flat', 'gable'] as const)('fill the hole in a %s roof and stand a little out of it', (style) => {
    const [doc, shape] = holed(style, HOOK)
    const { frame, panes } = skylightParts(shape)
    expect(panes).toHaveLength(2)
    const box = new Box3().setFromBufferAttribute(frame.getAttribute('position') as never)
    const own = new Box3().setFromPoints(prismOutline(shape.outline!).map(({ x, y }) => new Vector3(x, y, 0)))
    expect([box.min.x, box.max.x, box.min.y, box.max.y].map((v) => v.toFixed(5))).toEqual([own.min.x, own.max.x, own.min.y, own.max.y].map((v) => v.toFixed(5)))
    expect(box.max.z).toBeCloseTo(0.015, 6)
    expect(box.max.z - box.min.z).toBeCloseTo(SKYLIGHT_DEPTH, 6)
    for (const { geometry } of panes) {
      const pane = new Box3().setFromBufferAttribute(geometry.getAttribute('position') as never)
      expect(pane.min.x - own.min.x).toBeGreaterThan(SKYLIGHT_FRAME - 0.006)
      expect(pane.min.z).toBeGreaterThan(box.min.z)
      expect(pane.max.z).toBeLessThan(box.max.z)
      // In the house it lies in the roof's slope.
      const face = faceOf(doc, flatHit(doc, 'ground', new Ray(new Vector3(0.4, 20, -1.2), new Vector3(0, -1, 0)))!.ref)!
      const position = geometry.clone().applyMatrix4(shapePose(doc, shape)).getAttribute('position')
      for (let i = 0; i < position.count; i++) {
        const off = (position.getX(i) - face.origin.x) * face.out.x + (position.getY(i) - face.origin.y) * face.out.y + (position.getZ(i) - face.origin.z) * face.out.z
        expect(Math.abs(off)).toBeLessThan(SKYLIGHT_DEPTH)
      }
    }
  })

  it('in a plumb hole have plumb sides', () => {
    const [doc, shape] = holed('gable', [p(1, 1), p(2, 1), p(2, 1.6), p(1, 1.6)], { lean: 'upright' })
    const position = skylightParts(shape).frame.applyMatrix4(shapePose(doc, shape)).getAttribute('position')
    const plan = new Set<string>()
    for (let i = 0; i < position.count; i++) plan.add(`${position.getX(i).toFixed(3)},${position.getZ(i).toFixed(3)}`)
    // Eight corners seen from above, the outer four and the inner four, though each is there at two depths.
    expect(plan.size).toBe(8)
  })

  it('is only for a hole through a roof that was not left open', () => {
    const [, shape] = holed('gable', HOOK)
    expect([isGlazed(shape), isGlazed({ ...shape, open: true }), isGlazed({ ...shape, through: undefined }), isGlazed({ ...shape, mode: 'solid' }), isGlazed({ ...shape, host: { kind: 'floor', id: 'f' } })]).toEqual([true, false, false, false, false])
  })
})
