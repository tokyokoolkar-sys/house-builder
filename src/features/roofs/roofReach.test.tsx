// SPEC v57 rules 8 and 11: what a click of the roof in the hand takes, what is lit before it, and a drag as a rectangle.
import { act } from 'react'
import { type Mesh, type MeshStandardMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { HouseDoc, RoofStyle } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { choose, useBar } from '../bar/barState'
import { takePart } from '../bar/barStore'
import { CAP_TOAST, CATALOG_CAP } from '../catalog/catalogRules'
import { at, docWith } from '../walls/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { CONE_MESSAGE } from './draft'
import { useRoofDraft } from './roofDraft'
import { pickRoof } from './roofHand'
import { roofPlaces, roofTake, roofTakeAt, UNDER_ROOMS } from './roofReach'
import { RoofTool } from './RoofTool'
import { toolChoices } from './toolChoices'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null }))

/** Two rooms side by side, and a terrace beside them with no walls. */
function house(): HouseDoc {
  const doc = docWith({ n: [-4, -2, 0, -2], n2: [0, -2, 4, -2], e: [4, -2, 4, 2], s: [4, 2, 0, 2], s2: [0, 2, -4, 2], w: [-4, 2, -4, -2], m: [0, -2, 0, 2] })
  doc.floors.t = { id: 't', levelId: doc.levels[0].id, nodes: [at(-3, 4), at(1, 4), at(1, 6), at(-3, 6)], finish: DEFAULT_FINISH.floor('oak'), height: 0, sideFinish: DEFAULT_FINISH.wall() }
  return doc
}
const doc = () => useHouse.getState().doc
const labels = () => useHouse.getState().past.map(({ label }) => label)
const toasts = () => useUI.getState().toasts.map(({ message }) => message)
const roofs = () => Object.values(doc().roofs)
const wide = () => roofs().map(({ nodes }) => Math.max(...nodes.map(({ x }) => x)) - Math.min(...nodes.map(({ x }) => x)))

type Spot = readonly [x: number, z: number]
const LEFT: Spot = [-2, 0]
const RIGHT: Spot = [2, 0]
const TERRACE: Spot = [-1, 5]
const BESIDE: Spot = [-6, -5]

let rig: Rig
async function start(reach = 'house', style: RoofStyle = 'gable') {
  useHouse.getState().load(house())
  takePart('roof')
  pickRoof(style)
  choose(reach)
  rig = await mountScene(<RoofTool />)
}
/** On the walls' tops, or on the ground for what has none. */
const where = (spot: Spot): [number, number, number] => [spot[0], spot === TERRACE ? 0 : 3, spot[1]]
async function over(spot: Spot, ctrl = false) {
  await rig.send('Move', where(spot), 0, ctrl)
  useUI.setState({ pointerWorld: {} as never })
  await rig.frame()
}
async function click(spot: Spot, ctrl = false) {
  await over(spot, ctrl)
  await rig.send('Down', where(spot), 1, ctrl)
  await rig.send('Up', where(spot), 0, ctrl)
  await rig.send('Click', where(spot), 0, ctrl)
  await rig.frame()
}
async function drag(from: Spot, to: Spot) {
  await rig.send('Down', where(from), 1)
  await rig.send('Move', where(to), 1)
  await rig.frame()
}
const release = () => act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
const named = (name: string) => rig.find(isMesh).filter((mesh) => mesh.name === name)
const slopes = (mesh: Mesh) => (mesh.material as MeshStandardMaterial[])[0]

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useRoofDraft.setState({ nodes: [], cursor: null })
  useUI.setState({ tool: 'select', selected: [], selection: null, toasts: [], objectSnap: false, activeLevelId: 'ground', roofSettings: useUI.getInitialState().roofSettings, roofDrawSmooth: false })
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

it('the very first is a gable, over the whole house', () => {
  expect(useUI.getInitialState().roofStyle).toBe('gable')
  takePart('roof')
  expect(useBar.getState().choice).toBe('house')
  rig = { unmount: async () => {} } as Rig
})

