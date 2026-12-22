// The knife on a cone roof (SPEC v50 rule 17): the outline wraps round it as paper does, whatever the pitch and wherever it is
// drawn, runs plumb and right through, clear of the tip, and keeps its place as the roof and the shape change.
import { Ray, Vector3 } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { signedArea } from '../../../core/geometry'
import { extractGroup, insertClip } from '../../../core/group'
import { levelBase, levelTop } from '../../../core/levels'
import { docText, parseDoc } from '../../../core/save'
import { useHouse } from '../../../core/store'
import type { FreeShape, HouseDoc, RoofShape, ShapeHost, Vec2 } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { breakApart } from '../../repeat/actions'
import { docWith } from '../../walls/testDocs'
import { detachShape } from '../attach'
import { rectangleTo } from '../cone'
import { laidMiddle, laidOutline, leanOf, planOutline } from '../flat'
import { shapeLocalBounds, shapeLocalGeometry, shapeWorldGeometry } from '../geometry'
import { NO_ROOM_ON_ROOF, removedCutsMessage } from '../hosted'
import { cutIntoOf, pushed, pushLabel, pushShape, withPush } from '../push'
import { ringAxes, turnedShape } from '../rings'
import { useShapeTool } from '../shapeToolStore'
import { faceHit, faceOf, facePath, faceOut, faceWorld, flatHit, type Face } from './face'
import { knifeClick, knifeDrawn, knifePoint, knifePush, resetKnife, useKnife } from './knifeStore'
import { circleOutline, outlineForm } from './outline'
import { fitsOn } from './seat'
import { NO_ROOM, setOutlineSize } from './sizes'
import { hostSurface, hostTops, topAt } from './surfaces'
import { flatRoof, HOOK, knifed, lot, p } from './testFloors'

const R: ShapeHost = { kind: 'roof', id: 'r' }
const PITCHES = [15, 35, 60]
/** a circle of 3 m about (1, -0.5), its two points turned */
const MIDDLE = p(1, -0.5)
const coned = (pitchDeg = 35, patch: Partial<RoofShape> = {}, radius = 3): HouseDoc => {
  const [c, s] = [Math.cos(0.6) * radius, Math.sin(0.6) * radius]
  return lot([], [flatRoof('r', [p(MIDDLE.x - c, MIDDLE.z - s), p(MIDDLE.x + c, MIDDLE.z + s)], { style: 'cone', bulges: [radius, radius], overhangs: [0.3, 0.3], pitchDeg, pitchDegB: pitchDeg, ...patch })])
}
const doc = () => useHouse.getState().doc
const k = () => doc().shapes.k
const toasts = () => JSON.stringify(useUI.getState().toasts)
const commit = (change: (draft: HouseDoc) => void) => useHouse.getState().commit('Test', change)
const down = ({ x, z }: Vec2) => new Ray(new Vector3(x, 30, z), new Vector3(0, -1, 0))
/** the plan point `far` from the middle, `turn` round it */
const around = (turn: number, far: number) => p(MIDDLE.x + far * Math.cos(turn), MIDDLE.z + far * Math.sin(turn))
const faceAt = (made: HouseDoc, q: Vec2): Face => faceOf(made, flatHit(made, 'ground', down(q))!.ref)!
const area = (ring: readonly Vec2[]) => Math.abs(signedArea([...ring]))

