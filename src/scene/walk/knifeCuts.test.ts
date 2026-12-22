// The walker meets what the knife cut as it was drawn, not the box or the hull round it (SPEC v50 rule 10).
import { Ray, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { WALKER_RADIUS } from '../../core/constants'
import type { FreeShape, HouseDoc, Vec2 } from '../../core/types'
import { pointInPolygon } from '../../core/geometry'
import { levelBase, levelTop } from '../../core/levels'
import { laidOutline, planOutline } from '../../features/shapes/flat'
import { faceHit, faceOf, faceWorld, flatHit, type FaceRef } from '../../features/shapes/knife/face'
import { circleOutline, knifePrism } from '../../features/shapes/knife/outline'
import { hostSurface } from '../../features/shapes/knife/surfaces'
import { flatRoof, floor, knifed, lot, on, p, PLATE, rooms, turned } from '../../features/shapes/knife/testFloors'
import { cutIntoOf, pushed } from '../../features/shapes/push'
import { docWith } from '../../features/walls/testDocs'
import { cutPrisms, outlineStrips } from './cuts'
import { meetings } from './meets'
import { walkStep, walkWorld, type WalkInput, type WalkState } from './walker'

const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }
const at = (x: number, y: number, z: number, yaw = 0): WalkState => ({ position: { x, y, z }, yaw, pitch: 0, falling: 0 })
function walk(doc: HouseDoc, state: WalkState, input: Partial<WalkInput>, seconds: number): WalkState {
  const world = walkWorld(doc)
  let s = state
  for (let i = 0; i < Math.round(seconds * 60); i++) s = walkStep(world, s, { ...still, ...input }, 1 / 60)
  return s
}
/** Where one set down at a height over (x, z) comes to stand. */
const stands = (doc: HouseDoc, [x, y, z]: readonly number[]) => walk(doc, at(x, y + 0.02, z), {}, 2).position.y

/** An L 2 m each way with 1 m arms: open at IN, whole in the corner it leaves out, OUT, which its hull has half of. */
const L = [p(1, 0.5), p(3, 0.5), p(3, 1.5), p(2, 1.5), p(2, 2.5), p(1, 2.5)]
const [IN, OUT] = [p(1.5, 1), p(2.3, 1.8)]

