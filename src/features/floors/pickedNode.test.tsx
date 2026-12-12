// A finger's node (SPEC v20 20c rules 2 and 5): a tap on a floor's node in edit mode picks it, drawn as hovered;
// Delete and the card's Delete remove it. A second finger landing during a node drag gives the drag up. A mouse's
// hover, click and drag go on as before.
import { act } from 'react'
import { Texture } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { onWindow } from '../../core/fingerTestKit'
import { handleKeyDown } from '../../core/keyboard'
import { fingerEvent, onWindow as fingerOnWindow } from '../../core/fingerTestKit'
import { forgetFingers, initPointerKind, useLastPointer } from '../../core/pointer'
import { CARD_ACTIONS } from '../../hud/cardActions'
import { guardTouch } from '../../scene/fingerGuards'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { rect } from '../voids/testDocs'
import { mountScene, type Rig, type World } from '../walls/testRig'
import { FloorsLayer } from './FloorsLayer'

vi.mock('./textures', () => ({ floorTexture: () => new Texture(), floorThumbnail: () => '' }))
vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null }))

let rig: Rig
let stop = () => {}
const NODE: World = [2, 0.03, -2]
const nodes = () => useHouse.getState().doc.floors.f?.nodes.map(({ x, z }) => [x, z])

function withFloor(): HouseDoc {
  const doc = emptyDoc()
  const finish = { kind: 'plaster', color: 'chalk' } as never
  doc.floors.f = { id: 'f', levelId: 'ground', nodes: rect(-2, -2, 2, 2), height: 0, finish: { kind: 'oak', color: 'oak' } as never, sideFinish: finish }
  return doc
}

const press = (key: string) =>
  handleKeyDown({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false, target: null, preventDefault: () => {} })

/** A tap on a point: by a finger (told to the window first), or a mouse click. */
async function tap(at: World, kind: 'touch' | 'mouse') {
  useLastPointer.setState({ kind })
  if (kind === 'touch') onWindow('pointerdown', 1)
  await rig.send('Down', at, 1)
  if (kind === 'touch') onWindow('pointerup', 1)
  await rig.send('Up', at)
  await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0, pointerType: kind })))
  await rig.send('Click', at)
}

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  stop = initPointerKind(window)
  useHouse.getState().load(withFloor())
  useUI.setState({ tool: 'select', editing: true, activeLevelId: 'ground', hoveredNode: null, pickedNode: null, toasts: [], objectSnap: false })
  useUI.getState().setSelection({ kind: 'floor', id: 'f' })
  useUI.setState({ editing: true })
  rig = await mountScene(<FloorsLayer />)
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  stop()
  forgetFingers()
  useLastPointer.setState({ kind: 'mouse' })
  vi.unstubAllGlobals()
})

describe('a finger picks a node (rule 5)', () => {
  it('picks the tapped node, and Delete removes it', async () => {
    await tap(NODE, 'touch')
    expect(useUI.getState().pickedNode).toEqual({ kind: 'floor', id: 'f', index: 1 })
    act(() => press('Delete'))
    expect(nodes()).toEqual([[-2, -2], [2, 2], [-2, 2]])
    // The indices after it have shifted: the pick goes with it.
    expect(useUI.getState().pickedNode).toBeNull()
  })

  it("lets the card's Delete (deleteSelection) remove the picked node, not the floor", async () => {
    await tap(NODE, 'touch')
    act(() => useHouse.getState().deleteSelection())
    expect(nodes()).toHaveLength(3)
  })

  it('is let go when the node goes away: edit mode left', async () => {
    await tap(NODE, 'touch')
    await act(async () => useUI.getState().setEditing(false))
    expect(useUI.getState().pickedNode).toBeNull()
  })

  it('never picks with a mouse click: hover still does the work', async () => {
    await tap(NODE, 'mouse')
    expect(useUI.getState().pickedNode).toBeNull()
    act(() => useUI.getState().setHoveredNode({ kind: 'floor', id: 'f', index: 2 }))
    act(() => press('Delete'))
    expect(nodes()).toEqual([[-2, -2], [2, -2], [-2, 2]])
  })

  it('lets the hovered node win over the picked one', async () => {
    await tap(NODE, 'touch')
    act(() => useUI.getState().setHoveredNode({ kind: 'floor', id: 'f', index: 3 }))
    act(() => press('Delete'))
    expect(nodes()).toEqual([[-2, -2], [2, -2], [2, 2]])
  })
})

