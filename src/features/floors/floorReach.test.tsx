// SPEC v57 rules 8 and 11: what a click of the floor in the hand takes, what is lit before it, and a drag as a rectangle.
import { act } from 'react'
import { Color, type Mesh, type MeshStandardMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLOR_INVALID } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { HouseDoc, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { armGarden } from '../site/gardenHand'
import { choose, useBar } from '../bar/barState'
import { takePart } from '../bar/barStore'
import { docWith } from '../walls/testDocs'
import { isMesh, mountScene, type Rig, type World } from '../walls/testRig'
import { FloorTool } from './FloorTool'
import { GLASS_ROOM } from './floorReach'
import { pickFloor } from './floorSettings'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null }))

/** Two rooms side by side on the ground, and an empty storey over them. */
function house(): HouseDoc {
  const doc = docWith({ n: [-4, -2, 4, -2], e: [4, -2, 4, 2], s: [4, 2, -4, 2], w: [-4, 2, -4, -2], m: [0, -2, 0, 2] })
  doc.levels.push({ id: 'up', height: 3 })
  return doc
}
const doc = () => useHouse.getState().doc
const labels = () => useHouse.getState().past.map(({ label }) => label)
const toasts = () => useUI.getState().toasts.map(({ message }) => message)
const inRooms = () => Object.values(doc().rooms).map(({ floor }) => floor.kind)
const drawn = () => Object.values(doc().floors)

let rig: Rig
let y = 0
const at = (x: number, z: number): World => [x, y, z]
const LEFT = [-2, 0] as const
const RIGHT = [2, 0] as const
const BESIDE = [-6, 5] as const

async function start(level = 'ground', reach = 'room') {
  y = level === 'ground' ? 0 : 3.2
  useHouse.getState().load(house())
  useUI.setState({ activeLevelId: level })
  takePart('floor')
  choose(reach)
  rig = await mountScene(<FloorTool />)
}
async function over([x, z]: readonly [number, number], ctrl = false) {
  await rig.send('Move', at(x, z), 0, ctrl)
  useUI.setState({ pointerWorld: {} as never })
  await rig.frame()
}
async function click([x, z]: readonly [number, number], ctrl = false) {
  await rig.send('Down', at(x, z), 1, ctrl)
  await rig.send('Up', at(x, z), 0, ctrl)
  await rig.send('Click', at(x, z), 0, ctrl)
  await rig.frame()
}
async function drag(from: readonly [number, number], to: readonly [number, number]) {
  await rig.send('Down', at(...from), 1)
  await rig.send('Move', at(...to), 1)
}
const release = () => act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
const lit = () => rig.find(isMesh).filter(({ name }) => name === 'held-floor')
const dots = () => rig.find(isMesh).filter(({ geometry }) => geometry.type === 'CircleGeometry')
const RED = new Color(COLOR_INVALID).getHexString()
const red = (mesh: Mesh) => (mesh.material as MeshStandardMaterial).color.getHexString()

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useUI.setState({ tool: 'select', selected: [], selection: null, toasts: [], objectSnap: false, floorSettings: useUI.getInitialState().floorSettings, floorDrawSmooth: false })
  pickFloor('oak')
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('One room', () => {
  it('is lit each time the part is taken', async () => {
    await start('ground', 'corners')
    takePart('column')
    takePart('floor')
    expect(useBar.getState().choice).toBe('room')
  })

  it("lights the room under the pointer, and a click gives the room's own floor the finish", async () => {
    await start()
    pickFloor('tile')
    await over(LEFT)
    expect([lit().length, dots().length]).toEqual([1, 0])
    await click(LEFT)
    expect([inRooms(), labels(), drawn()]).toEqual([['tile'], ['Room floor'], []])
    // It has it now: nothing more is lit there, and another click changes nothing.
    await over(LEFT)
    expect([lit().length, dots().length]).toEqual([0, 0])
    await click(LEFT)
    expect(labels()).toEqual(['Room floor'])
    await over(RIGHT)
    expect(lit()).toHaveLength(1)
  })

  it('changes the finish of a room that has one, and keeps its ceiling', async () => {
    await start()
    pickFloor('tile')
    await click(LEFT)
    const [{ id }] = Object.values(doc().rooms)
    await act(async () => useHouse.getState().commit('Paint', (draft) => void (draft.rooms[id].ceiling = { kind: 'plaster', color: 'forest' })))
    pickFloor('stone')
    await rig.frame()
    await click(LEFT)
    expect(Object.values(doc().rooms)).toMatchObject([{ id, floor: { kind: 'stone' }, ceiling: { color: 'forest' } }])
  })

  it('over a room of the storey below lays a floor that follows it', async () => {
    await start('up')
    await over(LEFT)
    expect(lit()).toHaveLength(1)
    await click(LEFT)
    expect(drawn()).toMatchObject([{ levelId: 'up', finish: { kind: 'oak' }, follower: expect.any(String) }])
    // What was just made is quiet under the pointer.
    await over(LEFT)
    expect(lit()).toEqual([])
  })

  it('beside the house, and with Ctrl held, sets a corner', async () => {
    await start()
    await over(BESIDE)
    expect([lit().length, dots().length]).toEqual([0, 1])
    await over(LEFT, true)
    expect([lit().length, dots().length]).toEqual([0, 1])
    for (const spot of [[-3, -1], [-1, -1], [-1, 1]] as const) await click(spot, true)
    await act(async () => void emitToolKey('Enter'))
    expect([drawn().length, inRooms()]).toEqual([1, []])
  })

  it('a corner once set, the next are corners too, in a room as well', async () => {
    await start()
    await click(BESIDE)
    await click(LEFT)
    expect([inRooms(), dots().length > 1]).toEqual([[], true])
  })

  it("is red with glass, which no room's own floor is, and says why", async () => {
    await start()
    pickFloor('glass')
    await over(LEFT)
    expect(lit().map(red)).toEqual([RED])
    await click(LEFT)
    expect([toasts(), inRooms(), labels()]).toEqual([[GLASS_ROOM], [], []])
  })
})