describe('a hole in a floor or a roof', () => {
  it.each([
    ['an upper floor', (): [HouseDoc, FaceRef] => [lot([floor('f', turned(PLATE, 0.41), { levelId: 'up' })]), on({ kind: 'floor', id: 'f' }, 0, 'up')]],
    ['a flat roof', (): [HouseDoc, FaceRef] => [lot([], [flatRoof('r', turned(PLATE, 0.41))]), on({ kind: 'roof', id: 'r' })]],
    ['a platform', (): [HouseDoc, FaceRef] => [lot([floor('f', turned(PLATE, 0.41), { height: 1.2 })]), on({ kind: 'floor', id: 'f' })]],
    ['an upper room', (): [HouseDoc, FaceRef] => {
      const doc = rooms()
      return [doc, flatHit(doc, 'up', new Ray(new Vector3(0, 9, 0), new Vector3(0, -1, 0)))!.ref]
    }],
  ])('in %s lets one through where it is drawn, and holds one in the corner an L leaves out', (_name, make) => {
    const [doc, ref] = make()
    const face = faceOf(doc, ref)!
    // Without glass, which a roof's hole has of itself.
    doc.shapes.k = { ...knifed(doc, ref, L, pushed(-5, face.into)!), open: true }
    expect(stands(doc, faceWorld(face, IN))).toBeLessThan(face.origin.y - 1)
    // On the floor, a hair under its drawn top (the level's own height).
    expect(Math.abs(stands(doc, faceWorld(face, OUT)) - face.origin.y)).toBeLessThan(0.011)
  })

  it.each(['square', 'upright'] as const)('in a slope lets a head up where it is open right through (%s); a niche or a hole beside it does not', (lean) => {
    const doc = lot([], [flatRoof('r', PLATE, { style: 'gable', pitchDeg: 40, pitchDegB: 40 })])
    const over = (x: number, z: number) => flatHit(doc, 'ground', new Ray(new Vector3(x, 20, z), new Vector3(0, -1, 0)))!
    const face = faceOf(doc, over(0, -1).ref)!
    const from = faceHit(face, new Ray(new Vector3(-0.7, 20, -1.6), new Vector3(0, -1, 0)))!
    const box = [p(0, 0), p(1.4, 0), p(1.4, 1.4), p(0, 1.4)].map((q) => p(from.x + (face.along.x > 0 ? q.x : -q.x), from.z + q.z))
    const { drop } = hostSurface(doc, { kind: 'roof', id: 'r' }, p(0, -1))!.slope!
    doc.shapes.k = { ...knifed(doc, over(0, -1).ref, box, pushed(-5, lean === 'upright' ? drop : (face.into as number))!), ...(lean === 'upright' ? { lean } : {}) }
    doc.shapes.k.open = true
    const shut = structuredClone(doc)
    delete shut.shapes.k.open
    // Flying up under it, whether a body with its head in the slab is stopped there.
    const top = levelTop(doc, 'ground')
    const blocked = (house: HouseDoc, x: number, z: number) =>
      meetings(house).blockers.some((s) => x > s.minX && x < s.maxX && z > s.minZ && z < s.maxZ && s.bottom < top + 3 && !s.holes.some((hole) => pointInPolygon(p(x, z), hole)) && pointInPolygon(p(x, z), s.outline))
    const middle = -1.6 + (1.4 * Math.cos((40 * Math.PI) / 180)) / 2
    expect([blocked(doc, 0, middle), blocked(doc, 1.2, middle), blocked(doc, 0.03, 1.03)]).toEqual([false, true, true])
    expect(blocked(shut, 0, middle)).toBe(true)
    // Just inside its foot: open to a plumb hole; one square to the slope has the underside there still.
    expect(blocked(doc, 0, -1.55)).toBe(lean === 'square')
    const niche = structuredClone(doc)
    delete niche.shapes.k.through
    niche.shapes.k.size.z = 0.05
    expect(blocked(niche, 0, middle)).toBe(true)
  })

  it('a chimney standing on a slope stops one at its sides as they are drawn', () => {
    const doc = lot([], [flatRoof('r', PLATE, { style: 'gable', pitchDeg: 40, pitchDegB: 40 })])
    const { ref } = flatHit(doc, 'ground', new Ray(new Vector3(0, 20, -1.4), new Vector3(0, -1, 0)))!
    const from = faceHit(faceOf(doc, ref)!, new Ray(new Vector3(0, 20, -1.4), new Vector3(0, -1, 0)))!
    doc.shapes.k = knifed(doc, ref, [p(0, 0), p(0.5, 0), p(0.5, 0.5), p(0, 0.5)].map((q) => p(from.x + q.x, from.z + q.z)), { mode: 'solid', depth: 1 })
    const plan = planOutline(doc.shapes.k)
    const body = meetings(doc).blockers.find((s) => s.outline.length === 4 && plan.every((q) => s.outline.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 1e-6)))!
    const heights = laidOutline(doc.shapes.k).map(({ y }) => y + levelBase(doc, 'ground'))
    expect([body.bottom, body.top]).toEqual([expect.closeTo(Math.min(...heights), 6), expect.closeTo(Math.max(...heights) + 1, 6)])
  })

  it('in a cone lets a head up where it is open right through, round the curve of it; glazed or short of through it does not', () => {
    const doc = lot([], [flatRoof('r', [p(-3, 0), p(3, 0)], { style: 'cone', bulges: [3, 3], overhangs: [0, 0], pitchDeg: 40, pitchDegB: 40 })])
    const over = new Ray(new Vector3(0, 20, -1.7), new Vector3(0, -1, 0))
    const face = faceOf(doc, flatHit(doc, 'ground', over)!.ref)!
    const from = faceHit(face, over)!
    const box = [p(-1.4, -0.6), p(1.4, -0.6), p(1.4, 0.6), p(-1.4, 0.6)].map((q) => p(from.x + q.x, from.z + q.z))
    const into = cutIntoOf(doc, knifed(doc, face.ref, box, { mode: 'cut', depth: 0.1 }))
    const blocked = (shape: FreeShape, x: number, z: number) => {
      const house = { ...doc, shapes: { k: shape } }
      const [px, , pz] = faceWorld(face, p(from.x + x, from.z + z))
      return meetings(house).blockers.some((s) => s.bottom < levelTop(doc, 'ground') + 3 && !s.holes.some((hole) => pointInPolygon(p(px, pz), hole)) && pointInPolygon(p(px, pz), s.outline))
    }
    const [open, niche] = [{ ...knifed(doc, face.ref, box, pushed(-9, into)!), open: true as const }, knifed(doc, face.ref, box, pushed(-0.1, into)!)]
    const glazed: FreeShape = { ...open }
    delete glazed.open
    const inside = [[0, 0], [1.3, 0.5], [-1.3, 0.5], [1.3, -0.5]]
    const beside = [[0, 0.75], [1.55, 0], [-1.55, 0.2]]
    expect(inside.map(([x, z]) => blocked(open, x, z))).toEqual([false, false, false, false])
    expect(beside.map(([x, z]) => blocked(open, x, z))).toEqual([true, true, true])
    for (const shut of [niche, glazed]) expect(inside.map(([x, z]) => blocked(shut, x, z))).toEqual([true, true, true, true])
  })

  it('one whose glass is hidden with it holds no one', () => {
    const doc = lot([], [flatRoof('r', PLATE)])
    doc.shapes.k = knifed(doc, on({ kind: 'roof', id: 'r' }), L, pushed(-5, faceOf(doc, on({ kind: 'roof', id: 'r' }))!.into)!)
    expect(cutPrisms(doc)[0].glazed).toBe('r')
    const hidden = { ...doc, shapes: { k: { ...doc.shapes.k, hidden: true as const } } }
    expect(cutPrisms(hidden)[0].glazed).toBeUndefined()
  })

  it('one with glass is stood on, in a flat roof; the floor under it is not', () => {
    const doc = lot([floor('f', PLATE, { levelId: 'up' })], [flatRoof('r', PLATE)])
    const ref = on({ kind: 'roof', id: 'r' })
    const face = faceOf(doc, ref)!
    doc.shapes.k = knifed(doc, ref, L, pushed(-5, face.into)!)
    delete doc.floors.f
    const glazed = structuredClone(doc)
    expect(Math.abs(stands(glazed, faceWorld(face, IN)) - face.origin.y)).toBeLessThan(0.011)
    glazed.shapes.k.open = true
    expect(stands(structuredClone(glazed), faceWorld(face, IN))).toBeLessThan(face.origin.y - 1)
  })

  it('a dent is stepped down into', () => {
    const doc = lot([floor('f', PLATE, { height: 1.2 })])
    const face = faceOf(doc, on({ kind: 'floor', id: 'f' }))!
    doc.shapes.k = knifed(doc, on({ kind: 'floor', id: 'f' }), L, pushed(-0.4, 1.2)!)
    expect(stands(doc, faceWorld(face, IN))).toBeCloseTo(0.8, 2)
    expect(stands(doc, faceWorld(face, OUT))).toBeCloseTo(1.2, 2)
  })

  it('a solid pushed up stops one where it is drawn, not in the corner an L leaves out', () => {
    const doc = lot([floor('f', PLATE)])
    const face = faceOf(doc, on({ kind: 'floor', id: 'f' }))!
    doc.shapes.k = knifed(doc, on({ kind: 'floor', id: 'f' }), L, { mode: 'solid', depth: 1.5 })
    // From beyond the missing corner towards the L's inner corner: into the box round it, up to the arm's face.
    const [from, to] = [faceWorld(face, p(2.7, 3.5)), faceWorld(face, p(2.7, 0))]
    const yaw = Math.atan2(-(to[0] - from[0]), -(to[2] - from[2]))
    const { position } = walk(doc, at(from[0], 0.02, from[2], yaw), { forward: true }, 3)
    const stop = faceWorld(face, p(2.7, 1.5 + WALKER_RADIUS))
    expect(Math.hypot(position.x - stop[0], position.z - stop[2])).toBeLessThan(0.02)
  })
})