/** An outline with its extent's middle over `q`. */
function cutAt(made: HouseDoc, q: Vec2, points: readonly Vec2[], push: 'through' | 'dent' | 'post' = 'through', id = 'k'): FreeShape {
  const face = faceAt(made, q)
  const from = faceHit(face, down(q))!
  const [xs, zs] = [points.map((o) => o.x), points.map((o) => o.z)]
  const mid = p((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2)
  const own = points.map((o) => p(from.x + o.x - mid.x, from.z + o.z - mid.z))
  const into = cutIntoOf(made, knifed(made, face.ref, own, { mode: 'cut', depth: 0.1 }, id))
  return knifed(made, face.ref, own, pushed({ through: -9, dent: -0.06, post: 0.5 }[push], into)!, id)
}
const BOX = [p(0, 0), p(0.8, 0), p(0.8, 0.5), p(0, 0.5)]
const offTop = (made: HouseDoc, shape: FreeShape) => {
  const surface = hostSurface(made, R, laidMiddle(shape))!
  return Math.max(...laidOutline(shape).map((q) => Math.abs(levelBase(made, shape.levelId) + q.y - topAt(surface, q))))
}
const baseOf = (made: HouseDoc) => hostTops(made, R)[0].cone!.base

/** Every edge of a closed solid is met once each way; its volume. */
function closed(shape: FreeShape): { open: number; volume: number } {
  const geometry = shapeLocalGeometry(shape)
  const [position, index] = [geometry.getAttribute('position'), Array.from(geometry.getIndex()!.array)]
  const at = (i: number) => new Vector3().fromBufferAttribute(position, i)
  const edges = new Map<string, number>()
  let volume = 0
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = index.slice(t, t + 3)
    volume += at(a).dot(at(b).cross(at(c))) / 6
    for (const [i, j] of [[a, b], [b, c], [c, a]]) edges.set(`${i}>${j}`, (edges.get(`${i}>${j}`) ?? 0) + 1)
  }
  return { open: [...edges].filter(([key, n]) => n !== 1 || edges.get(key.split('>').reverse().join('>')) !== 1).length, volume }
}

beforeEach(() => {
  resetKnife()
  useUI.setState({ toasts: [], selection: null, selected: [], cameraMode: 'orbit', cutaway: 'up' } as never)
  useHouse.getState().load(lot())
})

describe('a cone’s face', () => {
  it.each(PITCHES)('at %s° is as long and wide as the cone is, and a ray finds each point of it again', (pitch) => {
    const made = coned(pitch)
    for (const turn of [0.1, 2, -2.6]) {
      const face = faceAt(made, around(turn, 2))
      const { far } = face.cone!.sheet.tip.z ? { far: face.cone!.sheet.tip.z } : { far: 0 }
      for (const at of [p(0, 0.2), p(0.9, 0.7), p(-1.1, far * 0.5), p(0.3, far - 0.6)]) {
        const world = new Vector3(...faceWorld(face, at))
        expect(world.y).toBeCloseTo(topAt(hostTops(made, R)[0], world), 9)
        // Two points near each other are as far apart as on the sheet: nothing is stretched, any way.
        for (const by of [p(1e-4, 0), p(0, 1e-4), p(7e-5, 7e-5)]) {
          expect(world.distanceTo(new Vector3(...faceWorld(face, p(at.x + by.x, at.z + by.z)))) / Math.hypot(by.x, by.z)).toBeCloseTo(1, 3)
        }
        const out = faceOut(face, at)
        const from = new Vector3(...faceWorld(face, at, 0.3))
        expect(from.clone().sub(world).distanceTo(new Vector3(out.x, out.y, out.z).multiplyScalar(0.3))).toBeLessThan(1e-9)
        const hit = faceHit(face, new Ray(from, world.clone().sub(from).add(new Vector3(0, -0.05, 0)).normalize()))!
        const near = new Vector3(...faceWorld(face, hit))
        expect(near.distanceTo(world)).toBeLessThan(0.3)
        const straight = faceHit(face, new Ray(from, world.clone().sub(from).normalize()))!
        expect([straight.x - at.x, straight.z - at.z].every((off) => Math.abs(off) < 1e-6)).toBe(true)
      }
    }
  })

  it('is met from outside, level rays too, its tip and what is beyond it not drawn on', () => {
    const made = coned(35)
    const seen = (from: Vector3, to: Vector3) => flatHit(made, 'ground', new Ray(from, to.clone().sub(from).normalize()))
    const middle = new Vector3(...faceWorld(faceAt(made, around(1, 1.5)), p(0, 1.5)))
    expect(seen(new Vector3(middle.x + (middle.x - MIDDLE.x) * 5, middle.y, middle.z + (middle.z - MIDDLE.z) * 5), middle)).not.toBeNull()
    expect(seen(new Vector3(MIDDLE.x, 0.2, MIDDLE.z), middle)).toBeNull()
    expect(flatHit(made, 'ground', down(around(1, 3.6)))).toBeNull()
    // Over the tip the roof is met, so that nothing under it is, but no outline begins there.
    useHouse.getState().load(made)
    useShapeTool.setState({ kind: 'prism', draw: 'points' } as never)
    knifeClick({ hit: null, ray: down(p(MIDDLE.x + 0.01, MIDDLE.z)) })
    expect(useKnife.getState().outline).toBeNull()
    knifeClick({ hit: null, ray: down(around(1, 1.5)) })
    expect(useKnife.getState().outline?.face).toMatchObject({ on: 'roof', id: 'r' })
  })

  it('a line on it bends with it', () => {
    const made = coned(60)
    const face = faceAt(made, around(0, 1))
    const path = facePath(face, [p(-1, 0.4), p(1, 0.4), p(0.2, 4)])
    for (let i = 1; i < path.length; i++) {
      const middle = new Vector3(...faceWorld(face, path[i - 1])).add(new Vector3(...faceWorld(face, path[i]))).multiplyScalar(0.5)
      expect(middle.distanceTo(new Vector3(...faceWorld(face, p((path[i - 1].x + path[i].x) / 2, (path[i - 1].z + path[i].z) / 2))))).toBeLessThan(6e-4)
    }
  })
})

