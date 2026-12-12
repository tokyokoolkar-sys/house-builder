// A finger's node (SPEC v20 20c rules 2 and 5): a tap on a floor's node in edit mode picks it, drawn as hovered;
// Delete and the card's Delete remove it. A second finger landing during a node drag gives the drag up. A mouse's
// hover, click and drag go on as before.
import { act } from 'react'
import { Texture } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { onWindow } from '../../core/fingerTestKit'
import { handleKeyDown } from '../../core/keyboard'
import { forgetFingers, initPointerKind, useLastPointer } from '../../core/pointer'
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
