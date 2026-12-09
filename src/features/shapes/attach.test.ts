// Shapes attached to a wall follow every wall edit as its openings do (SPEC v10 Q14, Q21), and Detach frees one
// where it stands.
import { BufferGeometry, Matrix4, Vector3 } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { extractGroup, insertClip, type Placement } from '../../core/group'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc, Id, Selection, Side } from '../../core/types'
import { useUI } from '../../core/ui'
import { addWallPoint } from '../../scene/placing/addPoint'
import { arcLength, pointAt } from '../walls/arc'
import { bendWall, insertWalls } from '../walls/graph'
import { moveJunction } from '../walls/junction'
import { docWith, type Ends } from '../walls/testDocs'
import { setWallHeight } from '../walls/wallHeight'
import { detachShape, followWall, mirroredOnWall, reversedOnWall, type Attached } from './attach'
import { shapePose, shapeWorldGeometry } from './geometry'
import { newShape } from './shapeRules'

/** A cut box in wall `wallId`, `offset` along it, standing where the wall holds it. */
function box(doc: HouseDoc, id: Id, wallId: Id, offset: number, side: Side = 'left'): Attached {
  const shape = followWall(doc, {
    ...newShape(id, 'ground', 'box', 'cut', { x: 0, z: 0 }),
    lift: 1,
    size: { x: 1, y: 1, z: 0.17 },
    attach: { wallId, offset, side },
  }) as Attached
  doc.shapes[id] = shape
  return shape
}

/** A knife's prism on one face of wall `wallId`. */
function prism(doc: HouseDoc, id: Id, wallId: Id, offset: number, side: Side): Attached {
  const shape = followWall(doc, {
    ...newShape(id, 'ground', 'prism', 'solid', { x: 0, z: 0 }),
    lift: 0.5,
    size: { x: 1, y: 1, z: 0.3 },
    outline: [{ x: -0.5, z: -0.5 }, { x: 0.5, z: -0.5 }, { x: 0, z: 0.5 }],
    attach: { wallId, offset, side },
  }) as Attached
  doc.shapes[id] = shape
  return shape
}

function house(walls: Record<Id, Ends>): HouseDoc {
  return docWith(walls)
}

const ok = (result: { doc: HouseDoc } | { error: string } | { unchanged: true }): HouseDoc => {
  if ('error' in result) throw new Error(result.error)
  if ('doc' in result) return result.doc
  throw new Error('nothing changed')
}

/** The solid's corners in the house, rounded, as a sorted list: two shapes stand alike when these are equal. */
function corners(geometry: BufferGeometry): string[] {
  const position = geometry.getAttribute('position')
  const seen = new Set<string>()
  for (let i = 0; i < position.count; i++) {
    const round = (v: number) => (Math.round(v * 1e6) / 1e6 + 0).toFixed(6)
    seen.add([position.getX(i), position.getY(i), position.getZ(i)].map(round).join(','))
  }
  return [...seen].sort()
}

const walls = (ids: Id[]): Selection[] => ids.map((id) => ({ kind: 'wall', id }))
const move = (dx: number, dz: number): Placement => ({ centre: { x: 0, z: 0 }, offset: { x: dx, z: dz } })