describe('the pick and the mouse (v20 review)', () => {
  it('is let go when a mouse presses, so the card\'s Delete deletes the floor as before v20', async () => {
    await tap(NODE, 'touch')
    expect(useUI.getState().pickedNode).not.toBeNull()
    // A mouse press on the canvas, told to the window first as the page does.
    const down = Object.assign(new Event('pointerdown'), { pointerType: 'mouse', pointerId: 1, isPrimary: true, button: 0, buttons: 1, clientX: 50, clientY: 50 })
    await act(async () => void window.dispatchEvent(down))
    await rig.send('Down', [0, 0.03, 0], 1)
    expect(useUI.getState().pickedNode).toBeNull()
    act(() => useHouse.getState().deleteSelection())
    expect(useHouse.getState().doc.floors.f).toBeUndefined()
  })
})

describe("a finger's tap on the card's Delete (v20 review)", () => {
  it('keeps the pick through the HUD tap, so the floor loses the node and stays', async () => {
    // The guard listens on an element over both the canvas and the HUD here, so the HUD's click passes it too.
    const canvas = new EventTarget()
    const stopGuard = guardTouch(window, canvas)
    await tap(NODE, 'touch')
    expect(useUI.getState().pickedNode).toEqual({ kind: 'floor', id: 'f', index: 1 })
    // The finger lands on the Delete button, lifts, and the browser sends the button its click.
    const button = new EventTarget()
    for (const type of ['pointerdown', 'pointerup', 'click']) {
      const event = fingerEvent(type, 1, 80, 10)
      Object.defineProperty(event, 'target', { value: button })
      Object.defineProperty(event, 'detail', { value: 1 })
      await act(async () => void window.dispatchEvent(event))
    }
    expect(useUI.getState().pickedNode).toEqual({ kind: 'floor', id: 'f', index: 1 })
    act(() => CARD_ACTIONS.find((action) => action.label === 'Delete')!.run())
    expect(useHouse.getState().doc.floors.f).toBeDefined()
    expect(nodes()).toEqual([[-2, -2], [2, 2], [-2, 2]])
    stopGuard()
  })

  it('is let go by a finger tap on the canvas away from any node', async () => {
    const canvas = new EventTarget()
    const stopGuard = guardTouch(window, canvas)
    await tap(NODE, 'touch')
    fingerOnWindow('pointerdown', 1, 50, 50)
    fingerOnWindow('pointerup', 1, 50, 50)
    const click = fingerEvent('click', 1, 50, 50)
    Object.defineProperty(click, 'target', { value: canvas })
    await act(async () => void window.dispatchEvent(click))
    expect(useUI.getState().pickedNode).toBeNull()
    stopGuard()
  })
})

describe('a node drag a second finger joins (rule 2)', () => {
  it('is given up: the node stays where it was', async () => {
    useLastPointer.setState({ kind: 'touch' })
    onWindow('pointerdown', 1)
    await rig.send('Down', NODE, 1)
    await rig.send('Move', [3, 0.03, -3], 1)
    onWindow('pointerdown', 2)
    await rig.send('Move', [3.5, 0.03, -3.5], 1)
    onWindow('pointerup', 2)
    onWindow('pointerup', 1)
    await rig.send('Up', [3.5, 0.03, -3.5])
    await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0, pointerType: 'touch' })))
    expect(nodes()).toEqual([[-2, -2], [2, -2], [2, 2], [-2, 2]])
  })

  it('moves the node with one finger alone', async () => {
    useLastPointer.setState({ kind: 'touch' })
    onWindow('pointerdown', 1)
    await rig.send('Down', NODE, 1)
    await rig.send('Move', [3, 0.03, -3], 1)
    onWindow('pointerup', 1)
    await rig.send('Up', [3, 0.03, -3])
    await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0, pointerType: 'touch' })))
    expect(nodes()?.[1]).toEqual([3, -3])
  })
})
