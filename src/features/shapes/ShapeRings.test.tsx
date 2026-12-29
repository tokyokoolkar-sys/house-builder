// A selected shape's rings in edit mode (SPEC v10 Q12), dragged through R3F's real event system.
import { act } from 'react'
import { Raycaster, Vector3, type Mesh, type Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { FreeShape, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { numberOf } from '../../scene/arrowTestKit'
import { groundSubscribers } from '../../scene/groundPointer'
import { useNumbers } from '../../scene/handleNumbers'
import { mountScene, type Rig, type World } from '../walls/testRig'
import { shapeRings, type TurnAxis } from './rings'
import { useShapeDrag } from './shapeDrag'
import { newShape } from './shapeRules'
import { ShapesLayer } from './ShapesLayer'
import { HoldShift } from './testShift'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => <group name="line" /> }))

let rig: Rig

const stored = () => useHouse.getState().doc.shapes.s
const degrees = (axis: TurnAxis) => (stored().rotation[axis] * 180) / Math.PI
const history = () => useHouse.getState().past.map((entry) => entry.label)
const rings = () =>
  rig
    .find((o): o is Object3D => o.name.startsWith('ring:'))
    .map((o) => o.name.slice('ring:'.length))
    .sort()

interface Setup {
  patch?: Partial<FreeShape>
  editing?: boolean
  selected?: Selection[]
  shift?: boolean
  screen?: { width: number; height: number }
}

/** A 1 m box at the origin, selected alone, in edit mode. */
async function open({ patch = {}, editing = true, selected = [{ kind: 'shape', id: 's' }], shift = false, screen }: Setup = {}) {
  const doc = emptyDoc()
  doc.shapes.s = { ...newShape('s', 'ground', 'box', 'solid', { x: 0, z: 0 }), ...patch }
  doc.shapes.t = newShape('t', 'ground', 'box', 'solid', { x: -6, z: -6 })
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', editing, activeLevelId: 'ground', toasts: [] })
  useUI.getState().setSelected(selected)
  rig = await mountScene(
    <>
      <ShapesLayer />
      {shift ? <HoldShift /> : null}
    </>,
    screen,
  )
}

/** The camera 5 m from the shape's middle, near enough that its rings are many pixels across. */
function lookFrom(from: World, up: World = [0, 1, 0]) {
  const camera = rig.camera()
  camera.up.set(...up)
  camera.position.set(...from)
  camera.lookAt(0, 0.5, 0)
  camera.updateMatrixWorld()
}
const above = () => lookFrom([0, 5.5, 0], [0, 0, -1])
const front = () => lookFrom([0, 0.5, 5])

/** The point of a ring `deg` degrees round from the direction `from`, right-handed about the ring's axis. */
function onRing(axis: TurnAxis, from: World, deg: number): World {
  const ring = shapeRings(useHouse.getState().doc, stored()).find((one) => one.axis === axis)!
  const at = new Vector3(...from)
    .normalize()
    .multiplyScalar(ring.radius)
    .applyAxisAngle(new Vector3(ring.normal.x, ring.normal.y, ring.normal.z), (deg * Math.PI) / 180)
    .add(new Vector3(ring.centre.x, ring.centre.y, ring.centre.z))
  return [at.x, at.y, at.z]
}

const release = async (at: World) => {
  await rig.send('Up', at)
  await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
}

/** Takes hold of a ring and turns it by `deg`. */
async function turn(axis: TurnAxis, from: World, deg: number) {
  // The points are measured before the press: the ring stays where the turn began.
  const [start, end] = [onRing(axis, from, 0), onRing(axis, from, deg)]
  await rig.send('Down', start, 1)
  await rig.send('Move', end, 1)
  await release(end)
}

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  useShapeDrag.setState({ drag: null })
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('which rings show', () => {
  it('gives a free shape three rings in edit mode, only the flat one in build mode (v57), and none with two selected', async () => {
    await open()
    expect(rings()).toEqual(['pitch', 'roll', 'yaw'])
    await act(async () => useUI.getState().setEditing(false))
    expect(rings()).toEqual(['yaw'])
    await act(async () => useUI.getState().setEditing(true))
    await act(async () => useUI.getState().setSelected([{ kind: 'shape', id: 's' }, { kind: 'shape', id: 't' }]))
    expect(rings()).toEqual([])
  })

  it('leaves an attached box its pitch and roll, and an attached prism nothing', async () => {
    const attach = { wallId: 'gone', offset: 1, side: 'left' } as const
    await open({ patch: { attach } })
    expect(rings()).toEqual(['pitch', 'roll'])
    await rig.unmount()
    await open({ patch: { kind: 'prism', attach, outline: [{ x: -0.5, z: 0 }, { x: 0.5, z: 0 }, { x: 0, z: 1 }] } })
    expect(rings()).toEqual([])
  })
})