describe('a wall split keeps each attached shape on the piece holding its offset', () => {
  it('when a wall is drawn across it', () => {
    const doc = house({ n: [0, 0, 4, 0] })
    box(doc, 'near', 'n', 1)
    box(doc, 'far', 'n', 3)
    const after = ok(insertWalls(doc, [[{ x: 2, z: -1 }, { x: 2, z: 1 }]]))
    const piece = Object.values(after.walls).find((w) => w.a.x === 2 && w.a.z === 0)!
    expect(after.shapes.near.attach).toEqual({ wallId: 'n', offset: 1, side: 'left' })
    expect(after.shapes.far.attach).toEqual({ wallId: piece.id, offset: 1, side: 'left' })
    // It stands where it stood, and the given doc is untouched.
    expect(after.shapes.far.at).toEqual({ x: 3, z: 0 })
    expect(doc.shapes.far.attach?.wallId).toBe('n')
  })

  it('when a double-click splits the wall, in the same commit', () => {
    useUI.setState({ toasts: [] })
    const doc = house({ n: [0, 0, 4, 0] })
    box(doc, 'b', 'n', 3)
    useHouse.getState().load(doc)
    addWallPoint('n', { x: 2, z: 0 })
    const after = useHouse.getState().doc
    const piece = Object.values(after.walls).find((w) => w.id !== 'n')!
    expect(after.shapes.b.attach).toEqual({ wallId: piece.id, offset: 1, side: 'left' })
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Add point'])
  })

  it('when a wall rises into the level above and splits a wall there', () => {
    const doc = house({ low: [0, 0, 4, 0], up: [2, -2, 2, 2] })
    doc.levels.push({ id: 'l1', height: 3 })
    doc.walls.up.levelId = 'l1'
    const upper = box(doc, 'u', 'up', 3)
    upper.levelId = 'l1'
    useHouse.getState().load(doc)
    setWallHeight('low', 6.2)
    const after = useHouse.getState().doc
    // The tall wall crosses `up` at z = 0, 2 m along it: the box 3 m along is on the far piece, 1 m along that.
    const piece = Object.values(after.walls).find((w) => w.levelId === 'l1' && w.id !== 'up')!
    expect(after.shapes.u.attach).toEqual({ wallId: piece.id, offset: 1, side: 'left' })
  })
})

describe('healing joins the shapes onto the joined wall', () => {
  it('measures the second wall’s shapes on from the first', () => {
    // left and right meet where the stub stood; the stub moves away and they heal into one wall.
    const doc = house({ left: [0, 0, 2, 0], right: [2, 0, 8, 0], stub: [2, 0, 2, 2] })
    box(doc, 'b', 'right', 4)
    const after = ok(insertClip(doc, extractGroup(doc, walls(['stub'])).clip, move(-1, 0), { replace: true }))
    // Joined into left (0..8), then split again where the stub lands at x = 1: the box at x = 6 is 5 m along that piece.
    const piece = Object.values(after.walls).find((w) => w.a.x === 1 && w.a.z === 0)!
    expect(after.shapes.b.attach).toEqual({ wallId: piece.id, offset: 5, side: 'left' })
    expect(after.shapes.b.at).toEqual({ x: 6, z: 0 })
  })

  it('turns round a shape whose wall is turned round to join, so it stands as before', () => {
    const doc = house({ first: [2, 0, 0, 0], second: [2, 0, 8, 0], stub: [2, 0, 2, 2] })
    const tilted = box(doc, 't', 'first', 0.5)
    tilted.rotation = { ...tilted.rotation, pitch: 0.3, roll: -0.2 }
    const knifed = prism(doc, 'p', 'first', 1, 'right')
    const before = [shapeWorldGeometry(doc, tilted), shapeWorldGeometry(doc, knifed)].map(corners)
    const after = ok(insertClip(doc, extractGroup(doc, walls(['stub'])).clip, move(4, 0), { replace: true }))
    // first ran 2 → 0; joined, it runs 0 → 8, so offsets count from x = 0 and the sides swap.
    expect(after.shapes.t.attach).toMatchObject({ offset: 1.5, side: 'right' })
    expect(after.shapes.p.attach).toMatchObject({ offset: 1, side: 'left' })
    expect([shapeWorldGeometry(after, after.shapes.t), shapeWorldGeometry(after, after.shapes.p)].map(corners)).toEqual(before)
  })
})

describe('a junction drag carries the shapes of the walls it moves', () => {
  const corner = () => house({ n: [0, 0, 4, 0], w: [0, 3, 0, 0] })

  it('keeps a shape the same distance from the end that stays', () => {
    const doc = corner()
    box(doc, 'b', 'n', 1)
    const after = ok(moveJunction(doc, 'ground', { x: 0, z: 0 }, { x: -1, z: 0 }))
    // n's a end moved 1 m out: the box is 3 m from b as before, so 2 m from the new a.
    expect(after.shapes.b.attach?.offset).toBeCloseTo(2)
    expect(after.shapes.b.at.x).toBeCloseTo(1)
  })

  it('keeps the offset when the far end moves, and holds it within a shortened wall', () => {
    const doc = corner()
    box(doc, 'b', 'n', 3.5)
    const after = ok(moveJunction(doc, 'ground', { x: 4, z: 0 }, { x: 3, z: 0 }))
    expect(after.shapes.b.attach?.offset).toBe(3)
    expect(after.shapes.b.at).toEqual({ x: 3, z: 0 })
  })

  it('turns a shape with its wall when the wall swings', () => {
    const doc = corner()
    box(doc, 'b', 'n', 2)
    const after = ok(moveJunction(doc, 'ground', { x: 4, z: 0 }, { x: 0, z: -4 }))
    // n now runs from (0, 0) straight to (0, -4): the box stands 2 m up it, facing along it.
    expect(after.shapes.b.at.x).toBeCloseTo(0)
    expect(after.shapes.b.at.z).toBeCloseTo(-2)
    expect(after.shapes.b.rotation.yaw).toBeCloseTo(Math.PI / 2)
  })
})