describe('drawn by two clicks', () => {
  it('a rectangle is whole steps wide and high and even about the line up to the tip', () => {
    const tip = p(0, 3)
    for (const [from, to] of [[p(0, 0.5), p(1, 1.3)], [p(0, 0.5), p(-1.4, 0.2)], [p(0.4, 1.6), p(1.2, 0.3)]]) {
      const made = rectangleTo(tip, from, to, 0.05)!
      const side = (i: number) => Math.hypot(made[(i + 1) % 4].x - made[i].x, made[(i + 1) % 4].z - made[i].z)
      for (const i of [0, 1]) {
        expect(side(i)).toBeCloseTo(side(i + 2), 9)
        expect(side(i) / 0.05).toBeCloseTo(Math.round(side(i) / 0.05), 6)
      }
      const far = made.map((q) => Math.hypot(q.x - tip.x, q.z - tip.z))
      expect([far[0] - far[1], far[2] - far[3]].every((off) => Math.abs(off) < 1e-9)).toBe(true)
      expect(made[0]).toEqual(from)
      expect(Math.hypot(made[2].x - to.x, made[2].z - to.z)).toBeLessThan(0.35)
    }
    expect(rectangleTo(tip, p(0, 0), p(0, 1), 0.05)).toBeNull()
  })

  it('its far corner is within a step of the pointer, and its sides are whole steps', () => {
    useHouse.getState().load(coned())
    useUI.setState(({ gridSizes }) => ({ gridSizes: { ...gridSizes, shape: 0.25 } }))
    useShapeTool.setState({ kind: 'prism', draw: 'rectangle' } as never)
    knifeClick({ hit: null, ray: down(around(1, 2.4)) })
    const face = faceOf(doc(), useKnife.getState().outline!.face)!
    for (const [turn, far] of [[1.3, 1.4], [0.6, 1.1], [1.7, 1.9], [0.2, 2.7]]) {
      const ray = down(around(turn, far))
      const drawn = knifeDrawn(knifePoint({ hit: null, ray })!)!
      const on = faceHit(face, ray)!
      expect(Math.hypot(drawn[2].x - on.x, drawn[2].z - on.z)).toBeLessThan(0.25)
      for (const i of [0, 1]) {
        const side = Math.hypot(drawn[i + 1].x - drawn[i].x, drawn[i + 1].z - drawn[i].z) / 0.25
        expect(Math.abs(side - Math.round(side))).toBeLessThan(1e-6)
      }
    }
    useUI.setState(({ gridSizes }) => ({ gridSizes: { ...gridSizes, shape: 0.1 } }))
  })

  it.each(['rectangle', 'circle'] as const)('a %s is one shape still, and a push makes it a hole right through, selected', (draw) => {
    useHouse.getState().load(coned())
    useShapeTool.setState({ kind: 'prism', draw } as never)
    knifeClick({ hit: null, ray: down(around(1, 2.2)) })
    knifeClick({ hit: null, ray: down(around(1.4, 1.6)) })
    expect(useKnife.getState().outline?.closed).toBe(true)
    knifePush(-9, true)
    const [made] = Object.values(doc().shapes)
    expect(made).toMatchObject({ mode: 'cut', through: 'slab', host: R, tip: expect.any(Number), rotation: { roll: 0 } })
    expect(leanOf(made)).toBe('upright')
    expect(outlineForm(made.outline!)).toBe(draw)
    expect(useUI.getState().selection).toEqual({ kind: 'shape', id: made.id })
  })

  it('may go far round, across where its circle begins, but not off the eave or over the tip', () => {
    const made = coned(35)
    const face = faceAt(made, around(0.6 + Math.PI, 2))
    const wide = [p(-2, 0.6), p(2, 0.6), p(2, 1.2), p(-2, 1.2)]
    const shape = knifed(made, face.ref, wide, { mode: 'cut', depth: 0.05 })
    expect(fitsOn(hostSurface(made, R, laidMiddle(shape))!, shape)).toBe(true)
    expect(area(shape.outline!)).toBeCloseTo(2.4, 9)
    const over = knifed(made, face.ref, [p(-0.5, 2), p(0.5, 2), p(0.5, 5), p(-0.5, 5)], { mode: 'cut', depth: 0.05 })
    expect(hostSurface(made, R, laidMiddle(over)) === null || !fitsOn(hostSurface(made, R, laidMiddle(over))!, over)).toBe(true)
  })
})

