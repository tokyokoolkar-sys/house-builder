// A void's side arrows: one per edge on its level's floor, pulled by the same outline rules as a floor's, one commit each.
import { act } from 'react'
import { Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FLOOR_Y } from '../../core/constants'
import { OFF_LOT, PULL_STOPPED } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { Selection, ToolId, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { ARROW_PX } from '../../scene/ArrowHandle'
import { arrowCentre, arrowStart, dragArrow, heldNumbers, pixelsApart } from '../../scene/arrowTestKit'
import { groundSubscribers } from '../../scene/groundPointer'
import { previewMaterial } from '../floors/materials'
import { isMesh, mountScene, worldBox, type Rig, type World } from '../walls/testRig'
import { at, house, rect } from './testDocs'
import { VoidSideArrows } from './VoidSideArrows'
import { VoidsLayer } from './VoidsLayer'

vi.mock('@react-three/drei', () => ({
  Line: () => <group name="line" />,
}))

let rig: Rig

/** level 1's floor: the 3 m ground plus the 0.2 m slab on its wall tops */
const BASE = 3.2
/** 2 m by 2 m about the middle of the upper room: edge 0 is the top (z = -1), 1 the right, 2 the bottom, 3 the left. */
const NODES: Vec2[] = rect(-1, -1, 1, 1)
const stored = () => useHouse.getState().doc.voids.v
const history = () => useHouse.getState().past.map((entry) => entry.label)
const toasts = (message: string) => useUI.getState().toasts.filter((toast) => toast.message === message)
const arrows = () =>
  rig
    .find((o): o is Object3D => o.name.startsWith('arrow:'))
    .map((o) => o.name.slice('arrow:'.length))
    .sort()
const ghosts = () => rig.find(isMesh).filter((mesh) => mesh.material === previewMaterial(false))

interface Setup {
  nodes?: Vec2[]
  bulges?: number[]
  levelId?: string
  tool?: ToolId
  editing?: boolean
  selected?: Selection[]
  /** mount the whole voids layer, not only the arrows */
  layer?: boolean
}

async function open({ nodes = NODES, bulges, levelId = 'l1', tool = 'select', editing = false, selected, layer = false }: Setup = {}) {
  const doc = house()
  doc.voids.v = { id: 'v', levelId, nodes, ...(bulges ? { bulges } : {}), railing: false, railingFinish: { kind: 'metal', color: '#6e757d' } }
  doc.voids.w = { id: 'w', levelId, nodes: rect(2, 2, 2.5, 2.5), railing: false, railingFinish: { kind: 'metal', color: '#6e757d' } }
  useHouse.getState().load(doc)
  useUI.setState({ tool, editing, activeLevelId: 'l1', floorMode: 'floor', toasts: [] })
  useUI.getState().setSelected(selected ?? [{ kind: 'void', id: 'v' }])
  rig = await mountScene(layer ? <VoidsLayer /> : <VoidSideArrows />)
}

/** Drags an arrow, then lets the scene catch up with the commit. */
async function pull(name: string, by: World[]) {
  await dragArrow(rig, name, by)
  await act(async () => {})
}

const near = (actual: World | undefined, expected: World) => expected.forEach((v, i) => expect(actual![i]).toBeCloseTo(v, 6))
/**
 * How far out from its foot the middle of a side arrow's pointer box stands in the tests, where nothing scales an
 * arrow, so it is 1 long: past the gap (14 of the arrow's 40 px), then half its length.
 */
const OUT = 14 / ARROW_PX + 0.5

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('where a void\'s side arrows stand', () => {
  it("gives one arrow per edge, out from its middle on its level's floor past a gap, pointing out", async () => {
    await open()
    expect(arrows()).toEqual(['side:0', 'side:1', 'side:2', 'side:3'])
    near(arrowCentre(rig, 'side:0'), [0, BASE + FLOOR_Y, -1 - OUT])
    near(arrowCentre(rig, 'side:1'), [1 + OUT, BASE + FLOOR_Y, 0])
    near(arrowCentre(rig, 'side:2'), [0, BASE + FLOOR_Y, 1 + OUT])
    near(arrowCentre(rig, 'side:3'), [-1 - OUT, BASE + FLOOR_Y, 0])
  })

  it('starts each arrow 14 px out from the middle of its edge, on screen', async () => {
    await open()
    // The test camera looks straight down, so the flat arrows show at their full length once a frame sizes them.
    await rig.frame()
    const middles: World[] = [[0, BASE + FLOOR_Y, -1], [1, BASE + FLOOR_Y, 0], [0, BASE + FLOOR_Y, 1], [-1, BASE + FLOOR_Y, 0]]
    middles.forEach((middle, i) => expect(pixelsApart(rig, middle, arrowStart(rig, `side:${i}`)!)).toBeCloseTo(14, 6))
  })

  it('points out whichever way the outline is drawn', async () => {
    await open({ nodes: [...NODES].reverse() })
    // Reversed, the outline starts at (-1, 1): edge 0 is the bottom, 1 the right, 2 the top, 3 the left.
    near(arrowCentre(rig, 'side:0'), [0, BASE + FLOOR_Y, 1 + OUT])
    near(arrowCentre(rig, 'side:3'), [-1 - OUT, BASE + FLOOR_Y, 0])
  })

  it('shows with the voids layer too, which is where the scene gets it', async () => {
    await open({ layer: true })
    expect(arrows()).toEqual(['side:0', 'side:1', 'side:2', 'side:3'])
  })
})

describe('when a void\'s side arrows show', () => {
  it('shows none in edit mode, and comes back with build mode', async () => {
    await open({ editing: true })
    expect(arrows()).toEqual([])
    await act(async () => useUI.getState().setEditing(false))
    expect(arrows()).toHaveLength(4)
    await act(async () => useUI.getState().setEditing(true))
    expect(arrows()).toEqual([])
  })

  it('shows none under another tool, with nothing selected, or with something else selected', async () => {
    await open({ tool: 'wall' })
    expect(arrows()).toEqual([])
    // Choosing a tool drops the selection, so the void is picked again.
    await act(async () => {
      useUI.getState().setTool('select')
      useUI.getState().setSelection({ kind: 'void', id: 'v' })
    })
    expect(arrows()).toHaveLength(4)
    await act(async () => useUI.getState().setSelection(null))
    expect(arrows()).toEqual([])
    await act(async () => useUI.getState().setSelection({ kind: 'floor', id: 'nothing' }))
    expect(arrows()).toEqual([])
  })

  it('shows none with two voids selected', async () => {
    await open({ selected: [{ kind: 'void', id: 'v' }, { kind: 'void', id: 'w' }] })
    expect(arrows()).toEqual([])
  })

  it('shows none for a void on a level above the active one, which is not drawn', async () => {
    await open()
    await act(async () => useUI.setState({ activeLevelId: 'ground' }))
    expect(arrows()).toEqual([])
  })
})

describe("pulling a void's side arrow", () => {
  // The test camera looks straight down from 20 m: about 3 px a metre, so a drag must travel past 1 m to
  // count as one. Each pull here goes out far and comes back to the length it means.
  it('moves that edge parallel to itself, its neighbours following, in one undo step named "Resize void"', async () => {
    await open()
    await pull('side:0', [[0, 0, -3], [0, 0, -1]])
    expect(stored().nodes).toEqual(rect(-1, -2, 1, 1))
    expect(history()).toEqual(['Resize void'])
    useHouse.getState().undo()
    expect(stored().nodes).toEqual(NODES)
  })

  it.each<[number, World[], Vec2[]]>([
    [1, [[3, 0, 0], [1, 0, 0]], rect(-1, -1, 2, 1)],
    [2, [[0, 0, 3], [0, 0, 1]], rect(-1, -1, 1, 2)],
    [3, [[-3, 0, 0], [-1, 0, 0]], rect(-2, -1, 1, 1)],
  ])('pulls edge %i out through its own arrow', async (edge, by, expected) => {
    await open()
    await pull(`side:${edge}`, by)
    expect(stored().nodes).toEqual(expected)
  })

  it('shrinks it when pulled in, and snaps to 0.05 m', async () => {
    await open()
    await pull('side:1', [[-3, 0, 0], [-0.53, 0, 0]])
    expect(stored().nodes).toEqual(rect(-1, -1, 0.45, 1))
  })

  it('changes nothing but the outline: the railing stays as it was', async () => {
    await open()
    await pull('side:0', [[0, 0, -3], [0, 0, -1]])
    expect(stored()).toMatchObject({ levelId: 'l1', railing: false, railingFinish: { kind: 'metal', color: '#6e757d' } })
  })

  it('shows the pulled outline as a translucent fill while held, the arrow with it, and commits nothing yet', async () => {
    await open()
    const from = arrowCentre(rig, 'side:0')!
    expect(ghosts()).toHaveLength(0)
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0], from[1], from[2] - 3], 1)
    await rig.send('Move', [from[0], from[1], from[2] - 1], 1)
    expect(ghosts()).toHaveLength(1)
    const box = worldBox(ghosts()[0])
    expect([box.min.x, box.max.x, box.min.z, box.max.z]).toEqual([-1, 1, -2, 1])
    expect(box.max.y).toBeGreaterThan(BASE + FLOOR_Y)
    expect(box.max.y).toBeLessThan(BASE + FLOOR_Y + 0.01)
    near(arrowCentre(rig, 'side:0'), [0, BASE + FLOOR_Y, -2 - OUT])
    expect(heldNumbers()).toEqual(['3.00 m'])
    expect(stored().nodes).toEqual(NODES)
    expect(history()).toEqual([])
    await rig.send('Up', [from[0], from[1], from[2] - 1])
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
    await act(async () => {})
    expect(ghosts()).toHaveLength(0)
    expect(history()).toEqual(['Resize void'])
  })

  it('gives a held pull up on Escape, with no commit and nothing left showing', async () => {
    await open()
    const from = arrowCentre(rig, 'side:0')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0], from[1], from[2] - 3], 1)
    expect(ghosts()).toHaveLength(1)
    await act(async () => void emitToolKey('Escape'))
    expect(ghosts()).toHaveLength(0)
    await rig.send('Up', [from[0], from[1], from[2] - 3])
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
    await act(async () => {})
    expect(history()).toEqual([])
    expect(stored().nodes).toEqual(NODES)
  })

  it('stops at the last outline that crosses nothing and has no short side, saying so once', async () => {
    await open()
    // The void is 2 m deep; pulling the top in until the sides are 0.1 m: 1.9 m.
    await pull('side:0', [[0, 0, 1.5], [0, 0, 5]])
    expect(stored().nodes).toEqual(rect(-1, 0.9, 1, 1))
    expect(toasts(PULL_STOPPED)).toHaveLength(1)
    expect(history()).toEqual(['Resize void'])
  })

  it('stops at the edge of the lot, saying so once', async () => {
    await open({ nodes: rect(8, -1, 11.5, 1) })
    await pull('side:1', [[2.5, 0, 0], [1, 0, 0]])
    expect(stored().nodes).toEqual(rect(8, -1, 12, 1))
    expect(toasts(OFF_LOT)).toHaveLength(1)
  })

  it('commits nothing when the void was changed under the held arrow', async () => {
    await open()
    const from = arrowCentre(rig, 'side:0')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0], from[1], from[2] - 3], 1)
    // Something else changes the void while the arrow is held (an undo from the keyboard, say).
    await act(async () => useHouse.getState().commit('Move void point', (draft) => void (draft.voids.v.nodes[0].x = -1.5)))
    await rig.send('Up', [from[0], from[1], from[2] - 3])
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
    await act(async () => {})
    expect(history()).toEqual(['Move void point'])
    expect(stored().nodes[0]).toEqual({ x: -1.5, z: -1 })
    expect(ghosts()).toHaveLength(0)
  })

  it('commits nothing for a click, or a pull let go where it began', async () => {
    await open()
    await pull('side:0', [])
    await pull('side:0', [[0, 0, -3], [0, 0, 0]])
    expect(history()).toEqual([])
  })
})

