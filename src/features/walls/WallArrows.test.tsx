// The wall's height arrow: there on the selected wall, drags through setWallHeight, refuses like the card.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { wallBaseMax, wallTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { arrowCentre, dragArrow, sideView } from '../../scene/arrowTestKit'
import { WallArrows } from './WallArrows'
import { addOpening, docWith } from './testDocs'
import { wallHeightProblem } from './wallHeight'
import { mountScene, type Rig } from './testRig'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

let rig: Rig
const wall = () => useHouse.getState().doc.walls.w
const labels = () => useHouse.getState().past.map((entry) => entry.label)

/** Ground 3 m under a level of 2.7 m, wall `w` along z = 0 on the ground. */
function house() {
  const doc = docWith({ w: [-3, 0, 3, 0] })
  doc.levels.push({ id: 'l1', height: 2.7 })
  return doc
}

async function open(doc = house(), tool: 'select' | 'wall' = 'select') {
  useHouse.getState().load(doc)
  useUI.setState({ tool, activeLevelId: GROUND_LEVEL_ID, selection: { kind: 'wall', id: 'w' }, toasts: [] })
  rig = await mountScene(<WallArrows />)
  sideView(rig)
}

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('WallArrows', () => {
  it('shows an up arrow on the selected wall, on its top a quarter of the way along', async () => {
    await open()
    // The 6 m wall runs from x -3: a quarter along is x -1.5, clear of the bend handle in the middle.
    // The hit box is a metre long from the tail, so its centre is half a metre above the wall top.
    expect(arrowCentre(rig, 'height')).toEqual([-1.5, 3.5, 0])
  })

  it('shows nothing under another tool, or with no wall selected', async () => {
    await open(house(), 'wall')
    expect(arrowCentre(rig, 'height')).toBeUndefined()
  })

  it('raises the wall by the distance dragged, snapped, in one undo step', async () => {
    await open()
    await dragArrow(rig, 'height', [[0, 0.6, 0], [0, 1.02, 0]])
    expect(wall().height).toBe(4)
    expect(labels()).toEqual(['Wall height'])
  })

  it('stops at the top of the stack', async () => {
    await open()
    await dragArrow(rig, 'height', [[0, 4, 0], [0, 9, 0]])
    // The top of the stack is a level top: the wall then follows that level.
    expect(wall()).toMatchObject({ heightTo: 'l1' })
  })

  it('stops over an opening, and says so once', async () => {
    const doc = addOpening(house(), 'o', 'w', 3, 'windowSmall')
    doc.walls.w.height = 4.5
    doc.openings.o.sill = 2
    doc.openings.o.height = 1.2
    await open(doc)
    await dragArrow(rig, 'height', [[0, -0.8, 0], [0, -1, 0], [0, -1.4, 0]])
    // The window's head is at 3.2 m: anything lower is refused, so the drag walks down to 3.2 and stops.
    expect(wall().height).toBe(3.2)
    expect(useUI.getState().toasts.filter((t) => t.message.startsWith('An opening reaches'))).toHaveLength(1)
  })
})

// v57 (SPEC v57 rule 16): how high the wall stands, by the card's own rules.
describe('the arrow for where the wall stands', () => {
  const messages = () => useUI.getState().toasts.map((t) => t.message)
  /** Pulls it by `up` metres, in steps small enough to be held to the last place that is allowed. */
  const pullUp = (up: number) => dragArrow(rig, 'stands', Array.from({ length: 10 }, (_, i): [number, number, number] => [0, (up * (i + 1)) / 10, 0]))

  it('is at its foot, three quarters of the way along', async () => {
    await open()
    // Its middle is a little over the foot: 26 of its 40 px, a metre here before a frame has sized it.
    expect(arrowCentre(rig, 'stands')).toEqual([1.5, 0.65, 0])
  })

  it('lifts the foot in steps of 5 cm and leaves the top, in one undo step', async () => {
    await open()
    const top = wallTop(useHouse.getState().doc, wall())
    await pullUp(1.03)
    expect(wall().base).toBe(1.05)
    expect(wallTop(useHouse.getState().doc, wall())).toBe(top)
    expect(labels()).toEqual(['Stands at'])
  })

  it('goes no higher than the card lets it', async () => {
    await open()
    await pullUp(5)
    expect(wall().base).toBe(wallBaseMax(useHouse.getState().doc, wall()))
    expect(messages()).toEqual([])
  })

  it('is not there on a hidden or a locked wall', async () => {
    for (const flag of ['hidden', 'locked'] as const) {
      const doc = house()
      doc.walls.w[flag] = true
      await open(doc)
      expect(arrowCentre(rig, 'stands')).toBeUndefined()
      await rig.unmount()
    }
    await open()
  })

  it('goes no lower than the floor, and commits nothing when it is let go where it began', async () => {
    await open()
    await pullUp(-1)
    await dragArrow(rig, 'stands', [[0, 0.5, 0], [0, 0, 0]])
    expect(wall().base).toBeUndefined()
    expect(labels()).toEqual([])
  })

  it('stops where a window would stick out of the top, and says so once', async () => {
    await open(addOpening(house(), 'o', 'w', 3, 'windowSmall'))
    const { sill, height } = useHouse.getState().doc.openings.o
    await pullUp(2.4)
    expect(wall().base).toBeCloseTo(3 - sill - height, 6)
    expect(messages()).toEqual(['A door or window would stick out of the top'])
  })
})

describe('a wall 0.3 m long (v57)', () => {
  it('keeps its height arrow, over its ends', async () => {
    await open(docWith({ w: [0, 0, 0.3, 0] }))
    expect(arrowCentre(rig, 'height')?.[1]).toBeCloseTo(3.5 + 0.65, 6)
  })
})

describe('wallHeightProblem', () => {
  it('names the opening that reaches higher, and is null when the wall would still clear it', () => {
    const doc = addOpening(house(), 'o', 'w', 3, 'windowSmall')
    doc.openings.o.sill = 2
    doc.openings.o.height = 0.9
    expect(wallHeightProblem(doc, 'w', 3)).toBeNull()
    doc.walls.w.height = 4
    expect(wallHeightProblem(doc, 'w', 3)).toBeNull()
  })
})

describe('a hidden or locked wall (SPEC v14 rules 6 and 14)', () => {
  it('shows its arrows while it is shown', async () => {
    await open()
    expect(arrowCentre(rig, 'height')).toBeDefined()
  })

  it('draws no arrows once it is hidden, even while it is selected', async () => {
    const doc = house()
    doc.walls.w.hidden = true
    await open(doc)
    expect(arrowCentre(rig, 'height')).toBeUndefined()
  })

  it('draws no arrows once it is locked, and so offers no drag', async () => {
    const doc = house()
    doc.walls.w.locked = true
    await open(doc)
    expect(arrowCentre(rig, 'height')).toBeUndefined()
  })
})