describe('the prism on it', () => {
  const outlines: [string, Vec2[]][] = [['a box', BOX], ['a hook', HOOK.map((q) => p(q.x * 0.6, q.z * 0.6))], ['a circle', circleOutline(p(0, 0), 0.45)]]
  const cases = PITCHES.flatMap((pitch) => outlines.flatMap(([name, points]) => [0.3, 2.9].map((turn) => [pitch, name, turn, points] as const)))

  it.each(cases)('at %s°, %s at %s round it: all of it on the cone, plumb, closed, and as large as it was drawn', (pitch, _name, turn, points) => {
    const made = coned(pitch)
    for (const push of ['through', 'dent', 'post'] as const) {
      const shape = cutAt(made, around(turn, 1.9), points, push)
      made.shapes.k = shape
      expect(offTop(made, shape)).toBeLessThan(1e-6)
      expect(leanOf(shape)).toBe('upright')
      const plan = area(planOutline(shape))
      // As much of the cone as of the sheet: seen from above, less by the slope alone. Its edges are drawn in pieces, each 0.2 mm off at most.
      const edge = laidOutline(shape).reduce((sum, a, i, all) => sum + Math.hypot(a.x - all[(i + 1) % all.length].x, a.z - all[(i + 1) % all.length].z), 0)
      expect(Math.abs(plan - area(points) * Math.cos((pitch * Math.PI) / 180))).toBeLessThan(edge * 2e-4)
      const { open, volume } = closed(shape)
      expect(open).toBe(0)
      const world = shapeWorldGeometry(made, shape).getAttribute('position')
      const [heights, on] = [[] as number[], new Set<string>()]
      for (let i = 0; i < world.count; i++) {
        heights.push(world.getY(i))
        on.add(`${world.getX(i).toFixed(4)},${world.getZ(i).toFixed(4)}`)
      }
      // Each point of the outline over itself: two ends, one place on the plan.
      expect(on.size).toBeLessThanOrEqual(world.count / 2 + 2)
      if (push === 'through') expect(Math.min(...heights)).toBeCloseTo(baseOf(made) - 0.02, 5)
      if (push === 'dent') expect(Math.abs(volume / 0.07 - plan)).toBeLessThan(edge * 2e-4)
      if (push === 'post') expect(Math.max(...heights) - Math.max(...laidOutline(shape).map((q) => q.y))).toBeCloseTo(0.5, 5)
      const box = shapeLocalBounds(shape)
      expect([box.isEmpty(), Number.isFinite(box.max.x)]).toEqual([false, true])
    }
  })

  it('goes through from where its low side comes out, and the arrow says so', () => {
    const made = coned(35)
    const into = cutIntoOf(made, cutAt(made, around(1, 2.2), BOX))
    if (typeof into !== 'object' || !('from' in into)) throw new Error('not a cone’s')
    expect(into.from).toBeLessThan(into.full)
    expect(pushed(-(into.from - 0.05), into)).toEqual({ mode: 'cut', depth: into.from - 0.05 })
    expect(pushed(-into.from, into)).toEqual({ mode: 'cut', depth: into.full, through: 'slab' })
    expect(pushLabel(pushed(-into.from, into))).toBe('Through')
    expect(pushed(-0.01, into)).toBeNull()
  })

  it('opens a flat ceiling under it in the same push', () => {
    const room = docWith({ a: [-2, -2, 2, -2], b: [2, -2, 2, 2], c: [2, 2, -2, 2], d: [-2, 2, -2, -2] })
    const nodes = [p(-3, 0), p(0, -3), p(3, 0), p(0, 3)]
    const bulge = 3 - 3 * Math.SQRT1_2
    room.roofs.r = flatRoof('r', nodes, { style: 'cone', bulges: nodes.map(() => bulge), pitchDeg: 35, ceiling: 'flat' })
    // The room is wholly under the straight lines between the roof's points only when it is small.
    for (const wall of Object.values(room.walls)) for (const end of [wall.a, wall.b]) Object.assign(end, { x: end.x * 0.7, z: end.z * 0.7 })
    const shape = cutAt(room, p(0.6, 0.1), [p(0, 0), p(0.4, 0), p(0.4, 0.4), p(0, 0.4)])
    expect(shape.through).toBe('ceiling')
    room.shapes.k = shape
    const world = shapeWorldGeometry(room, shape).getAttribute('position')
    expect(Math.min(...Array.from({ length: world.count }, (_, i) => world.getY(i)))).toBeLessThan(levelTop(room, 'ground') - 0.01)
  })
})

