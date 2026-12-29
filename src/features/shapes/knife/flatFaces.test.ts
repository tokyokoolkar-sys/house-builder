// The knife on floors, platforms, rooms' floors and flat roofs (SPEC v50 rules 6, 8, 9): which top the pointer meets, how a
// face lies on it, what may be drawn there and how deep it goes.
import { Ray, Vector3 } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { AUTO_FLOOR_Y, FLOOR_Y, WALL_HEIGHT } from '../../../core/constants'
import { levelBase } from '../../../core/levels'
import { useHouse } from '../../../core/store'
import type { HouseDoc, Vec2 } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { planOutline } from '../flat'
import { docWith } from '../../walls/testDocs'
import { cutIntoOf, NOTHING_UNDER, pushed, pushRule, pushShape } from '../push'
import { resizeShapes } from '../resize'
import { setShapeDepth, setShapeMode } from '../shapeRules'
import { useShapeTool } from '../shapeToolStore'
import { faceHit, faceOf, faceWorld, flatHit, type FlatFaceRef } from './face'
import { outlineWithin, segmentWithin } from './inside'
import { knifeBackspace, knifeClick, knifePush, resetKnife, useKnife } from './knifeStore'
import { canAdd, canClose, circleOutline, drawnFrom, outlineForm } from './outline'
import { NO_ROOM } from './sizes'
import { ELL, flatRoof, floor, HOOK, knifed, lot, on, p, PLATE, rooms, round4, turned } from './testFloors'

const down = (x: number, z: number, y = 20) => new Ray(new Vector3(x, y, z), new Vector3(0, -1, 0))
const TURN = 0.41

describe('the top under the pointer (rule 6)', () => {
  const seen = (doc: HouseDoc, x: number, z: number, levelId = 'ground', roofs = true) => {
    const hit = flatHit(doc, levelId, down(x, z), roofs)
    return hit && `${hit.ref.on}:${hit.ref.on === 'room' ? '' : hit.ref.id}`
  }

  it('is the highest one there: a roof over a platform over a floor, and nothing beside them', () => {
    const small = [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)]
    const doc = lot([floor('f', PLATE), floor('g', small, { height: 0.5 })])
    expect([seen(doc, 2, 0), seen(doc, 0, 0), seen(doc, 5, 0)]).toEqual(['floor:f', 'floor:g', null])
    doc.roofs.r = flatRoof('r', small)
    const roofed = structuredClone(doc)
    expect([seen(roofed, 0, 0), seen(roofed, 0, 0, 'ground', false)]).toEqual(['roof:r', 'floor:g'])
  })

  it('is a room’s floor, or the drawn floor over it, up to the walls’ faces', () => {
    const doc = rooms()
    expect(seen(doc, 0, 0)).toBe('room:')
    expect(seen(doc, 2.95, 0)).toBeNull()
    doc.floors.f = floor('f', [p(0, -1), p(2, -1), p(2, 1), p(0, 1)])
    const laid = structuredClone(doc)
    expect([seen(laid, 1, 0), seen(laid, -1, 0)]).toEqual(['floor:f', 'room:'])
  })

  it('is not a hidden one, not one of another level, and not one seen from below', () => {
    const doc = lot([floor('f', PLATE), floor('g', PLATE, { levelId: 'up' })])
    expect([seen(doc, 0, 0), seen(doc, 0, 0, 'up')]).toEqual(['floor:f', 'floor:g'])
    expect(flatHit(doc, 'ground', new Ray(new Vector3(0, -5, 0), new Vector3(0, 1, 0)))).toBeNull()
    const hidden = structuredClone(doc)
    hidden.floors.f.hidden = true
    expect(seen(hidden, 0, 0)).toBeNull()
  })

  it('is a cone roof too (rule 17)', () => {
    expect(seen(lot([], [flatRoof('r', [p(-2, 0), p(2, 0)], { style: 'cone', bulges: [2, 2] })]), 0.5, 0)).toBe('roof:r')
  })
})

