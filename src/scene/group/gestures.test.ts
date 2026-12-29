// The gestures against the real stores, with a flat stand-in for the camera: 10 px a metre, seen
// from above, and a table saying what lies under the pointer.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { cancelPlacing, movingClip, selectedClip, startPlacing } from '../../core/groupActions'
import { QUARTER_ONLY } from '../../core/group'
import type { PickTag } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { Selection, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useStickyKeys } from '../../core/stickyKeys'
import { roomSelectionAt } from '../../features/rooms/roomFinish'
import { newShape } from '../../features/shapes/shapeRules'
import { addOpening, docWith } from '../../features/walls/testDocs'
import { enterView, leaveView } from '../../features/view/view'
import { createGestures, turningRing, useGroupDrag, type Gestures, type Pointer, type Under } from './gestures'
import { ringOf, type Screen } from './math'

let gestures: Gestures
let under: Under
let clock = 0

const nothing: Under = { handle: false, tag: null, point: null }
const on = (selection: Selection): Under => ({ handle: false, tag: { selection }, point: { x: 0, z: 0 } })
const roomFloor = (point: Vec2): Under => ({ handle: false, tag: { room: { levelId: 'ground' } } as PickTag, point })
const wall = (id: string): Selection => ({ kind: 'wall', id })
const door: Selection = { kind: 'opening', id: 'door' }

/** a pointer event at a plan point in metres */
const at = (x: number, z: number, extra: Partial<Pointer> = {}): Pointer => ({
  x: x * 10,
  y: z * 10,
  button: 0,
  buttons: 1,
  shiftKey: false,
  timeStamp: (clock += 1000),
  isPrimary: true,
  ...extra,
})

const house = () => useHouse.getState()
const selected = () => useUI.getState().selected.map((s) => `${s.kind}:${s.id}`)
const select = (...picked: Selection[]) => useUI.getState().setSelected(picked)
const toasts = () => useUI.getState().toasts.map((t) => t.message)

/** press, move through the points, release; says which events were kept from the rest of the app */
function drag(from: Pointer, ...path: Pointer[]) {
  const down = gestures.down(from)
  const moves = path.map((p) => gestures.move(p))
  gestures.up({ ...(path.at(-1) ?? from), buttons: 0 })
  return { down, moves, click: gestures.click() }
}

beforeEach(() => {
  const doc = addOpening(docWith({ a: [0, 0, 4, 0], b: [0, 4, 4, 4] }), 'door', 'a', 2)
  house().load(doc)
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', selection: null, selected: [], toasts: [] })
  cancelPlacing()
  under = nothing
  gestures = createGestures({
    under: () => under,
    onPlane: ({ x, y }: Screen) => ({ x: x / 10, z: y / 10 }),
    project: ({ x, z }) => ({ x: x * 10, y: z * 10 }),
  })
})
afterEach(() => gestures.dispose())

describe('Add, the sticky Shift (SPEC v20 20c rule 4)', () => {
  afterEach(() => useStickyKeys.getState().setAdd(false))

  it('toggles an object into the selection without Shift while Add is on', () => {
    select(wall('a'))
    under = on(wall('b'))
    useStickyKeys.getState().setAdd(true)
    expect(drag(at(2, 4))).toMatchObject({ down: true, click: true })
    expect(selected()).toEqual(['wall:a', 'wall:b'])
    drag(at(2, 4))
    expect(selected()).toEqual(['wall:a'])
  })
})

describe('Shift-click', () => {
  it('adds an object to the group and takes it out again, and no one else hears it', () => {
    select(wall('a'))
    under = on(wall('b'))
    expect(drag(at(2, 4, { shiftKey: true }))).toMatchObject({ down: true, click: true })
    expect(selected()).toEqual(['wall:a', 'wall:b'])
    drag(at(2, 4, { shiftKey: true }))
    expect(selected()).toEqual(['wall:a'])
  })

  it('never adds the same room twice', () => {
    const doc = docWith({ n: [0, 0, 4, 0], e: [4, 0, 4, 3], s: [4, 3, 0, 3], w: [0, 3, 0, 0] })
    house().load(doc)
    under = roomFloor({ x: 1, z: 1 })
    drag(at(1, 1, { shiftKey: true }))
    expect(useUI.getState().selected).toMatchObject([{ kind: 'room' }])
    under = roomFloor({ x: 3, z: 2 })
    drag(at(3, 2, { shiftKey: true }))
    expect(selected()).toEqual([])
  })
})

