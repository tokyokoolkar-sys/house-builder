// A selected shape's size arrows in build mode (SPEC v10 Q11), dragged through R3F's real event system.
import { act } from 'react'
import type { Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { OFF_LOT } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { FreeShape, FreeShapeKind, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { ARROW_PX } from '../../scene/ArrowHandle'
import { arrowCentre, arrowStart, dragArrow, heldNumbers, numberOf, pixelsApart, sideView } from '../../scene/arrowTestKit'
import { groundSubscribers } from '../../scene/groundPointer'
import { wall } from '../walls/testDocs'
import { mountScene, type Rig, type World } from '../walls/testRig'
import { followWall } from './attach'
import { useShapeDrag } from './shapeDrag'
import { liftRange, newShape } from './shapeRules'
import { ShapesLayer } from './ShapesLayer'
import { HoldShift } from './testShift'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => <group name="line" /> }))

let rig: Rig

const stored = () => useHouse.getState().doc.shapes.s
const history = () => useHouse.getState().past.map((entry) => entry.label)
const toasts = (message: string) => useUI.getState().toasts.filter((toast) => toast.message === message)
const arrows = () =>
  rig
    .find((o): o is Object3D => o.name.startsWith('arrow:'))
    .map((o) => o.name.slice('arrow:'.length))
    .sort()

interface Setup {
  kind?: FreeShapeKind
  patch?: Partial<FreeShape>
  editing?: boolean
  selected?: Selection[]
  shift?: boolean
}

/** A 1 m shape at the origin on the ground, selected alone, under the select tool in build mode. */
async function open({ kind = 'box', patch = {}, editing = false, selected = [{ kind: 'shape', id: 's' }], shift = false }: Setup = {}) {
  const doc = emptyDoc()
  doc.shapes.s = { ...newShape('s', 'ground', kind, 'solid', { x: 0, z: 0 }), ...patch }
  doc.shapes.t = newShape('t', 'ground', 'box', 'solid', { x: -6, z: -6 })
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', editing, activeLevelId: 'ground', toasts: [], gridSizes: { wall: 1, shape: 0.5 } })
  useUI.getState().setSelected(selected)
  rig = await mountScene(
    <>
      <ShapesLayer />
      {shift ? <HoldShift /> : null}
    </>,
  )
}

/** Drags an arrow, then lets the scene catch up with the commit. */
async function pull(name: string, by: World[]) {
  await dragArrow(rig, name, by)
  await act(async () => {})
}

const near = (actual: World | undefined, expected: World) => expected.forEach((v, i) => expect(actual![i]).toBeCloseTo(v, 6))
/** How far out from its tail the middle of an arrow's pointer box stands in the tests, where nothing scales an arrow. */
const OUT = 14 / ARROW_PX + 0.5

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  useShapeDrag.setState({ drag: null })
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('which arrows show', () => {
  it('gives a box four side arrows and a top arrow, and like every free shape the one that lifts it', async () => {
    await open()
    expect(arrows()).toEqual(['lift', 'side:x+', 'side:x-', 'side:z+', 'side:z-', 'top'])
  })

  it.each<[FreeShapeKind, string[]]>([
    ['cylinder', ['lift', 'radius', 'top']],
    ['cone', ['lift', 'radius', 'top']],
    ['sphere', ['lift', 'radius']],
  ])('gives a %s its radius arrow', async (kind, expected) => {
    await open({ kind })
    expect(arrows()).toEqual(expected)
  })

  it('gives a prism only its push arrow, and an attached box its width, depth and top (v57), beside the lift', async () => {
    await open({ kind: 'prism', patch: { outline: [{ x: -0.5, z: 0 }, { x: 0.5, z: 0 }, { x: 0, z: 1 }] } })
    expect(arrows()).toEqual(['lift', 'push'])
    await rig.unmount()
    await open({ patch: { attach: { wallId: 'gone', offset: 1, side: 'left' } } })
    expect(arrows()).toEqual(['deep', 'lift', 'top', 'wide'])
  })

  it('shows none in edit mode or under another tool; with two selected the last has them (v57)', async () => {
    await open({ editing: true })
    expect(arrows()).toEqual([])
    await act(async () => useUI.getState().setEditing(false))
    expect(arrows()).toHaveLength(6)
    await act(async () => useUI.getState().setSelected([{ kind: 'shape', id: 's' }, { kind: 'shape', id: 't' }]))
    expect(arrows()).toHaveLength(6)
    await act(async () => useUI.getState().setTool('shape'))
    expect(arrows()).toEqual([])
  })
})