describe('kept as the roof and the shape change', () => {
  const start = (push: 'through' | 'dent' | 'post' = 'through', points: readonly Vec2[] = HOOK.map((q) => p(q.x * 0.6, q.z * 0.6)), pitch = 35) => {
    const made = coned(pitch)
    made.shapes.k = cutAt(made, around(1, 1.9), points, push)
    useHouse.getState().load(made)
  }

  /** its middle put over a point of the plan */
  const moveTo = (to: Vec2) =>
    commit(({ shapes }) => {
      const middle = laidMiddle(shapes.k)
      shapes.k.at = p(shapes.k.at.x + to.x - middle.x, shapes.k.at.z + to.z - middle.z)
    })

  it.each(['through', 'dent', 'post'] as const)('is loaded, saved and read back as it was (%s)', (push) => {
    start(push)
    const made = coned()
    expect(k()).toEqual({ ...cutAt(made, around(1, 1.9), HOOK.map((q) => p(q.x * 0.6, q.z * 0.6)), push) })
    const back = parseDoc(docText(doc()))
    if (back instanceof Error) throw back
    expect(back.shapes.k).toEqual(k())
    useHouse.getState().load(back)
    expect(k()).toEqual(back.shapes.k)
  })

  it('goes with its pitch, its overhang and its height, right through each time, and comes back as it was', () => {
    start()
    const before = structuredClone(k())
    const middle = laidMiddle(before)
    for (const patch of [{ pitchDeg: 50, pitchDegB: 50 }, { overhangs: [0.8, 0.8] }, { baseOffset: 0.4 }] as Partial<RoofShape>[]) {
      commit((draft) => void Object.assign(draft.roofs.r, patch))
      expect(offTop(doc(), k())).toBeLessThan(1e-6)
      const now = laidMiddle(k())
      expect(Math.hypot(now.x - middle.x, now.z - middle.z)).toBeLessThan(1e-6)
      const world = shapeWorldGeometry(doc(), k()).getAttribute('position')
      expect(Math.min(...Array.from({ length: world.count }, (_, i) => world.getY(i)))).toBeCloseTo(baseOf(doc()) - 0.02, 4)
    }
    commit((draft) => void Object.assign(draft.roofs.r, { pitchDeg: 35, pitchDegB: 35, overhangs: [0.3, 0.3], baseOffset: 0 }))
    expect(k().tip).toBeCloseTo(before.tip!, 6)
    expect(k().size.z).toBeCloseTo(before.size.z, 6)
    expect(k().rotation.yaw).toBeCloseTo(before.rotation.yaw, 6)
  })

  it('moved and turned on it, it stays on it; where it has no room it stays where it was', () => {
    start()
    const before = doc()
    moveTo(around(2.6, 1.7))
    expect([offTop(doc(), k()) < 1e-6, k().through]).toEqual([true, 'slab'])
    expect(laidMiddle(k())).toMatchObject({ x: expect.closeTo(around(2.6, 1.7).x, 6), z: expect.closeTo(around(2.6, 1.7).z, 6) })
    commit((draft) => void (draft.shapes.k = turnedShape(draft.shapes.k, 'roll', 0.9)))
    expect(offTop(doc(), k())).toBeLessThan(1e-6)
    expect(ringAxes(k())).toEqual(['roll'])
    const moved = doc()
    for (const to of [MIDDLE, around(0, 3.2), p(9, 9)]) {
      moveTo(to)
      expect([to, k()]).toEqual([to, moved.shapes.k])
      expect(doc()).toBe(moved)
    }
    expect(toasts()).toContain(NO_ROOM_ON_ROOF)
    useHouse.getState().undo()
    useHouse.getState().undo()
    expect(doc()).toEqual(before)
  })

  it.each([undefined, 'x', 'z'] as const)('goes with its roof moved and turned (mirrored: %s), the same place on it', (mirror) => {
    start('through')
    const { clip } = extractGroup(doc(), [{ kind: 'roof', id: 'r' }])
    const made = insertClip(doc(), clip, { centre: MIDDLE, angle: 0.8, offset: p(2, 9), mirror }, { freshIds: true })
    if ('error' in made) throw new Error(String(made.error))
    useHouse.getState().commit('Paste', (draft) => void Object.assign(draft, structuredClone({ roofs: made.doc.roofs, shapes: made.doc.shapes })))
    const copy = Object.values(doc().shapes).find((one) => one.id !== 'k')!
    expect(copy).toMatchObject({ through: 'slab', tip: expect.closeTo(k().tip!, 3) })
    const spot = (one: FreeShape) => laidOutline(one)
    const moved = spot(k()).map(({ x, y, z }) => {
      const [dx, dz] = [(mirror === 'x' ? -1 : 1) * (x - MIDDLE.x), (mirror === 'z' ? -1 : 1) * (z - MIDDLE.z)]
      return new Vector3(MIDDLE.x + 2 + dx * Math.cos(0.8) - dz * Math.sin(0.8), y, MIDDLE.z + 9 + dx * Math.sin(0.8) + dz * Math.cos(0.8))
    })
    const there = spot(copy).map(({ x, y, z }) => new Vector3(x, y, z))
    for (const q of moved) expect(Math.min(...there.map((one) => one.distanceTo(q)))).toBeLessThan(3e-3)
  })

  it('goes with a copy of its roof on another level, and with the copies of a repeat, broken apart', () => {
    start('post')
    const made = structuredClone(doc())
    made.shapes.cut = cutAt(made, around(-1.4, 1.9), BOX, 'through', 'cut')
    useHouse.getState().load(made)
    const { clip } = extractGroup(doc(), [{ kind: 'roof', id: 'r' }])
    const up = insertClip(doc(), clip, { centre: MIDDLE, offset: p(0, 0) }, { freshIds: true, levels: { ground: 'up' } })
    if ('error' in up) throw new Error(String(up.error))
    commit((draft) => void Object.assign(draft, up.doc))
    const above = Object.values(doc().shapes).filter((one) => one.levelId === 'up')
    expect(above.map((one) => one.mode).sort()).toEqual(['cut', 'solid'])
    for (const one of above) {
      const source = doc().shapes[one.mode === 'cut' ? 'cut' : 'k']
      // A copy's corners are whole tenths of a millimetre.
      expect([one.tip, one.size.z]).toEqual([expect.closeTo(source.tip!, 3), expect.closeTo(source.size.z, 3)])
      const top = hostSurface(doc(), one.host!, laidMiddle(one))!
      for (const q of laidOutline(one)) expect(levelBase(doc(), 'up') + q.y).toBeCloseTo(topAt(top, q), 6)
    }

    commit((draft) => void (draft.repeats.q = { id: 'q', members: [{ kind: 'roof', id: 'r' }], along: { x: -7, y: 0, z: 0 }, count: 2 }))
    expect(breakApart('q')).toBe(true)
    const beside = Object.values(doc().shapes).filter((one) => one.levelId === 'ground' && one.mode === 'solid' && one.id !== 'k')
    expect(beside).toHaveLength(1)
    expect(beside[0]).toMatchObject({ tip: expect.closeTo(k().tip!, 3), host: { kind: 'roof' } })
    expect(laidMiddle(beside[0]).x - laidMiddle(k()).x).toBeCloseTo(-7, 3)
  })

  it('keeps its place as the round walls under the eave get thicker, and thinner than it needs', () => {
    const bow = 2.7 * (1 - Math.SQRT1_2)
    const c = 2.7 * Math.SQRT1_2
    const made = docWith({ a: [-c, -c, c, -c], b: [c, -c, c, c], c: [c, c, -c, c], d: [-c, c, -c, -c] })
    for (const wall of Object.values(made.walls)) wall.bulge = bow
    made.roofs.r = flatRoof('r', [p(-c, -c), p(c, -c), p(c, c), p(-c, c)], { style: 'cone', bulges: [bow, bow, bow, bow], overhangs: [0.3, 0.3, 0.3, 0.3], pitchDeg: 35, pitchDegB: 35 })
    made.shapes.k = cutAt(made, p(1.2, 1.5), BOX)
    useHouse.getState().load(made)
    const [middle, eave] = [laidMiddle(k()), hostTops(doc(), R)[0].cone!.radius]
    for (const thickness of [0.4, 0.1]) {
      commit((draft) => void Object.values(draft.walls).forEach((wall) => (wall.thickness = thickness)))
      expect(hostTops(doc(), R)[0].cone!.radius).not.toBeCloseTo(eave, 2)
      expect(k()).toMatchObject({ through: 'slab', host: R })
      expect(offTop(doc(), k())).toBeLessThan(1e-6)
      expect(Math.hypot(laidMiddle(k()).x - middle.x, laidMiddle(k()).z - middle.z)).toBeLessThan(1e-6)
    }
  })

  it('a loose slab that happens to be as high as the tip is not on the cone', () => {
    start('post')
    detachShape('k')
    const loose = (lift: number): FreeShape => ({ ...k(), id: 'slab', mode: 'cut', tip: undefined, rotation: { yaw: 0, pitch: -Math.PI / 2, roll: 0 }, at: { ...MIDDLE }, lift })
    const { cone } = hostTops(doc(), R)[0]
    for (const lift of [cone!.tip - 0.1, cone!.tip]) expect(cutIntoOf(doc(), loose(lift - levelBase(doc(), 'ground')))).toBe(false)
  })

  it('a roof made a gable lays it on a slope, square to that as a cut is; made a cone again, it wraps', () => {
    start('through', BOX)
    const cone = structuredClone(doc().roofs.r)
    commit((draft) => void Object.assign(draft.roofs.r, { style: 'gable', nodes: [p(-3, -4), p(5, -4), p(5, 3), p(-3, 3)], bulges: [0, 0, 0, 0], overhangs: [0, 0, 0, 0] }))
    expect(['tip' in k(), 'lean' in k(), k().through]).toEqual([false, false, 'slab'])
    commit((draft) => void (draft.roofs.r = cone))
    expect(k()).toMatchObject({ tip: expect.any(Number), through: 'slab' })
    expect(offTop(doc(), k())).toBeLessThan(1e-6)
  })

  it('a smaller cone that has no place for it takes a cut away with a message, and lets a solid go as it stood', () => {
    start('post')
    const made = structuredClone(doc())
    made.shapes.cut = cutAt(made, around(-1.4, 2.4), BOX, 'through', 'cut')
    useHouse.getState().load(made)
    const before = shapeWorldGeometry(doc(), k()).getAttribute('position').array
    commit((draft) => void Object.assign(draft.roofs.r, { nodes: [p(MIDDLE.x - 0.9, MIDDLE.z), p(MIDDLE.x + 0.9, MIDDLE.z)], bulges: [0.9, 0.9] }))
    expect(Object.keys(doc().shapes)).toEqual(['k'])
    expect(toasts()).toContain(removedCutsMessage(1))
    expect(['host' in k(), k().lean]).toEqual([false, 'upright'])
    expect(shapeWorldGeometry(doc(), k()).getAttribute('position').array).toEqual(before)
    expect(ringAxes(k())).toEqual(['yaw'])
  })

  it('let go of, a hole stands as it stood, and is saved so', () => {
    start('through')
    const before = shapeWorldGeometry(doc(), k()).getAttribute('position').array
    detachShape('k')
    expect('host' in k()).toBe(false)
    expect(shapeWorldGeometry(doc(), k()).getAttribute('position').array).toEqual(before)
    const back = parseDoc(docText(doc()))
    if (back instanceof Error) throw back
    expect(back.shapes.k).toEqual(k())
  })

  it('is pushed deeper, through and out again, and typed another size', () => {
    start('dent', BOX)
    expect(pushShape('k', -9)).toBe(true)
    expect(k().through).toBe('slab')
    expect(pushShape('k', 0.3)).toBe(true)
    expect([k().mode, k().size.z, 'through' in k()]).toEqual(['solid', 0.3, false])
    // On the way there and back it is drawn as it will be: wrapped and plumb, whichever it was before.
    for (const depth of [-0.2, -9]) {
      const pushing = withPush(k(), pushed(depth, cutIntoOf(doc(), k()))!)
      expect(leanOf(pushing)).toBe('upright')
      expect(shapeLocalGeometry(pushing).getAttribute('position').count).toBeGreaterThan(40)
    }
    const into = cutIntoOf(doc(), k())
    expect(into).toEqual(cutIntoOf(doc(), withPush(k(), { mode: 'cut', depth: 0.1 })))
    setOutlineSize('k', { x: 1.2 })
    expect(k().size.x).toBe(1.2)
    expect(offTop(doc(), k())).toBeLessThan(1e-6)
    setOutlineSize('k', { y: 3.9 })
    expect(toasts()).toContain(NO_ROOM)
  })
})

it('a circle is as wide as it was drawn', () => {
  const made = coned(60)
  const shape = cutAt(made, around(0.5, 1.2), circleOutline(p(0, 0), 0.5))
  expect([shape.size.x, shape.size.y].map((size) => Math.round(size * 1e3) / 1e3)).toEqual([1, 1])
})
