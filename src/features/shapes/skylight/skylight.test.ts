// A roof hole's frame and panes (SPEC v50 rule 15): inside the hole whatever its outline, thin, and following the roof.
import { Box3, Ray, Vector2, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { isSimplePolygon, pointInPolygon, signedArea } from '../../../core/geometry'
import type { FreeShape, HouseDoc, Vec2 } from '../../../core/types'
import { planOutline } from '../flat'
import { faceHit, faceOf, flatHit, type FaceRef } from '../knife/face'
import { hostTops, topAt } from '../knife/surfaces'
import { nearestEdge } from '../knife/inside'
import { prismOutline, shapePose } from '../geometry'
import { circleOutline } from '../knife/outline'
import { flatRoof, HOOK, knifed, lot, p, PLATE } from '../knife/testFloors'
import { cutIntoOf, pushed } from '../push'
import { innerRings, isGlazed, SKYLIGHT_DEPTH, SKYLIGHT_FRAME, skylightParts } from './skylight'

/** An outline pushed right through its roof. */
function through(doc: HouseDoc, ref: FaceRef, points: readonly Vec2[]): FreeShape {
  const into = cutIntoOf(doc, knifed(doc, ref, points, { mode: 'cut', depth: 0.1 }))
  return knifed(doc, ref, points, pushed(-9, into)!)
}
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

describe('any outline drawn by hand', () => {
  /** Points on a 10 cm grid round a middle, near and far by turns: simple, and often sharp. */
  const drawn = Array.from({ length: 1200 }, (_, seed) => {
    let state = seed * 7919 + 1
    const next = () => ((state = (state * 48271) % 2147483647) / 2147483647)
    const n = 4 + Math.floor(next() * 5)
    const points = Array.from({ length: n }, (_, i) => {
      const [angle, far] = [((i + next() * 0.8) / n) * Math.PI * 2, 0.3 + next() * 0.7]
      return p(Math.round(far * Math.cos(angle) * 10) / 10, Math.round(far * Math.sin(angle) * 10) / 10)
    })
    return [...points].filter((q, i) => points.findIndex((one) => one.x === q.x && one.z === q.z) === i)
  }).filter((points) => isSimplePolygon(points))
  const known = [
    [p(5.1, 2.6), p(5, 3), p(4.5, 3), p(4.2, 2.8), p(4.4, 2.3), p(4.3, 1.9), p(4.7, 2), p(5.1, 2.1)],
    [p(5.2, 1.9), p(4.6, 2.4), p(4.1, 1.6), p(4.8, 1.2)],
    // One the clipper gives back with a side of it on the outline, enough of it left to look right.
    [p(-0.404793847, 0), p(0.419692675, 0.014898828), p(0.404793847, 0.839385350), p(-0.419692675, 0.824486522)],
  ]

  it('has an open middle as large as its frame leaves', () => {
    expect(drawn.length).toBeGreaterThan(600)
    for (const points of [...known, ...drawn]) {
      const outline = prismOutline(points)
      const edge = outline.reduce((sum, q, i) => sum + q.distanceTo(outline[(i + 1) % outline.length]), 0)
      const left = innerRings(outline, 0.04).reduce((sum, one) => sum + area(one), 0)
      expect(left).toBeGreaterThan(area(outline) - 0.04 * edge - 0.0032 * outline.length - 1e-6)
      expect(left).toBeLessThan(area(outline))
      const drawnEdge = outline.map(({ x, y }) => p(x, y))
      for (const width of [0.035, 0.04]) for (const one of innerRings(outline, width).flat()) expect(nearestEdge(drawnEdge, p(one.x, one.y)).distance).toBeGreaterThan(width - 2e-5)
    }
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
    const box = new Box3().setFromBufferAttribute(frame!.getAttribute('position') as never)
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

  it.each([15, 35, 60])('round a cone at %s° they curve with it, inside the hole and as far out all over', (pitchDeg) => {
    const doc = lot([], [flatRoof('r', [p(-3, 0), p(3, 0)], { style: 'cone', bulges: [3, 3], overhangs: [0, 0], pitchDeg, pitchDegB: pitchDeg })])
    const over = new Ray(new Vector3(0.6, 20, -1.7), new Vector3(0, -1, 0))
    const face = faceOf(doc, flatHit(doc, 'ground', over)!.ref)!
    const from = faceHit(face, over)!
    for (const points of [[p(-0.9, -0.4), p(0.9, -0.4), p(0.9, 0.4), p(-0.9, 0.4)], HOOK.map((q) => p(q.x * 0.6 - 0.4, q.z * 0.6 - 0.4)), circleOutline(p(0, 0), 0.5)]) {
      doc.shapes.k = through(doc, face.ref, points.map((q) => p(from.x + q.x, from.z + q.z)))
      const shape = doc.shapes.k
      const [pose, top] = [shapePose(doc, shape), hostTops(doc, shape.host!)[0]]
      const hole = planOutline(shape)
      const { frame, panes } = skylightParts(shape)
      expect(panes).toHaveLength(2)
      const cos = Math.cos((pitchDeg * Math.PI) / 180)
      const looked = [frame!, ...panes.map(({ geometry }) => geometry)].map((geometry) => {
        const [position, normal, uv] = ['position', 'normal', 'uv'].map((name) => geometry.getAttribute(name))
        const [offs, edges] = [[] as number[], [] as number[]]
        let volume = 0
        for (let i = 0; i < position.count; i++) {
          const world = new Vector3().fromBufferAttribute(position, i).applyMatrix4(pose)
          offs.push((world.y - topAt(top, world)) * cos)
          const n = new Vector3().fromBufferAttribute(normal, i)
          expect(n.length()).toBeCloseTo(1, 5)
          expect(Number.isFinite(uv.getX(i) + uv.getY(i))).toBe(true)
          edges.push(pointInPolygon(world, hole) ? 0 : nearestEdge(hole, world).distance)
        }
        for (let i = 0; i < position.count; i += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(position, i + k))
          volume += a.dot(b.clone().cross(c)) / 6
          // Each face is lit from the side it faces.
          const faces = b.clone().sub(a).cross(c.clone().sub(a))
          if (faces.length() > 1e-7) expect(faces.normalize().dot(new Vector3().fromBufferAttribute(normal, i))).toBeGreaterThan(0.99)
        }
        expect(volume).toBeGreaterThan(0)
        // Nothing of it is outside the hole by more than two drawn curves are off, each its own way.
        expect(Math.max(...edges)).toBeLessThan(4e-4)
        return [Math.min(...offs), Math.max(...offs)]
      })
      // The frame a constant depth, square to the cone; the panes inside that.
      expect(looked[0][1] - looked[0][0]).toBeCloseTo(SKYLIGHT_DEPTH, 5)
      for (const [low, high] of looked.slice(1)) expect([low > looked[0][0] - 1e-6, high < looked[0][1] + 1e-6]).toEqual([true, true])
      expect(panes.every(({ unit }) => unit.bent)).toBe(true)
    }
  })

  it.each([15, 35])('near the eave of a cone at %s°, where it is thin, the frame does not come out under it', (pitchDeg) => {
    const doc = lot([], [flatRoof('r', [p(-3, 0), p(3, 0)], { style: 'cone', bulges: [3, 3], overhangs: [0.3, 0.3], pitchDeg, pitchDegB: pitchDeg })])
    const face = faceOf(doc, flatHit(doc, 'ground', new Ray(new Vector3(0, 20, 2), new Vector3(0, -1, 0)))!.ref)!
    const depths = [0.1, 0.2, 0.8].map((up) => {
      doc.shapes.k = through(doc, face.ref, [p(0, up), p(0.8, up), p(0.8, up + 0.5), p(0, up + 0.5)])
      const [pose, { base }] = [shapePose(doc, doc.shapes.k), hostTops(doc, doc.shapes.k.host!)[0].cone!]
      const { frame, panes } = skylightParts(doc.shapes.k)
      for (const { geometry } of [{ geometry: frame! }, ...panes]) {
        geometry.applyMatrix4(pose).computeBoundingBox()
        // At the very edge the cone is 2 mm thick, and a frame that holds its panes is not.
        expect(geometry.boundingBox!.min.y).toBeGreaterThan(base - (up === 0.1 ? 0.01 : 1e-5))
      }
      return frame!.boundingBox!.min.y - base
    })
    expect(depths[2]).toBeGreaterThan(depths[0])
  })

  it('is a pane alone in a hole too narrow for a frame, never a plate', () => {
    const { frame, panes } = skylightParts(holed('gable', [p(0, 0), p(1, 0), p(1, 0.07), p(0, 0.07)])[1])
    expect([frame, panes.length]).toEqual([null, 2])
  })

  it('in a plumb hole have plumb sides', () => {
    const [doc, shape] = holed('gable', [p(1, 1), p(2, 1), p(2, 1.6), p(1, 1.6)], { lean: 'upright' })
    const position = skylightParts(shape).frame!.applyMatrix4(shapePose(doc, shape)).getAttribute('position')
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