describe('plain presses are left alone', () => {
  it('a click, on an object or on nothing', () => {
    under = on(wall('a'))
    expect(drag(at(2, 0))).toMatchObject({ down: false, click: false })
    under = nothing
    expect(drag(at(9, 9), at(9.1, 9.1))).toEqual({ down: false, moves: [false], click: false })
    expect(house().past).toHaveLength(0)
  })

  it('handles, even over a selected object', () => {
    select(wall('a'))
    under = { ...on(wall('a')), handle: true }
    expect(drag(at(2, 0), at(2, 2))).toEqual({ down: false, moves: [false], click: false })
    expect(house().past).toHaveLength(0)
  })

  it('the camera buttons', () => {
    select(wall('a'))
    under = on(wall('a'))
    expect(drag(at(2, 0, { button: 2, buttons: 2 }), at(2, 2, { buttons: 2 }))).toEqual({ down: false, moves: [false], click: false })
    expect(house().past).toHaveLength(0)
  })

  it('anything under another tool or while a group is being placed', () => {
    useUI.setState({ tool: 'wall' })
    under = on(wall('a'))
    expect(drag(at(2, 0, { shiftKey: true }))).toMatchObject({ down: false, click: false })
    useUI.setState({ tool: 'select' })
    select(wall('a'))
    startPlacing({ clip: selectedClip().clip, verb: 'Duplicate', levels: {}, leftOut: 0 })
    expect(drag(at(2, 0), at(2, 2))).toEqual({ down: false, moves: [false], click: false })
  })

  it('a single selected opening, which has its own drag', () => {
    select(door)
    under = on(door)
    expect(drag(at(2, 0), at(3, 0))).toEqual({ down: false, moves: [false], click: false })
  })

  it('the second press of a double-click on a selected object', () => {
    select(wall('a'))
    under = on(wall('a'))
    drag(at(2, 0, { timeStamp: 100 }))
    expect(drag(at(2, 0, { timeStamp: 300 }), at(2, 2, { timeStamp: 350 }))).toEqual({ down: false, moves: [false], click: false })
    expect(house().past).toHaveLength(0)
  })
})

