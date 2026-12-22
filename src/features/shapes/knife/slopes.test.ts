// The knife on a roof's slopes (SPEC v50 rules 11 to 14): which slope the pointer meets, how an outline lies on it, what fits
// there, how deep it goes and which way, and how it keeps its place as the roof and the shape change.
import type { ThreeEvent } from '@react-three/fiber'
import { Box3, Ray, Vector3 } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { copyText, parseClip } from '../../../core/clipboard'
import { letGoOfHost } from '../../../core/carrier'
import { extractGroup, insertClip } from '../../../core/group'
import { commitClip } from '../../../core/groupActions'
import { levelBase, levelTop } from '../../../core/levels'
import { docText, parseDoc } from '../../../core/save'
import { useHouse } from '../../../core/store'
import type { FreeShape, HouseDoc, RoofShape, RoofStyle, ShapeHost, Vec2 } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { fitDormer, newDormer } from '../../roofs/dormerEdit'
import { dormerFootprints } from '../../roofs/dormers'
import { ROOF_CEILING_DROP } from '../../roofs/roofCeiling'
import { laidMiddle, laidOutline, leanOf, planOutline } from '../flat'
import { shapeLocalBounds, shapeLocalGeometry, shapePose } from '../geometry'
import { detachShape } from '../attach'
import { shapeCutKey } from '../cut/targets'
import { NO_ROOM_ON_ROOF, removedCutsMessage } from '../hosted'
import { cutIntoOf, MEETS_NEXT, pushed, pushLabel, pushShape } from '../push'
import { ringAxes, turnedShape } from '../rings'
import { beginShapeMove, endShapeDrag, moveShapeTo, useShapeDrag } from '../shapeDrag'
import { liftRange, setShapeLean, setShapeMode } from '../shapeRules'
import { useShapeTool } from '../shapeToolStore'
import { faceHit, faceOf, flatHit } from './face'
import { knifePush, resetKnife, useKnife } from './knifeStore'
import { fitsOn } from './seat'
import { hostSurface, topAt } from './surfaces'
import { flatRoof, floor, HOOK, knifed, lot, on, p, PLATE, rooms, turned } from './testFloors'

const R: ShapeHost = { kind: 'roof', id: 'r' }
const TURN = 0.41
const STYLES: RoofStyle[] = ['gable', 'hip', 'shed', 'butterfly', 'mansard']

const doc = () => useHouse.getState().doc
const toasts = () => JSON.stringify(useUI.getState().toasts)
const commit = (change: (draft: HouseDoc) => void) => useHouse.getState().commit('Test', change)
const at = (q: Vec2, turn: number) => turned([q], turn)[0]
const down = ({ x, z }: Vec2) => new Ray(new Vector3(x, 30, z), new Vector3(0, -1, 0))

const roofed = (style: RoofStyle, turn = TURN, patch: Partial<RoofShape> = {}) => lot([], [flatRoof('r', turned(PLATE, turn), { style, ...patch })])

/** What the pointer straight over this point draws on. */
const faceAt = (made: HouseDoc, q: Vec2) => faceOf(made, flatHit(made, 'ground', down(q))!.ref)!

/** An outline on the roof whose first point is over `q`, its other points as far from that as in `points`. */
function cutAt(made: HouseDoc, q: Vec2, points: readonly Vec2[], push = pushed(-5, faceAt(made, q).into)!, id = 'k'): FreeShape {
  const face = faceAt(made, q)
  const from = faceHit(face, down(q))!
  return knifed(made, face.ref, points.map((o) => p(from.x + o.x - points[0].x, from.z + o.z - points[0].z)), push, id)
}

const SMALL = [p(0, 0), p(0.6, 0), p(0.6, 0.3), p(0.2, 0.3), p(0.2, 0.5), p(0, 0.5)]
/** how far a shape's outline is off its roof's top, metres */
const offTop = (made: HouseDoc, shape: FreeShape) => {
  const surface = hostSurface(made, shape.host!, laidMiddle(shape))!
  return Math.max(...laidOutline(shape).map((q) => Math.abs(levelBase(made, shape.levelId) + q.y - topAt(surface, q))))
}

beforeEach(() => {
  resetKnife()
  useUI.setState({ viewing: null, selection: null, selected: [], toasts: [], activeLevelId: 'ground', cutaway: 'up', cameraMode: 'orbit' })
})