describe('a bend keeps each shape at its offset along the new curve', () => {
  it('moves it out with the arc and turns it to the arc’s tangent', () => {
    const doc = house({ n: [0, 0, 4, 0] })
    box(doc, 'b', 'n', 1)
    const after = ok(bendWall(doc, 'n', 1))
    const bent = after.walls.n
    expect(after.shapes.b.attach?.offset).toBe(1)
    const on = pointAt(bent, 1)
    expect(after.shapes.b.at.x).toBeCloseTo(on.x)
    expect(after.shapes.b.at.z).toBeCloseTo(on.z)
    expect(after.shapes.b.rotation.yaw).not.toBeCloseTo(0)
  })
})

describe('a group carries the shapes of its walls', () => {
  const room = () => {
    const doc = house({ n: [0, 0, 4, 0], e: [4, 0, 4, 3], s: [4, 3, 0, 3], w: [0, 3, 0, 0] })
    box(doc, 'b', 'n', 1)
    return doc
  }
  const all = walls(['n', 'e', 's', 'w'])

  it('moves them with their wall, selected or not', () => {
    const doc = room()
    const after = ok(insertClip(doc, extractGroup(doc, all).clip, move(2, 1), { replace: true }))
    expect(after.shapes.b.attach).toEqual({ wallId: 'n', offset: 1, side: 'left' })
    expect(after.shapes.b.at).toEqual({ x: 3, z: 1 })
  })

  it('turns them with their wall', () => {
    const doc = room()
    const after = ok(insertClip(doc, extractGroup(doc, all).clip, { centre: { x: 2, z: 1.5 }, angle: Math.PI / 2 }, { replace: true }))
    expect(after.shapes.b.at.x).toBeCloseTo(3.5)
    expect(after.shapes.b.at.z).toBeCloseTo(0.5)
    // The wall turned from +x to +z, and the box with it.
    expect(after.shapes.b.rotation.yaw).toBeCloseTo(-Math.PI / 2)
  })

  it('mirrors them, the offset measured from the other end, so they stand as the mirror image', () => {
    const doc = room()
    const tilted = doc.shapes.b as Attached
    tilted.rotation = { ...tilted.rotation, pitch: 0.25, roll: 0.4 }
    const knifed = prism(doc, 'p', 'e', 1, 'right')
    const mirror = (p: Vector3) => p.set(4 - p.x, p.y, p.z)
    const image = (shape: FreeShape) => {
      const solid = shapeWorldGeometry(doc, shape)
      const position = solid.getAttribute('position')
      for (let i = 0; i < position.count; i++) {
        const p = mirror(new Vector3(position.getX(i), position.getY(i), position.getZ(i)))
        position.setXYZ(i, p.x, p.y, p.z)
      }
      return corners(solid)
    }
    const expected = [image(tilted), image(knifed)]
    const after = ok(insertClip(doc, extractGroup(doc, all).clip, { centre: { x: 2, z: 1.5 }, mirror: 'x' }, { replace: true }))
    expect(after.shapes.b.attach).toMatchObject({ wallId: 'n', offset: 3, side: 'left' })
    expect([shapeWorldGeometry(after, after.shapes.b), shapeWorldGeometry(after, after.shapes.p)].map(corners)).toEqual(expected)
  })

  it('mirrors twice back to the same shapes', () => {
    const doc = room()
    prism(doc, 'p', 'e', 1, 'right')
    const centre = { x: 2, z: 1.5 }
    const once = ok(insertClip(doc, extractGroup(doc, all).clip, { centre, mirror: 'z' }, { replace: true }))
    const twice = ok(insertClip(once, extractGroup(once, all).clip, { centre, mirror: 'z' }, { replace: true }))
    for (const id of ['b', 'p']) {
      expect(twice.shapes[id].attach).toEqual(doc.shapes[id].attach)
      expect(twice.shapes[id].outline).toEqual(doc.shapes[id].outline)
      expect(corners(shapeWorldGeometry(twice, twice.shapes[id]))).toEqual(corners(shapeWorldGeometry(doc, doc.shapes[id])))
    }
  })

  it('pastes a copy onto the copied walls, with ids of its own', () => {
    const doc = room()
    const placed = insertClip(doc, extractGroup(doc, all).clip, move(6, 0), { freshIds: true })
    const after = ok(placed)
    const copies = Object.values(after.shapes).filter((s) => s.id !== 'b')
    expect(copies).toHaveLength(1)
    const [copy] = copies
    expect(copy.attach?.wallId).not.toBe('n')
    expect(after.walls[copy.attach!.wallId].a).toEqual({ x: 6, z: 0 })
    expect(copy.at).toEqual({ x: 7, z: 0 })
  })

  it('leaves a shape selected without its wall where it is', () => {
    const doc = room()
    doc.walls.x = { ...structuredClone(doc.walls.n), id: 'x', a: { x: 0, z: -5 }, b: { x: 4, z: -5 } }
    const selected: Selection[] = [{ kind: 'shape', id: 'b' }, { kind: 'wall', id: 'x' }]
    const after = ok(insertClip(doc, extractGroup(doc, selected).clip, move(0, -1), { replace: true }))
    expect(after.shapes.b).toEqual(doc.shapes.b)
  })
})