describe('Whole house', () => {
  it('lights one roof over the rooms that belong together, as itself, and a click makes it, following them', async () => {
    await start()
    await over(LEFT)
    expect(named('held-roof')).toHaveLength(1)
    expect(slopes(named('held-roof')[0])).toMatchObject({ transparent: true, opacity: 0.7 })
    await click(RIGHT)
    expect(wide()).toEqual([8])
    expect([roofs()[0].style, typeof roofs()[0].follower, labels()]).toEqual(['gable', 'string', ['Roof house']])
    // What was just made is quiet under the pointer, and a click there makes no second one.
    await over(LEFT)
    expect([named('held-roof').length, named('refused-roof').length]).toEqual([0, 0])
  })

  it('falls back to a roof that fits, and says so', async () => {
    await start('house', 'cone')
    await click(LEFT)
    expect([roofs()[0].style, toasts()]).toEqual(['hip', [expect.stringMatching(/^Cone needs a round outline/)]])
  })

  it('over a drawn floor no room holds, a roof over that floor', async () => {
    await start()
    await click(TERRACE)
    expect([wide(), labels()]).toEqual([[4], ['Roof floor']])
  })
})

describe('One room', () => {
  it('takes that room alone, and the next one after it', async () => {
    await start('room')
    await click(LEFT)
    await click(RIGHT)
    expect([wide(), labels()]).toEqual([[4, 4], ['Roof room', 'Roof room']])
  })

  it('is red where the style cannot be, and says why', async () => {
    await start('room', 'cone')
    await over(LEFT)
    expect([named('held-roof').length, named('refused-roof').length]).toEqual([0, 1])
    await click(LEFT)
    expect([roofs(), toasts()]).toEqual([[], [CONE_MESSAGE]])
  })
})

it('a take asked again once its roof is there makes nothing', () => {
  for (const reach of ['house', 'room'] as const) {
    const before = house()
    const name = roofTakeAt(roofPlaces(before, 'ground'), at(-2, 0), null, reach)!
    const taken = roofTake(before, roofPlaces(before, 'ground'), name, { ...toolChoices(), style: 'gable', levelId: 'ground' })
    if (!taken || !('made' in taken)) throw new Error('nothing taken')
    const after = structuredClone(before)
    for (const roof of taken.made.roofs) after.roofs[roof.id] = roof
    expect(roofTake(after, roofPlaces(after, 'ground'), name, { ...toolChoices(), style: 'gable', levelId: 'ground' })).toBeNull()
  }
  rig = { unmount: async () => {} } as Rig
})

describe('a texture used last', () => {
  const texture = (id: string) => ({ id, scale: 1, turn: 0 as const })
  const worn = { slopes: { ...DEFAULT_FINISH.slopes(false), texture: texture('one_more') }, ends: DEFAULT_FINISH.ends(false) }
  const full = (uses: number) => {
    const doc = house()
    for (let i = 0; i < uses; i++) doc.columns[i] = { id: `${i}`, levelId: 'ground', at: at(i - 8, -8), section: 'round', width: 0.2, height: 2, finish: { kind: 'wood', color: '#336655', texture: texture(`full_${i}`) } }
    return doc
  }

  it.each([[CATALOG_CAP, undefined, [CAP_TOAST]], [CATALOG_CAP - 1, 'one_more', []]] as const)('comes where the house has room for it (%i in use), and is left out once with a word where not', async (uses, id, said) => {
    await start('room')
    await act(async () => {
      useHouse.getState().load(full(uses))
      useUI.setState((s) => ({ roofSettings: { ...s.roofSettings, finishes: { pitched: worn } } }))
    })
    // Pointing at it says nothing yet.
    await over(LEFT)
    expect(toasts()).toEqual([])
    await click(LEFT)
    await click(RIGHT)
    expect(roofs().map(({ slopes: { texture } }) => texture?.id)).toEqual([id, id])
    expect(toasts()).toEqual(said)
  })
})

it('a roof that can only be flat there wears what the last flat one wore, held to the textures the house has room for', async () => {
  const texture = (id: string) => ({ ...DEFAULT_FINISH.slopes(true), texture: { id, scale: 1, turn: 0 as const } })
  const round = docWith({ n: [-3, -2, 3, -2], e: [3, -2, 3, 2], s: [3, 2, -3, 2], w: [-3, 2, -3, -2] })
  round.walls.n.bulge = 0.8
  const place = async (last: ReturnType<typeof texture>, uses: number) => {
    await start('house', 'gable')
    await act(async () => {
      useHouse.getState().load(structuredClone(round))
      useHouse.getState().commit('Full', (draft) => {
        for (let i = 0; i < uses; i++) draft.columns[i] = { id: `${i}`, levelId: 'ground', at: at(i - 8, -8), section: 'round', width: 0.2, height: 2, finish: texture(`t${i}`) } as (typeof draft.columns)[string]
      })
      useUI.setState((s) => ({ toasts: [], roofSettings: { ...s.roofSettings, finishes: { flat: { slopes: last, ends: DEFAULT_FINISH.ends(true) }, pitched: { slopes: DEFAULT_FINISH.slopes(false), ends: DEFAULT_FINISH.ends(false) } } } }))
    })
    await click([0, 0])
    const [{ style, slopes: worn }] = roofs()
    await rig.unmount()
    return { style, kind: worn.kind, texture: worn.texture?.id, said: toasts().includes(CAP_TOAST) }
  }
  const { kind } = texture('x')
  expect(await place(texture('t0'), CATALOG_CAP)).toEqual({ style: 'flat', kind, texture: 't0', said: false })
  expect(await place(texture('more'), CATALOG_CAP)).toEqual({ style: 'flat', kind, texture: undefined, said: true })
})