describe('a slope under the pointer (rule 11)', () => {
  it.each(STYLES.flatMap((style) => [0, TURN, -2.2].map((turn): [RoofStyle, number] => [style, turn])))('of a %s is lined up with its eave, outward and up (turned %s)', (style, turn) => {
    const made = roofed(style, turn)
    for (const q of [p(-2.6, -1), p(-1, 1.2), p(0.5, -1.7), p(2.4, 0.9)]) {
      const face = faceAt(made, at(q, turn))
      const { along, up, out } = face
      expect(along.y).toBe(0)
      expect(up.y).toBeGreaterThan(0.1)
      expect(out.y).toBeGreaterThan(0.1)
      const [a, u, o] = [along, up, out].map((v) => new Vector3(v.x, v.y, v.z))
      expect(new Vector3().crossVectors(a, u).distanceTo(o)).toBeLessThan(1e-9)
      const shape = cutAt(made, at(q, turn), SMALL)
      expect(shape.host).toEqual(R)
      expect(offTop(made, shape)).toBeLessThan(1e-6)
      // Its solid stands as its face does.
      const own = new Vector3(0, 0, 1).transformDirection(shapePose(made, shape))
      expect(own.distanceTo(o)).toBeLessThan(1e-6)
    }
  })

  it('is met from outside only, also by a ray that is level or climbs less than the slope', () => {
    const made = roofed('gable', 0, { pitchDeg: 45, pitchDegB: 45 })
    const top = levelTop(made, 'ground')
    const seen = (from: Vector3, way: Vector3) => flatHit(made, 'ground', new Ray(from, way.normalize()))?.ref
    const level = seen(new Vector3(0, top + 0.8, -9), new Vector3(0, 0, 1))
    const climbing = seen(new Vector3(0, top, -4), new Vector3(0, 0.4, 1))
    expect([level?.on, climbing?.on]).toEqual(['roof', 'roof'])
    expect(level!.plane).toBe(climbing!.plane)
    expect(seen(new Vector3(0, top + 0.8, 9), new Vector3(0, 0, -1))!.plane).not.toBe(level!.plane)
    // From inside, looking out: the slope's underside.
    expect(seen(new Vector3(0, top + 0.5, 0), new Vector3(0, 0, -1))).toBeUndefined()
  })

  it('is none on a dormer', () => {
    const made = roofed('gable', 0, { nodes: [p(-6, -4), p(6, -4), p(6, 4), p(-6, 4)] })
    const dormer = fitDormer(made.roofs.r, newDormer(made, made.roofs.r, p(0, -2.8), 'd'))!
    made.roofs.r.dormers = [dormer]
    const [ring] = dormerFootprints(made.roofs.r)
    const middle = p(ring.reduce((sum, q) => sum + q.x, 0) / ring.length, ring.reduce((sum, q) => sum + q.z, 0) / ring.length)
    expect(flatHit(made, 'ground', down(middle))).toBeNull()
    expect(flatHit(made, 'ground', down(p(-4, -2.8)))).not.toBeNull()
    // An outline round the dormer, and one across its side, do not fit; one beside it does.
    const wide = (x: number, w: number) => cutAt(made, p(x, -3), [p(0, 0), p(w, 0), p(w, 0.6), p(0, 0.6)])
    const fits = (shape: FreeShape) => fitsOn(hostSurface(made, R, p(-4, -2.8))!, shape)
    const way = Math.sign(faceAt(made, p(-4, -2.8)).along.x)
    expect([fits(wide(way > 0 ? -5 : 5, 0.8)), fits(wide(way > 0 ? -5 : 5, 10))]).toEqual([true, false])
  })
})