// v57 (SPEC v57 rules 16 and 17): without edit mode the flat ring stands round the shape's arrows.
describe('the flat ring without edit mode', () => {
  it('turns the shape in 15° steps, in one undo step', async () => {
    await open({ editing: false })
    above()
    await turn('yaw', [1, 0, 1], 33)
    expect(degrees('yaw')).toBeCloseTo(30, 6)
    expect(history()).toEqual(['Turn shape'])
  })

  it('lets an arrow under the pointer go first, and stays a handle', async () => {
    await open({ editing: false })
    above()
    const [ring] = rig.find((o): o is Mesh => o.name === 'ring:yaw')
    const ray = new Raycaster()
    const camera = rig.camera()
    await rig.send('Move', onRing('yaw', [1, 0, 1], 0))
    ray.camera = camera
    ray.set(camera.position, new Vector3(...onRing('yaw', [1, 0, 1], 0)).sub(camera.position).normalize())
    const hits = ray.intersectObject(ring)
    expect(hits).toHaveLength(1)
    // An arrow is caught at a thousandth of how far its middle is missed, in metres: always less than this.
    expect(hits[0].distance).toBeGreaterThanOrEqual(0.01)
    expect(hits[0].distance).toBeLessThan(0.02)
  })

  // Only a press that travels turns: any other is a click on what is under the ring, as if there were none.
  it.each([['without edit mode', false], ['in edit mode', true]])('leaves a click to what is under it, %s', async (_, editing) => {
    await open({ editing })
    above()
    const at = onRing('yaw', [1, 0, 1], 0)
    // A small box right under the ring.
    await act(async () => useHouse.getState().commit('Add shape', (draft) => void (draft.shapes.t = { ...draft.shapes.t, at: { x: at[0], z: at[2] }, size: { x: 0.2, y: 0.2, z: 0.2 } })))
    await rig.click(at)
    expect(useUI.getState().selection).toEqual({ kind: 'shape', id: 't' })
    expect(history()).toEqual(['Add shape'])
  })

  it('leaves a click to the ground too, but not the one its own drag ends in', async () => {
    await open({ editing: false })
    above()
    const onClick = vi.fn()
    groundSubscribers.add({ height: 0, handlers: { current: { onClick } }, point: { current: null } })
    await rig.click(onRing('yaw', [1, 0, 1], 0))
    expect(onClick).toHaveBeenCalledTimes(1)
    const end = onRing('yaw', [1, 0, 1], 33)
    await turn('yaw', [1, 0, 1], 33)
    await rig.send('Click', end)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('has no part in a press with Shift, which the gestures have', async () => {
    await open({ editing: false })
    above()
    const [start, end] = [onRing('yaw', [1, 0, 1], 0), onRing('yaw', [1, 0, 1], 45)]
    await rig.send('Down', start, 1, false, true)
    await rig.send('Move', end, 1, false, true)
    expect(useShapeDrag.getState().drag).toBeNull()
    await release(end)
    expect(history()).toEqual([])
  })

  it('stays while the shape is only pressed, and goes while it is carried', async () => {
    // On a screen of the size it is made for, the arrows leave the box some room.
    await open({ editing: false, screen: { width: 2560, height: 1440 } })
    above()
    await rig.frame()
    const lines = () => rig.find((o): o is Object3D => o.name === 'line').length
    const ring = lines()
    await rig.send('Down', [0.3, 1, 0.3], 1)
    expect(useShapeDrag.getState().drag).not.toBeNull()
    expect(lines()).toBe(ring)
    await rig.send('Move', [1.3, 1, 0.3], 1)
    expect(lines()).toBeLessThan(ring)
    await release([1.3, 1, 0.3])
    expect(lines()).toBe(ring)
  })

  it('tells the shape’s angle, turned or not, and takes a typed one in one undo step', async () => {
    await open({ editing: false })
    expect(numberOf('ring').reads()).toBe('0°')
    await act(async () => numberOf('ring').ask(200))
    expect([degrees('yaw').toFixed(3), numberOf('ring').reads(), history()]).toEqual(['-160.000', '-160°', ['Turn shape']])
  })

  it('is not there on a locked shape, or on one that hangs on a wall', async () => {
    await open({ editing: false, patch: { attach: { wallId: 'gone', offset: 1, side: 'left' } } })
    expect(rings()).toEqual([])
    await rig.unmount()
    await open({ editing: false, patch: { locked: true } })
    expect(rings()).toEqual([])
  })
})

describe('turning by a ring', () => {
  it('turns the yaw in 15° steps, in one undo step named "Turn shape"', async () => {
    await open()
    above()
    await turn('yaw', [1, 0, 1], 33)
    expect(degrees('yaw')).toBeCloseTo(30, 6)
    expect(stored().rotation).toMatchObject({ pitch: 0, roll: 0 })
    expect(history()).toEqual(['Turn shape'])
    useHouse.getState().undo()
    expect(stored().rotation.yaw).toBe(0)
  })

  it('turns freely with Shift', async () => {
    await open({ shift: true })
    above()
    await turn('yaw', [1, 0, 1], -33)
    expect(degrees('yaw')).toBeCloseTo(-33, 1)
  })

  it('rolls by the ring facing the front, and pitches by the one facing the side', async () => {
    await open()
    front()
    await turn('roll', [1, 1, 0], 29)
    expect(degrees('roll')).toBeCloseTo(30, 6)
    await rig.unmount()
    await open()
    lookFrom([5, 0.5, 0])
    await turn('pitch', [0, 1, 1], -46)
    expect(degrees('pitch')).toBeCloseTo(-45, 6)
    expect(history()).toEqual(['Turn shape'])
  })

  it('names the number at each of the three (v57)', async () => {
    await open({ patch: { rotation: { yaw: 0, pitch: Math.PI / 12, roll: 0 } } })
    expect(useNumbers.getState().entries.filter(({ props }) => props.name === 'ring').map((entry) => entry.reads()).sort()).toEqual(['Lean 15°', 'Roll 0°', 'Turn 0°'])
  })

  it('shows the turn while held and commits nothing until the release', async () => {
    await open()
    above()
    const [start, end] = [onRing('yaw', [1, 0, 1], 0), onRing('yaw', [1, 0, 1], 45)]
    await rig.send('Down', start, 1)
    await rig.send('Move', end, 1)
    expect(useShapeDrag.getState().drag?.shape.rotation.yaw).toBeCloseTo(Math.PI / 4, 6)
    expect(stored().rotation.yaw).toBe(0)
    expect(history()).toEqual([])
  })

  it('gives the turn up on Escape', async () => {
    await open()
    above()
    const [start, end] = [onRing('yaw', [1, 0, 1], 0), onRing('yaw', [1, 0, 1], 45)]
    await rig.send('Down', start, 1)
    await rig.send('Move', end, 1)
    await act(async () => void emitToolKey('Escape'))
    expect(useShapeDrag.getState().drag).toBeNull()
    await release(end)
    expect(history()).toEqual([])
  })

  it('commits nothing when the house changed since the press', async () => {
    await open()
    above()
    const [start, end] = [onRing('yaw', [1, 0, 1], 0), onRing('yaw', [1, 0, 1], 45)]
    await rig.send('Down', start, 1)
    await rig.send('Move', end, 1)
    await act(async () => useHouse.getState().commit('Edit shape', (draft) => void (draft.shapes.t.lift = 1)))
    await release(end)
    expect(history()).toEqual(['Edit shape'])
    expect(stored().rotation.yaw).toBe(0)
  })

  it('turns a ring seen edge-on by the pointer’s travel along it', async () => {
    await open()
    front()
    // The yaw ring is a line across the screen here, its near half over its far half. The near half, which is the
    // one taken, runs toward +x as yaw grows. Pressed off the middle, clear of the pitch ring's line.
    const near = onRing('yaw', [1, 0, 2], 0)
    await rig.send('Down', near, 1)
    await rig.send('Move', [near[0] + 0.8, near[1], near[2]], 1)
    await release([near[0] + 0.8, near[1], near[2]])
    expect(degrees('yaw')).toBeGreaterThan(0)
    expect(degrees('yaw') % 15).toBeCloseTo(0, 6)
  })
})