describe('under the storey above', () => {
  /** With a room over the left one, up to `far` of its four metres. */
  function under(far: number): HouseDoc {
    const doc = house()
    doc.levels.push({ ...doc.levels[0], id: 'up' })
    for (const [i, [ax, az, bx, bz]] of [[-4, -2, far - 4, -2], [far - 4, -2, far - 4, 2], [far - 4, 2, -4, 2], [-4, 2, -4, -2]].entries()) doc.walls[`up${i}`] = { ...doc.walls.n, id: `up${i}`, levelId: 'up', a: at(ax, az), b: at(bx, bz) }
    return doc
  }

  it('one room is refused with its reason where rooms stand over all of it, and the whole house leaves it out', async () => {
    await start('room')
    await act(async () => useHouse.getState().load(under(4)))
    await click(LEFT)
    expect([toasts(), roofs(), useRoofDraft.getState().nodes]).toEqual([[UNDER_ROOMS], [], []])
    await click(RIGHT)
    expect(roofs()).toHaveLength(1)
    const places = roofPlaces(under(4), 'ground')
    expect(roofTakeAt(places, at(-2, 0), null, 'house')).toBeNull()
    expect(roofTakeAt(places, at(2, 0), null, 'house')).toMatch(/^house:/)
  })

  it('one room has its roof where they stand over a part of it', async () => {
    await start('room')
    await act(async () => useHouse.getState().load(under(3)))
    await click(LEFT)
    expect([toasts(), roofs().length]).toEqual([[], 1])
  })
})

describe('a corner', () => {
  it.each(['house', 'room'])('is what a click sets beside the house, and over it with Ctrl held (%s)', async (reach) => {
    await start(reach, 'flat')
    await click(BESIDE)
    expect(useRoofDraft.getState().nodes).toHaveLength(1)
    await click(LEFT)
    expect(useRoofDraft.getState().nodes).toHaveLength(2)
    await act(async () => void emitToolKey('Escape'))
    expect([useRoofDraft.getState().nodes, useUI.getState().tool]).toEqual([[], 'roof'])
    for (const spot of [[-3, -1], [-1, -1], [-1, 1]] as const) await click(spot, true)
    await act(async () => void emitToolKey('Enter'))
    expect(roofs()).toHaveLength(1)
    expect(roofs()[0].follower).toBeUndefined()
  })

  it('is no way to a cone, which it says', async () => {
    await start('corners', 'cone')
    await click(LEFT)
    expect([useRoofDraft.getState().nodes, toasts()]).toEqual([[], [CONE_MESSAGE]])
  })
})

describe('a drag', () => {
  it.each(['house', 'room', 'corners'])('is a rectangle, wherever it begins (%s)', async (reach) => {
    await start(reach)
    await drag(LEFT, [5, 5])
    // Drawn as itself while it is pulled, with nothing lit under it.
    expect(named('held-roof')).toHaveLength(1)
    await release()
    expect(roofs()).toHaveLength(1)
    expect(roofs()[0]).toMatchObject({ style: 'gable', nodes: [at(-2, 0), at(5, 0), at(5, 5), at(-2, 5)] })
    expect(roofs()[0].follower).toBeUndefined()
  })

  it('is given up by Esc', async () => {
    await start()
    await drag(LEFT, [5, 5])
    await act(async () => void emitToolKey('Escape'))
    await release()
    expect([roofs(), useUI.getState().tool]).toEqual([[], 'roof'])
  })

  it('has sharp corners, also when the last flat roof was round', async () => {
    await start('corners', 'flat')
    useUI.setState({ roofDrawSmooth: true })
    await drag(LEFT, [5, 5])
    await release()
    expect(roofs()[0].smooth).toBeUndefined()
  })
})
