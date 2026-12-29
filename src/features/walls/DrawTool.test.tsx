import { act } from 'react'
import { Box3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { currentLevel } from '../../core/levels'
import { emitToolKey, emitTypedKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { groundSubscribers } from '../../scene/groundPointer'
import { drag, mount, scene, send, unmount } from '../sizes/pointerHarness'
import { useTypedSizeStore } from '../sizes/sizeStore'
import { DrawTool } from './DrawTool'
import { tangentAt } from './arc'
import { wall as drawnWall } from './testDocs'
import { useWallSettings } from './wallSettings'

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

describe('turning a room with R (SPEC v19 rule 1)', () => {
  it('draws a room turned 15°, its sides 3 and 2 m along its own axes', async () => {
    useUI.setState({ tool: 'room' })
    await mount(<><GroundCatcher /><DrawTool kind="room" /></>)
    await act(async () => void emitToolKey('R'))
    await send('Down', [0, 0, 0], { buttons: 1 })
    // 3 m along 15° and 2 m a quarter turn on, read back from the pointer.
    const u = [Math.cos(Math.PI / 12), Math.sin(Math.PI / 12)]
    const v = [-u[1], u[0]]
    await send('Move', [3 * u[0] + 2 * v[0], 0, 3 * u[1] + 2 * v[1]], { buttons: 1 })
    await send('Up', [3 * u[0] + 2 * v[0], 0, 3 * u[1] + 2 * v[1]])
    expect(walls()).toHaveLength(4)
    expect(walls().map((w) => Math.round(length(w) * 1e6) / 1e6).sort()).toEqual([2, 2, 3, 3])
    for (const w of walls()) {
      const along = ((w.b.x - w.a.x) * u[0] + (w.b.z - w.a.z) * u[1]) / length(w)
      expect(Math.abs(Math.abs(along) - 1) < 1e-6 || Math.abs(along) < 1e-6).toBe(true)
    }
  })

  it('starts a room along the wall its press corner lies on', async () => {
    const levelId = currentLevel().id
    // A wall at 30° ending at the origin: the room's press corner is its end.
    useHouse.getState().commit('wall', (draft) => {
      draft.walls.w1 = { ...drawnWall('w1', [-5 * Math.sqrt(3), -5, 0, 0]), levelId }
    })
    useUI.setState({ tool: 'room' })
    await mount(<><GroundCatcher /><DrawTool kind="room" /></>)
    await send('Down', [0, 0, 0], { buttons: 1 })
    // 3 m along 30° and 2 m a quarter turn on.
    await send('Move', [1.6, 0, 3.2], { buttons: 1 })
    await send('Up', [1.6, 0, 3.2])
    // Turned 30°, so the new room's sides are along the wall and across it: no side runs on x or z.
    const drawn = walls().filter((w) => w.id !== 'w1')
    expect(drawn).toHaveLength(4)
    expect(drawn.every((w) => Math.abs(w.a.z - w.b.z) > 1e-6 && Math.abs(w.a.x - w.b.x) > 1e-6)).toBe(true)
  })

  it('starts again at 0 when the tool is picked again', async () => {
    useUI.setState({ tool: 'room' })
    await mount(<><GroundCatcher /><DrawTool kind="room" /></>)
    await act(async () => void emitToolKey('R'))
    await unmount()
    await mount(<><GroundCatcher /><DrawTool kind="room" /></>)
    await send('Down', [0, 0, 0], { buttons: 1 })
    await send('Move', [3, 0, 2], { buttons: 1 })
    await send('Up', [3, 0, 2])
    // Unturned again: an axis room, its sides on x and z.
    expect(walls()).toHaveLength(4)
    expect(walls().every((w) => w.a.x === w.b.x || w.a.z === w.b.z)).toBe(true)
  })
})

describe('Curve walls (SPEC v19 rule 2)', () => {
  const levelWall = (id: string, ends: [number, number, number, number]) => ({ ...drawnWall(id, ends), levelId: currentLevel().id })

  it('lays an arc that continues a wall from its free end', async () => {
    useHouse.getState().commit('wall', (draft) => {
      draft.walls.w1 = levelWall('w1', [0, 0, 4, 0])
    })
    useWallSettings.setState({ look: 'curve' })
    await mount(<><GroundCatcher /><DrawTool kind="wall" /></>)
    await send('Down', [4, 0, 0], { buttons: 1 })
    await send('Move', [4, 0, 4], { buttons: 1 })
    await send('Up', [4, 0, 4])
    const drawn = walls().filter((w) => w.id !== 'w1')
    expect(drawn).toHaveLength(1)
    expect(drawn[0].a).toEqual({ x: 4, z: 0 })
    expect(drawn[0].b).toEqual({ x: 4, z: 4 })
    // A semicircle leaving east, bowing to the left of its chord.
    expect(drawn[0].bulge).toBeCloseTo(2, 6)
    useWallSettings.setState({ look: 'wall' })
  })

  it('ends a Curve drag on the grid, not on the 45° ray, and leaves the free end along the wall', async () => {
    useHouse.getState().commit('wall', (draft) => {
      draft.walls.w1 = levelWall('w1', [-2, -1, 0, -1])
    })
    useWallSettings.setState({ look: 'curve' })
    await mount(<><GroundCatcher /><DrawTool kind="wall" /></>)
    // 3 m along and 1 m across from the wall's free end: (0, -1) to (3, 0).
    await send('Down', [0, 0, -1], { buttons: 1 })
    await send('Move', [3, 0, 0], { buttons: 1 })
    await send('Up', [3, 0, 0])
    const drawn = walls().filter((w) => w.id !== 'w1')
    expect(drawn).toHaveLength(1)
    expect(drawn[0].a).toEqual({ x: 0, z: -1 })
    expect(drawn[0].b).toEqual({ x: 3, z: 0 })
    expect(Math.abs(drawn[0].bulge)).toBeGreaterThan(0.1)
    // The arc leaves its start along the straight wall's direction (east).
    const wallDir = { x: 1, z: 0 }
    const leave = tangentAt(drawn[0], 0)
    expect(leave.x).toBeCloseTo(wallDir.x, 6)
    expect(leave.z).toBeCloseTo(wallDir.z, 6)
    useWallSettings.setState({ look: 'wall' })
  })

  it('lays a straight wall from anywhere else, even with Curve on', async () => {
    useHouse.getState().commit('wall', (draft) => {
      draft.walls.w1 = levelWall('w1', [0, 0, 4, 0])
    })
    useWallSettings.setState({ look: 'curve' })
    await mount(<><GroundCatcher /><DrawTool kind="wall" /></>)
    await drag([8, 0, 8], [8, 0, 4])
    const drawn = walls().filter((w) => w.id !== 'w1')
    expect(drawn).toHaveLength(1)
    expect(drawn[0].bulge).toBe(0)
    useWallSettings.setState({ look: 'wall' })
  })

  it('lays nothing and says so when the arc would turn more than 180°', async () => {
    useHouse.getState().commit('wall', (draft) => {
      draft.walls.w1 = levelWall('w1', [0, 0, 4, 0])
    })
    useWallSettings.setState({ look: 'curve' })
    useUI.setState({ toasts: [] })
    await mount(<><GroundCatcher /><DrawTool kind="wall" /></>)
    await send('Down', [4, 0, 0], { buttons: 1 })
    await send('Move', [2, 0, 0], { buttons: 1 })
    await send('Up', [2, 0, 0])
    expect(walls()).toHaveLength(1)
    expect(JSON.stringify(useUI.getState().toasts)).toContain('Too sharp for a curve')
    useWallSettings.setState({ look: 'wall' })
  })
})

describe('the picture in the hand (SPEC v57 rules 8 and 9)', () => {
  const ghosts = () => scene().getObjectsByProperty('name', 'wall-ghost')
  const heights = () => ghosts().map((ghost) => {
    const { min, max } = new Box3().setFromObject(ghost)
    return [min.y, max.y].map((y) => +y.toFixed(3))
  })
  const draw = async () => {
    await mount(<><GroundCatcher /><DrawTool kind="wall" /></>) // prettier-ignore
    await send('Down', [0, 0, 0], { buttons: 1 })
    await send('Move', [0, 0, -3], { buttons: 1 })
  }
  afterEach(() => useWallSettings.setState(useWallSettings.getInitialState()))

  it('a wall is drawn as itself, as high as its storey', async () => {
    await draw()
    expect(heights()).toEqual([[0, currentLevel().height]])
    await send('Up', [0, 0, -3])
    expect(ghosts()).toEqual([])
    expect(walls()).toEqual([expect.not.objectContaining({ low: expect.anything() })])
  })

  it('a low wall is 1 m high, in the hand and placed', async () => {
    useWallSettings.setState({ look: 'low' })
    await draw()
    expect(heights()).toEqual([[0, 1]])
    await send('Up', [0, 0, -3])
    expect(walls()).toEqual([expect.objectContaining({ low: 1 })])
  })

  it('has the thickness and the side that were used last', async () => {
    useWallSettings.setState({ thickness: 0.3, drawOn: 'left' })
    await draw()
    const { min, max } = new Box3().setFromObject(ghosts()[0])
    const held = [min.x, max.x]
    expect(max.x - min.x).toBeCloseTo(0.3)
    await send('Up', [0, 0, -3])
    const [placed] = walls()
    expect(placed).toMatchObject({ thickness: 0.3 })
    // Wholly on one side of the line.
    expect(Math.min(...held.map(Math.abs))).toBeCloseTo(0)
  })
})