describe('on a curved wall (SPEC v50 rule 16)', () => {
  /** One wall bowed out 1.2 m, on the ground; what stands at a point of its left face, `out` of it. */
  const bowed = (outline: Vec2[], push: number, side: 'left' | 'right' = 'left') => {
    const doc = docWith({ w: [-2, 0, 2, 0] })
    doc.walls.w.bulge = 1.2
    const face = faceOf(doc, { wallId: 'w', side })!
    const middle = face.curve!.length / 2
    doc.shapes.k = knifed(doc, face.ref, outline.map((q) => p(q.x + middle, q.z)), pushed(push, face.into)!)
    const inside = (x: number, z: number, out: number) => {
      const [px, py, pz] = faceWorld(face, p(middle + x, z), out)
      return meetings(doc).blockers.some((s) => s.bottom < py && s.top > py && pointInPolygon(p(px, pz), s.outline))
    }
    return { doc, face, middle, inside }
  }
  const DOOR = [p(-0.9, 0), p(0.9, 0), p(0.9, 2.2), p(-0.9, 2.2)]

  it('one walks through a hole where it is, all along its arc, and not beside it', () => {
    const { doc, face, middle, inside } = bowed(DOOR, -5)
    for (const x of [-0.85, -0.4, 0, 0.6, 0.85]) expect([inside(x, 1, -0.02), inside(x, 1, -0.13), inside(x, 2.4, -0.07)]).toEqual([false, false, true])
    expect([inside(-0.95, 1, -0.07), inside(0.95, 1, -0.07)]).toEqual([true, true])
    // Straight at it from outside, near the hole's end, where it faces another way than in its middle.
    for (const [x, through] of [[0.5, true], [1.5, false]] as const) {
      const [sx, , sz] = faceWorld(face, p(middle + x, 0), 1)
      const [tx, , tz] = faceWorld(face, p(middle + x, 0), -1)
      const end = walk(doc, at(sx, 0, sz, Math.atan2(-(tx - sx), -(tz - sz))), { forward: true }, 1.5).position
      const gone = Math.hypot(end.x - sx, end.z - sz)
      if (through) expect(gone).toBeGreaterThan(1.6)
      else expect(gone).toBeLessThan(1)
    }
  })

  it.each(['left', 'right'] as const)('a shelf along it stops one along its arc, not in the box round it (%s side)', (side) => {
    const { inside } = bowed([p(-1.2, 0.9), p(1.2, 0.9), p(1.2, 1), p(-1.2, 1)], 0.3, side)
    for (const x of [-1.15, -0.5, 0.3, 1.15]) expect([inside(x, 0.95, 0.02), inside(x, 0.95, 0.28), inside(x, 0.95, 0.32), inside(x, 1.1, 0.1)]).toEqual([true, true, false, false])
    expect(inside(1.3, 0.95, 0.1)).toBe(false)
  })
})

