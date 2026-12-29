// The opening's head and sill arrows: there on the selected opening, a drag edits through the existing rules.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOOR_MAX_HEIGHT, GROUND_LEVEL_ID, WALL_THICKNESS } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { arrowCentre, dragArrow, sideView } from '../../scene/arrowTestKit'
import { groundSubscribers } from '../../scene/groundPointer'
import { wallLeftNormalAt, wallPointAt } from '../walls'
import { addOpening, docWith } from '../walls/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { OpeningArrows } from './OpeningArrows'
import { FRAME_DEPTH } from './openingModel'
import { isResized, showSizes, useResizePreview } from './resizeStore'
import type { OpeningPreset } from '../../core/types'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

let rig: Rig
const opening = () => useHouse.getState().doc.openings.o
const labels = () => useHouse.getState().past.map((entry) => entry.label)

/** A window (sill 0.9, height 1.2 at first) or a door in a 3 m wall along x, selected. */
async function open(preset: OpeningPreset = 'windowSmall', bulge = 0, active = GROUND_LEVEL_ID, wallHeight?: number) {
  const doc = addOpening(docWith({ w: [-3, 0, 3, 0] }), 'o', 'w', 3, preset)
  doc.walls.w.bulge = bulge
  if (wallHeight) doc.walls.w.height = wallHeight
  doc.levels.push({ id: 'l1', height: 3 })
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', activeLevelId: active, selection: { kind: 'opening', id: 'o' }, toasts: [] })
  rig = await mountScene(<OpeningArrows />)
  sideView(rig)
}

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  useResizePreview.setState({ preview: null })
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('OpeningArrows', () => {
  it('has a head arrow and, for a window, a sill arrow', async () => {
    await open()
    expect(arrowCentre(rig, 'head')).toBeDefined()
    expect(arrowCentre(rig, 'sill')).toBeDefined()
  })

  it('has them on a window a level below the active one, and raises it from there (SPEC v44 E1)', async () => {
    await open('windowSmall', 0, 'l1')
    expect(arrowCentre(rig, 'head')).toBeDefined()
    expect(arrowCentre(rig, 'sill')).toBeDefined()
    const { height } = opening()
    await dragArrow(rig, 'head', [[0, 0.8, 0], [0, 0.5, 0]])
    expect(opening().height).toBeCloseTo(height + 0.5)
  })

  it('has none on a window on a level above the active one, which is not drawn', async () => {
    const doc = addOpening(docWith({ w: [-3, 0, 3, 0] }), 'o', 'w', 3, 'windowSmall')
    doc.levels.push({ id: 'l1', height: 3 })
    doc.walls.w.levelId = 'l1'
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', activeLevelId: GROUND_LEVEL_ID, selection: { kind: 'opening', id: 'o' }, toasts: [] })
    rig = await mountScene(<OpeningArrows />)
    expect(arrowCentre(rig, 'head')).toBeUndefined()
  })

  it('has no sill arrow on a door, which stands on the floor', async () => {
    await open('door')
    expect(arrowCentre(rig, 'head')).toBeDefined()
    expect(arrowCentre(rig, 'sill')).toBeUndefined()
  })

  it('stands in front of the wall face, on its left, clear of its thickness', async () => {
    await open()
    const [x, , z] = arrowCentre(rig, 'head')!
    // The wall runs along +x, so its left is -z.
    expect(x).toBeCloseTo(0)
    expect(z).toBeLessThan(-WALL_THICKNESS / 2)
    expect(z).toBeCloseTo(-FRAME_DEPTH / 2 - 0.03)
  })

  it('stands in front of the arc, not of the chord, on a curved wall', async () => {
    await open('windowSmall', 0.4)
    const wall = useHouse.getState().doc.walls.w
    const on = wallPointAt(wall, 3)
    const left = wallLeftNormalAt(wall, 3)
    const [x, , z] = arrowCentre(rig, 'head')!
    expect(Math.hypot(x - on.x, z - on.z)).toBeCloseTo(FRAME_DEPTH / 2 + 0.03)
    expect((x - on.x) * left.x + (z - on.z) * left.z).toBeGreaterThan(0)
  })

  it('raises the head and keeps the sill, in one commit', async () => {
    await open()
    const { sill, height } = opening()
    await dragArrow(rig, 'head', [[0, 0.8, 0], [0, 0.5, 0]])
    expect(opening().sill).toBe(sill)
    expect(opening().height).toBeCloseTo(height + 0.5)
    expect(labels()).toHaveLength(1)
  })

  it('lowers the sill and keeps the head, so the window grows downward', async () => {
    await open()
    const head = opening().sill + opening().height
    await dragArrow(rig, 'sill', [[0, -0.8, 0], [0, -0.5, 0]])
    // From 1.2 m, pulled 0.5 m down.
    expect(opening().sill).toBeCloseTo(0.7)
    expect(opening().sill + opening().height).toBeCloseTo(head)
  })

  it('has one where an arch springs, which pulled down makes it rise more', async () => {
    await open()
    expect(arrowCentre(rig, 'rise')).toBeUndefined()
    await rig.unmount()
    await open()
    await act(async () => {
      const doc = structuredClone(useHouse.getState().doc)
      Object.assign(doc.openings.o, { shape: 'arch', rise: 0.1, width: 1.2, height: 1.2, sill: 0.9 })
      useHouse.getState().load(doc)
      useUI.setState({ selection: { kind: 'opening', id: 'o' } })
    })
    await dragArrow(rig, 'rise', [[0, -0.8, 0], [0, -0.3, 0]])
    expect(opening()).toMatchObject({ rise: 0.4, width: 1.2, height: 1.2, sill: 0.9 })
    expect(labels()).toHaveLength(1)
    await dragArrow(rig, 'rise', [[0, -0.8, 0], [0, -2, 0]])
    expect(opening().rise).toBe(0.6)
  })

  describe('of several, on the one selected last (SPEC v57 rule 26)', () => {
    const heights = () => ['o', 'p', 'q'].map((id) => useHouse.getState().doc.openings[id].height)
    async function openThree() {
      const doc = docWith({ w: [-6, 0, 6, 0] })
      addOpening(doc, 'o', 'w', 6, 'windowSmall')
      addOpening(doc, 'p', 'w', 2, 'windowTall')
      addOpening(doc, 'q', 'w', 10, 'windowSmall')
      Object.assign(doc.openings.o, { height: 0.8, sill: 1 })
      Object.assign(doc.openings.p, { height: 1.6, sill: 0.9 })
      Object.assign(doc.openings.q, { height: 1, sill: 1 })
      useHouse.getState().load(doc)
      useUI.setState({ tool: 'select', activeLevelId: GROUND_LEVEL_ID, toasts: [] })
      useUI.getState().setSelected(['p', 'q', 'o'].map((id) => ({ kind: 'opening', id })))
      rig = await mountScene(<OpeningArrows />)
      sideView(rig)
    }

    it('changes all by as much, each from its own size, in one step', async () => {
      await openThree()
      await dragArrow(rig, 'head', [[0, 0.8, 0], [0, 0.3, 0]])
      expect(heights()).toEqual([1.1, 1.9, 1.3])
      expect(labels()).toEqual(['Resize doors and windows'])
    })

    it('shows them all while it is held', async () => {
      await openThree()
      await act(async () => void showSizes(['p', 'q', 'o'], 'o', { spec: { ...useHouse.getState().doc.openings.o, height: 1 }, offset: 6 }, (own) => ({ spec: { ...own, height: own.height + 0.2 }, offset: own.offset })))
      const { preview } = useResizePreview.getState()
      expect(['p', 'q', 'o', 'w'].map((id) => isResized(preview, id))).toEqual([true, true, true, false])
      expect(preview!.also!.map(({ id, height }) => [id, height])).toEqual([['p', 1.8], ['q', 1.2]])
    })

    it('stops for all where the first can go no further, and says so once', async () => {
      await openThree()
      // The tall one reaches the wall's top half a metre up; the others had more room.
      await dragArrow(rig, 'head', [[0, 0.8, 0], [0, 0.9, 0], [0, 1, 0]])
      expect(heights()).toEqual([1.3, 2.1, 1.5])
      expect(useUI.getState().toasts).toHaveLength(1)
    })
  })

  it('stops at the wall top', async () => {
    await open()
    await dragArrow(rig, 'head', [[0, 0.8, 0], [0, 3, 0]])
    expect(opening().sill + opening().height).toBe(3)
  })

  it('stops a door at the top of its wall, where that is lower (SPEC v56 rule 17)', async () => {
    await open('door')
    await dragArrow(rig, 'head', [[0, 1.2, 0], [0, 1.3, 0], [0, 1.4, 0]])
    expect(opening().height).toBe(3)
  })

  it('stops a door at the tallest doors go, with the rule toast once', async () => {
    await open('door', 0, GROUND_LEVEL_ID, 5)
    await dragArrow(rig, 'head', [[0, 2.2, 0], [0, 2.3, 0], [0, 2.4, 0]])
    expect(opening().height).toBe(DOOR_MAX_HEIGHT)
    expect(useHouse.getState().past).toHaveLength(1)
    expect(useUI.getState().toasts.filter((t) => t.message.startsWith('Doors are'))).toHaveLength(1)
  })
})
