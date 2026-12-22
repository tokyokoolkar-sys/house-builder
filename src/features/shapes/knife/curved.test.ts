// The knife on a curved wall (SPEC v50 rule 16): the outline wraps along the face, whichever way that bows, and what it
// makes stays wrapped as its wall is bent, thickened, turned round, mirrored, copied or let go of.
import { Matrix4, Ray, Vector2, Vector3 } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../../core/doc'
import { signedArea } from '../../../core/geometry'
import { extractGroup, insertClip } from '../../../core/group'
import { docText, parseDoc } from '../../../core/save'
import { useHouse } from '../../../core/store'
import type { FreeShape, HouseDoc, Side, Vec2 } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { arcLength, arcOf, pointAt } from '../../walls/arc'
import { bendWall } from '../../walls/graph'
import { docWith } from '../../walls/testDocs'
import { setWallThickness } from '../../walls/thickness'
import { detachShape } from '../attach'
import { bendOn, faceRadius, faceScale, TIGHTEST } from '../bend'
import { shapeLocalBounds, shapeLocalGeometry, shapeWorldGeometry } from '../geometry'
import { cutIntoOf, pushed, pushRule, pushShape } from '../push'
import { setShapeMode, setShapeSize } from '../shapeRules'
import { outlineInStrips } from '../strips'
import { wallPresetShape } from '../wallSnap'
import { faceHit, faceOf, facePath, faceOut, faceWorld, type Face } from './face'
import { circleOutline } from './outline'
import { setOutlineSize } from './sizes'
import { HOOK, knifed, p } from './testFloors'

/** One wall, 4 m between its ends and turned, bowed out by `bulge`. */
const bowed = (bulge: number): HouseDoc => {
  const doc = docWith({ w: [-1.7, -1.1, 2, 0.4] })
  doc.walls.w.bulge = bulge
  return doc
}
const wallFace = (doc: HouseDoc, side: Side): Face => faceOf(doc, { wallId: 'w', side })!
/** gentle, half a circle, and most of one; each way */
const BULGES = [0.3, -0.3, 1.996, -1.996, 3.2, -3.2]
const cases = BULGES.flatMap((bulge) => (['left', 'right'] as const).map((side) => [bulge, side] as const))
const v = (q: readonly number[]) => new Vector3(q[0], q[1], q[2])

/** Every edge of a closed solid once each way; its volume, positive when it faces out. */
function closed(geometry: { getAttribute: (name: 'position') => { getX: (i: number) => number; getY: (i: number) => number; getZ: (i: number) => number; count: number }; getIndex: () => { array: ArrayLike<number> } | null }): { open: number; volume: number } {
  const position = geometry.getAttribute('position')
  const index = Array.from(geometry.getIndex()!.array)
  const at = (i: number) => new Vector3(position.getX(i), position.getY(i), position.getZ(i))
  const edges = new Map<string, number>()
  let volume = 0
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = index.slice(t, t + 3)
    volume += at(a).dot(at(b).cross(at(c))) / 6
    for (const [i, j] of [[a, b], [b, c], [c, a]]) edges.set(`${i}>${j}`, (edges.get(`${i}>${j}`) ?? 0) + 1)
  }
  const open = [...edges].filter(([key, n]) => n !== 1 || edges.get(key.split('>').reverse().join('>')) !== 1).length
  return { open, volume }
}

const DUMBBELL = [p(0, 0), p(1, 0), p(1, 0.4), p(2, 0.4), p(2, 0), p(3, 0), p(3, 1), p(2, 1), p(2, 0.6), p(1, 0.6), p(1, 1), p(0, 1)]
const COMB = [p(0, 0), p(2, 0), p(2, 1), p(1.7, 0.3), p(1.4, 1), p(1.1, 0.2), p(0.8, 1), p(0.5, 0.1), p(0, 1)]
const outlines: [string, Vec2[]][] = [['a rectangle', [p(0, 0), p(1.3, 0), p(1.3, 0.8), p(0, 0.8)]], ['a circle', circleOutline(p(1, 1), 0.6)], ['a hook', HOOK], ['a dumbbell', DUMBBELL], ['a comb', COMB]]