describe('what fits on a slope', () => {
  it('stays clear of the ridge, and a cut square to the slope of the next slope too', () => {
    const made = roofed('gable', 0, { pitchDeg: 45, pitchDegB: 45 })
    const top = hostSurface(made, R, p(0, -1))!
    const square = (z: number) => cutAt(made, p(0, z), [p(0, 0), p(0.3, 0), p(0.3, 0.1), p(0, 0.1)])
    // Its top edge is 7 cm nearer the ridge on the plan than its foot; the cut comes out some 7 to 15 cm nearer still.
    expect([fitsOn(top, square(-0.5)), fitsOn(top, square(-0.09)), fitsOn(top, square(0.02))]).toEqual([true, false, false])
    expect(fitsOn(top, { ...square(-0.09), lean: 'upright' })).toBe(true)
    expect(fitsOn(top, { ...square(-0.09), mode: 'solid' })).toBe(true)
  })

  it('is told when a push would come out under the next slope: the outline stays for another push', () => {
    const made = roofed('gable', 0, { pitchDeg: 45, pitchDegB: 45 })
    useHouse.getState().load(made)
    useUI.setState({ tool: 'shape' })
    useShapeTool.setState({ kind: 'knife', draw: 'rectangle', preset: null })
    // Up to 3 cm of the ridge, nearer than the point grid comes.
    const { ref } = faceAt(made, p(0, -0.5))
    const [low, high] = [p(0, -0.5), p(0.5, -0.03)].map((q) => faceHit(faceOf(doc(), ref)!, down(q))!)
    const [left, right] = [Math.min(low.x, high.x), Math.max(low.x, high.x)]
    useKnife.setState({ outline: { face: ref, points: [p(left, low.z), p(right, low.z), p(right, high.z), p(left, high.z)], closed: true } })
    knifePush(-3, true)
    expect([Object.keys(doc().shapes), toasts().includes(MEETS_NEXT), useKnife.getState().outline?.closed]).toEqual([[], true, true])
    knifePush(1.2, true)
    const [made1] = Object.values(doc().shapes)
    expect(made1).toMatchObject({ mode: 'solid', host: R, size: { z: 1.2 } })
    // Pushed in from there it is refused as well, and stays as it was.
    expect(pushShape(made1.id, -3)).toBe(false)
    expect(setShapeMode(made1.id, 'cut')).toBe(false)
    expect(doc().shapes[made1.id]).toEqual(made1)
  })
})

describe('the way it goes (rule 12)', () => {
  const pitched = (pitch: number, turn = TURN) => roofed('gable', turn, { pitchDeg: pitch, pitchDegB: pitch })
  const spot = at(p(-1, -1.5), TURN)

  it.each([20, 35, 60])('is square to a %s° slope for a cut and upright for a solid, and the card changes either', (pitch) => {
    const made = pitched(pitch)
    const cos = Math.cos((pitch * Math.PI) / 180)
    made.shapes.k = cutAt(made, spot, SMALL)
    made.shapes.post = cutAt(made, spot, SMALL, { mode: 'solid', depth: 0.9 }, 'post')
    useHouse.getState().load(made)
    expect([leanOf(doc().shapes.k), leanOf(doc().shapes.post)]).toEqual(['square', 'upright'])
    const drop = hostSurface(doc(), R, spot)!.slope!.drop
    expect(doc().shapes.k.size.z).toBeCloseTo(drop * cos + 0.02, 9)
    expect(setShapeLean('k', 'upright')).toBe(true)
    expect(doc().shapes.k).toMatchObject({ lean: 'upright', through: 'slab' })
    expect(doc().shapes.k.size.z).toBeCloseTo(drop + 0.02, 9)
    expect(setShapeLean('k', 'square')).toBe(true)
    // As it does of itself: nothing is stored.
    expect('lean' in doc().shapes.k).toBe(false)
    expect(doc().shapes.k.size.z).toBeCloseTo(drop * cos + 0.02, 9)
    expect(setShapeLean('post', 'square')).toBe(true)
    expect(doc().shapes.post.lean).toBe('square')
  })

  it('an upright solid has plumb sides and a level top, as high over its highest corner as it was pushed', () => {
    const made = pitched(35)
    const post = cutAt(made, spot, SMALL, { mode: 'solid', depth: 0.9 }, 'post')
    const base = levelBase(made, 'ground')
    const geometry = shapeLocalGeometry(post).applyMatrix4(shapePose(made, post))
    const box = new Box3().setFromBufferAttribute(geometry.getAttribute('position') as never)
    const feet = laidOutline(post)
    expect(box.max.y).toBeCloseTo(base + Math.max(...feet.map(({ y }) => y)) + 0.9, 5)
    expect(box.min.y).toBeCloseTo(base + Math.min(...feet.map(({ y }) => y)), 5)
    const plan = planOutline(post)
    expect([box.min.x, box.max.x, box.min.z, box.max.z].map((v) => v.toFixed(4))).toEqual([Math.min(...plan.map((q) => q.x)), Math.max(...plan.map((q) => q.x)), Math.min(...plan.map((q) => q.z)), Math.max(...plan.map((q) => q.z))].map((v) => v.toFixed(4)))
    // Every corner of the drawn solid is on the slope or on the level top.
    const heights = new Set(Array.from(geometry.getAttribute('position').array as Float32Array).filter((_, i) => i % 3 === 1).map((y) => y.toFixed(3)))
    expect(heights.size).toBe(1 + new Set(feet.map(({ y }) => (base + y).toFixed(3))).size)
    // Its bounds are its solid's.
    const own = new Box3().setFromBufferAttribute(shapeLocalGeometry(post).getAttribute('position') as never)
    expect(own.min.distanceTo(shapeLocalBounds(post).min) + own.max.distanceTo(shapeLocalBounds(post).max)).toBeLessThan(1e-5)
  })

  it('turned into the other, it stands as that does of itself', () => {
    const made = pitched(35)
    made.shapes.k = cutAt(made, spot, SMALL)
    useHouse.getState().load(made)
    setShapeLean('k', 'upright')
    expect(setShapeMode('k', 'solid')).toBe(true)
    expect([leanOf(doc().shapes.k), 'lean' in doc().shapes.k]).toEqual(['upright', false])
    expect(setShapeMode('k', 'cut')).toBe(true)
    expect([leanOf(doc().shapes.k), 'lean' in doc().shapes.k]).toEqual(['square', false])
  })

  it('stays upright when its roof is taken away from it', () => {
    const made = pitched(35)
    made.shapes.post = cutAt(made, spot, SMALL, { mode: 'solid', depth: 0.9 }, 'post')
    useHouse.getState().load(made)
    const before = shapeLocalGeometry(doc().shapes.post).getAttribute('position').array
    commit((draft) => void (draft.roofs.r.nodes = draft.roofs.r.nodes.map((q, i) => (i < 2 ? q : p(q.x + 40, q.z + i)))))
    const freed = doc().shapes.post
    expect(['host' in freed, freed.lean]).toEqual([false, 'upright'])
    expect(shapeLocalGeometry(freed).getAttribute('position').array).toEqual(before)
    expect(ringAxes(freed)).toEqual(['yaw'])
  })
})