describe('a flat face', () => {
  it.each([0, TURN, -2.2])('lies along the edge nearest the pointer, its inside up (turned %s)', (turn) => {
    const nodes = turned(PLATE, turn)
    const doc = lot([floor('f', nodes)])
    const [near] = turned([p(1, 1.7)], turn)
    const { ref } = flatHit(doc, 'ground', down(near.x, near.z))!
    const face = faceOf(doc, ref)!
    const at = faceHit(face, down(near.x, near.z))!
    // 0.3 m in from the long edge at z = 2, which is 6 m long.
    expect(at.z).toBeCloseTo(0.3, 3)
    expect([at.x, 6 - at.x].some((x) => Math.abs(x - 4) < 1e-3)).toBe(true)
    expect(face.along.x ** 2 + face.along.z ** 2).toBeCloseTo(1, 9)
    const back = faceWorld(face, at)
    expect(back[0]).toBeCloseTo(near.x, 6)
    expect(back[1]).toBeCloseTo(AUTO_FLOOR_Y, 6)
    expect(back[2]).toBeCloseTo(near.z, 6)
  })

  it('stands at its top as drawn: a floor over a room, a platform, a room’s floor, a flat roof', () => {
    const doc = rooms()
    doc.floors.f = floor('f', [p(0, -1), p(2, -1), p(2, 1), p(0, 1)])
    doc.floors.g = floor('g', [p(-2, -1), p(-1, -1), p(-1, 1), p(-2, 1)], { height: 0.4 })
    doc.roofs.r = flatRoof('r', PLATE, { slabThickness: 0.3, baseOffset: 0.1 })
    const y = (ref: FlatFaceRef) => faceOf(doc, ref)!.origin.y
    const { ref: room } = flatHit(doc, 'ground', down(-0.5, 0), false)!
    expect(y(on({ kind: 'floor', id: 'f' }) as FlatFaceRef)).toBeCloseTo(FLOOR_Y, 9)
    expect(y(on({ kind: 'floor', id: 'g' }) as FlatFaceRef)).toBeCloseTo(0.4, 9)
    expect([room.on, y(room)]).toEqual(['room', AUTO_FLOOR_Y])
    expect(y(on({ kind: 'roof', id: 'r' }) as FlatFaceRef)).toBeCloseTo(WALL_HEIGHT + 0.4, 9)
  })
})

describe('what may be drawn on it', () => {
  const face = faceOf(lot([floor('f', ELL)]), on({ kind: 'floor', id: 'f' }))!

  it('takes no edge across the corner an L leaves out', () => {
    // From the end of one arm to the end of the other, straight over the missing corner; and round it.
    const [one, corner, other] = [p(2.5, -0.5), p(-0.5, -0.5), p(-0.5, 1.5)].map(({ x, z }) => faceHit(face, down(x, z))!)
    expect(canAdd(face, [], one) && canAdd(face, [], other)).toBe(true)
    expect(canAdd(face, [one], other)).toBe(false)
    expect(canAdd(face, [one], corner) && canAdd(face, [one, corner], other)).toBe(true)
  })

  it('closes no outline round that corner', () => {
    expect(outlineWithin({ rings: [ELL] }, [p(-2, -1), p(2, -1), p(2, 1), p(-2, 1)])).toBe(false)
    expect(outlineWithin({ rings: [ELL] }, [p(-2, -1), p(2, -1), p(2, -0.5), p(-2, -0.5)])).toBe(true)
    // Along the edge itself is within; out of it by a hair is not.
    expect(segmentWithin({ rings: [ELL] }, p(0, 0), p(3, 0))).toBe(true)
    expect(segmentWithin({ rings: [ELL] }, p(0, 0.01), p(3, 0.01))).toBe(false)
    expect(canClose([p(-2, -1), p(2, -1), p(2, 1)], { ...face, rim: { rings: [ELL] } })).toBe(false)
  })
})

describe('a rectangle and a circle (rules 6, 9)', () => {
  it('are made by two clicks, and told from their outline alone', () => {
    const rectangle = drawnFrom('rectangle', p(1, 1), p(2.5, 3), 0.5)!
    expect([rectangle.length, outlineForm(rectangle)]).toEqual([4, 'rectangle'])
    const circle = drawnFrom('circle', p(2, 2), p(2.7, 2), 0.5)!
    expect(Math.max(...circle.map((q) => q.x))).toBeCloseTo(2.5, 9)
    expect(outlineForm(circle)).toBe('circle')
    expect([drawnFrom('rectangle', p(1, 1), p(1, 3), 0.5), drawnFrom('circle', p(1, 1), p(1.1, 1), 0.5)]).toEqual([null, null])
    expect([outlineForm(HOOK), outlineForm([p(0, 0), p(2, 0), p(3, 1), p(1, 1)]), outlineForm([p(0, 0), p(1, 1), p(0, 2), p(-1, 1)])]).toEqual([null, null, null])
    expect(outlineForm(circleOutline(p(3, 1), 0.4).map((q) => p(q.x * 2, q.z)))).toBeNull()
  })
})