describe('an outline in strips', () => {
  it.each(outlines.flatMap(([name, points]) => [points, [...points].reverse()].map((one, i) => [`${name}${i ? ' run the other way' : ''}`, one] as const)))('covers %s once, no strip wider than asked, its edge all in order', (_name, points) => {
    const outline = points.map(({ x, z }) => new Vector2(x, z))
    const { points: all, triangles, loops: [loop] } = outlineInStrips(outline, 0.07)
    const area = (ring: readonly Vector2[]) => signedArea(ring.map(({ x, y }) => p(x, y)))
    const parts = triangles.map((t) => area(t.map((i) => all[i])))
    expect(Math.min(...parts)).toBeGreaterThan(0)
    expect(parts.reduce((sum, one) => sum + one, 0)).toBeCloseTo(Math.abs(area(outline)), 9)
    expect(area(loop.map((i) => all[i]))).toBeCloseTo(Math.abs(area(outline)), 9)
    for (const t of triangles) {
      const xs = t.map((i) => all[i].x)
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.07 + 1e-9)
    }
  })
})

describe('a curved wall’s face', () => {
  it.each(cases)('with a bow of %f, its %s side: a point of it is on the wall’s own face, and a ray finds it again', (bulge, side) => {
    const doc = bowed(bulge)
    const face = wallFace(doc, side)
    const arc = arcOf(doc.walls.w)!
    const { radius, length } = face.curve!
    expect(length).toBeCloseTo(Math.abs(radius) * Math.abs(arc.sweep), 9)
    for (const share of [0, 0.13, 0.5, 0.77, 1]) {
      const at = p(length * share, 1.2)
      const world = v(faceWorld(face, at))
      const line = pointAt(doc.walls.w, arc.length * share)
      expect(Math.hypot(world.x - line.x, world.z - line.z)).toBeCloseTo(0.075, 9)
      expect(Math.hypot(world.x - arc.center.x, world.z - arc.center.z)).toBeCloseTo(Math.abs(radius), 9)
      const out = faceOut(face, at)
      expect(v(faceWorld(face, at, 0.3)).sub(world).distanceTo(v([out.x, out.y, out.z]).multiplyScalar(0.3))).toBeLessThan(1e-9)
      // From a little out of the face, looking at it aslant.
      const from = v(faceWorld(face, at, 0.09)).add(new Vector3(0, 0.05, 0))
      const hit = faceHit(face, new Ray(from, world.clone().sub(from).normalize()))!
      expect(hit.x).toBeCloseTo(at.x, 6)
      expect(hit.z).toBeCloseTo(at.z, 6)
    }
  })

  it('is missed by a ray past it, and a line on it bends with it', () => {
    const face = wallFace(bowed(0.8), 'left')
    expect(faceHit(face, new Ray(new Vector3(50, 1, 0), new Vector3(0, 0, 1)))).toBeNull()
    expect(faceHit(face, new Ray(new Vector3(0, 9, 0), new Vector3(0, -1, 0)))).toBeNull()
    const path = facePath(face, [p(0, 1), p(face.curve!.length, 1)])
    for (let i = 1; i < path.length; i++) {
      const middle = v(faceWorld(face, path[i - 1])).add(v(faceWorld(face, path[i]))).multiplyScalar(0.5)
      expect(middle.distanceTo(v(faceWorld(face, p((path[i - 1].x + path[i].x) / 2, 1))))).toBeLessThan(5e-4)
    }
  })

  it('is none inside a curve tighter than its own thickness', () => {
    const doc = docWith({ w: [-0.09, 0, 0.09, 0] })
    doc.walls.w.bulge = 0.09
    expect([faceOf(doc, { wallId: 'w', side: 'left' }) !== null, faceOf(doc, { wallId: 'w', side: 'right' })]).toEqual([true, null])
  })
})