describe('through the ceiling under the roof (rule 13)', () => {
  const house = (pitch = 35, ceiling = true): HouseDoc => {
    const made = rooms()
    made.levels.pop()
    for (const id of Object.keys(made.walls)) if (made.walls[id].levelId === 'up') delete made.walls[id]
    made.roofs.r = flatRoof('r', PLATE, { style: 'gable', pitchDeg: pitch, pitchDegB: pitch, ...(ceiling ? { ceiling: 'flat' } : {}) })
    return made
  }
  const box = [p(0, 0), p(0.5, 0), p(0.5, 0.4), p(0, 0.4)]
  const into = (made: HouseDoc, q = p(0, -1)) => cutIntoOf(made, cutAt(made, q, box))

  it('has a second stop only where a flat ceiling is, wholly under it', () => {
    expect(typeof into(house())).toBe('object')
    expect(typeof into(house(35, false))).toBe('number')
    // Square to a steep slope and near the ridge, it would come out in the other slope or past the room.
    expect(typeof into(house(60), p(0, -0.35))).toBe('number')
  })

  it('has none over the wall of a room inside the room', () => {
    const made = house()
    const wall = (id: string, a: Vec2, b: Vec2) => void (made.walls[id] = { ...structuredClone(Object.values(made.walls)[0]), id, a, b })
    // A closet standing clear of the walls, its right side under the hole's middle.
    const ring = [p(-1, -1.3), p(-0.25, -1.3), p(-0.25, -0.2), p(-1, -0.2)]
    ring.forEach((q, i) => wall(`c${i}`, q, ring[(i + 1) % 4]))
    const shape = { ...cutAt(made, p(0, -1), box), lean: 'upright' as const }
    expect(typeof cutIntoOf(made, shape)).toBe('number')
    expect(typeof cutIntoOf(made, { ...shape, at: p(shape.at.x + 0.6, shape.at.z) })).toBe('object')
  })

  it('let go of, it stands as it stood, its end level and the ceiling open, and is saved so', () => {
    const made = house()
    made.shapes.k = cutAt(made, p(0, -1), box, pushed(-5, into(made))!)
    useHouse.getState().load(made)
    const before = shapeLocalGeometry(doc().shapes.k).getAttribute('position').array
    detachShape('k')
    const freed = doc().shapes.k
    expect(['host' in freed, freed.through]).toEqual([false, 'ceiling'])
    expect(shapeLocalGeometry(freed).getAttribute('position').array).toEqual(before)
    const back = parseDoc(docText(doc()))
    expect(back instanceof Error ? back : back.shapes.k).toEqual(freed)
    // Pushed again it is a cut like any in the air.
    expect(pushShape('k', -0.4)).toBe(true)
    expect('through' in doc().shapes.k).toBe(false)
  })

  it('snaps to the roof first, then to the ceiling, and says so', () => {
    const stops = into(house())
    const { slab, ceiling } = stops as { slab: number; ceiling: number }
    expect(pushed(-(slab + 0.05), stops)).toEqual({ mode: 'cut', depth: slab + 0.02, through: 'slab' })
    expect(pushed(-(slab + 0.3), stops)).toEqual({ mode: 'cut', depth: ceiling, through: 'ceiling' })
    expect(pushLabel(pushed(-(slab + 0.3), stops))).toBe('Through the ceiling')
  })

  it.each(['square', 'upright'] as const)('ends level just under the ceiling, gone in %s', (lean) => {
    const made = house()
    made.shapes.k = { ...cutAt(made, p(0, -1.4), box), ...(lean === 'upright' ? { lean } : {}) }
    useHouse.getState().load(made)
    expect(pushShape('k', -9)).toBe(true)
    const shape = doc().shapes.k
    expect(shape.through).toBe('ceiling')
    const geometry = shapeLocalGeometry(shape).applyMatrix4(shapePose(doc(), shape))
    const { min } = new Box3().setFromBufferAttribute(geometry.getAttribute('position') as never)
    const ys = Array.from(geometry.getAttribute('position').array as Float32Array).filter((_, i) => i % 3 === 1)
    const end = levelTop(doc(), 'ground') - ROOF_CEILING_DROP - 0.02
    expect(min.y).toBeCloseTo(end, 5)
    // Half of its corners, one for each of its outline's, are at the level end.
    expect(ys.filter((y) => Math.abs(y - end) < 1e-4).length).toBeGreaterThanOrEqual(4)
    // The ceiling taken away, it goes through the roof alone; the depth follows the pitch while it is there.
    commit((draft) => void (draft.roofs.r.pitchDeg = 30))
    expect(doc().shapes.k.through).toBe('ceiling')
    commit((draft) => void delete draft.roofs.r.ceiling)
    expect(doc().shapes.k.through).toBe('slab')
  })
})