describe('Whole storey', () => {
  it('gives every closed room the finish in one step, those too that have another', async () => {
    await start('ground', 'room')
    pickFloor('tile')
    await click(LEFT)
    choose('storey')
    pickFloor('carpet')
    await over(RIGHT)
    expect(lit()).toHaveLength(2)
    await click(RIGHT)
    expect([inRooms(), labels()]).toEqual([['carpet', 'carpet'], ['Room floor', 'Floor whole storey']])
    act(() => useHouse.getState().undo())
    expect(inRooms()).toEqual(['tile'])
  })

  it('over the storey below lays a floor over every room there, one for rooms that touch', async () => {
    await start('up', 'storey')
    await over(LEFT)
    expect(lit()).toHaveLength(1)
    await click(LEFT)
    expect(drawn()).toHaveLength(1)
    const xs = drawn()[0].nodes.map(({ x }) => x)
    expect([Math.min(...xs) <= -4, Math.max(...xs) >= 4, labels()]).toEqual([true, true, ['Floor whole storey']])
  })

  it('beside the house sets a corner', async () => {
    await start('ground', 'storey')
    await over(BESIDE)
    expect([lit().length, dots().length]).toEqual([0, 1])
  })
})

describe('a drag', () => {
  const corners = (a: Vec2, b: Vec2) => [a, { x: b.x, z: a.z }, b, { x: a.x, z: b.z }]

  it.each(['room', 'storey', 'corners'])('is a rectangle, wherever it begins (%s)', async (reach) => {
    await start('ground', reach)
    useUI.setState({ floorDrawSmooth: true })
    await drag([-3, -1], [5, 4])
    // Drawn as itself while it is pulled, with no room lit under it.
    await rig.frame()
    expect(lit()).toHaveLength(1)
    await release()
    expect(drawn()).toHaveLength(1)
    expect(drawn()[0]).toMatchObject({ nodes: corners({ x: -3, z: -1 }, { x: 5, z: 4 }), finish: DEFAULT_FINISH.floor('oak') })
    expect(drawn()[0].smooth).toBeUndefined()
    expect(inRooms()).toEqual([])
  })

  it('of a ground of Garden too', async () => {
    await start()
    await act(async () => armGarden('ground:lawn'))
    await drag([-6, 3], [-5, 5])
    await release()
    expect(drawn()).toMatchObject([{ finish: { kind: 'lawn' } }])
  })

  it('is given up by Esc and by an undo under it', async () => {
    await start()
    await drag(BESIDE, [-3, 3])
    await act(async () => void emitToolKey('Escape'))
    await release()
    expect(drawn()).toEqual([])
    expect(useUI.getState().tool).toBe('floor')
    await drag(BESIDE, [-3, 3])
    await act(async () => useHouse.getState().commit('Other', (draft) => void (draft.levels[0].height = 3.5)))
    await release()
    expect(drawn()).toEqual([])
  })

  it('with no width makes nothing', async () => {
    await start()
    await drag([-6, 3], [-3, 3])
    await release()
    expect(drawn()).toEqual([])
  })
})