describe('sliding', () => {
  it('moves the group by the snapped distance in one commit, with a ghost while held', () => {
    select(wall('a'), wall('b'))
    under = on(wall('a'))
    expect(gestures.down(at(2, 0))).toBe(false)
    expect(gestures.move(at(2.02, 0))).toBe(false)
    expect(gestures.move(at(3.02, 2.01))).toBe(true)
    expect(useGroupDrag.getState().drag).toMatchObject({ kind: 'slide', invalid: false, placement: { offset: { x: 1, z: 2 } } })
    gestures.up(at(3.02, 2.01, { buttons: 0 }))
    expect(gestures.click()).toBe(true)
    expect(house().past.map((e) => e.label)).toEqual(['Move 2 objects'])
    expect(house().doc.walls.a.a).toEqual({ x: 1, z: 2 })
    expect(useGroupDrag.getState().drag).toBeNull()
  })

  it('slides a single selected wall, finely with Shift', () => {
    select(wall('a'))
    under = on(wall('a'))
    drag(at(2, 0, { shiftKey: true }), at(2, 1.23, { shiftKey: true }))
    expect(house().doc.walls.a.a).toEqual({ x: 0, z: 1.23 })
    expect(selected()).toEqual(['wall:a'])
  })

  it('shows red and changes nothing where it cannot go', () => {
    select(wall('a'), wall('b'))
    under = on(wall('a'))
    gestures.down(at(2, 0))
    gestures.move(at(2, 100))
    expect(useGroupDrag.getState().drag?.invalid).toBe(true)
    gestures.up(at(2, 100, { buttons: 0 }))
    expect(house().past).toHaveLength(0)
    expect(toasts()).toHaveLength(1)
  })

  it('says why a slide past the lot edge is refused, when a member already sits on the edge, and commits nothing', () => {
    house().load({ ...house().doc, lot: { w: 30, d: 40 } })
    house().commit('Add wall', (draft) => void (draft.walls.c = { ...draft.walls.b, id: 'c', a: { x: 15, z: 0 }, b: { x: 15, z: 4 } }))
    select(wall('c'), wall('a'))
    under = on(wall('c'))
    drag(at(15, 2), at(15.5, 2), at(16, 2))
    expect(toasts()).toEqual(['Walls must stay on the lot'])
    expect(house().past.map((e) => e.label)).toEqual(['Add wall'])
    expect(house().doc.walls.c.a).toEqual({ x: 15, z: 0 })
  })

  it('commits nothing when it ends where it began', () => {
    select(wall('a'))
    under = on(wall('a'))
    drag(at(2, 0), at(2, 2), at(2.01, 0))
    expect(house().past).toHaveLength(0)
  })

  it.each([
    ['Escape or a blur', () => void gestures.cancel()],
    ['a release that went unseen', () => void gestures.move(at(2, 3, { buttons: 0 }))],
    ['a second finger', () => void gestures.down(at(2, 3, { isPrimary: false }))],
    ['a tool switch', () => useUI.getState().setTool('wall')],
    ['an undo that took the object', () => house().undo()],
  ])('is dropped, with no commit, by %s', (_, interrupt) => {
    house().commit('Add wall', (draft) => void (draft.walls.c = { ...draft.walls.b, id: 'c', a: { x: 0, z: 8 }, b: { x: 4, z: 8 } }))
    select(wall('c'))
    under = on(wall('c'))
    gestures.down(at(2, 8))
    gestures.move(at(2, 10))
    interrupt()
    expect(useGroupDrag.getState().drag).toBeNull()
    gestures.up(at(2, 10, { buttons: 0 }))
    expect(house().past.filter((e) => e.label.startsWith('Move'))).toHaveLength(0)
    // The click that follows the release is still not for the ground.
    expect(gestures.click()).toBe(true)
  })

  it('commits nothing, and keeps the redo, when an undo lands between the press and the drag', () => {
    house().commit('Add wall', (draft) => void (draft.walls.c = { ...draft.walls.b, id: 'c', a: { x: 0, z: 8 }, b: { x: 4, z: 8 } }))
    house().commit('Move wall', (draft) => void (draft.walls.b.a = { x: 0, z: 5 }))
    select(wall('c'))
    under = on(wall('c'))
    gestures.down(at(2, 8))
    house().undo()
    gestures.move(at(2, 10))
    gestures.up(at(2, 10, { buttons: 0 }))
    expect(house().doc.walls.c.a).toEqual({ x: 0, z: 8 })
    expect(house().past.map((e) => e.label)).toEqual(['Add wall'])
    expect(house().future.map((e) => e.label)).toEqual(['Move wall'])
  })

  it('does nothing for a group of openings only', () => {
    house().load(addOpening(structuredClone(house().doc), 'second', 'b', 2))
    select(door, { kind: 'opening', id: 'second' })
    under = on(door)
    expect(drag(at(2, 0), at(2, 2))).toEqual({ down: false, moves: [false], click: false })
  })
})

describe('the box', () => {
  it('draws past the slop and takes what lies wholly inside', () => {
    expect(gestures.down(at(-1, -1))).toBe(false)
    expect(gestures.move(at(5, 1))).toBe(true)
    expect(useGroupDrag.getState().box).toEqual({ left: -10, top: -10, right: 50, bottom: 10 })
    gestures.up(at(5, 1, { buttons: 0 }))
    expect(gestures.click()).toBe(true)
    expect(selected()).toEqual(['wall:a'])
    expect(useGroupDrag.getState().box).toBeNull()
  })

  it('adds with Shift held at release, replaces without', () => {
    select(wall('b'))
    drag(at(-1, -1), at(5, 1, { shiftKey: true }))
    expect(selected()).toEqual(['wall:b', 'wall:a'])
    drag(at(-1, -1), at(5, 1))
    expect(selected()).toEqual(['wall:a'])
  })

  it('clears the selection when empty, unless Shift', () => {
    select(wall('a'))
    drag(at(7, 7), at(8, 8, { shiftKey: true }))
    expect(selected()).toEqual(['wall:a'])
    drag(at(7, 7), at(8, 8))
    expect(selected()).toEqual([])
  })
})