describe('kept as the roof changes (rule 14)', () => {
  const house = (style: RoofStyle = 'gable', turn = TURN) => {
    const made = roofed(style, turn)
    made.shapes.k = cutAt(made, at(p(-1, -1.5), turn), SMALL)
    made.shapes.post = cutAt(made, at(p(1, -1.5), turn), SMALL, { mode: 'solid', depth: 0.9 }, 'post')
    return made
  }
  const middle = (id = 'k') => laidMiddle(doc().shapes[id])
  const gap = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z)
  const close = (a: FreeShape, b: FreeShape) => {
    const [one, two] = [laidOutline(a), laidOutline(b)]
    one.forEach((q, i) => expect(Math.hypot(q.x - two[i].x, q.y - two[i].y, q.z - two[i].z)).toBeLessThan(1e-3))
  }

  it.each(STYLES)('is loaded, saved and read back as it was on a %s', (style) => {
    useHouse.getState().load(house(style))
    const before = structuredClone(doc().shapes)
    for (const one of Object.values(before)) expect(offTop(doc(), one)).toBeLessThan(1e-6)
    const back = parseDoc(docText(doc()))
    if (back instanceof Error) throw back
    expect(back.shapes).toEqual(before)
    useHouse.getState().load(back)
    expect(doc().shapes).toEqual(before)
    // An edit elsewhere leaves them to the last digit.
    commit((draft) => void (draft.levels[1].height = 3.2))
    expect(doc().shapes).toEqual(before)
  })

  it('keeps a lean that was chosen, and reads none from an older file', () => {
    useHouse.getState().load(house())
    setShapeLean('k', 'upright')
    const text = docText(doc())
    const back = parseDoc(text)
    if (back instanceof Error) throw back
    expect(back.shapes.k.lean).toBe('upright')
    const old = JSON.parse(text)
    old.shapes.k.lean = 'sideways'
    expect(parseDoc(JSON.stringify(old))).toBeInstanceOf(Error)
    old.version = 31
    const read = parseDoc(JSON.stringify(old))
    if (read instanceof Error) throw read
    expect(['lean' in read.shapes.k, 'host' in read.shapes.k]).toEqual([false, false])
  })

  it('tilts with its slope, its middle where it was on the plan; a cut still goes right through', () => {
    useHouse.getState().load(house())
    const [k, post] = [middle(), middle('post')]
    const before = structuredClone(doc().shapes)
    commit((draft) => void Object.assign(draft.roofs.r, { pitchDeg: 50, pitchDegB: 50 }))
    for (const [id, was] of [['k', k], ['post', post]] as const) {
      expect(gap(middle(id), was)).toBeLessThan(1e-6)
      expect(offTop(doc(), doc().shapes[id])).toBeLessThan(1e-6)
    }
    const { slope, into } = hostSurface(doc(), R, middle())!
    expect([slope!.drop > 0, doc().shapes.k.size.z]).toEqual([true, (into as number) + 0.02])
    commit((draft) => void Object.assign(draft.roofs.r, { pitchDeg: 35, pitchDegB: 35 }))
    close(doc().shapes.k, before.k)
    useHouse.getState().undo()
    useHouse.getState().undo()
    expect(doc().shapes).toEqual(before)
  })

  it('is laid down by a roof made flat and tilted by one made pitched, and comes back as it was', () => {
    useHouse.getState().load(house())
    const before = structuredClone(doc().shapes)
    commit((draft) => void (draft.roofs.r.style = 'flat'))
    expect(doc().shapes.k).toMatchObject({ host: R, through: 'slab', size: { z: 0.22 }, rotation: { pitch: -Math.PI / 2, roll: 0 } })
    expect(offTop(doc(), doc().shapes.k)).toBeLessThan(1e-6)
    commit((draft) => void (draft.roofs.r.style = 'gable'))
    for (const id of ['k', 'post']) close(doc().shapes[id], before[id])
    expect(toasts()).not.toContain(removedCutsMessage(1))
  })

  it('goes, a cut with a message and a solid let go of, when a new ridge or dormer lands on it', () => {
    useHouse.getState().load(house())
    const before = structuredClone(doc().shapes)
    commit((draft) => void (draft.roofs.r.nodes = turned([p(-3, -2), p(3, -2), p(3, -1.2), p(-3, -1.2)], TURN)))
    expect([Object.keys(doc().shapes), 'host' in doc().shapes.post, toasts().includes(removedCutsMessage(1))]).toEqual([['post'], false, true])
    useHouse.getState().undo()
    expect(doc().shapes).toEqual(before)
  })

  it('a cut moved or turned to where it has no room stays where it was, and says so; never into the floor under it', () => {
    const made = lot([floor('f', PLATE, { levelId: 'ground' })], [flatRoof('r', PLATE, { style: 'gable', pitchDeg: 35, pitchDegB: 35 })])
    made.shapes.k = cutAt(made, p(0, -1.2), [p(0, 0), p(1.4, 0), p(1.4, 0.3), p(0, 0.3)])
    useHouse.getState().load(made)
    const before = doc()
    const { k } = before.shapes
    // Over the ridge, half over the eave, out in the garden, and turned until it crosses the ridge.
    const tries: ((shape: FreeShape) => FreeShape)[] = [1.1, -0.95, 9].map((by) => (shape) => ({ ...shape, at: p(shape.at.x, shape.at.z + by) }))
    for (const change of [...tries, (shape: FreeShape) => turnedShape({ ...shape, at: p(shape.at.x, shape.at.z + 0.7) }, 'roll', Math.PI / 2)]) {
      useUI.setState({ toasts: [] })
      commit((draft) => void (draft.shapes.k = change(draft.shapes.k)))
      expect(doc()).toBe(before)
      expect(toasts()).toContain(NO_ROOM_ON_ROOF)
    }
    // A copy with no roof under it is not made; one on another roof goes there.
    commit((draft) => void (draft.shapes.copy = { ...structuredClone(k), id: 'copy', at: p(k.at.x, k.at.z + 9) }))
    expect(Object.keys(doc().shapes)).toEqual(['k'])
    commit((draft) => void (draft.roofs.s = flatRoof('s', PLATE.map((q) => p(q.x, q.z + 9)), { style: 'gable', pitchDeg: 35, pitchDegB: 35 })))
    commit((draft) => void (draft.shapes.k.at = p(k.at.x, k.at.z + 9)))
    expect(doc().shapes.k).toMatchObject({ host: { kind: 'roof', id: 's' }, through: 'slab' })
  })

  it('goes with its roof moved, turned, mirrored and copied', () => {
    useHouse.getState().load(house())
    const start = doc()
    const placements = [
      { centre: p(0, 0), offset: p(1.37, -0.4) },
      { centre: p(1, 2), angle: 1.1 },
      { centre: p(0.5, 0), mirror: 'x' as const },
      { centre: p(0.5, 1), mirror: 'z' as const, angle: -0.7, offset: p(2, 2) },
    ]
    for (const placement of placements) {
      useHouse.getState().load(start)
      const { clip } = extractGroup(doc(), [{ kind: 'roof', id: 'r' }], { move: true })
      const result = insertClip(doc(), clip, placement, { replace: true })
      if ('error' in result) throw new Error(result.error)
      // The same place on the roof as the roof's own corners have moved to.
      const own = (made: HouseDoc, q: Vec2) => made.roofs.r.nodes.map((n) => gap(n, q)).sort((a, b) => a - b)
      useHouse.getState().commit('Move', (draft) => void Object.assign(draft, { roofs: structuredClone(result.doc.roofs), shapes: structuredClone(result.doc.shapes) }))
      expect(Object.keys(doc().shapes).sort()).toEqual(['k', 'post'])
      for (const id of ['k', 'post']) {
        const now = doc().shapes[id]
        expect(now.host).toEqual(R)
        expect(offTop(doc(), now)).toBeLessThan(1e-3)
        const [was, is] = [start.shapes[id], now].map((shape) => own(shape === now ? doc() : start, laidMiddle(shape)))
        is.forEach((d, i) => expect(d).toBeCloseTo(was[i], 2))
        // Each corner of the outline too: it was turned and flipped with the roof.
        const corners = (made: HouseDoc, shape: FreeShape) => planOutline(shape).map((q) => own(made, q).map((d) => d.toFixed(2)).join()).sort()
        const [a, b] = [corners(start, start.shapes[id]), corners(doc(), now)].map((list) => list.map((row) => row.split(',').map(Number)))
        a.forEach((row) => expect(b.some((other) => other.every((d, i) => Math.abs(d - row[i]) < 0.03))).toBe(true))
      }
    }
  })

  it('a copy put down where there is no roof is not made, and says so; what came with it is, and is what is selected', () => {
    const made = house()
    made.columns.c = { id: 'c', levelId: 'ground', at: p(0, 0), section: 'round', width: 0.3, height: 2, finish: { kind: 'paint', color: 'chalk' } } as never
    useHouse.getState().load(made)
    const before = doc()
    const { clip } = extractGroup(before, [{ kind: 'shape', id: 'k' }])
    expect(commitClip('Paste', clip, { centre: p(0, 0), offset: p(0, 9) }, { freshIds: true })).toBe(false)
    expect(doc()).toBe(before)
    expect(toasts()).toContain(NO_ROOM_ON_ROOF)
    expect(useUI.getState().selected).toEqual([])
    const both = extractGroup(before, [{ kind: 'shape', id: 'k' }, { kind: 'column', id: 'c' }]).clip
    expect(commitClip('Paste', both, { centre: p(0, 0), offset: p(0, 9) }, { freshIds: true })).toBe(true)
    expect(useUI.getState().selected).toEqual([{ kind: 'column', id: Object.keys(doc().columns).find((id) => id !== 'c') }])
  })

  it('let go of with its end at a ceiling, made solid, it is saved as it stands', () => {
    const made = house()
    Object.assign(made.shapes.k, { through: 'ceiling' })
    useHouse.getState().load(made)
    commit((draft) => void (draft.shapes.k = letGoOfHost({ ...draft.shapes.k, through: 'ceiling' })))
    expect(doc().shapes.k.through).toBe('ceiling')
    setShapeMode('k', 'solid')
    const { k } = doc().shapes
    expect('through' in k).toBe(false)
    const back = parseDoc(docText(doc()))
    if (back instanceof Error) throw back
    expect(shapeLocalGeometry(back.shapes.k).getAttribute('position').array).toEqual(shapeLocalGeometry(k).getAttribute('position').array)
  })

  it('a solid’s cut cache tells apart whatever changes its drawn solid', () => {
    const made = house()
    const post = cutAt(made, at(p(1.4, -1.4), TURN), SMALL, { mode: 'solid', depth: 1 }, 'post')
    const keys = [post, { ...post, lean: 'square' as const }, { ...post, bend: 2 }].map(shapeCutKey)
    expect(new Set(keys).size).toBe(3)
    expect(shapeCutKey({ ...post, at: p(9, 9), finish: { kind: 'paint', color: 'sage' } as never })).toBe(keys[0])
  })

  it('a copy lands on the slope it is put down on, right through that too', () => {
    useHouse.getState().load(house())
    const { text } = copyText(doc(), [{ kind: 'shape', id: 'k' }])!
    const parsed = parseClip(text)!
    if (!('clip' in parsed)) throw new Error('no clip')
    const move = turned([p(0, 2.4)], TURN)[0]
    const result = insertClip(doc(), parsed.clip, { centre: p(0, 0), offset: move }, { freshIds: true })
    if ('error' in result) throw new Error(result.error)
    useHouse.getState().commit('Paste', (draft) => void (draft.shapes = structuredClone(result.doc.shapes)))
    const copy = Object.values(doc().shapes).find(({ id }) => id !== 'k' && id !== 'post')!
    expect(copy).toMatchObject({ host: R, through: 'slab' })
    expect(offTop(doc(), copy)).toBeLessThan(1e-6)
    expect(hostSurface(doc(), R, laidMiddle(copy))!.slope!.plane).not.toBe(hostSurface(doc(), R, middle())!.slope!.plane)
    // It lies as it did on the plan, not turned round with the slope.
    const [was, is] = [doc().shapes.k, copy].map((shape) => planOutline(shape))
    const way = (ring: Vec2[]) => Math.atan2(ring[1].z - ring[0].z, ring[1].x - ring[0].x)
    expect(Math.cos(way(was) - way(is))).toBeCloseTo(1, 6)
  })
})