describe('what the knife makes on it', () => {
  it.each(cases)('with a bow of %f, on its %s side, stands where it was drawn, all of it, closed', (bulge, side) => {
    const doc = bowed(bulge)
    const face = wallFace(doc, side)
    for (const push of [{ mode: 'solid', depth: 0.05 }, { mode: 'cut', depth: 0.05 }] as const) {
      const shape = knifed(doc, face.ref, HOOK, push)
      const corners = shapeWorldGeometry(doc, shape).getAttribute('position')
      const points = Array.from({ length: corners.count }, (_, i) => new Vector3().fromBufferAttribute(corners, i))
      const depths = push.mode === 'solid' ? [0.05] : [-0.05, 0.01]
      for (const at of HOOK) for (const d of depths) {
        const want = v(faceWorld(face, at, d))
        expect(Math.min(...points.map((q) => q.distanceTo(want)))).toBeLessThan(2e-6)
      }
      const { open, volume } = closed(shapeLocalGeometry(shape))
      expect(open).toBe(0)
      // Its area, as wide as the arc is half way through it.
      const [near, far] = push.mode === 'solid' ? [-0.002, 0.05] : [-0.05, 0.01]
      const { radius } = face.curve!
      expect(volume / (1.25 * (far - near) * ((radius + (near + far) / 2) / radius))).toBeCloseTo(1, 2)
      const box = shapeLocalBounds(shape)
      expect([box.min.y, box.max.y]).toEqual([0, 1.5])
    }
  })

  it('stays a closed solid where its curve is far too tight for it', () => {
    const doc = bowed(0.4)
    const shape = knifed(doc, wallFace(doc, 'right').ref, HOOK, { mode: 'solid', depth: 1.5 })
    for (const bend of [0.02, -0.02, 0.4, -0.4, 1e6]) {
      const { open, volume } = closed(shapeLocalGeometry({ ...shape, bend }))
      expect([open, volume > 0]).toEqual([0, true])
    }
  })

  it('is pushed no further than the middle of the arc, and right through it as on a straight wall', () => {
    const doc = docWith({ w: [-0.8, 0, 0.8, 0] })
    doc.walls.w.bulge = 0.8
    const [out, hollow] = [bendOn(doc.walls.w, 'left')!, bendOn(doc.walls.w, 'right')!]
    expect([out, hollow]).toEqual([0.875, -0.725])
    expect(pushed(2, 0.15, hollow)).toEqual({ mode: 'solid', depth: 0.725 - TIGHTEST })
    expect(pushRule(0.15, hollow).max).toBeCloseTo(0.625, 9)
    expect(pushed(2, 0.15, out)).toEqual({ mode: 'solid', depth: 2 })
    expect(pushed(-2, 0.15, hollow)).toEqual(pushed(-2, 0.15))
    expect(pushed(-2, false, out)!.depth).toBeCloseTo(0.775, 9)
  })
})

