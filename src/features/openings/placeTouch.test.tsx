// Taps without hover for openings (SPEC v20 20c rule 7): a finger's tap on a wall places the opening where it taps;
// a press then drag along the wall shows the ghost under the finger and places on release, once. A mouse still places
// by its click alone.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onWindow } from '../../core/fingerTestKit'
import { forgetFingers, initPointerKind, useLastPointer } from '../../core/pointer'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { docWith } from '../walls/testDocs'
import { mountScene, type Rig, type World } from '../walls/testRig'
import { WallsLayer } from '../walls/WallsLayer'
import { useOpeningGhost } from './ghostStore'
import { OpeningsLayer } from './OpeningsLayer'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null, Edges: () => null }))

let rig: Rig
let stop = () => {}
const openings = () => Object.values(useHouse.getState().doc.openings)
/** a point on the wall's top, along it from its west end at x = -6 */
const onWall = (x: number): World => [x, 2.99, 0]
const lift = () => act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0, pointerType: useLastPointer.getState().kind })))

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  stop = initPointerKind(window)
  useHouse.getState().load(docWith({ w: [-6, 0, 6, 0] }))
  useUI.setState({ tool: 'opening', activeLevelId: 'ground', selection: null, selected: [], cutaway: 'up', toasts: [] })
  useUI.getState().setOpeningPreset('windowSmall')
  rig = await mountScene(<><WallsLayer /><OpeningsLayer /></>)
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  stop()
  forgetFingers()
  useLastPointer.setState({ kind: 'mouse' })
  vi.unstubAllGlobals()
})

describe('the opening tool under a finger', () => {
  it('shows the ghost from the press and places one opening at a tap', async () => {
    useLastPointer.setState({ kind: 'touch' })
    onWindow('pointerdown', 1)
    await rig.send('Down', onWall(2), 1)
    expect(useOpeningGhost.getState().ghost).not.toBeNull()
    // The canvas hears the release, then the window, then the click comes.
    await rig.send('Up', onWall(2))
    await act(async () => onWindow('pointerup', 1))
    await rig.send('Click', onWall(2))
    expect(openings()).toHaveLength(1)
    expect(openings()[0].offset).toBeCloseTo(8, 0)
    expect(useOpeningGhost.getState().ghost).toBeNull()
  })

  it('places where a dragged finger lifts', async () => {
    useLastPointer.setState({ kind: 'touch' })
    onWindow('pointerdown', 1)
    await rig.send('Down', onWall(-3), 1)
    await rig.send('Move', onWall(0), 1)
    await rig.send('Move', onWall(3), 1)
    // A drag gives no click: the release places.
    await rig.send('Up', onWall(3))
    await act(async () => onWindow('pointerup', 1))
    expect(openings()).toHaveLength(1)
    expect(openings()[0].offset).toBeCloseTo(9, 0)
    expect(useOpeningGhost.getState().ghost).toBeNull()
  })

  it('keeps the mouse as it was: a drag places nothing, a click places one', async () => {
    await rig.send('Down', onWall(-3), 1)
    await rig.send('Move', onWall(3), 1)
    await rig.send('Up', onWall(3))
    await lift()
    expect(openings()).toHaveLength(0)
    await rig.click(onWall(3))
    expect(openings()).toHaveLength(1)
  })
})