describe('a round void (SPEC v57 rule 16)', () => {
  const ROUND = { nodes: [at(-1, 0), at(1, 0)], bulges: [1, 1] }

  it('has one arrow, for its diameter, out from the second of its points', async () => {
    await open(ROUND)
    expect(arrows()).toEqual(['diameter'])
    near(arrowCentre(rig, 'diameter'), [1 + OUT, BASE + FLOOR_Y, 0])
  })

  it('grows on both sides about its middle, one commit, shown while it is held', async () => {
    await open(ROUND)
    const from = arrowCentre(rig, 'diameter')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0] + 3, from[1], from[2]], 1)
    await rig.send('Move', [from[0] + 0.5, from[1], from[2]], 1)
    expect(heldNumbers()).toEqual(['Diameter 3.00 m'])
    expect(ghosts()).toHaveLength(1)
    expect(history()).toEqual([])
    await act(async () => void emitToolKey('Escape'))
    expect(ghosts()).toHaveLength(0)
    expect(stored().nodes).toEqual(ROUND.nodes)
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
    await act(async () => {})
    await pull('diameter', [[3, 0, 0], [0.5, 0, 0]])
    expect(stored()).toMatchObject({ nodes: [at(-1.5, 0), at(1.5, 0)], bulges: [1.5, 1.5] })
    expect(history()).toEqual(['Resize void'])
  })

  it('stops at the least diameter one is drawn with', async () => {
    await open(ROUND)
    await pull('diameter', [[-3, 0, 0]])
    expect(stored()).toMatchObject({ nodes: [at(-0.25, 0), at(0.25, 0)], bulges: [0.25, 0.25] })
  })

  it('stops at the edge of the lot, saying so once', async () => {
    await open({ nodes: [at(-1, 10.5), at(1, 10.5)], bulges: [1, 1] })
    await pull('diameter', [[3, 0, 0], [2, 0, 0]])
    expect(stored().nodes).toEqual([at(-1.5, 10.5), at(1.5, 10.5)])
    expect(toasts(OFF_LOT)).toHaveLength(1)
  })

  it('has none where its two bends differ', async () => {
    await open({ nodes: ROUND.nodes, bulges: [1, 0.5] })
    expect(arrows()).toEqual([])
  })
})
