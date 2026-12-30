// v57 (SPEC v57 rules 4 and 11): what was half drawn goes when the hand has something else, also where the same tool draws that.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { FloorTool } from '../floors/FloorTool'
import { useRailingDraft } from '../railings/railingDraft'
import { useRailingSettings } from '../railings/railingSettings'
import { RailingTool } from '../railings/RailingTool'
import { useRoofDraft } from '../roofs/roofDraft'
import { RoofTool } from '../roofs/RoofTool'
import { mountScene, type Rig } from '../walls/testRig'
import { choose } from './barState'
import { takePart, useBar } from './barStore'
import { pickNew } from './looks'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null }))

let rig: Rig
async function clicks(y: number, ...spots: (readonly [x: number, z: number])[]) {
  for (const [x, z] of spots) {
    await rig.send('Move', [x, y, z], 0)
    useUI.setState({ pointerWorld: {} as never })
    await rig.frame()
    await rig.send('Down', [x, y, z], 1)
    await rig.send('Up', [x, y, z], 0)
    await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
    await rig.send('Click', [x, y, z], 0)
    await rig.frame()
  }
}
const THREE_CORNERS = [[0, 0], [3, 0], [3, 3]] as const
const enter = () => act(async () => void emitToolKey('Enter'))
const floors = () => Object.values(useHouse.getState().doc.floors)

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(emptyDoc())
  useUI.setState({ tool: 'select', activeLevelId: 'ground', objectSnap: false, toasts: [], floorDrawSmooth: false })
  useBar.setState({ part: null, choice: null, strip: null })
})
afterEach(async () => {
  await rig.unmount()
  useUI.getState().setTool('select')
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('another part that the same tool draws', () => {
  it('three corners of lawn are no floor', async () => {
    pickNew('garden', 'ground:lawn')
    rig = await mountScene(<FloorTool />)
    await clicks(0, ...THREE_CORNERS)
    await act(async () => takePart('floor'))
    await enter()
    expect(floors()).toEqual([])
  })

  it('a begun fence is no railing', async () => {
    useRailingSettings.setState({ look: 'classic', height: 1 })
    pickNew('garden', 'fence:picket')
    rig = await mountScene(<RailingTool />)
    await clicks(0, [0, 0], [3, 0])
    expect(useRailingDraft.getState().points).toHaveLength(2)
    await act(async () => takePart('railing'))
    expect(useRailingDraft.getState().points).toEqual([])
  })
})

describe('another of the small buttons', () => {
  it('takes away the corners that were drawn, each tool’s', async () => {
    takePart('floor')
    act(() => choose('corners'))
    rig = await mountScene(<FloorTool />)
    await clicks(0, ...THREE_CORNERS)
    await act(async () => choose('room'))
    await enter()
    expect(floors()).toEqual([])
    await rig.unmount()

    takePart('railing')
    act(() => choose('corners'))
    rig = await mountScene(<RailingTool />)
    await clicks(0, [0, 0], [3, 0])
    expect(useRailingDraft.getState().points).toHaveLength(2)
    await act(async () => choose('round'))
    expect(useRailingDraft.getState().points).toEqual([])
    await rig.unmount()

    takePart('roof')
    act(() => choose('corners'))
    rig = await mountScene(<RoofTool />)
    await clicks(3, ...THREE_CORNERS)
    expect(useRoofDraft.getState().nodes).toHaveLength(3)
    await act(async () => choose('room'))
    expect(useRoofDraft.getState().nodes).toEqual([])
  })

  it('but "By corners" goes on with those that were begun beside the rooms', async () => {
    takePart('floor')
    rig = await mountScene(<FloorTool />)
    await clicks(0, ...THREE_CORNERS)
    await act(async () => choose('corners'))
    await enter()
    expect(floors()).toHaveLength(1)
  })
})
