import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { emitToolKey, emitTypedKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { groundSubscribers } from '../../scene/groundPointer'
import { drag, mount, send, unmount } from '../sizes/pointerHarness'
import { useTypedSizeStore } from '../sizes/sizeStore'
import { DrawTool } from './DrawTool'

// The labels are DOM, which there is none of in these tests.
vi.mock('@react-three/drei', () => ({ Html: () => null }))

const doc = () => useHouse.getState().doc
const walls = () => Object.values(doc().walls)
const length = (w: { a: { x: number; z: number }; b: { x: number; z: number } }) => Math.hypot(w.a.x - w.b.x, w.a.z - w.b.z)
const typeKeys = (text: string) =>
  act(async () => {
    for (const key of text) emitTypedKey(key)
  })
const press = (key: 'Escape' | 'Enter' | 'Backspace') => act(async () => void emitToolKey(key))
/** Offers one key to the typed-size channel, as the keyboard does; true when a tool took it. */
const takes = async (key: string): Promise<boolean> => {
  let taken = false
  await act(async () => {
    taken = emitTypedKey(key)
  })
  return taken
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.clearAllMocks()
  useHouse.getState().load(emptyDoc())
  useUI.setState({ tool: 'wall', editing: false, selection: null, cutaway: 'up', toasts: [], objectSnap: false })
  useTypedSizeStore.getState().clear()
})

afterEach(async () => {
  await unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('typed sizes in the wall tool', () => {
  it('places a wall of the typed length along the drag', async () => {
    await mount(<><GroundCatcher /><DrawTool kind="wall" /></>)
    await send('Down', [0, 0, 0], { buttons: 1 })
    await send('Move', [0, 0, -3], { buttons: 1 })
    await typeKeys('4.2')
    expect(useTypedSizeStore.getState().text).toBe('4.2')
    await send('Up', [0, 0, -3])
    expect(walls()).toHaveLength(1)
    expect(length(walls()[0])).toBeCloseTo(4.2, 9)
    expect([walls()[0].a.x, walls()[0].b.x]).toEqual([0, 0])
  })

  it('Escape clears the typed text first, and the next Escape cancels the drag', async () => {
    await mount(<><GroundCatcher /><DrawTool kind="wall" /></>)
    await send('Down', [0, 0, 0], { buttons: 1 })
    await send('Move', [0, 0, -3], { buttons: 1 })
    await typeKeys('4')
    await press('Escape')
    expect(useTypedSizeStore.getState().text).toBe('')
    // Still dragging: the size keys are taken again, and Backspace clears them.
    expect(await takes('5')).toBe(true)
    await press('Backspace')
    expect(useTypedSizeStore.getState().text).toBe('')
    await press('Escape')
    await send('Up', [0, 0, -3])
    expect(walls()).toHaveLength(0)
  })

  it('Backspace edits the typed size', async () => {
    await mount(<><GroundCatcher /><DrawTool kind="wall" /></>)
    await send('Down', [0, 0, 0], { buttons: 1 })
    await typeKeys('42')
    await press('Backspace')
    expect(useTypedSizeStore.getState().text).toBe('4')
    await press('Backspace')
    expect(useTypedSizeStore.getState().text).toBe('')
  })

  it('Enter places the drag with its typed length', async () => {
    await mount(<><GroundCatcher /><DrawTool kind="wall" /></>)
    await send('Down', [0, 0, 0], { buttons: 1 })
    await send('Move', [0, 0, -3], { buttons: 1 })
    await typeKeys('3')
    await press('Enter')
    expect(walls()).toHaveLength(1)
    expect(length(walls()[0])).toBeCloseTo(3, 9)
  })

  it('takes the size keys only while a drag lasts, so a digit with no drag still switches tools', async () => {
    await mount(<><GroundCatcher /><DrawTool kind="wall" /></>)
    expect(await takes('4')).toBe(false)
    await send('Down', [0, 0, 0], { buttons: 1 })
    expect(await takes('4')).toBe(true)
    await send('Up', [0, 0, 0])
    expect(await takes('4')).toBe(false)
  })

  it('places a drag as before when nothing is typed', async () => {
    await mount(<><GroundCatcher /><DrawTool kind="wall" /></>)
    await drag([0, 0, 0], [0, 0, -3])
    expect(walls()).toHaveLength(1)
    expect(length(walls()[0])).toBeCloseTo(3, 9)
  })
})

describe('typed sizes in the room tool', () => {
  it('makes a 4 by 3 room towards the pointer from "4x3"', async () => {
    useUI.setState({ tool: 'room' })
    await mount(<><GroundCatcher /><DrawTool kind="room" /></>)
    await send('Down', [0, 0, 0], { buttons: 1 })
    await send('Move', [2, 0, 2], { buttons: 1 })
    await typeKeys('4x3')
    await send('Up', [2, 0, 2])
    const xs = walls().flatMap((w) => [w.a.x, w.b.x])
    const zs = walls().flatMap((w) => [w.a.z, w.b.z])
    expect(walls()).toHaveLength(4)
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([0, 4])
    expect([Math.min(...zs), Math.max(...zs)]).toEqual([0, 3])
  })

  it('makes a 5 by 5 square from a plain "5"', async () => {
    useUI.setState({ tool: 'room' })
    await mount(<><GroundCatcher /><DrawTool kind="room" /></>)
    await send('Down', [0, 0, 0], { buttons: 1 })
    await send('Move', [2, 0, 2], { buttons: 1 })
    await typeKeys('5')
    await send('Up', [2, 0, 2])
    const xs = walls().flatMap((w) => [w.a.x, w.b.x])
    const zs = walls().flatMap((w) => [w.a.z, w.b.z])
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([0, 5])
    expect([Math.min(...zs), Math.max(...zs)]).toEqual([0, 5])
  })
})
