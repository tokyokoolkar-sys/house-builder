// The pure rules of the wall box, the knife's outline, push and the slide (SPEC v10 Q13–Q16).
import { Ray, Vector3 } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import type { HouseDoc, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import type { WallHit } from '../walls/wallMath'
import { docWith } from '../walls/testDocs'
import { followWall, type Attached } from './attach'
import { faceOf, onFace } from './knife/face'
import { canAdd, canClose, knifePrism } from './knife/outline'
import { pushed, pushRule, pushShape } from './push'
import { newShape } from './shapeRules'
import { slid, slideGrip } from './slide'
import { THROUGH_DEPTH, wallSnapBox } from './wallSnap'

/** One 6 m wall along x through the origin: a at x = -3. Its right face looks +z. */
const house = (): HouseDoc => docWith({ w: [-3, 0, 3, 0] })

const hitAt = (along: number, y: number): WallHit => ({ wallId: 'w', along, y, side: 'right', point: { x: along - 3, z: 0.075 } })

describe('the wall box (Q13)', () => {
  const box = (along: number, y: number) => wallSnapBox(house(), hitAt(along, y), 'b', 0.5)!

  it('is a 1 × 1 cut a little deeper than the wall, attached under the pointer, on the point grid', () => {
    expect(box(2.1, 1.6)).toMatchObject({ kind: 'box', mode: 'cut', size: { x: 1, y: 1, z: 0.17 }, lift: 1, attach: { wallId: 'w', offset: 2, side: 'right' }, at: { x: -1, z: 0 } })
  })

  it('stays within the wall’s length and between its floor and top', () => {
    expect(box(0, 0)).toMatchObject({ lift: 0, attach: { offset: 0.5 } })
    expect(box(6, 3)).toMatchObject({ lift: 2, attach: { offset: 5.5 } })
  })
})

describe('the knife’s outline (Q15)', () => {
  const face = faceOf(house(), { wallId: 'w', side: 'right' })!
  const p = (x: number, z: number): Vec2 => ({ x, z })

  it('takes points on the face, edges included, and none off it', () => {
    expect([p(0, 0), p(6, 3)].every((at) => onFace(face, at))).toBe(true)
    for (const at of [p(-0.5, 1), p(6.5, 1), p(1, -0.5), p(1, 3.5)]) expect(canAdd(face, [], at)).toBe(false)
  })

  it('refuses an edge crossing another, a repeated point and a straight turn back', () => {
    const open = [p(1, 0), p(3, 2), p(3, 0)]
    expect(canAdd(face, open, p(1, 2))).toBe(false)
    expect(canAdd(face, open, p(1, 0))).toBe(false)
    expect(canAdd(face, [p(1, 1), p(3, 1)], p(2, 1))).toBe(false)
    expect(canAdd(face, open, p(4, 1))).toBe(true)
  })

  it('closes only with three points, some area and no crossing', () => {
    expect(canClose([p(1, 0), p(2, 0)])).toBe(false)
    expect(canClose([p(1, 0), p(2, 0), p(3, 0)])).toBe(false)
    expect(canClose([p(1, 0), p(3, 2), p(3, 0), p(1, 1)])).toBe(false)
    expect(canClose([p(1, 0), p(2, 0), p(2, 1)])).toBe(true)
  })

  it('has no face on a curved or missing wall', () => {
    const doc = house()
    doc.walls.w.bulge = 1
    expect(faceOf(doc, { wallId: 'w', side: 'right' })).toBeNull()
    expect(faceOf(doc, { wallId: 'gone', side: 'right' })).toBeNull()
  })

  it('makes a prism centred on its outline, on the face drawn, wearing that side’s finish', () => {
    const doc = house()
    doc.walls.w.finish.left = { kind: 'plaster', color: 'sage' }
    const left = faceOf(doc, { wallId: 'w', side: 'left' })!
    const prism = knifePrism(doc, left, [p(1, 0.5), p(3, 0.5), p(1, 1.5)], { mode: 'solid', depth: 0.4 }, 'k')
    expect(prism).toMatchObject({ kind: 'prism', lift: 0.5, size: { x: 2, y: 1, z: 0.4 }, finish: { kind: 'plaster', color: 'sage' }, attach: { wallId: 'w', offset: 2, side: 'left' } })
    expect(prism.at.z).toBeCloseTo(-0.075)
    // The left face looks the other way, so along the wall is the prism's own -x.
    expect(prism.outline).toEqual([{ x: 1, z: -0.5 }, { x: -1, z: -0.5 }, { x: 1, z: 0.5 }])
  })
})

describe('push (Q16)', () => {
  it('out makes a solid up to 2 m, in a cut up to the wall, and near the face nothing', () => {
    expect(pushed(0.3, 0.15)).toEqual({ mode: 'solid', depth: 0.3 })
    expect(pushed(5, 0.15)).toEqual({ mode: 'solid', depth: 2 })
    expect(pushed(-0.1, 0.15)).toEqual({ mode: 'cut', depth: 0.1 })
    expect(pushed(0, 0.15)).toBeNull()
    expect(pushed(-0.04, 0.15)).toBeNull()
  })

  it('goes as deep as its own wall (v12)', () => {
    expect(pushed(-0.5, 0.6)).toEqual({ mode: 'cut', depth: 0.5 })
    expect(pushed(-0.6, 0.6)).toEqual({ mode: 'cut', depth: 0.62, through: 'slab' })
    expect(pushRule(0.6).min).toBe(-0.62)
  })

  it('snaps to through within 3 cm of it', () => {
    expect(pushed(-0.13, 0.15)).toEqual({ mode: 'cut', depth: 0.13 })
    for (const value of [-0.14, -0.15, -0.17, -1]) expect(pushed(value, 0.15)).toEqual({ mode: 'cut', depth: THROUGH_DEPTH, through: 'slab' })
    expect(pushed(-0.5, false)).toEqual({ mode: 'cut', depth: 0.5 })
  })

  it('steps by a centimetre, a millimetre with Shift', () => {
    expect(pushRule(0.15)).toEqual({ min: -0.17, max: 2, step: 0.01, fineStep: 0.001 })
  })

  describe('a selected prism', () => {
    beforeEach(() => {
      useUI.setState({ viewing: null, toasts: [] })
      const doc = house()
      doc.shapes.k = knifePrism(doc, faceOf(doc, { wallId: 'w', side: 'right' })!, [{ x: 1, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 1 }], { mode: 'solid', depth: 0.4 }, 'k')
      useHouse.getState().load(doc)
    })
    const labels = () => useHouse.getState().past.map((entry) => entry.label)

    it('pushed back past the face becomes a cut, in one "Push" commit', () => {
      expect(pushShape('k', -0.1)).toBe(true)
      expect(useHouse.getState().doc.shapes.k).toMatchObject({ mode: 'cut', size: { x: 1, y: 1, z: 0.1 } })
      expect(labels()).toEqual(['Push'])
    })

    it('commits nothing for the depth it has, or for nothing', () => {
      expect(pushShape('k', 0.4)).toBe(false)
      expect(pushShape('k', 0)).toBe(false)
      expect(labels()).toEqual([])
    })
  })
})

describe('sliding an attached shape (Q14)', () => {
  /** A view from in front of the wall and above it, as the camera usually is. */
  const eye = new Vector3(0, 6, 8)
  const toward = (x: number, y: number, z: number) => new Ray(eye, new Vector3(x, y, z).sub(eye).normalize())

  const setup = () => {
    const doc = house()
    const shape = followWall(doc, { ...newShape('b', 'ground', 'box', 'cut', { x: 0, z: 0 }), lift: 1, size: { x: 1, y: 1, z: 0.17 }, attach: { wallId: 'w', offset: 3, side: 'right' } }) as Attached
    doc.shapes.b = shape
    // Held 0.2 m right of its middle and 0.5 m up it, on its front.
    return { doc, shape, grip: slideGrip(doc, shape, { x: 0.2, y: 1.5, z: 0.085 }) }
  }

  it('does not move under a pointer that has not', () => {
    const { doc, shape, grip } = setup()
    expect(slid(doc, shape, grip, toward(0.2, 1.5, 0.085), 0.5)).toMatchObject({ lift: 1, attach: { offset: 3 } })
  })

  it('slides along and up the wall on the point grid, keeping the grip', () => {
    const { doc, shape, grip } = setup()
    expect(slid(doc, shape, grip, toward(1.3, 2.05, 0.085), 0.5)).toMatchObject({ lift: 1.5, at: { x: 1, z: 0 }, attach: { wallId: 'w', offset: 4 } })
  })

  it('holds the offset within the wall and the lift between floor and top', () => {
    const { doc, shape, grip } = setup()
    expect(slid(doc, shape, grip, toward(5, 3.2, 0.085), 0.5)).toMatchObject({ lift: 2, attach: { offset: 6 } })
    expect(slid(doc, shape, grip, toward(-6, 0.1, 0.085), 0.5)).toMatchObject({ lift: 0, attach: { offset: 0 } })
  })

  it('comes away when pulled more than 0.5 m off the wall’s line, turned and lifted as it was', () => {
    const { doc, shape, grip } = setup()
    const near = slid(doc, shape, grip, toward(1, 0, 0.4), 0.5)!
    expect(near.attach).toBeDefined()
    expect(near.lift).toBe(0)
    const free = slid(doc, shape, grip, toward(1, 0, 2), 0.5)!
    expect(free.attach).toBeUndefined()
    expect(free).toMatchObject({ at: { x: 1, z: 2 }, lift: 1, rotation: { yaw: shape.rotation.yaw } })
  })

  it('reads a view from straight above on the plan, leaving the lift', () => {
    const { doc, shape, grip } = setup()
    const down = (x: number, z: number) => new Ray(new Vector3(x, 20, z), new Vector3(0, -1, 0))
    expect(slid(doc, shape, grip, down(1.2, 0.085), 0.5)).toMatchObject({ lift: 1, attach: { offset: 4 } })
    expect(slid(doc, shape, grip, down(1.2, -1), 0.5)!.attach).toBeUndefined()
    // Off the lot, the pointer says nothing.
    expect(slid(doc, shape, grip, down(1, 40), 0.5)).toBeNull()
  })

  it('keeps a prism’s height', () => {
    const doc = house()
    const prism = knifePrism(doc, faceOf(doc, { wallId: 'w', side: 'right' })!, [{ x: 2, z: 1 }, { x: 3, z: 1 }, { x: 3, z: 2 }], { mode: 'solid', depth: 0.2 }, 'k') as Attached
    doc.shapes.k = prism
    const grip = slideGrip(doc, prism, { x: -0.5, y: 1.5, z: 0.275 })
    expect(slid(doc, prism, grip, toward(0.5, 2.5, 0.275), 0.5)).toMatchObject({ lift: 1, attach: { offset: 3.5 } })
  })
})

describe('deleting a wall takes its attached shapes (Q14)', () => {
  const load = () => {
    const doc = docWith({ w: [-3, 0, 3, 0], other: [-3, 4, 3, 4] })
    doc.shapes.b = wallSnapBox(doc, hitAt(3, 1.5), 'b', 0.5)!
    useUI.setState({ viewing: null, selection: null, selected: [], hoveredNode: null })
    useHouse.getState().load(doc)
  }

  it.each([
    ['deleteWall', () => useHouse.getState().deleteWall('w')],
    ['a group delete', () => {
      useUI.getState().setSelected([{ kind: 'wall', id: 'w' }, { kind: 'wall', id: 'other' }])
      useHouse.getState().deleteSelection()
    }],
  ])('by %s, and undo brings them back', (_, remove) => {
    load()
    const before = useHouse.getState().doc.shapes.b
    remove()
    expect(useHouse.getState().doc.shapes).toEqual({})
    useHouse.getState().undo()
    expect(useHouse.getState().doc.shapes.b).toEqual(before)
  })
})