describe('kept through edits', () => {
  const house = () => useHouse.getState()
  const shape = () => house().doc.shapes.k
  const start = (bulge: number, side: Side = 'left', push: Parameters<typeof pushed>[0] = -0.06): void => {
    const doc = bowed(bulge)
    doc.shapes.k = knifed(doc, wallFace(doc, side).ref, HOOK, pushed(push, 0.15)!)
    house().load(doc)
  }
  beforeEach(() => {
    house().load(emptyDoc())
    useUI.setState({ toasts: [], selection: null, selected: [] })
  })
  /** The prism as its wall has it now: what the wall's own face is, there. */
  const wraps = (one: FreeShape = shape()) => expect(one.bend).toBeCloseTo(faceRadius(house().doc.walls[one.attach!.wallId], one.attach!.side)!.radius, 5)

  it('bent further, the other way, and straight again; one undo each', () => {
    start(0.4)
    wraps()
    for (const bulge of [1.1, -0.7]) {
      const next = bendWall(house().doc, 'w', bulge)
      if (!('doc' in next)) throw new Error('not bent')
      house().commit('Bend wall', (draft) => void Object.assign(draft, next.doc))
      wraps()
    }
    house().commit('Bend wall', (draft) => void (draft.walls.w.bulge = 0))
    expect('bend' in shape()).toBe(false)
    house().undo()
    wraps()
  })

  it('a straight wall’s own is wrapped when it is bent, and keeps its place along it', () => {
    start(0)
    expect('bend' in shape()).toBe(false)
    const { offset } = shape().attach!
    house().commit('Bend wall', (draft) => void (draft.walls.w.bulge = 0.5))
    wraps()
    expect(shape().attach!.offset).toBe(offset)
  })

  it('made thicker', () => {
    start(0.4)
    setWallThickness('w', 0.3)
    wraps()
  })

  it('a flat one of an older save stays flat until its wall is changed', () => {
    const doc = bowed(0.4)
    doc.shapes.k = knifed(doc, wallFace(doc, 'left').ref, HOOK, pushed(-0.06, 0.15)!)
    delete doc.shapes.k.bend
    house().load(doc)
    house().commit('Roof', (draft) => void (draft.levels[0].height = 3.2))
    expect('bend' in shape()).toBe(false)
  })

  it('through save and load; 0 is no curve, and text no house', () => {
    start(0.4)
    const back = parseDoc(docText(house().doc))
    if (back instanceof Error) throw back
    expect(back.shapes.k).toEqual(shape())
    const text = (bend: unknown) => parseDoc(docText({ ...house().doc, shapes: { k: { ...shape(), bend } } } as HouseDoc))
    expect('bend' in (text(0) as HouseDoc).shapes.k).toBe(false)
    expect(text('round')).toBeInstanceOf(Error)
  })

  it('let go of, it keeps its curve where it stands, and can still be pushed', () => {
    start(0.4, 'right')
    const before = shapeWorldGeometry(house().doc, shape()).getAttribute('position')
    detachShape('k')
    expect(shape().attach).toBeUndefined()
    const after = shapeWorldGeometry(house().doc, shape()).getAttribute('position')
    for (let i = 0; i < before.count; i += 7) expect(new Vector3().fromBufferAttribute(before, i).distanceTo(new Vector3().fromBufferAttribute(after, i))).toBeLessThan(1e-6)
    expect(cutIntoOf(house().doc, shape())).toBe(false)
    expect(pushShape('k', 0.4)).toBe(true)
    expect([shape().mode, shape().size.z]).toEqual(['solid', 0.4])
  })

  it.each(['left', 'right'] as const)('copied with its wall, turned and mirrored (%s side): the same place on the copy', (side) => {
    start(0.7, side)
    const { clip } = extractGroup(house().doc, [{ kind: 'wall', id: 'w' }])
    for (const mirror of [undefined, 'x'] as const) {
      const made = insertClip(house().doc, clip, { centre: { x: 0, z: 0 }, angle: 0.6, offset: { x: 1, z: 5 }, mirror }, { freshIds: true })
      if ('error' in made) throw new Error(String(made.error))
      const copy = Object.values(made.doc.shapes).find((one) => one.id !== 'k')!
      expect(copy.bend).toBeCloseTo(shape().bend!, 4)
      const own = shapeWorldGeometry(house().doc, shape()).getAttribute('position')
      const theirs = shapeWorldGeometry(made.doc, copy).getAttribute('position')
      // The same solid, moved: each corner of the one is the other's.
      const move = new Matrix4().makeTranslation(1, 0, 5).multiply(new Matrix4().makeRotationY(-0.6)).multiply(new Matrix4().makeScale(mirror ? -1 : 1, 1, 1))
      const points = Array.from({ length: theirs.count }, (_, i) => new Vector3().fromBufferAttribute(theirs, i))
      for (let i = 0; i < own.count; i += 5) {
        const want = new Vector3().fromBufferAttribute(own, i).applyMatrix4(move)
        expect(Math.min(...points.map((q) => q.distanceTo(want)))).toBeLessThan(2e-3)
      }
    }
  })

  it('a flat one of an older save is wrapped when it is pushed or typed', () => {
    for (const change of [() => pushShape('k', 0.3), () => setShapeSize('k', { z: 0.3 }), () => setShapeMode('k', 'cut')]) {
      const doc = bowed(1.2)
      doc.shapes.k = knifed(doc, wallFace(doc, 'right').ref, [p(1, 1), p(1.5, 1), p(1.5, 1.5), p(1, 1.5)], { mode: 'solid', depth: 0.2 })
      delete doc.shapes.k.bend
      house().load(doc)
      expect('bend' in shape()).toBe(false)
      change()
      expect(shape().bend).toBe(bendOn(doc.walls.w, 'right'))
    }
  })

  it('its depth typed goes no nearer the middle of the arc than its arrow does', () => {
    const doc = docWith({ w: [-1, 0, 1, 0] })
    doc.walls.w.bulge = 1
    const side = (['left', 'right'] as const).find((one) => bendOn(doc.walls.w, one)! < 0)!
    doc.shapes.k = knifed(doc, wallFace(doc, side).ref, [p(1, 1), p(1.5, 1), p(1.5, 1.5), p(1, 1.5)], { mode: 'solid', depth: 0.2 })
    house().load(doc)
    setShapeSize('k', { z: 3 })
    expect(shape().size.z).toBeCloseTo(-shape().bend! - TIGHTEST, 9)
  })

  it('a niche or a shelf put at the end of a hollow face stays on it, and can be typed smaller', () => {
    const doc = docWith({ w: [-1, 0, 1, 0] })
    doc.walls.w.bulge = 1
    for (const side of ['left', 'right'] as const) {
      for (const preset of ['niche', 'shelf'] as const) {
        for (const along of [0, arcLength(doc.walls.w)]) {
          const made = wallPresetShape(doc, { wallId: 'w', side, along } as never, 'k', preset)!
          const start = made.attach!.offset * faceScale(doc.walls.w, side) - made.size.x / 2
          expect(Math.min(start, arcLength(doc.walls.w) * faceScale(doc.walls.w, side) - start - made.size.x)).toBeGreaterThan(-1e-9)
          house().load({ ...structuredClone(doc), shapes: { k: made } })
          setOutlineSize('k', { x: made.size.x - 0.01 })
          expect(shape().size.x).toBeCloseTo(made.size.x - 0.01, 9)
        }
      }
    }
  })

  it('a flat one is wrapped where its wall is bent onto another, which it is let go of by', () => {
    const doc = docWith({ keep: [-1.7, -1.1, 2, 0.4], w: [-1.7, -1.1, 2, 0.4] })
    doc.walls.keep.bulge = 1
    doc.shapes.k = knifed(doc, { wallId: 'w', side: 'right' }, [p(1, 1), p(1.5, 1), p(1.5, 1.5), p(1, 1.5)], { mode: 'solid', depth: 0.2 })
    const bent = bendWall(doc, 'w', 1)
    if (!('doc' in bent)) throw new Error('not bent')
    expect(Object.keys(bent.doc.walls)).toEqual(['keep'])
    expect(bent.doc.shapes.k).toMatchObject({ bend: bendOn(doc.walls.keep, 'right') })
    expect('attach' in bent.doc.shapes.k).toBe(false)
  })

  it('a rectangle’s width is typed in metres of its face, as far as that goes', () => {
    const doc = bowed(1.996)
    const face = wallFace(doc, 'right')
    const { length } = face.curve!
    const middle = length / 2
    doc.shapes.k = knifed(doc, face.ref, [p(middle - 0.5, 0.5), p(middle + 0.5, 0.5), p(middle + 0.5, 1.5), p(middle - 0.5, 1.5)], pushed(-0.06, 0.15)!)
    house().load(doc)
    setOutlineSize('k', { x: Math.floor(length * 100) / 100 })
    expect(shape().size.x).toBe(Math.floor(length * 100) / 100)
    setOutlineSize('k', { x: length + 0.05 })
    expect(useUI.getState().toasts).toHaveLength(1)
  })
})