describe('how deep a cut goes (rule 8)', () => {
  const doc = (() => {
    const small = [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)]
    const made = lot(
      [floor('ground', PLATE), floor('stage', small, { height: 0.5 }), floor('pit', small, { height: -0.6 }), floor('upper', PLATE, { levelId: 'up' }), floor('dais', small, { levelId: 'up', height: 0.3 })],
      [flatRoof('r', PLATE, { slabThickness: 0.25 })],
    )
    return made
  })()
  const into = (id: string) => faceOf(doc, on({ kind: id === 'r' ? 'roof' : 'floor', id }, 0, id === 'upper' || id === 'dais' ? 'up' : 'ground'))!.into

  it('is down to the ground, through the slab, or through the roof; none in a sunken floor', () => {
    expect(['ground', 'stage', 'upper', 'dais', 'r'].map((id) => Number(into(id)).toFixed(3))).toEqual(['0.010', '0.500', '0.210', '0.500', '0.250'])
    expect(into('pit')).toBe('none')
  })

  it('goes right through a thin floor from 2 cm in, and says so', () => {
    expect(pushed(-0.01, 0.01)).toBeNull()
    expect(pushed(-0.02, 0.01)).toEqual({ mode: 'cut', depth: 0.05, through: 'slab' })
    expect(pushRule(0.01).min).toBe(-0.05)
    expect(pushed(-0.03, 0.21)).toBeNull()
    expect(pushed(-0.21, 0.21)).toEqual({ mode: 'cut', depth: 0.23, through: 'slab' })
    expect([pushed(-0.5, 'none'), pushRule('none').min]).toEqual([null, 0])
    expect(pushed(0.5, 'none')).toEqual({ mode: 'solid', depth: 0.5 })
  })
})

describe('drawing on a floor, click by click', () => {
  const click = (x: number, z: number) => knifeClick({ hit: null, ray: down(x, z) })
  const shapes = () => Object.values(useHouse.getState().doc.shapes)
  const toasts = () => JSON.stringify(useUI.getState().toasts)

  beforeEach(() => {
    useUI.setState({ tool: 'shape', viewing: null, cameraMode: 'orbit', selection: null, selected: [], toasts: [], activeLevelId: 'ground' })
    useShapeTool.setState({ kind: 'knife', draw: 'points', preset: null })
    useHouse.getState().load(lot([floor('f', PLATE)]))
    resetKnife()
  })

  it('makes a cut that belongs to the floor, lying where it was drawn', () => {
    for (const [x, z] of [[-1, -1], [1, -1], [1, 0], [-1, -1]]) click(x, z)
    expect(useKnife.getState().outline).toMatchObject({ closed: true, face: { on: 'floor', id: 'f' } })
    knifePush(-0.5, true)
    const [cut] = shapes()
    expect(cut).toMatchObject({ kind: 'prism', mode: 'cut', host: { kind: 'floor', id: 'f' }, size: { z: 0.05 }, lift: AUTO_FLOOR_Y })
    const drawn = planOutline(cut).map((q) => `${round4(q.x)},${round4(q.z)}`)
    expect(drawn.sort()).toEqual(['-1,-1', '1,-1', '1,0'])
  })

  it('draws a rectangle along the floor’s own edge on a turned floor, in two clicks; Backspace gives back the first', () => {
    useHouse.getState().load(lot([floor('f', turned(PLATE, TURN))]))
    useShapeTool.setState({ draw: 'rectangle' })
    const [a, b] = turned([p(-1, -1.5), p(1, 0)], TURN)
    click(a.x, a.z)
    click(b.x, b.z)
    expect(useKnife.getState().outline).toMatchObject({ closed: true })
    knifeBackspace()
    expect(useKnife.getState().outline).toMatchObject({ closed: false, points: [expect.anything()] })
    click(b.x, b.z)
    knifePush(0.4, true)
    const [solid] = shapes()
    expect(solid.size.x).toBeCloseTo(2, 6)
    expect(solid.size.y).toBeCloseTo(1.5, 6)
    // Its sides run as the floor's do, whichever way round.
    const quarter = Math.PI / 2
    const off = (((solid.rotation.yaw + TURN) % quarter) + quarter) % quarter
    expect(Math.min(off, quarter - off)).toBeLessThan(1e-3)
  })

  it('refuses a circle that leaves the floor, and one drawn on a locked floor', () => {
    useShapeTool.setState({ draw: 'circle' })
    click(2, 0)
    click(2, 3)
    expect(useKnife.getState().outline?.closed).toBe(false)
    resetKnife()
    useHouse.getState().commit('Lock', (draft) => void (draft.floors.f.locked = true))
    click(0, 0)
    expect([useKnife.getState().outline, toasts().includes('Locked')]).toEqual([null, true])
  })

  it('makes a hole in a room’s floor that belongs to the level alone', () => {
    useHouse.getState().load(rooms())
    useShapeTool.setState({ draw: 'rectangle' })
    click(-1, -1)
    click(1, 1)
    knifePush(-1, true)
    const [cut] = shapes()
    expect(['host' in cut, 'through' in cut]).toEqual([false, false])
    expect(cut).toMatchObject({ mode: 'cut', size: { z: 0.05 } })
    expect(cutIntoOf(useHouse.getState().doc, cut)).toBeCloseTo(AUTO_FLOOR_Y, 9)
  })
})