describe('moved and turned by hand', () => {
  const house = () => {
    const made = roofed('gable', TURN)
    made.shapes.k = cutAt(made, at(p(-1, -1.5), TURN), SMALL)
    return made
  }

  it('slides on its slope while dragged, tilts over the ridge, and is where it was when brought back', () => {
    useHouse.getState().load(house())
    const before = structuredClone(doc().shapes.k)
    const by = (z: number) => {
      const d = turned([p(0, z)], TURN)[0]
      return p(before.at.x + d.x, before.at.z + d.z)
    }
    const element = { setPointerCapture: () => {}, releasePointerCapture: () => {} }
    vi.stubGlobal('window', new EventTarget())
    beginShapeMove(before, { target: element, pointerId: 1, clientX: 0, clientY: 0, point: { x: before.at.x, y: 0, z: before.at.z } } as unknown as ThreeEvent<PointerEvent>)
    moveShapeTo(by(0.3))
    const live = useShapeDrag.getState().drag!.shape
    expect(live.lift).toBeGreaterThan(before.lift + 0.1)
    expect(offTop(doc(), live)).toBeLessThan(1e-6)
    moveShapeTo(by(2.2))
    const over = useShapeDrag.getState().drag!.shape
    expect(offTop(doc(), over)).toBeLessThan(1e-6)
    expect(over.rotation.yaw).not.toBeCloseTo(before.rotation.yaw, 3)
    endShapeDrag(true)
    // What was let go is what is stored.
    expect(offTop(doc(), doc().shapes.k)).toBeLessThan(1e-6)
    laidOutline(doc().shapes.k).forEach((q, i) => expect(gapOf(q, laidOutline(over)[i])).toBeLessThan(2e-3))
    vi.unstubAllGlobals()
    useHouse.getState().undo()
    expect(doc().shapes.k).toEqual(before)
  })
  const gapOf = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

  it('turns about what stands out of the slope, its middle and its slope kept', () => {
    useHouse.getState().load(house())
    const before = structuredClone(doc().shapes.k)
    expect(ringAxes(before)).toEqual(['roll'])
    commit((draft) => void (draft.shapes.k = turnedShape(before, 'roll', 0.6)))
    const next = doc().shapes.k
    expect(next.rotation).toMatchObject({ yaw: before.rotation.yaw, pitch: before.rotation.pitch, roll: 0.6 })
    const [a, b] = [laidMiddle(before), laidMiddle(next)]
    expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(1e-6)
    expect(offTop(doc(), next)).toBeLessThan(1e-6)
    // A pitch changed under it afterwards keeps that turn.
    commit((draft) => void Object.assign(draft.roofs.r, { pitchDeg: 25, pitchDegB: 25 }))
    expect(doc().shapes.k.rotation.roll).toBeCloseTo(0.6, 6)
  })

  it('may be lifted as high as a pitched roof reaches', () => {
    const made = house()
    const { max } = liftRange(made, { levelId: 'ground' })
    expect(max).toBeGreaterThanOrEqual(Math.max(...laidOutline(made.shapes.k).map(({ y }) => y)))
  })
})

describe('the drawn outline', () => {
  it('lies where it was clicked on a slope (HOOK, turned)', () => {
    const made = roofed('shed', TURN, { nodes: turned([p(-5, -4), p(5, -4), p(5, 4), p(-5, 4)], TURN) })
    const { ref } = faceAt(made, at(p(0, 0), TURN))
    const shape = knifed(made, ref, HOOK, { mode: 'cut', depth: 0.05 })
    const face = faceOf(made, ref)!
    const want = HOOK.map(({ x, z }) => ({ x: face.origin.x + face.along.x * x + face.up.x * z, z: face.origin.z + face.along.z * x + face.up.z * z }))
    planOutline(shape).forEach((q, i) => expect(Math.hypot(q.x - want[i].x, q.z - want[i].z)).toBeLessThan(1e-3))
    expect(on(R)).toMatchObject({ on: 'roof' })
  })
})