describe('the ring', () => {
  // walls a and b: a 4 × 4 footprint about (2, 2), so the ring's radius is √8 + 0.4
  const radius = Math.hypot(4, 4) / 2 + 0.4
  const onRing = (deg: number, extra: Partial<Pointer> = {}) =>
    at(2 + radius * Math.cos((deg * Math.PI) / 180), 2 + radius * Math.sin((deg * Math.PI) / 180), extra)
  /** the first wall's ring: centre (2, 0), radius 2.4 */
  const onFirst = (extra: Partial<Pointer> = {}) => at(4.4, 0, extra)
  /** whether a drag of 2 m from this press turns; nothing is kept of it */
  const turns = (press: Pointer): boolean => {
    gestures.down(press)
    gestures.move({ ...press, y: press.y + 20 })
    const turning = useGroupDrag.getState().drag?.kind === 'turn'
    gestures.cancel()
    gestures.click()
    return turning
  }

  it('is there with Edit mode and without (v57 rule 17)', () => {
    select(wall('a'), wall('b'))
    expect(turns(onRing(0))).toBe(true)
    useUI.setState({ editing: true })
    expect(turns(onRing(0))).toBe(true)
  })

  it('is not there for a column alone, which looks the same however it is turned', () => {
    house().load({ ...house().doc, columns: { k: { id: 'k', levelId: 'ground', at: { x: 2, z: 2 }, section: 'round', width: 0.2 } as never } })
    const column: Selection = { kind: 'column', id: 'k' }
    for (const editing of [false, true]) {
      useUI.setState({ editing })
      select(column)
      expect(turningRing()).toBeNull()
      select(column, wall('a'))
      expect(turningRing()).not.toBeNull()
    }
  })

  it('is not there under another tool, in View mode, with a group in the hand or round nothing', () => {
    expect(turningRing()).toBeNull()
    select(wall('a'))
    expect(turningRing()).toMatchObject({ centre: { x: 2, z: 0 } })
    startPlacing({ clip: selectedClip().clip, verb: 'Duplicate', levels: {}, leftOut: 0 })
    expect(turningRing()).toBeNull()
    cancelPlacing()
    enterView()
    expect(turningRing()).toBeNull()
    leaveView()
    useUI.getState().setTool('wall')
    expect(turningRing()).toBeNull()
  })

  it('is not there for a door, a room, or what is hidden, locked or made by another part', () => {
    const { doc } = house()
    const roof = { id: 'r', levelId: 'ground', nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }] }
    house().load({ ...doc, floors: { f: { ...roof, id: 'f', height: 0, finish: DEFAULT_FINISH.floor('oak'), sideFinish: DEFAULT_FINISH.wall(), follower: 'x' } }, followers: { x: { id: 'x', pair: 'wall-floor', source: 'a' } } } as never)
    select(door)
    expect(turningRing()).toBeNull()
    select({ kind: 'floor', id: 'f' })
    expect(turningRing()).toBeNull()
    house().load(docWith({ n: [0, 0, 4, 0], e: [4, 0, 4, 4], s: [4, 4, 0, 4], w: [0, 4, 0, 0] }))
    const room = roomSelectionAt(house().doc, 'ground', { x: 2, z: 2 })
    expect(room).toBeDefined()
    select(room!)
    expect(turningRing()).toBeNull()
    // v57: nor has a painted one, which the house then has a record of.
    house().commit('Paint', (draft) => void (draft.rooms[room!.id] = { id: room!.id, levelId: 'ground', at: { x: 2, z: 2 }, floor: DEFAULT_FINISH.floor('tile'), ceiling: DEFAULT_FINISH.wall() } as never))
    const painted = roomSelectionAt(house().doc, 'ground', { x: 2, z: 2 })!
    expect(house().doc.rooms).toHaveProperty(painted.id)
    select(painted)
    expect(turningRing()).toBeNull()
    // Among others it goes on turning with them.
    select(painted, wall('n'))
    expect(turningRing()).not.toBeNull()
    for (const flag of ['hidden', 'locked'] as const) {
      house().load({ ...doc, walls: { ...doc.walls, a: { ...doc.walls.a, [flag]: true } } })
      useUI.setState({ selected: [wall('a')], selection: wall('a') })
      expect(turningRing()).toBeNull()
    }
  })

  it('goes with the selection: another ring is not lit from the last', () => {
    select(wall('a'))
    gestures.hover(onFirst({ buttons: 0 }))
    expect(useGroupDrag.getState().ringHover).toBe(true)
    select(wall('b'))
    expect(useGroupDrag.getState().ringHover).toBe(false)
  })

  it('drops a turn when the tool changes under it', () => {
    select(wall('a'), wall('b'))
    gestures.down(onRing(0))
    gestures.move(onRing(88))
    useUI.getState().setTool('wall')
    expect(useGroupDrag.getState().drag).toBeNull()
    gestures.up(onRing(88, { buttons: 0 }))
    expect(house().past).toHaveLength(0)
  })

  it('leaves a press on what is selected to that, but in Edit mode', () => {
    select(wall('a'))
    under = on(wall('a'))
    gestures.hover(onFirst({ buttons: 0 }))
    expect(useGroupDrag.getState().ringHover).toBe(false)
    drag(onFirst(), at(5.4, 0))
    expect(house().past.map((e) => e.label)).toEqual(['Move 1 object'])
    house().undo()
    select(wall('a'))
    useUI.setState({ editing: true })
    expect(turns(onFirst())).toBe(true)
  })

  // Only a press that travels turns: any other is a click on what is under the ring, as if there were none.
  describe.each([['without Edit mode', false], ['in Edit mode', true]])('over another thing, %s', (_, editing) => {
    beforeEach(() => {
      useUI.setState({ editing })
      select(wall('a'))
      under = on(wall('b'))
    })

    it('leaves a click to that, also one that jitters', () => {
      expect(drag(onFirst())).toEqual({ down: false, moves: [], click: false })
      expect(drag(onFirst(), at(4.6, 0))).toEqual({ down: false, moves: [false], click: false })
      expect(house().past).toHaveLength(0)
    })

    it('turns by a drag, whose click is nobody else’s', () => {
      expect(drag(onFirst(), at(2, 2.4))).toEqual({ down: false, moves: [true], click: true })
      expect(house().past.map((e) => e.label)).toEqual(['Rotate 1 object'])
    })

    it('has no part in a press with Shift: a click adds, and a drag from bare ground draws the box', () => {
      expect(drag(onFirst({ shiftKey: true }))).toMatchObject({ down: true, click: true })
      expect(selected()).toEqual(['wall:a', 'wall:b'])
      select(wall('b'))
      // the second wall's ring: centre (2, 4), radius 2.4
      under = nothing
      gestures.down(at(4.4, 4, { shiftKey: true }))
      gestures.move(at(-1, -1, { shiftKey: true }))
      expect(useGroupDrag.getState()).toMatchObject({ drag: null, box: { left: -10, right: 44 } })
      gestures.up(at(-1, -1, { shiftKey: true, buttons: 0 }))
      expect(selected()).toEqual(['wall:b', 'wall:a'])
      expect(house().past).toHaveLength(0)
    })

    it('is not lit with Shift held', () => {
      gestures.hover(onFirst({ buttons: 0 }))
      expect(useGroupDrag.getState().ringHover).toBe(true)
      gestures.hover(onFirst({ buttons: 0, shiftKey: true }))
      expect(useGroupDrag.getState().ringHover).toBe(false)
    })
  })

  it('of a shape takes its own press, but not one with Shift', () => {
    house().load({ ...house().doc, shapes: { s: newShape('s', 'ground', 'box', 'solid', { x: 2, z: 2 }) } })
    select({ kind: 'shape', id: 's' })
    under = { ...on(wall('b')), ring: true }
    expect(drag(at(3, 2), at(3, 4))).toEqual({ down: false, moves: [false], click: false })
    expect(drag(at(3, 2, { shiftKey: true }))).toMatchObject({ down: true, click: true })
    expect(selected()).toEqual(['shape:s', 'wall:b'])
  })

  it('is taken within 6 px of its line, no farther: beside it a press is what it was', () => {
    select(wall('a'))
    expect(turns(at(4.4 + 0.5, 0))).toBe(true)
    expect(turns(at(4.4 + 0.7, 0))).toBe(false)
  })

  it('turns the group in 15° steps about its centre, one commit', () => {
    select(wall('a'), wall('b'))
    expect(gestures.down(onRing(0))).toBe(false)
    expect(gestures.move(onRing(88))).toBe(true)
    expect(useGroupDrag.getState().drag).toMatchObject({ kind: 'turn', degrees: 90, invalid: false })
    gestures.up(onRing(88, { buttons: 0 }))
    expect(gestures.click()).toBe(true)
    expect(house().past.map((e) => e.label)).toEqual(['Rotate 2 objects'])
    expect(house().doc.walls.a.a).toEqual({ x: 4, z: 0 })
  })

  it('is there for a single object, and turns freely with Shift', () => {
    select(wall('a'))
    // one 4 m wall: centre (2, 0), radius 2.4
    drag(at(4.4, 0), at(2 + 2.4 * Math.cos(0.5), 2.4 * Math.sin(0.5), { shiftKey: true }))
    expect(house().past.map((e) => e.label)).toEqual(['Rotate 1 object'])
    expect(house().doc.walls.a.b.z).toBeCloseTo(2 * Math.sin((28.6 * Math.PI) / 180), 3)
  })

  it('turns a platform with what stands on it, as the release leaves it', () => {
    const doc = house().doc
    const nodes = [{ x: 0, z: 1 }, { x: 3, z: 1 }, { x: 3, z: 3 }, { x: 0, z: 3 }]
    house().load({
      ...doc,
      walls: {},
      openings: {},
      floors: { f: { id: 'f', levelId: 'ground', nodes, height: 0.4, finish: DEFAULT_FINISH.floor('paving'), sideFinish: DEFAULT_FINISH.wall() } },
      railings: { r: { id: 'r', levelId: 'ground', nodes: [{ x: 1, z: 1.2 }, { x: 2, z: 1.2 }], base: 0.4, kind: 'bars', height: 1, finish: DEFAULT_FINISH.steel() } },
    })
    select({ kind: 'floor', id: 'f' })
    const { centre, radius } = ringOf(house().doc, movingClip(house().doc, useUI.getState().selected))!
    const round = (degrees: number) => at(centre.x + radius * Math.cos((degrees * Math.PI) / 180), centre.z + radius * Math.sin((degrees * Math.PI) / 180))
    gestures.down(round(0))
    gestures.move(round(88))
    const { drag: held } = useGroupDrag.getState()
    expect(held?.clip.railings).toHaveLength(1)
    const { floors, railings } = held!.landed!.doc
    gestures.up({ ...round(88), buttons: 0 })
    expect(house().doc.floors).toEqual(floors)
    expect(house().doc.railings).toEqual(railings)
    expect(railings.r.nodes[0].x).toBeCloseTo(railings.r.nodes[1].x)
  })

  it('turns a group with a square column in quarter turns, and says so once', () => {
    house().load({ ...house().doc, columns: { k: { id: 'k', levelId: 'ground', at: { x: 2, z: 2 }, section: 'square', width: 0.2 } as never } })
    select(wall('a'), wall('b'), { kind: 'column', id: 'k' })
    gestures.down(onRing(0))
    gestures.move(onRing(30))
    expect(useGroupDrag.getState().drag).toMatchObject({ degrees: 0 })
    gestures.move(onRing(60))
    expect(useGroupDrag.getState().drag).toMatchObject({ degrees: 90 })
    expect(toasts()).toEqual([QUARTER_ONLY])
  })

  it('commits nothing for no turn, and Escape drops it', () => {
    select(wall('a'), wall('b'))
    drag(onRing(0), onRing(40), onRing(3))
    gestures.down(onRing(0))
    gestures.move(onRing(90))
    expect(gestures.cancel()).toBe(true)
    gestures.up(onRing(90, { buttons: 0 }))
    expect(house().past).toHaveLength(0)
    expect(gestures.cancel()).toBe(false)
  })

  it('commits nothing, and keeps the redo, when an undo lands between the press and the turn', () => {
    house().commit('Add wall', (draft) => void (draft.walls.c = { ...draft.walls.b, id: 'c', a: { x: 0, z: 8 }, b: { x: 4, z: 8 } }))
    select(wall('a'), wall('b'))
    gestures.down(onRing(0))
    house().undo()
    gestures.move(onRing(88))
    gestures.up(onRing(88, { buttons: 0 }))
    expect(house().doc.walls.a.a).toEqual({ x: 0, z: 0 })
    expect(house().future.map((e) => e.label)).toEqual(['Add wall'])
  })

  it('lights up under the pointer', () => {
    select(wall('a'), wall('b'))
    gestures.hover(onRing(45, { buttons: 0 }))
    expect(useGroupDrag.getState().ringHover).toBe(true)
    gestures.hover(at(2, 2, { buttons: 0 }))
    expect(useGroupDrag.getState().ringHover).toBe(false)
  })

  it('leaves a lone piece of furniture its own drag there too', () => {
    house().load({ ...house().doc, furniture: { k: { id: 'k', kind: 'coffee-table', levelId: 'ground', at: { x: 2, z: 2 }, rotationDeg: 0, width: 0.8, depth: 0.8, height: 0.4 } } })
    const table: Selection = { kind: 'furniture', id: 'k' }
    select(table)
    const { x, z } = { x: 2 + Math.hypot(0.4, 0.4) + 0.4, z: 2 }
    under = nothing
    expect(turns(at(x, z))).toBe(true)
    under = on(table)
    expect(drag(at(x, z), at(2, 3))).toEqual({ down: false, moves: [false], click: false })
  })

  it('yields to a handle lying over it', () => {
    select(wall('a'), wall('b'))
    under = { ...nothing, handle: true }
    expect(turns(onRing(0))).toBe(false)
  })
})