describe('a hole in a wall', () => {
  const wall = (outline: Vec2[]): HouseDoc => {
    const doc = docWith({ w: [-5, 0, 5, 0] })
    doc.shapes.k = knifePrism(doc, faceOf(doc, { wallId: 'w', side: 'right' })!, outline, pushed(-5, 0.15)!, 'k')
    return doc
  }
  const through = (doc: HouseDoc, x: number) => walk(doc, at(x, 0, 1.5, 0), { forward: true }, 3).position.z < -0.5

  it('an L is gone through by its tall arm only', () => {
    // Tall from x -3 to -2, then only 1 m high to x 0.
    const doc = wall([p(2, 0), p(5, 0), p(5, 1), p(3, 1), p(3, 2.4), p(2, 2.4)])
    expect([through(doc, -2.5), through(doc, -1)]).toEqual([true, false])
  })

  it('an arch lets one through its middle', () => {
    const round = circleOutline(p(5, 1.2), 1.2).filter((q) => q.z >= 1.2 - 1e-9)
    expect(through(wall([p(6.2, 0), ...round, p(3.8, 0)]), 0)).toBe(true)
  })

  it('a pointed one lets one through only where it is wide enough at the head', () => {
    expect(through(wall([p(4.2, 0), p(5.8, 0), p(5, 2.4)]), 0)).toBe(false)
    expect(through(wall([p(2, 0), p(8, 0), p(5, 2.9)]), 0)).toBe(true)
  })

  it('a rectangle is one prism, as before', () => {
    expect(cutPrisms(wall([p(4, 0), p(6, 0), p(6, 2.2), p(4, 2.2)]))).toHaveLength(1)
  })
})

describe('outlineStrips', () => {
  const areaOf = (strips: ReturnType<typeof outlineStrips>) => strips.reduce((sum, s) => sum + (s.to - s.from) * (s.top - s.bottom), 0)

  it('is exact for square corners and never outside the outline on a slope', () => {
    const l = [p(0, 0), p(3, 0), p(3, 1), p(1, 1), p(1, 2.4), p(0, 2.4)]
    expect(areaOf(outlineStrips(l))).toBeCloseTo(4.4, 9)
    const wedge = outlineStrips([p(0, 0), p(2, 0), p(1, 2)])
    expect(areaOf(wedge)).toBeLessThan(2)
    expect(areaOf(wedge)).toBeGreaterThan(1.9)
    for (const s of wedge) expect(s.top).toBeLessThanOrEqual(2 * Math.min(s.from, s.to, 2 - s.from, 2 - s.to) + 1e-9)
  })

  it('leaves the gap between two arms closed', () => {
    const u = [p(0, 0), p(3, 0), p(3, 2), p(2, 2), p(2, 1), p(1, 1), p(1, 2), p(0, 2)]
    expect(outlineStrips(u).map((s) => [s.from, s.top])).toEqual([[0, 2], [1, 1], [2, 2]])
    const c = [p(0, 0), p(2, 0), p(2, 0.5), p(1, 0.5), p(1, 1.5), p(2, 1.5), p(2, 2), p(0, 2)]
    expect(outlineStrips(c)).toHaveLength(3)
  })
})