describe('where they stand', () => {
  it('puts each side arrow 14 px out from the middle of its side, half way up', async () => {
    await open()
    near(arrowCentre(rig, 'side:x+'), [0.5 + OUT, 0.5, 0])
    near(arrowCentre(rig, 'side:x-'), [-0.5 - OUT, 0.5, 0])
    near(arrowCentre(rig, 'side:z+'), [0, 0.5, 0.5 + OUT])
    near(arrowCentre(rig, 'side:z-'), [0, 0.5, -0.5 - OUT])
    near(arrowCentre(rig, 'top'), [0, 1 + OUT, 0])
    // Sized for the straight-down camera by a frame, a flat arrow starts 14 px clear of its side on screen.
    await rig.frame()
    expect(pixelsApart(rig, [0.5, 0.5, 0], arrowStart(rig, 'side:x+')!)).toBeCloseTo(14, 6)
  })

  it('turns them with the shape', async () => {
    await open({ patch: { rotation: { yaw: Math.PI / 2, pitch: 0, roll: 0 } } })
    // Turned a quarter, its +x side faces -z.
    near(arrowCentre(rig, 'side:x+'), [0, 0.5, -0.5 - OUT])
  })
})

describe('pulling a side', () => {
  // The test camera looks straight down from 20 m: about 3 px a metre, so a drag must travel past 1 m to count
  // as one. Each pull goes out far and comes back to the length it means.
  it('widens that side only, in one undo step named "Resize shape"', async () => {
    await open()
    await pull('side:x+', [[3, 0, 0], [0.5, 0, 0]])
    expect(stored()).toMatchObject({ at: { x: 0.25, z: 0 }, size: { x: 1.5, y: 1, z: 1 } })
    // The side across stays where it was.
    expect(stored().at.x - stored().size.x / 2).toBe(-0.5)
    expect(history()).toEqual(['Resize shape'])
    useHouse.getState().undo()
    expect(stored().size.x).toBe(1)
  })

  it('pulls the other sides through their own arrows, and snaps to 0.05 m', async () => {
    await open()
    await pull('side:z-', [[0, 0, -3], [0, 0, -0.98]])
    expect(stored()).toMatchObject({ at: { x: 0, z: -0.5 }, size: { z: 2 } })
    await pull('side:x-', [[3, 0, 0], [0.23, 0, 0]])
    expect(stored()).toMatchObject({ at: { x: 0.125, z: -0.5 }, size: { x: 0.75 } })
  })

  it('snaps to 0.01 m with Shift', async () => {
    await open({ shift: true })
    await pull('side:x+', [[3, 0, 0], [0.33, 0, 0]])
    expect(stored().size.x).toBe(1.33)
  })

  it('stops at the smallest size', async () => {
    await open()
    await pull('side:x+', [[-3, 0, 0], [-5, 0, 0]])
    expect(stored().size.x).toBe(0.05)
    expect(stored().at.x).toBeCloseTo(-0.475, 9)
  })

  it('stops at the edge of the lot, saying so once', async () => {
    await open({ patch: { at: { x: 11.4, z: 0 } } })
    await pull('side:x+', [[3, 0, 0], [2, 0, 0]])
    // 2.2 m wide, the centre is on the lot's edge.
    expect(stored()).toMatchObject({ at: { x: 12, z: 0 }, size: { x: 2.2 } })
    expect(toasts(OFF_LOT)).toHaveLength(1)
  })

  it('shows the shape as pulled while held, and gives it up on Escape', async () => {
    await open()
    const from = arrowCentre(rig, 'side:x+')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0] + 3, from[1], from[2]], 1)
    expect(useShapeDrag.getState().drag?.shape.size.x).toBe(4)
    expect(stored().size.x).toBe(1)
    await act(async () => void emitToolKey('Escape'))
    expect(useShapeDrag.getState().drag).toBeNull()
    await rig.send('Up', [from[0] + 3, from[1], from[2]])
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
    await act(async () => {})
    expect(history()).toEqual([])
  })

  it('commits nothing when the house changed under the held arrow', async () => {
    await open()
    const from = arrowCentre(rig, 'side:x+')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0] + 3, from[1], from[2]], 1)
    await act(async () => useHouse.getState().commit('Edit shape', (draft) => void (draft.shapes.t.lift = 1)))
    await rig.send('Move', [from[0] + 2, from[1], from[2]], 1)
    await rig.send('Up', [from[0] + 2, from[1], from[2]])
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
    await act(async () => {})
    expect(history()).toEqual(['Edit shape'])
    expect(stored().size.x).toBe(1)
    expect(useShapeDrag.getState().drag).toBeNull()
  })
})

