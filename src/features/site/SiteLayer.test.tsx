// v57 (SPEC v57 rules 13 and 22): what stands on the ground while Garden is in the hand, and a click on the street with an empty one. The camera
// looks straight down: the lot is 24 m wide and deep, and a street lies 12 to 22 m from its middle.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LOT_MAX } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { fingerEvent } from '../../core/fingerTestKit'
import { notePointer, useLastPointer } from '../../core/pointer'
import { useHouse } from '../../core/store'
import type { StreetSide } from '../../core/types'
import { useUI } from '../../core/ui'
import { SelectLayer } from '../../hud/SelectLayer'
import { arrowCentre, dragArrow, heldNumbers, numberOf } from '../../scene/arrowTestKit'
import { groundSubscribers } from '../../scene/groundPointer'
import { pressEscape, takePart, useBar } from '../bar/barStore'
import { barThing } from '../bar/barThing'
import { removeHeld } from '../bar/held'
import { thingRecord } from '../bar/kinds'
import { pickNew } from '../bar/looks'
import { enterView, leaveView } from '../view/view'
import { docWith } from '../walls/testDocs'
import { mountScene, isMesh, type Rig, type World } from '../walls/testRig'
import { useGarden } from './gardenHand'
import { useHeldStreet } from './heldStreet'
import { SiteLayer } from './SiteLayer'
import { putStreet } from './streetEdit'
import { useStreetHand } from './streetHand'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

let rig: Rig
const ui = () => useUI.getState()
const streets = () => useHouse.getState().doc.site.context?.streets ?? []
const lit = () => useStreetHand.getState().side
const history = () => useHouse.getState().past.map(({ label }) => label)
const SIDES: Record<StreetSide, World> = { top: [3, 0, -17], right: [17, 0, 3], bottom: [-3, 0, 17], left: [-17, 0, -3] }

async function point(at: World) {
  await rig.send('Move', at)
  await rig.frame()
}

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  ui().setTool('select')
  useHouse.getState().load(emptyDoc())
  useUI.setState({ editing: false, viewing: null, cameraMode: 'orbit', activeLevelId: 'ground', toasts: [] })
  useGarden.setState({ look: 'ground:lawn', fence: null })
  rig = await mountScene(<><SelectLayer /><SiteLayer /></>, { width: 1000, height: 1000 })
  const camera = rig.camera()
  camera.position.set(0, 60, 0)
  camera.updateMatrixWorld()
  await rig.frame()
})
afterEach(async () => {
  leaveView()
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('a street in the hand', () => {
  beforeEach(() => act(async () => pickNew('garden', 'street:dutch')))

  it('lights the side under the pointer, on the lot and off it, and none once the pointer is gone', async () => {
    expect(lit()).toBeNull()
    for (const [side, at] of Object.entries(SIDES)) {
      await point(at)
      expect(lit()).toBe(side)
      await point(at.map((v) => v * 0.4) as World)
      expect(lit()).toBe(side)
    }
    // Beyond the end of the streets.
    await point([0, 0, 55])
    expect(lit()).toBeNull()
    await point(SIDES.top)
    await act(async () => ui().setTool('select'))
    expect(lit()).toBeNull()
  })

  it('a click puts it there and one more takes it away; dark after each until the pointer has been elsewhere', async () => {
    await point(SIDES.right)
    await rig.click(SIDES.right)
    await rig.frame()
    expect([streets(), lit(), ui().tool]).toEqual([['right'], null, 'site'])
    await point([16, 0, 0])
    expect(lit()).toBeNull()
    await point(SIDES.top)
    await point(SIDES.right)
    expect(lit()).toBe('right')
    await rig.click(SIDES.right)
    expect([streets(), history()]).toEqual([[], ['Street', 'Street']])
  })

  it('a finger lights the side for as long as it is down', async () => {
    notePointer(fingerEvent('pointerdown', 1) as PointerEvent)
    await rig.send('Down', SIDES.left, 1)
    await rig.frame()
    expect(lit()).toBe('left')
    await rig.send('Up', SIDES.left)
    await rig.send('Click', SIDES.left)
    await rig.frame()
    expect([streets(), lit()]).toEqual([['left'], null])
    useLastPointer.setState({ kind: 'mouse' })
  })

  it('shows the whole ground of one it puts there, and the edge alone of one it takes away', async () => {
    const filled = () => rig.find(isMesh).filter(({ geometry }) => geometry.type === 'PlaneGeometry').length
    const before = filled()
    await point(SIDES.right)
    expect(filled()).toBe(before + 1)
    await rig.click(SIDES.right)
    await point(SIDES.top)
    await point(SIDES.right)
    expect([lit(), filled()]).toEqual(['right', before])
    // Another street in the hand does not take this one away: it turns it into itself.
    await act(async () => pickNew('garden', 'street:village'))
    await point(SIDES.right)
    expect(filled()).toBe(before + 1)
  })
})

describe('the lot’s arrows', () => {
  const lot = () => useHouse.getState().doc.lot!
  it('are there while Garden is in the hand, whatever lays its things, and not in Elevation', async () => {
    expect(arrowCentre(rig, 'width')).toBeUndefined()
    for (const look of ['ground:lawn', 'fence:wire', 'plant:hedge', 'street:suburb'] as const) {
      await act(async () => pickNew('garden', look))
      expect([look, arrowCentre(rig, 'width')?.[0], arrowCentre(rig, 'depth')?.[2]]).toEqual([look, expect.closeTo(12, -1), expect.closeTo(12, -1)])
    }
    await act(async () => useUI.setState({ cameraMode: 'elevation' }))
    expect(arrowCentre(rig, 'width')).toBeUndefined()
    await act(async () => useUI.setState({ cameraMode: 'orbit' }))
    await act(async () => takePart('wall'))
    expect(arrowCentre(rig, 'width')).toBeUndefined()
  })

  it('widen it on both sides by the pull, in steps of half a metre and one step to undo, with its street built once', async () => {
    await act(async () => takePart('garden'))
    await rig.frame()
    expect([numberOf('width').reads(), numberOf('depth').reads()]).toEqual(['Lot width 24.00 m', 'Lot depth 24.00 m'])
    const from = arrowCentre(rig, 'width')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0] + 1.1, 0, from[2]], 1)
    expect([lot(), heldNumbers(), arrowCentre(rig, 'width')![0] - from[0]]).toEqual([{ w: 24, d: 24 }, ['Lot width 26.00 m'], expect.closeTo(1, 6)])
    await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
    expect([lot(), history()]).toEqual([{ w: 26, d: 24 }, ['Lot size']])
    await dragArrow(rig, 'depth', [[0, 0, -2]])
    expect([lot(), history()]).toEqual([{ w: 26, d: 20 }, ['Lot size', 'Lot size']])
  })

  it('go to the half metres from a lot that is off them', async () => {
    await act(async () => useHouse.getState().load({ ...emptyDoc(), lot: { w: 20.3, d: 24 } }))
    await act(async () => takePart('garden'))
    await dragArrow(rig, 'width', [[0.5, 0, 0]])
    expect(lot().w).toBe(21.5)
  })

  it('stop at what is built and at the largest lot, and their number says which', async () => {
    await act(async () => useHouse.getState().load(docWith({ a: [-7.2, 0, 0, 0] })))
    await act(async () => takePart('garden'))
    await dragArrow(rig, 'width', [[-9, 0, 0]])
    expect([lot().w, numberOf('width').reads()]).toEqual([14.5, 'Lot width 14.50 m, what is built needs it'])
    await dragArrow(rig, 'depth', [[0, 0, -11]])
    expect([lot().d, numberOf('depth').reads()]).toEqual([10, 'Lot depth 10.00 m, the smallest there is'])
    await act(async () => numberOf('depth').ask(200))
    expect([lot().d, numberOf('depth').reads()]).toEqual([LOT_MAX, 'Lot depth 60.00 m, the largest there is'])
    // A typed one is held as a pulled one is.
    await act(async () => numberOf('width').ask(3))
    expect(lot().w).toBe(14.5)
  })
})

