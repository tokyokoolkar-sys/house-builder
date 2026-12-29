import { createRoot, events, extend, type ReconcilerRoot } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLOR_INVALID, COLOR_POP, HANDLE_COLOR, WALL_CUT_HEIGHT, WALL_HEIGHT } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { extractGroup } from '../../core/group'
import { cancelPlacing, startPlacing } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { HouseDoc, Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { heldNumbers, numberOf } from '../../scene/arrowTestKit'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { groundSubscribers } from '../../scene/groundPointer'
import { createView } from '../../scene/group/view'
import { enterView, leaveView } from '../view/view'
import { newFollower } from '../follow/pairs'
import { newRoof } from '../roofs/room'
import { newShape } from '../shapes/shapeRules'
import { distance } from '../../core/geometry'
import { arcLength, polyline } from './arc'
import { onLot } from './graph'
import { endForLength, lengthsTo, MIN_WALL, moveJunction } from './junction'
import { useCutStore } from './cutStore'
import { addOpening, docWith } from './testDocs'
import { wallMidpoint } from './wallMath'
import { WallsLayer } from './WallsLayer'

// Drives R3F's real event system, with a renderer that draws nothing.
vi.mock('@react-three/drei', () => ({ Html: () => null }))
extend(THREE as unknown as Parameters<typeof extend>[0])
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

const SIZE = 100
const canvas = {
  width: SIZE,
  height: SIZE,
  style: {},
  addEventListener: () => {},
  removeEventListener: () => {},
} as unknown as HTMLCanvasElement

const renderer = () => ({
  domElement: canvas,
  render: () => {},
  setSize: () => {},
  setPixelRatio: () => {},
  shadowMap: {},
  xr: { addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  renderLists: { dispose: () => {} },
  forceContextLoss: () => {},
})

let root: ReconcilerRoot<HTMLCanvasElement>
let store: ReturnType<ReconcilerRoot<HTMLCanvasElement>['render']>

async function mount() {
  root = createRoot(canvas)
  await root.configure({
    gl: renderer as never,
    events,
    frameloop: 'never',
    size: { width: SIZE, height: SIZE, top: 0, left: 0 },
    // Straight down, 20 m up, with +x to the right and +z down the screen.
    camera: { position: [0, 20, 0], up: [0, 0, -1] },
  })
  await act(async () => {
    store = root.render(
      <>
        <GroundCatcher />
        <WallsLayer />
      </>,
    )
  })
  store.getState().camera.lookAt(0, 0, 0)
  store.getState().camera.updateMatrixWorld()
}

type World = [x: number, y: number, z: number]
interface Pointer {
  buttons?: number
  button?: number
  shiftKey?: boolean
}

const target = { setPointerCapture: () => {}, releasePointerCapture: () => {}, hasPointerCapture: () => true }

/** Sends one DOM pointer event aimed at a world point. */
async function send(type: 'Down' | 'Move' | 'Up' | 'Click', [x, y, z]: World, { buttons = 0, button = 0, shiftKey = false }: Pointer = {}) {
  const { camera, scene, events: manager } = store.getState()
  scene.updateMatrixWorld(true)
  const ndc = new THREE.Vector3(x, y, z).project(camera)
  const name = type === 'Click' ? 'onClick' : (`onPointer${type}` as const)
  const offsetX = ((ndc.x + 1) / 2) * SIZE
  const offsetY = ((1 - ndc.y) / 2) * SIZE
  await act(async () => {
    manager.handlers![name]({
      type: type.toLowerCase(),
      pointerId: 1,
      button,
      buttons,
      shiftKey,
      offsetX,
      offsetY,
      clientX: offsetX,
      clientY: offsetY,
      target,
      stopPropagation: () => {},
      preventDefault: () => {},
    } as unknown as PointerEvent)
  })
}

/** The browser bubbles a release to the window after the canvas has handled it. */
const releaseOnWindow = () => act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
const frame = () => act(async () => store.getState().advance(1))

// Seen from straight above the origin, 20 m up: where a ray through a point at the wall top meets the floor.
const OUTWARD = 20 / (20 - WALL_HEIGHT)

/** Presses the dot over the wall top at (x, z). */
const pressDot = ([x, z]: [number, number]) => send('Down', [x, WALL_HEIGHT, z], { buttons: 1 })
/** Takes the pointer to where the floor under it is (dx, dz) from where the press met the floor. */
const pull = ([x, z]: [number, number], [dx, dz]: [number, number], pointer: Pointer = {}) =>
  send('Move', [x * OUTWARD + dx, 0, z * OUTWARD + dz], { buttons: 1, ...pointer })
async function release() {
  await send('Up', [0, 0, 0])
  await releaseOnWindow()
}

const doc = () => useHouse.getState().doc
const labels = () => useHouse.getState().past.map((entry) => entry.label)
const toasts = () => useUI.getState().toasts.map((t) => t.message)
const selectedIds = () =>
  useUI
    .getState()
    .selected.map((one) => one.id)
    .sort()

const dots = () => {
  const found: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>[] = []
  store.getState().scene.traverse((o) => {
    if (o.name === 'junction-handle') found.push(o as (typeof found)[number])
  })
  return found
}
const dotPoints = () => dots().map(({ position }) => `${position.x},${position.z}`).sort()
const dotColour = () => `#${dots()[0].material.color.getHexString()}`
/** the see-through ghost's colours: the group ghost is the only basic-material box here */
const ghostColours = () => {
  const colours = new Set<string>()
  store.getState().scene.traverse((o) => {
    if (o instanceof THREE.Mesh && o.geometry instanceof THREE.BoxGeometry && o.material instanceof THREE.MeshBasicMaterial) {
      colours.add(`#${o.material.color.getHexString()}`)
    }
  })
  return [...colours]
}

/** An L of two walls meeting at (0, -4): n runs west from it, e south. */
const corner = () => docWith({ n: [-6, -4, 0, -4], e: [0, -4, 0, 4] })
const CORNER: [number, number] = [0, -4]

async function open(initial: HouseDoc, selected: Id[], levelId: Id = 'ground') {
  useHouse.getState().load(initial)
  useUI.getState().setActiveLevel(levelId)
  useUI.getState().setSelected(selected.map((id) => ({ kind: 'wall', id })))
  await mount()
}

/** A second level, for the walls that stand on it. */
function twoLevels(initial: HouseDoc, upper: Id[] = []): HouseDoc {
  initial.levels.push({ id: 'l1', height: 3 })
  for (const id of upper) initial.walls[id].levelId = 'l1'
  return initial
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useUI.setState({
    tool: 'select',
    editing: true,
    activeLevelId: 'ground',
    cutaway: 'up',
    viewing: null,
    hoveredNode: null,
    toasts: [],
    gridSizes: { wall: 1, shape: 0.5 },
    // The grid tests below; the snapping tests switch it on. A 100 px test canvas has a reach of metres.
    objectSnap: false,
  })
  useCutStore.setState({ cut: new Set() })
})
afterEach(async () => {
  cancelPlacing()
  await act(async () => root.unmount())
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('where the dots are', () => {
  it('puts one at each end of the selected walls, one for a corner they share', async () => {
    await open(corner(), ['n', 'e'])
    expect(dotPoints()).toEqual(['-6,-4', '0,-4', '0,4'])
  })

  it('shows them for the selected walls only, however many are selected', async () => {
    await open(corner(), ['n'])
    expect(dotPoints()).toEqual(['-6,-4', '0,-4'])
    await act(async () => useUI.getState().setSelected([]))
    expect(dots()).toHaveLength(0)
    // A group of a whole room: its four corners, one dot each.
    await act(async () => {
      useHouse.getState().load(docWith({ n: [-6, -4, 0, -4], e: [0, -4, 0, 4], s: [0, 4, -6, 4], w: [-6, 4, -6, -4] }))
      useUI.getState().setSelected(['n', 'e', 's', 'w'].map((id) => ({ kind: 'wall', id })))
    })
    expect(dotPoints()).toEqual(['-6,-4', '-6,4', '0,-4', '0,4'])
  })

  it('is edit mode only for several walls, under the select tool only', async () => {
    await open(corner(), ['n', 'e'])
    await act(async () => useUI.getState().setEditing(false))
    expect(dots()).toHaveLength(0)
    await act(async () => useUI.getState().setEditing(true))
    expect(dots()).toHaveLength(3)
    // A building tool leaves edit mode; the flag alone is not enough under another tool.
    await act(async () => useUI.setState({ tool: 'wall' }))
    expect(dots()).toHaveLength(0)
  })

  it('is out of the way while a group is being placed', async () => {
    await open(corner(), ['n', 'e'])
    await act(async () => startPlacing({ clip: extractGroup(doc(), []).clip, verb: 'Paste', levels: {}, leftOut: 0 }))
    expect(dots()).toHaveLength(0)
    await act(async () => cancelPlacing())
    expect(dots()).toHaveLength(3)
  })

  it('leaves walls of a lower level without dots when they are selected from the level above', async () => {
    await open(twoLevels(corner(), ['e']), ['n', 'e'], 'l1')
    // Selecting across levels is allowed; only the walls of the active level have points to drag.
    expect(dotPoints()).toEqual(['0,-4', '0,4'])
  })

  it('sits at the wall top, which the cutaway lowers, on any level', async () => {
    await open(twoLevels(corner(), ['e']), ['n'])
    expect(dots().map((d) => d.position.y)).toEqual([WALL_HEIGHT, WALL_HEIGHT])
    await act(async () => useUI.getState().setCutaway('down'))
    expect(dots().map((d) => d.position.y)).toEqual([WALL_CUT_HEIGHT, WALL_CUT_HEIGHT])
    await act(async () => {
      useUI.getState().setCutaway('up')
      useUI.getState().setActiveLevel('l1')
      useUI.getState().setSelected([{ kind: 'wall', id: 'e' }])
    })
    // The level stands on the 3 m below it and a 0.2 m slab.
    expect(dots().map((d) => d.position.y)).toEqual([3.2 + WALL_HEIGHT, 3.2 + WALL_HEIGHT])
  })

  it('stands on the tallest wall that shares the point', async () => {
    const tall = twoLevels(corner())
    tall.walls.n.heightTo = 'l1'
    // The low wall first, so that the dot's height is not just its first wall's.
    await open(tall, ['e', 'n'])
    const heights = Object.fromEntries(dots().map((d) => [`${d.position.x},${d.position.z}`, d.position.y]))
    // n rises 6.2 m to the top of level 1: its far end and the corner it shares with the 3 m wall e.
    expect(heights).toEqual({ '-6,-4': 6.2, '0,-4': 6.2, '0,4': WALL_HEIGHT })
  })
})

// v57 (SPEC v57 rules 16 and 17): the wall selected alone has its ends without edit mode, among its other handles.
describe('without edit mode', () => {
  const bends = () => {
    let shown = 0
    store.getState().scene.traverse((o) => void (o.name === 'bend-handle' && o.visible && shown++))
    return shown
  }

  beforeEach(() => useUI.setState({ editing: false }))

  it('gives one wall its two ends, and several none', async () => {
    await open(corner(), ['n'])
    expect(dotPoints()).toEqual(['-6,-4', '0,-4'])
    await act(async () => useUI.getState().setSelected(['n', 'e'].map((id) => ({ kind: 'wall', id }))))
    expect(dots()).toHaveLength(0)
  })

  it('has none in View mode, under another tool, while a group is placed, or on what is locked or hidden', async () => {
    await open(corner(), ['n'])
    await act(async () => startPlacing({ clip: extractGroup(doc(), []).clip, verb: 'Paste', levels: {}, leftOut: 0 }))
    expect(dots()).toHaveLength(0)
    await act(async () => cancelPlacing())
    await act(async () => useUI.setState({ tool: 'wall' }))
    expect(dots()).toHaveLength(0)
    await act(async () => useUI.setState({ tool: 'select' }))
    expect(dots()).toHaveLength(2)
    for (const flag of ['locked', 'hidden'] as const) {
      const flagged = corner()
      flagged.walls.n[flag] = true
      await act(async () => {
        useHouse.getState().load(flagged)
        useUI.setState({ selected: [{ kind: 'wall', id: 'n' }], selection: { kind: 'wall', id: 'n' } })
      })
      expect(dots()).toHaveLength(0)
    }
    await act(async () => {
      useHouse.getState().load(corner())
      useUI.getState().setSelected([{ kind: 'wall', id: 'n' }])
      enterView()
    })
    expect(dots()).toHaveLength(0)
    await act(async () => leaveView())
  })

  it('moves the end both walls share in one undo step, and the wall that was selected stays selected', async () => {
    await open(corner(), ['n'])
    await pressDot(CORNER)
    await pull(CORNER, [3, 2])
    await release()
    expect(doc().walls.n.b).toEqual({ x: 3, z: -2 })
    expect(doc().walls.e.a).toEqual({ x: 3, z: -2 })
    expect(labels()).toEqual(['Move wall point'])
    expect(selectedIds()).toEqual(['n'])
    expect(dotPoints()).toContain('3,-2')
  })

  it('selects every wall of the point in edit mode, as before', async () => {
    await open(corner(), ['n'])
    await act(async () => useUI.getState().setEditing(true))
    await pressDot(CORNER)
    await pull(CORNER, [3, 2])
    await release()
    expect(selectedIds()).toEqual(['e', 'n'])
  })

  it('keeps what was always there where the handles come too close: the ends and the bend wait', async () => {
    // Seen from 20 m a metre is about 4 px here, so all of a 2 m wall is within the crowd's 40 px.
    await open(docWith({ n: [-1, 0, 1, 0] }), ['n'])
    await frame()
    expect([dots().filter((dot) => dot.visible).length, bends()]).toEqual([0, 0])
    // What waits is not caught either.
    const waiting = dots()[0]
    const ray = new THREE.Raycaster(new THREE.Vector3(waiting.position.x, 10, 0), new THREE.Vector3(0, -1, 0))
    expect(ray.intersectObject(waiting)).toEqual([])
  })

  it('stands alone while it is held, and Escape gives the drag up and keeps the wall selected', async () => {
    // Long enough that both its ends are there from 20 m up, with the height arrow gone to the middle for them.
    await open(docWith({ n: [-11, 0, 11, 0] }), ['n'])
    await frame()
    await frame()
    expect(dots().filter((dot) => dot.visible)).toHaveLength(2)
    await pressDot([-11, 0])
    await pull([-11, 0], [1, 1])
    await frame()
    expect([dots().filter((dot) => dot.visible).length, bends()]).toEqual([1, 0])
    let consumed = false
    await act(async () => void (consumed = emitToolKey('Escape')))
    expect(consumed).toBe(true)
    await release()
    expect([labels(), selectedIds()]).toEqual([[], ['n']])
  })
})

describe('the length at an end (SPEC v57 rules 14 and 16)', () => {
  beforeEach(() => useUI.setState({ editing: false }))
  const type = (name: string, size: number) => act(async () => numberOf(name).ask(size))

  it('is told at both, and a typed one moves that end along the wall, in one undo step', async () => {
    await open(docWith({ n: [-3, 1, 1, 4] }), ['n'])
    expect([numberOf('end:a').reads(), numberOf('end:b').reads()]).toEqual(['5.00 m', '5.00 m'])
    await type('end:b', 10)
    expect(doc().walls.n).toMatchObject({ a: { x: -3, z: 1 }, b: { x: 5, z: 7 } })
    await type('end:a', 5)
    expect(doc().walls.n).toMatchObject({ a: { x: 1, z: 4 }, b: { x: 5, z: 7 } })
    expect([labels(), selectedIds()]).toEqual([['Move wall point', 'Move wall point'], ['n']])
  })

  it('follows a dragged end, and tells both walls of a corner they share, its own first', async () => {
    await open(corner(), ['e'])
    await pressDot(CORNER)
    expect(heldNumbers()).toEqual(['8.00 m'])
    await pull(CORNER, [3, 0])
    expect(heldNumbers()).toEqual(['8.54 m · 9 m'])
    await release()
    expect(numberOf('end:a').reads()).toBe('8.54 m')
  })

  it('takes the corner along where one is shared', async () => {
    await open(corner(), ['n'])
    await type('end:b', 7.5)
    expect([doc().walls.n.b, doc().walls.e.a]).toEqual([{ x: 1.5, z: -4 }, { x: 1.5, z: -4 }])
  })

  it('is as long as a curved wall is, whose bow stays', async () => {
    const curved = docWith({ n: [-3, 0, 3, 0] })
    curved.walls.n.bulge = 2
    await open(curved, ['n'])
    expect(numberOf('end:b').reads()).toBe('7.64 m')
    await type('end:b', 9)
    expect(arcLength(doc().walls.n)).toBeCloseTo(9, 6)
    expect(doc().walls.n).toMatchObject({ a: { x: -3, z: 0 }, b: { z: 0 }, bulge: 2 })
  })

  it('stops at the edge of the lot and at the shortest wall, and is refused in words where a door no longer fits', async () => {
    await open(addOpening(docWith({ n: [-3, 0, 3, 0] }), 'o', 'n', 4, 'door'), ['n'])
    await type('end:b', 2)
    expect([labels(), toasts()]).toEqual([[], [expect.any(String)]])
    await type('end:b', 50)
    expect(doc().walls.n.b).toEqual({ x: 12, z: 0 })
    await act(async () => useHouse.getState().load(docWith({ n: [-3, 0, 3, 0] })))
    await act(async () => useUI.getState().setSelected([{ kind: 'wall', id: 'n' }]))
    await type('end:b', 0)
    expect(doc().walls.n.b.x).toBeCloseTo(-2.9)
  })

  it('of a curved wall stops where its bow would leave the lot, and at the shortest that is a wall still', async () => {
    const near = () => {
      const doc = docWith({ n: [-4, 10, 0, 10.4] })
      doc.walls.n.bulge = -1.2
      return doc
    }
    await open(near(), ['n'])
    await type('end:b', 100)
    expect([labels(), toasts()]).toEqual([['Move wall point'], []])
    // Its end is on the lot by far; the bow is at the edge.
    expect(doc().walls.n.b.x).toBeGreaterThan(1)
    expect(Math.max(...polyline(doc().walls.n).map(({ z }) => z))).toBeCloseTo(12, 2)
    await act(async () => useHouse.getState().undo())
    await type('end:b', 0)
    expect([labels(), toasts()]).toEqual([['Move wall point'], []])
    expect(distance(doc().walls.n.a, doc().walls.n.b)).toBeCloseTo(MIN_WALL, 6)
  })

  it('takes no length the house then refuses, however the wall bows and wherever it stands', () => {
    let seed = 7
    const dice = (from: number, to: number) => from + ((to - from) * (seed = (seed * 16807) % 2147483647)) / 2147483647
    let tried = 0
    while (tried < 300) {
      const house = docWith({ n: [dice(-12, 12), dice(-12, 12), dice(-12, 12), dice(-12, 12)] })
      const own = house.walls.n
      const chord = distance(own.a, own.b)
      own.bulge = dice(-chord / 2, chord / 2)
      if (chord < 0.5 || !onLot(house, own)) continue
      tried++
      for (const end of ['a', 'b'] as const) {
        const { min, max } = lengthsTo(house, own, end)
        expect(min).toBeLessThanOrEqual(arcLength(own))
        expect(max).toBeGreaterThanOrEqual(arcLength(own) - 1e-6)
        for (const part of [0, 0.3, 0.7, 1]) expect(moveJunction(house, 'ground', own[end], endForLength(own, end, min + (max - min) * part))).not.toHaveProperty('error')
      }
    }
  })

  it('is a point in edit mode, which has no length until it is dragged', async () => {
    await open(corner(), ['n', 'e'])
    await act(async () => useUI.getState().setEditing(true))
    expect([numberOf('junction').reads(), numberOf('junction').typed()]).toEqual([null, false])
  })
})

describe('how far a wall bows (SPEC v57 rules 14 and 16)', () => {
  beforeEach(() => useUI.setState({ editing: false }))
  const type = (size: number) => act(async () => numberOf('bend').ask(size))
  /** a room of 4 by 4 m, its north wall named n, walked so that its right is inside, or its left */
  const room = (north: [number, number, number, number]) => docWith({ n: north, e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] })

  it('waits to be pointed at on a straight wall, and a typed bend goes out of the room, whichever way the wall was drawn', async () => {
    for (const [north, bulge] of [[[-2, -2, 2, -2], 1], [[2, -2, -2, -2], -1]] as const) {
      await open(room([...north]), ['n'])
      expect([numberOf('bend').props.quiet, numberOf('bend').reads()]).toEqual([true, 'Bend 0.00 m'])
      await type(1)
      expect([Math.abs(doc().walls.n.bulge), wallMidpoint(doc().walls.n).z, labels()]).toEqual([Math.abs(bulge), -3, ['Bend wall']])
      if (north[0] < 0) await act(async () => root.unmount())
    }
  })

  it('goes on the way the wall bows, up to a half circle, and 0 makes it straight', async () => {
    const curved = docWith({ n: [-3, 0, 3, 0] })
    curved.walls.n.bulge = -1
    await open(curved, ['n'])
    expect([numberOf('bend').props.quiet, numberOf('bend').reads()]).toEqual([false, 'Bend 1.00 m'])
    await type(1.25)
    expect(doc().walls.n.bulge).toBe(-1.25)
    await type(9)
    expect(doc().walls.n.bulge).toBe(-3)
    await type(0)
    expect(doc().walls.n.bulge).toBe(0)
    expect(labels()).toEqual(['Bend wall', 'Bend wall', 'Bend wall'])
  })
})

describe('how a dot looks', () => {
  it('is 14 px across, near or far', async () => {
    await open(corner(), ['n', 'e'])
    const camera = store.getState().camera as THREE.PerspectiveCamera
    for (const height of [12, 20, 40]) {
      camera.position.set(0, height, 0)
      camera.updateMatrixWorld()
      await frame()
      const [dot] = dots().filter((d) => d.position.x === 0 && d.position.z === 4)
      const centre = dot.position.clone().project(camera)
      const edge = dot.position.clone().add(new THREE.Vector3(dot.geometry.parameters.radius * dot.scale.x, 0, 0)).project(camera)
      expect((edge.x - centre.x) * SIZE).toBeCloseTo(14, 0)
    }
  })

  it('is white at rest, and pop while hovered or held', async () => {
    await open(corner(), ['n', 'e'])
    expect(dotColour()).toBe(HANDLE_COLOR)
    await send('Move', [0, WALL_HEIGHT, 4])
    expect(dots().map((d) => `#${d.material.color.getHexString()}`)).toContain(COLOR_POP)
    await send('Move', [8, 0, 8])
    expect(dots().map((d) => `#${d.material.color.getHexString()}`)).not.toContain(COLOR_POP)
    await pressDot([-6, -4])
    expect(dots().filter((d) => `#${d.material.color.getHexString()}` === COLOR_POP)).toHaveLength(1)
    await release()
    expect(dots().filter((d) => `#${d.material.color.getHexString()}` === COLOR_POP)).toHaveLength(0)
  })
})

describe('dragging a dot', () => {
  it('is a handle to the group gestures, so pressing it never starts a group slide', async () => {
    await open(corner(), ['n', 'e'])
    const { camera, scene, raycaster } = store.getState()
    scene.updateMatrixWorld(true)
    const view = createView(() => ({ camera, scene, raycaster }), () => ({ left: 0, top: 0, width: SIZE, height: SIZE }))
    const screenOf = ([x, y, z]: World) => {
      const ndc = new THREE.Vector3(x, y, z).project(camera)
      return { x: ((ndc.x + 1) / 2) * SIZE, y: ((1 - ndc.y) / 2) * SIZE }
    }
    expect(view.under(screenOf([0, WALL_HEIGHT, -4])).handle).toBe(true)
    // The wall between the dots is no handle: a press there slides the group.
    expect(view.under(screenOf([0, WALL_HEIGHT, 0])).handle).toBe(false)
  })

  it('moves the corner and both its walls as one undo step, then holds the walls there', async () => {
    await open(corner(), ['n', 'e'])
    await pressDot(CORNER)
    await pull(CORNER, [3, 2])
    // Held: a see-through ghost of the walls as they would stand, their lengths, the dot at the new point.
    expect(ghostColours()).toEqual([COLOR_POP])
    expect(heldNumbers()).toEqual(['9.22 m · 6.71 m'])
    expect(dotPoints()).toContain('3,-2')
    expect(doc().walls.n.b).toEqual({ x: 0, z: -4 })
    await release()
    expect(doc().walls.n.b).toEqual({ x: 3, z: -2 })
    expect(doc().walls.e.a).toEqual({ x: 3, z: -2 })
    expect(labels()).toEqual(['Move wall point'])
    expect(ghostColours()).toEqual([])
    expect(heldNumbers()).toEqual([])
    expect(toasts()).toEqual([])
    // The selection holds the walls that now carry the point, and so does the dot there.
    expect(selectedIds()).toEqual(['e', 'n'])
    expect(dotPoints()).toEqual(['-6,-4', '0,4', '3,-2'])
    await act(async () => useHouse.getState().undo())
    expect(doc().walls.n.b).toEqual({ x: 0, z: -4 })
  })

  it('moves every wall that ends there, not only the selected ones', async () => {
    await open(corner(), ['n'])
    await pressDot(CORNER)
    await pull(CORNER, [3, 2])
    await release()
    expect(doc().walls.n.b).toEqual({ x: 3, z: -2 })
    expect(doc().walls.e.a).toEqual({ x: 3, z: -2 })
    // Both of them carry the point now, and both are selected.
    expect(selectedIds()).toEqual(['e', 'n'])
  })

  it('can be taken again at its new place', async () => {
    await open(corner(), ['n', 'e'])
    await pressDot(CORNER)
    await pull(CORNER, [3, 2])
    await release()
    await pressDot([3, -2])
    await pull([3, -2], [-3, 0])
    await release()
    expect(doc().walls.n.b).toEqual({ x: 0, z: -2 })
    expect(labels()).toEqual(['Move wall point', 'Move wall point'])
  })

  it('carries a shape attached to a moved wall, in the same commit (SPEC v10 Q14)', async () => {
    const initial = corner()
    // A cut box in e, 2 m from its a end at the corner: the corner moves, so the box keeps its distance from b.
    initial.shapes.hole = {
      ...newShape('hole', 'ground', 'box', 'cut', { x: 0, z: -2 }),
      size: { x: 1, y: 1, z: 0.17 },
      attach: { wallId: 'e', offset: 2, side: 'left' },
    }
    await open(initial, ['n', 'e'])
    await pressDot(CORNER)
    await pull(CORNER, [0, -2])
    await release()
    expect(doc().walls.e.a).toEqual({ x: 0, z: -6 })
    expect(doc().shapes.hole.attach).toEqual({ wallId: 'e', offset: 4, side: 'left' })
    expect(doc().shapes.hole.at).toEqual({ x: 0, z: -2 })
    expect(labels()).toEqual(['Move wall point'])
  })

  it('goes red over a move that would cut through a window, and changes nothing but a toast', async () => {
    // The corner would land on x's middle, in the span of its window.
    const initial = addOpening(docWith({ n: [-6, -4, 0, -4], e: [0, -4, 0, 4], x: [6, -8, 6, 8] }), 'win', 'x', 8, 'windowSmall')
    await open(initial, ['n', 'e'])
    await pressDot(CORNER)
    await pull(CORNER, [6, 4])
    expect(ghostColours()).toEqual([COLOR_INVALID])
    // The same drag a little off the window is fine.
    await pull(CORNER, [6, 5])
    expect(ghostColours()).toEqual([COLOR_POP])
    await pull(CORNER, [6, 4])
    expect(ghostColours()).toEqual([COLOR_INVALID])
    await release()
    expect(labels()).toEqual([])
    expect(doc().walls.n.b).toEqual({ x: 0, z: -4 })
    expect(toasts()).toEqual(["Walls can't cross a door or window"])
    expect(ghostColours()).toEqual([])
    expect(selectedIds()).toEqual(['e', 'n'])
  })

  it('goes red where a door no longer fits its wall, with the openings rule', async () => {
    await open(addOpening(corner(), 'd', 'n', 3), ['n', 'e'])
    await pressDot(CORNER)
    // n would be 1 m long, with its door 3 m from the end that stays.
    await pull(CORNER, [-5, 0])
    expect(ghostColours()).toEqual([COLOR_INVALID])
    await release()
    expect(labels()).toEqual([])
    expect(toasts()).toEqual(['Too close to the wall end'])
  })

  it('snaps to the wall grid whatever the size, with Shift or without it', async () => {
    for (const [wall, shiftKey, expected] of [
      [1, false, { x: 3, z: -2 }],
      [1, true, { x: 3, z: -2 }],
      [0.5, false, { x: 3.5, z: -2 }],
      [0.25, true, { x: 3.25, z: -1.75 }],
    ] as const) {
      useUI.setState({ gridSizes: { wall, shape: 0.5 } })
      await open(corner(), ['n', 'e'])
      await pressDot(CORNER)
      await pull(CORNER, [3.3, 2.2], { shiftKey })
      await release()
      expect([wall, shiftKey, doc().walls.n.b]).toEqual([wall, shiftKey, expected])
      await act(async () => root.unmount())
    }
  })

  it('stays on the lot', async () => {
    await open(corner(), ['n', 'e'])
    await pressDot(CORNER)
    await pull(CORNER, [14, 0])
    await release()
    expect(doc().walls.n.b).toEqual({ x: 12, z: -4 })
  })

  it('follows the pointer from where the dot was taken, not to the floor under it', async () => {
    // The dot is at the wall top, so the floor under the pointer lies further out than the corner.
    // Back at the press, the corner is where it started: nothing to commit.
    await open(corner(), ['n', 'e'])
    await pressDot(CORNER)
    await pull(CORNER, [3, 2])
    await pull(CORNER, [0, 0])
    expect(dotPoints()).toContain('0,-4')
    await release()
    expect(labels()).toEqual([])
    expect(toasts()).toEqual([])
  })

  it('does nothing for a click, even one that jitters, and keeps the selection and the ground quiet', async () => {
    await open(corner(), ['n', 'e'])
    const onClick = vi.fn()
    groundSubscribers.add({ height: 0, handlers: { current: { onClick } }, point: { current: null } })
    await pressDot(CORNER)
    await pull(CORNER, [0.4, 0.2])
    expect(ghostColours()).toEqual([])
    await release()
    await send('Click', [0, WALL_HEIGHT, -4])
    expect(labels()).toEqual([])
    expect(onClick).not.toHaveBeenCalled()
    expect(selectedIds()).toEqual(['e', 'n'])
  })

  it('commits once when both the ground and the window hear the release', async () => {
    await open(corner(), ['n', 'e'])
    await pressDot(CORNER)
    await pull(CORNER, [3, 2])
    await release()
    await releaseOnWindow()
    expect(useHouse.getState().past).toHaveLength(1)
  })
})

describe('giving a drag up', () => {
  /** A drag under way that would commit if it were let go. */
  async function hold(selected: Id[] = ['n', 'e']) {
    await open(corner(), selected)
    await pressDot(CORNER)
    await pull(CORNER, [3, 2])
    expect(ghostColours()).toEqual([COLOR_POP])
  }
  const gone = async () => {
    await release()
    expect(labels()).toEqual([])
    // The two walls' own arrows are there again out of edit mode (SPEC v57 rule 26), and they are white.
    expect(ghostColours()).not.toContain(COLOR_POP)
    expect(doc().walls.n.b).toEqual({ x: 0, z: -4 })
  }

  it('on Escape, which the key then no longer takes anywhere else', async () => {
    await hold()
    let consumed = false
    await act(async () => void (consumed = emitToolKey('Escape')))
    expect(consumed).toBe(true)
    expect(ghostColours()).toEqual([])
    await gone()
    // With nothing held, Escape is left for the rest of the app.
    await act(async () => void (consumed = emitToolKey('Escape')))
    expect(consumed).toBe(false)
  })

  it('on leaving edit mode, a tool switch or a deselection', async () => {
    for (const interrupt of [
      () => useUI.getState().setEditing(false),
      () => useUI.getState().setTool('wall'),
      () => useUI.getState().setSelected([]),
    ]) {
      await hold()
      await act(async () => interrupt())
      await gone()
      await act(async () => root.unmount())
      useUI.setState({ tool: 'select', editing: true })
    }
  })

  it('when the release went unseen', async () => {
    await hold()
    await send('Move', [8, 0, 8], { buttons: 0 })
    await gone()
  })

  it('when the house changes under it', async () => {
    await hold()
    await act(async () => useHouse.getState().commit('Something else', (draft) => void (draft.customColors = ['#abcdef'])))
    await pull(CORNER, [4, 2])
    expect(ghostColours()).toEqual([])
    await release()
    expect(labels()).toEqual(['Something else'])
    expect(doc().walls.n.b).toEqual({ x: 0, z: -4 })
  })

  it('when the house changes and the pointer is let go without moving again', async () => {
    await hold()
    await act(async () => useHouse.getState().commit('Something else', (draft) => void (draft.customColors = ['#abcdef'])))
    await release()
    expect(labels()).toEqual(['Something else'])
    expect(doc().walls.n.b).toEqual({ x: 0, z: -4 })
    expect(toasts()).toEqual([])
  })

  it('when the level changes under it, even with a wall of the other level selected at the same point', async () => {
    // n and e on the ground, u upstairs, all three ending at (0, -4).
    const stacked = twoLevels(corner())
    stacked.walls.u = { ...structuredClone(stacked.walls.n), id: 'u', levelId: 'l1', a: { x: 0, z: -4 }, b: { x: 6, z: -4 } }
    await open(stacked, ['n', 'e', 'u'])
    await pressDot(CORNER)
    await pull(CORNER, [3, 2])
    expect(ghostColours()).toEqual([COLOR_POP])
    // Set directly, as nothing in the app does: the selection stays, so a dot is still at that point.
    await act(async () => useUI.setState({ activeLevelId: 'l1' }))
    expect(ghostColours()).toEqual([])
    await release()
    expect(labels()).toEqual([])
    expect(doc().walls.n.b).toEqual({ x: 0, z: -4 })
    expect(doc().walls.u.a).toEqual({ x: 0, z: -4 })
  })

  it('leaves the right and middle buttons to the camera', async () => {
    await open(corner(), ['n', 'e'])
    await send('Down', [0, WALL_HEIGHT, -4], { buttons: 2, button: 2 })
    // Not held: the dot stays white.
    expect(dots().map((d) => `#${d.material.color.getHexString()}`)).not.toContain(COLOR_POP)
    await pull(CORNER, [3, 2], { buttons: 3, button: 2 })
    expect(ghostColours()).toEqual([])
    await releaseOnWindow()
    expect(labels()).toEqual([])
  })

  it('and a release after view mode began changes nothing, the selection included', async () => {
    // Only n is selected, while the move would select both walls at the point.
    await hold(['n'])
    await act(async () =>
      useUI.setState({ viewing: { slice: 'ground', roofs: true, was: { tool: 'select', activeLevelId: 'ground', cutaway: 'up', selected: [] } } }),
    )
    await release()
    expect(labels()).toEqual([])
    expect(doc().walls.n.b).toEqual({ x: 0, z: -4 })
    expect(selectedIds()).toEqual(['n'])
  })
})

describe('a dragged dot snaps to the objects (SPEC v11 rule 2)', () => {
  beforeEach(() => useUI.setState({ objectSnap: true }))

  it('lands on another wall end in reach, not on the grid point beside it', async () => {
    await open(docWith({ n: [-6, -4, 0, -4], e: [0, -4, 0, 4], x: [3.4, -1.6, 8, -1.6] }), ['n', 'e'])
    await pressDot(CORNER)
    await pull(CORNER, [3.4, 2.4])
    await release()
    expect(doc().walls.n.b).toEqual({ x: 3.4, z: -1.6 })
    expect(doc().walls.e.a).toEqual({ x: 3.4, z: -1.6 })
  })

  it('never catches the walls that move with it', async () => {
    useUI.setState({ gridSizes: { wall: 0.25, shape: 0.5 } })
    await open(corner(), ['n', 'e'])
    await pressDot(CORNER)
    // Beside the own guide of e (x = 0) and n (z = -4): a catch on x = 0 would slide the point to (0, -1.75).
    await pull(CORNER, [0.25, 2.15])
    await release()
    expect(doc().walls.n.b).toEqual({ x: 0.25, z: -1.75 })
  })

  it('nor those that are not selected (v57): a shared corner goes as short a way as it is pulled', async () => {
    useUI.setState({ gridSizes: { wall: 0.25, shape: 0.5 }, editing: false })
    await open(corner(), ['n'])
    await pressDot(CORNER)
    await pull(CORNER, [0.25, 2.15])
    await release()
    expect(doc().walls.n.b).toEqual({ x: 0.25, z: -1.75 })
    expect(doc().walls.e.a).toEqual({ x: 0.25, z: -1.75 })
  })
})

// v57: an end pulled in a house whose other parts are made from that wall, or drawn along it.
describe('an end of a wall that others go by', () => {
  it('takes what follows the wall along, leaves the roof and the floor drawn there, and is one undo step', async () => {
    useUI.setState({ editing: false })
    const before = docWith({ s: [0, 0, 4, 0], e: [4, 0, 4, 4], n: [4, 4, 0, 4], w: [0, 4, 0, 0] })
    const nodes = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }]
    before.floors.drawn = { id: 'drawn', levelId: 'ground', nodes, height: 0, finish: DEFAULT_FINISH.floor('oak'), sideFinish: DEFAULT_FINISH.wall() }
    before.roofs.r = newRoof('r', { nodes, bulges: [0, 0, 0, 0] }, { levelId: 'ground', style: 'flat', pitchDeg: 30, pitchDegB: 30, ridgeAlongFirstEdge: true, overhang: 0.5, baseOffset: 0, slabThickness: 0.2 })
    await open(before, ['s'])
    await act(async () => useHouse.getState().commit('Follow', (draft) => void (draft.followers = { F: newFollower('F', 'wall-floor', 's', 'left') })))
    const strip = () => Object.values(doc().floors).find((floor) => floor.follower === 'F')!
    const [stored, long] = [doc(), Math.max(...strip().nodes.map(({ x }) => x))]
    await pressDot([4, 0])
    await pull([4, 0], [2, 0])
    await release()
    expect([doc().walls.s.b, doc().walls.e.a]).toEqual([{ x: 6, z: 0 }, { x: 6, z: 0 }])
    expect(Math.max(...strip().nodes.map(({ x }) => x))).toBeGreaterThan(long + 1.5)
    expect([doc().floors.drawn, doc().roofs.r]).toEqual([stored.floors.drawn, stored.roofs.r])
    expect(labels()).toEqual(['Follow', 'Move wall point'])
    await act(async () => useHouse.getState().undo())
    expect(doc()).toEqual(stored)
  })
})