describe('the top and radius arrows', () => {
  it('raises the top, the bottom staying', async () => {
    await open()
    sideView(rig, [0, 1, 0])
    await pull('top', [[0, 3, 0], [0, 0.5, 0]])
    expect(stored()).toMatchObject({ at: { x: 0, z: 0 }, lift: 0, size: { x: 1, y: 1.5, z: 1 } })
    expect(history()).toEqual(['Resize shape'])
  })

  it('widens a cylinder both ways at once, its centre staying', async () => {
    await open({ kind: 'cylinder' })
    await pull('radius', [[3, 0, 0], [0.25, 0, 0]])
    expect(stored()).toMatchObject({ at: { x: 0, z: 0 }, size: { x: 1.5, y: 1, z: 1.5 } })
  })

  it('grows a sphere all three ways', async () => {
    await open({ kind: 'sphere' })
    await pull('radius', [[3, 0, 0], [0.25, 0, 0]])
    expect(stored().size).toEqual({ x: 1.5, y: 1.5, z: 1.5 })
  })
})

// v57 (SPEC v57 rule 16)
describe('lifting it', () => {
  const lifted = () => useShapeDrag.getState().drag?.shape.lift
  // No frame is drawn before a pull: on a screen this small the lift would wait for the others (the last test). From this
  // far a pull of less than about a metre is a click still.
  const house = { patch: { lift: 1 } }

  it('raises it and lowers it to the floor as the card does, each in one step to undo', async () => {
    await open(house)
    sideView(rig)
    await pull('lift', [[0, 1, 0], [0, 1.5, 0]])
    expect([stored().lift, stored().size.y, history()]).toEqual([2.5, 1, ['Edit shape']])
    sideView(rig)
    await pull('lift', [[0, -1, 0], [0, -4, 0]])
    expect([stored().lift, history()]).toEqual([0, ['Edit shape', 'Edit shape']])
    await act(async () => useHouse.getState().undo())
    expect(stored().lift).toBe(2.5)
  })

  it('no higher than the top of the house, as a typed one', async () => {
    await open(house)
    const { max } = liftRange(useHouse.getState().doc, stored())
    await act(async () => numberOf('lift').ask(max + 5))
    expect([stored().lift, history()]).toEqual([max, ['Edit shape']])
  })

  it('shows it the while; let go where it began, or with Esc, nothing changes', async () => {
    await open(house)
    sideView(rig)
    const from = arrowCentre(rig, 'lift')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0], from[1] + 1.5, from[2]], 1)
    expect([lifted(), heldNumbers(), history()]).toEqual([2.5, ['Lift 2.50 m'], []])
    await act(async () => void emitToolKey('Escape'))
    expect([lifted(), stored().lift, history()]).toEqual([undefined, 1, []])
    await pull('lift', [[0, 1.5, 0], [0, 0, 0]])
    expect(history()).toEqual([])
  })

  it('is not there on a floor or a roof that carries it, nor where it is locked', async () => {
    await open()
    expect(arrows()).toContain('lift')
    await act(async () =>
      useHouse.setState(({ doc }) => ({ doc: { ...doc, shapes: { ...doc.shapes, s: { ...doc.shapes.s, host: { kind: 'floor', id: 'f' } } } } })),
    )
    expect(arrows()).toEqual(['side:x+', 'side:x-', 'side:z+', 'side:z-', 'top'])
    await rig.unmount()
    await open({ patch: { locked: true } })
    expect(arrows()).toEqual([])
  })

  it('keeps one on a wall on that wall', async () => {
    await open()
    await act(async () =>
      useHouse.getState().commit('Wall', (draft) => {
        draft.walls.w = wall('w', [-3, 0, 3, 0])
        draft.shapes.s = followWall(draft, { ...draft.shapes.s, attach: { wallId: 'w', offset: 2, side: 'left' } })
      }),
    )
    const before = stored()
    await act(async () => numberOf('lift').ask(0.8))
    expect(stored()).toEqual({ ...before, lift: 0.8 })
  })

  it.each<[FreeShapeKind, Partial<FreeShape>, string[]]>([
    ['box', {}, ['arrow:side:x+', 'arrow:side:x-', 'arrow:side:z+', 'arrow:side:z-', 'arrow:top']],
    ['prism', { outline: [{ x: -0.5, z: 0 }, { x: 0.5, z: 0 }, { x: 0, z: 1 }] }, ['arrow:push']],
  ])('waits where a %s is small on screen; those that were there before do not', async (kind, patch, before) => {
    await open({ kind, patch })
    rig.camera().position.y = 200
    rig.camera().updateMatrixWorld()
    await rig.frame()
    const shown = rig.find((o): o is Object3D => o.name.startsWith('arrow:')).filter((o) => {
      for (let one: Object3D | null = o; one; one = one.parent) if (!one.visible) return false
      return true
    })
    expect(shown.map((o) => o.name).sort()).toEqual(before)
  })
})