describe('a click on the street with an empty hand', () => {
  beforeEach(() => act(async () => (putStreet('right', 'dutch', () => 5), putStreet('top', 'dutch'))))
  const held = () => [useHeldStreet.getState().side, barThing()?.kind ?? null]

  it('holds it by its side, and one beside it, or on the lot, does not', async () => {
    await rig.click(SIDES.right)
    expect([held(), barThing()?.id, ui().selected]).toEqual([['right', 'street'], 'right', []])
    await rig.click(SIDES.top)
    expect(held()).toEqual(['top', 'street'])
    await rig.click([0, 0, 40])
    expect(held()).toEqual(['top', 'street'])
    await act(async () => void pressEscape(false))
    expect(held()).toEqual([null, null])
    await rig.click(SIDES.left)
    await rig.click([3, 0, 3])
    expect(held()).toEqual([null, null])
  })

  it('takes the place of what was selected; anything selected, a tool, View mode, Edit mode and another house take it away', async () => {
    const wall = { ...docWith({ a: [-3, 0, 3, 0] }), site: useHouse.getState().doc.site }
    const id = 'a'
    const ways: [string, () => void][] = [
      ['selected', () => ui().setSelected([{ kind: 'wall', id }])],
      ['tool', () => ui().setTool('wall')],
      ['view', () => enterView()],
      ['edit', () => ui().setEditing(true)],
      ['house', () => useHouse.getState().load(emptyDoc())],
    ]
    for (const [name, way] of ways) {
      await act(async () => {
        leaveView()
        ui().setTool('select')
        ui().setEditing(false)
        useHouse.getState().load(wall)
        ui().setSelected([{ kind: 'wall', id }])
      })
      await rig.click(SIDES.right)
      expect([name, held(), ui().selected]).toEqual([name, ['right', 'street'], []])
      await act(async () => way())
      expect([name, held()[0]]).toEqual([name, null])
    }
  })

  it('Delete takes that side’s street away and lets it go, and an undo does not take hold of it again', async () => {
    await rig.click(SIDES.right)
    await act(async () => void removeHeld())
    expect([streets(), held()]).toEqual([['top'], [null, null]])
    await act(async () => useHouse.getState().undo())
    expect([streets(), held()]).toEqual([['right', 'top'], [null, null]])
  })

  it('does nothing in the hand of a tool, in View mode, and where there is no street', async () => {
    await act(async () => takePart('wall'))
    await rig.click(SIDES.right)
    await act(async () => (ui().setTool('select'), enterView()))
    await rig.click(SIDES.right)
    await act(async () => leaveView())
    expect(held()[0]).toBeNull()
    await rig.click(SIDES.bottom)
    expect(held()[0]).toBeNull()
  })

  it('tells the bar where it lies along the lot', async () => {
    await rig.click(SIDES.right)
    const points = thingRecord('street')!.outline!(useHouse.getState().doc, 'right')
    expect(points.map(({ x, z }) => [x, z])).toEqual([[12, -12], [12, 12], [22, -12], [22, 12]])
  })
})

it('no part of the bar is left open once it is let go', async () => {
  await act(async () => putStreet('right', 'dutch', () => 5))
  await rig.click(SIDES.right)
  await act(async () => useBar.setState({ more: true }))
  await act(async () => void pressEscape(false))
  expect([useBar.getState().more, useHeldStreet.getState().side]).toEqual([false, 'right'])
})
