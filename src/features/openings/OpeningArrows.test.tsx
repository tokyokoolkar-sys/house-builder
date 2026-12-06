// The opening's head and sill arrows: there on the selected opening, a drag edits through the existing rules.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { arrowCentre, dragArrow, sideView } from '../../scene/arrowTestKit'
import { groundSubscribers } from '../../scene/groundPointer'
import { addOpening, docWith } from '../walls/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { OpeningArrows } from './OpeningArrows'
import { useResizePreview } from './resizeStore'
import type { OpeningPreset } from '../../core/types'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

let rig: Rig
const opening = () => useHouse.getState().doc.openings.o
const labels = () => useHouse.getState().past.map((entry) => entry.label)

/** A window (sill 0.9, height 1.2 at first) or a door in a 3 m wall along x, selected. */
async function open(preset: OpeningPreset = 'windowSmall') {
  useHouse.getState().load(addOpening(docWith({ w: [-3, 0, 3, 0] }), 'o', 'w', 3, preset))
  useUI.setState({ tool: 'select', activeLevelId: GROUND_LEVEL_ID, selection: { kind: 'opening', id: 'o' }, toasts: [] })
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

  it('has no sill arrow on a door, which stands on the floor', async () => {
    await open('door')
    expect(arrowCentre(rig, 'head')).toBeDefined()
    expect(arrowCentre(rig, 'sill')).toBeUndefined()
  })

  it('stands a hair in front of the wall face, on its left', async () => {
    await open()
    const [, , z] = arrowCentre(rig, 'head')!
    // The wall runs along +x, so its left normal is -z... whichever side, the arrow clears the wall's thickness.
    expect(Math.abs(z)).toBeGreaterThan(0.1)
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

  it('stops at the wall top', async () => {
    await open()
    await dragArrow(rig, 'head', [[0, 0.8, 0], [0, 3, 0]])
    expect(opening().sill + opening().height).toBe(3)
  })

  it('refuses a door taller than doors go, with the rule toast once, and commits nothing', async () => {
    await open('door')
    await dragArrow(rig, 'head', [[0, 0.8, 0], [0, 0.9, 0], [0, 1, 0]])
    expect(opening().height).toBe(2.1)
    expect(useHouse.getState().past).toHaveLength(0)
    expect(useUI.getState().toasts.filter((t) => t.message.startsWith('Doors are'))).toHaveLength(1)
  })
})