describe('turning a shape round with its wall', () => {
  it('keeps a tilted box and a prism exactly where they stand', () => {
    const doc = house({ n: [0, 0, 4, 0] })
    const tilted = box(doc, 't', 'n', 1.2)
    tilted.rotation = { ...tilted.rotation, pitch: 0.4, roll: 0.1 }
    const knifed = prism(doc, 'p', 'n', 2.5, 'left')
    const reversed = structuredClone(doc)
    reversed.walls.n = { ...doc.walls.n, a: doc.walls.n.b, b: doc.walls.n.a }
    const length = arcLength(doc.walls.n)
    for (const shape of [tilted, knifed]) {
      const turned = followWall(reversed, reversedOnWall(shape, length))
      expect(corners(shapeWorldGeometry(reversed, turned))).toEqual(corners(shapeWorldGeometry(doc, shape)))
    }
  })

  it('mirrors twice to itself', () => {
    const doc = house({ n: [0, 0, 4, 0] })
    const knifed = prism(doc, 'p', 'n', 2.5, 'left')
    expect(mirroredOnWall(mirroredOnWall(knifed, 4), 4)).toEqual(knifed)
  })
})

describe('Detach', () => {
  beforeEach(() => useUI.setState({ selection: null, selected: [], toasts: [], viewing: null }))

  it('keeps the world pose and drops the wall, in one commit', () => {
    const doc = house({ n: [1, 1, 4, 5] })
    const tilted = box(doc, 't', 'n', 2)
    tilted.rotation = { ...tilted.rotation, pitch: 0.2, roll: 0.3 }
    const knifed = prism(doc, 'p', 'n', 1, 'left')
    useHouse.getState().load(doc)
    const poses = ['t', 'p'].map((id) => shapePose(doc, doc.shapes[id]))
    detachShape('t')
    detachShape('p')
    const after = useHouse.getState().doc
    expect(after.shapes.t.attach).toBeUndefined()
    expect(after.shapes.p.attach).toBeUndefined()
    const close = (m: Matrix4, n: Matrix4) => m.elements.forEach((v, i) => expect(v).toBeCloseTo(n.elements[i]))
    close(shapePose(after, after.shapes.t), poses[0])
    close(shapePose(after, after.shapes.p), poses[1])
    expect(after.shapes.p.outline).toEqual(knifed.outline)
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Detach shape', 'Detach shape'])
  })

  it('does nothing to a free shape', () => {
    const doc = house({})
    doc.shapes.f = newShape('f', 'ground', 'box', 'solid', { x: 1, z: 1 })
    useHouse.getState().load(doc)
    detachShape('f')
    detachShape('missing')
    expect(useHouse.getState().past).toEqual([])
  })
})