describe('what is not there to draw on', () => {
  const click = (x: number, z: number) => knifeClick({ hit: null, ray: down(x, z) })
  const on = () => (useKnife.getState().outline?.face as FlatFaceRef | undefined)?.on
  beforeEach(() => {
    useUI.setState({ tool: 'shape', viewing: null, cameraMode: 'orbit', cutaway: 'up', activeLevelId: 'ground' })
    useShapeTool.setState({ kind: 'knife', draw: 'points', preset: null })
    resetKnife()
  })

  it('a roof while it is not drawn: in the plan, or with the walls cut away', () => {
    useHouse.getState().load(lot([floor('f', PLATE)], [flatRoof('r', PLATE)]))
    const drawnOn = [{}, { cameraMode: 'plan' }, { cutaway: 'cutaway' }].map((patch) => {
      useUI.setState({ cameraMode: 'orbit', cutaway: 'up', ...patch } as Parameters<typeof useUI.setState>[0])
      resetKnife()
      click(0, 0)
      return on()
    })
    useUI.setState({ cameraMode: 'orbit', cutaway: 'up' })
    expect(drawnOn).toEqual(['roof', 'floor', 'floor'])
  })

  it('a room inside the room it is drawn in: no outline runs over it', () => {
    const wall = (a: Vec2, b: Vec2) => [a.x, a.z, b.x, b.z] as [number, number, number, number]
    const ring = (name: string, half: number) => {
      const c = [p(-half, -half), p(half, -half), p(half, half), p(-half, half)]
      return Object.fromEntries(c.map((a, i) => [name + i, wall(a, c[(i + 1) % 4])]))
    }
    useHouse.getState().load(docWith({ ...ring('out', 5), ...ring('in', 1.5) }))
    useShapeTool.setState({ draw: 'rectangle' })
    click(-3, -1)
    click(3, 1)
    expect(useKnife.getState().outline?.closed).toBe(false)
    resetKnife()
    // Round it whole, no edge of it met.
    click(-3, -3)
    click(3, 3)
    expect(useKnife.getState().outline?.closed).toBe(false)
    resetKnife()
    click(-3, -3)
    click(3, -2)
    expect(useKnife.getState().outline?.closed).toBe(true)
  })
})

describe('the card (rules 8, 9)', () => {
  const load = (patch = {}, points: Vec2[] = [p(1, 1), p(3, 1), p(3, 2), p(1, 2)], mode: 'cut' | 'solid' = 'cut') => {
    const doc = lot([floor('f', turned(PLATE, TURN), patch)])
    doc.shapes.k = knifed(doc, on({ kind: 'floor', id: 'f' }), points, { mode, depth: 0.3 })
    useUI.setState({ viewing: null, toasts: [] })
    useHouse.getState().load(doc)
  }
  const k = () => useHouse.getState().doc.shapes.k
  const middle = () => {
    const [a, , c] = planOutline(k())
    return p((a.x + c.x) / 2, (a.z + c.z) / 2)
  }

  it('sizes a rectangle about its middle, and refuses a size the floor has no room for', () => {
    load({ height: 0.5 })
    const was = middle()
    resizeShapes('k', 'wide', 1)
    resizeShapes('k', 'high', 0.6)
    expect([k().size.x, k().size.y, outlineForm(k().outline!)]).toEqual([1, 0.6, 'rectangle'])
    expect(Math.hypot(middle().x - was.x, middle().z - was.z)).toBeLessThan(1e-6)
    resizeShapes('k', 'wide', 5)
    expect([k().size.x, JSON.stringify(useUI.getState().toasts).includes(NO_ROOM)]).toEqual([1, true])
  })

  it('holds a typed depth to what is under the floor', () => {
    load({ height: 0.5 })
    setShapeDepth('k', 0.2)
    expect(k().size.z).toBe(0.2)
    setShapeDepth('k', 1.7)
    expect(k().size.z).toBeCloseTo(0.52, 9)
  })

  it('turns no solid on a sunken floor into a cut, and says why', () => {
    load({ height: -0.5 }, undefined, 'solid')
    expect(setShapeMode('k', 'cut')).toBe(false)
    expect(pushShape('k', -0.3)).toBe(false)
    expect([k().mode, JSON.stringify(useUI.getState().toasts).includes(NOTHING_UNDER)]).toEqual(['solid', true])
  })
})

it('levels stack as these tests take them to', () => expect(levelBase(lot(), 'up')).toBeCloseTo(WALL_HEIGHT + 0.2, 9))
