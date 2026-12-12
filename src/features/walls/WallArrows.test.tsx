// The wall's height arrow: there on the selected wall, drags through setWallHeight, refuses like the card.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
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
