// A drawn floor's side arrows: one per edge on its top, pulled by the shared outline rules, one commit each.
import { act } from 'react'
import { Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FLOOR_Y, GROUND_LEVEL_ID } from '../../core/constants'
import { OFF_LOT, PULL_STOPPED } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { FloorShape, Selection, ToolId, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { ARROW_PX } from '../../scene/ArrowHandle'
import { arrowCentre, arrowStart, dragArrow, pixelsApart } from '../../scene/arrowTestKit'
import { groundSubscribers } from '../../scene/groundPointer'
import { house, rect } from '../voids/testDocs'
import { isMesh, mountScene, worldBox, type Rig, type World } from '../walls/testRig'
import { FloorArrows } from './FloorArrows'
import { FloorSideArrows } from './FloorSideArrows'
import { useBlendDrag } from './blendDrag'
import { previewMaterial } from './materials'

vi.mock('@react-three/drei', () => ({
  Html: ({ children }: { children: unknown }) => <group name="arrow-label" userData={{ text: String(children) }} />,
}))

let rig: Rig

/** 4 m by 2 m about the origin: edge 0 is the top (z = -1), 1 the right, 2 the bottom, 3 the left. */
const NODES: Vec2[] = rect(-2, -1, 2, 1)
const stored = () => useHouse.getState().doc.floors.f
const history = () => useHouse.getState().past.map((entry) => entry.label)
const toasts = (message: string) => useUI.getState().toasts.filter((toast) => toast.message === message)
const arrows = () =>
  rig
    .find((o): o is Object3D => o.name.startsWith('arrow:'))
    .map((o) => o.name.slice('arrow:'.length))
    .sort()
const ghosts = () => rig.find(isMesh).filter((mesh) => mesh.material === previewMaterial(false))
const labels = () => rig.find((o): o is Object3D => o.name === 'arrow-label').map((o) => o.userData.text as string)

interface Setup {
  nodes?: Vec2[]
  /** v19: the floor's bulges */
  bulges?: number[]
  height?: number
  levelId?: string
  active?: string
  tool?: ToolId
  editing?: boolean
  selected?: Selection[]
  /** also mount the height arrow */
  withHeight?: boolean
  /** v46: Smooth blend and Roundness */
  blend?: Pick<FloorShape, 'smoothBlend' | 'roundness'>
}

async function open({ nodes = NODES, bulges, height = 0, levelId = GROUND_LEVEL_ID, active = levelId, tool = 'select', editing = false, selected, withHeight = false, blend }: Setup = {}) {
  const doc = house()
  const floor: FloorShape = {
    id: 'f',
    levelId,
    nodes,
    ...(bulges ? { bulges } : {}),
    finish: { kind: 'oak', color: '#be9060' },
    height,
    sideFinish: { kind: 'plaster', color: 'chalk' },
    ...blend,
  }
  doc.floors.f = floor
  doc.floors.g = { ...floor, id: 'g', nodes: rect(5, 5, 7, 7) }
  doc.voids.v = { id: 'v', levelId: 'l1', nodes: rect(-1, -1, 1, 1), railing: true, railingFinish: { kind: 'metal', color: '#6e757d' } }
  useHouse.getState().load(doc)
  useUI.setState({ tool, editing, activeLevelId: active, toasts: [] })
  useUI.getState().setSelected(selected ?? [{ kind: 'floor', id: 'f' }])
  rig = await mountScene(
    <>
      {withHeight ? <FloorArrows /> : null}
      <FloorSideArrows />
    </>,
  )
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

describe('where the side arrows stand', () => {
  it('gives one arrow per edge, out from its middle on the floor past a gap, pointing out', async () => {
    await open()
    expect(arrows()).toEqual(['side:0', 'side:1', 'side:2', 'side:3'])
    near(arrowCentre(rig, 'side:0'), [0, FLOOR_Y, -1 - OUT])
    near(arrowCentre(rig, 'side:1'), [2 + OUT, FLOOR_Y, 0])
    near(arrowCentre(rig, 'side:2'), [0, FLOOR_Y, 1 + OUT])
    near(arrowCentre(rig, 'side:3'), [-2 - OUT, FLOOR_Y, 0])
  })

  it('starts each arrow 14 px out from the middle of its edge, on screen', async () => {
    await open()
    // The test camera looks straight down, so the flat arrows show at their full length once a frame sizes them.
    await rig.frame()
    const middles: World[] = [[0, FLOOR_Y, -1], [2, FLOOR_Y, 0], [0, FLOOR_Y, 1], [-2, FLOOR_Y, 0]]
    middles.forEach((middle, i) => expect(pixelsApart(rig, middle, arrowStart(rig, `side:${i}`)!)).toBeCloseTo(14, 6))
  })

  it('points out whichever way the outline is drawn', async () => {
    await open({ nodes: [...NODES].reverse() })
    // Reversed, the outline starts at (-2, 1): edge 0 is the bottom, 1 the right, 2 the top, 3 the left.
    near(arrowCentre(rig, 'side:0'), [0, FLOOR_Y, 1 + OUT])
    near(arrowCentre(rig, 'side:1'), [2 + OUT, FLOOR_Y, 0])
    near(arrowCentre(rig, 'side:2'), [0, FLOOR_Y, -1 - OUT])
    near(arrowCentre(rig, 'side:3'), [-2 - OUT, FLOOR_Y, 0])
  })

  it('points a reflex edge into the notch, away from the inside', async () => {
    await open({ nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 2 }, { x: 2, z: 2 }, { x: 2, z: 4 }, { x: 0, z: 4 }] })
    // Edge 2, (4, 2) to (2, 2): the floor is below it (z < 2), so out is +z.
    near(arrowCentre(rig, 'side:2'), [3, FLOOR_Y, 2 + OUT])
  })

  it("stands on a platform's top", async () => {
    await open({ height: 0.6 })
    near(arrowCentre(rig, 'side:0'), [0, 0.6, -1 - OUT])
  })

  it("stands on the floor's own level, above the ground floor of the house", async () => {
    await open({ levelId: 'l1' })
    // Level 1's floor is the 3 m of wall and the 0.2 m slab up.
    near(arrowCentre(rig, 'side:0'), [0, 3.2 + FLOOR_Y, -1 - OUT])
  })

  it('shows for a floor on a level below the active one too, at its own height', async () => {
    await open({ levelId: GROUND_LEVEL_ID, active: 'l1' })
    near(arrowCentre(rig, 'side:0'), [0, FLOOR_Y, -1 - OUT])
  })

  it('leaves the platform height arrow where it is, with no gap', async () => {
    await open({ withHeight: true, height: 0.3 })
    expect(arrows()).toEqual(['height', 'side:0', 'side:1', 'side:2', 'side:3'])
    // Up from the middle of the platform's top, half its own length.
    near(arrowCentre(rig, 'height'), [0, 0.3 + 0.5, 0])
  })
})

describe('when the side arrows show', () => {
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
    // Choosing a tool drops the selection, so the floor is picked again.
    await act(async () => {
      useUI.getState().setTool('select')
      useUI.getState().setSelection({ kind: 'floor', id: 'f' })
    })
    expect(arrows()).toHaveLength(4)
    await act(async () => useUI.getState().setSelection(null))
    expect(arrows()).toEqual([])
    await act(async () => useUI.getState().setSelection({ kind: 'void', id: 'v' }))
    expect(arrows()).toEqual([])
  })

  it('shows none with two floors selected', async () => {
    await open({ selected: [{ kind: 'floor', id: 'f' }, { kind: 'floor', id: 'g' }] })
    expect(arrows()).toEqual([])
  })

  it('moves to another floor when it is selected', async () => {
    await open()
    await act(async () => useUI.getState().setSelection({ kind: 'floor', id: 'g' }))
    near(arrowCentre(rig, 'side:0'), [6, FLOOR_Y, 5 - OUT])
  })
})

describe('pulling a side arrow', () => {
  it('v19: keeps a curved edge\'s bulge as a roof does, and stands that edge\'s arrow on its curve', async () => {
    await open({ bulges: [0.5, 0, 0, 0] })
    // Edge 0's arc bows out to z = -1.5, so its arrow starts past that, not past the chord at z = -1.
    expect(arrowStart(rig, 'side:0')?.[2]).toBeLessThan(-1.5)
    await pull('side:1', [[3, 0, 0], [1, 0, 0]])
    expect(stored().nodes).toEqual(rect(-2, -1, 3, 1))
    expect(stored().bulges).toEqual([0.5, 0, 0, 0])
    expect(history()).toEqual(['Resize floor'])
  })

  // The test camera looks straight down from 20 m: about 3 px a metre, so a drag must travel past 1 m to
  // count as one. Each pull here goes out far and comes back to the length it means.
  it('moves that edge parallel to itself, its neighbours following, in one undo step named "Resize floor"', async () => {
    await open()
    await pull('side:0', [[0, 0, -3], [0, 0, -1]])
    expect(stored().nodes).toEqual(rect(-2, -2, 2, 1))
    expect(history()).toEqual(['Resize floor'])
    useHouse.getState().undo()
    expect(stored().nodes).toEqual(NODES)
  })

  it.each<[number, World[], Vec2[]]>([
    [1, [[3, 0, 0], [1, 0, 0]], rect(-2, -1, 3, 1)],
    [2, [[0, 0, 3], [0, 0, 1]], rect(-2, -1, 2, 2)],
    [3, [[-3, 0, 0], [-1, 0, 0]], rect(-3, -1, 2, 1)],
  ])('pulls edge %i out through its own arrow', async (edge, by, expected) => {
    await open()
    await pull(`side:${edge}`, by)
    expect(stored().nodes).toEqual(expected)
  })

  it('shrinks it when pulled in, and snaps to 0.05 m', async () => {
    await open()
    await pull('side:1', [[-3, 0, 0], [-1.03, 0, 0]])
    expect(stored().nodes).toEqual(rect(-2, -1, 0.95, 1))
  })

  it("changes nothing but the outline: the floor's height and finish stay", async () => {
    await open({ height: 0.45 })
    await pull('side:0', [[0, 0, -3], [0, 0, -1]])
    expect({ ...stored(), nodes: [] }).toEqual({ ...stored(), nodes: [], height: 0.45, finish: { kind: 'oak', color: '#be9060' } })
    // The arrows stand on the platform's top still.
    near(arrowCentre(rig, 'side:0'), [0, 0.45, -2 - OUT])
  })

  it('works on a floor drawn the other way round', async () => {
    await open({ nodes: [...NODES].reverse() })
    // Edge 3 is the left side here.
    await pull('side:3', [[-3, 0, 0], [-1, 0, 0]])
    expect(stored().nodes.map((p) => p.x).sort((a, b) => a - b)).toEqual([-3, -3, 2, 2])
  })

  it('works on an upper floor, from the level it is on', async () => {
    await open({ levelId: 'l1' })
    await pull('side:0', [[0, 0, -3], [0, 0, -1]])
    expect(stored().nodes).toEqual(rect(-2, -2, 2, 1))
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
    expect([box.min.x, box.max.x, box.min.z, box.max.z]).toEqual([-2, 2, -2, 1])
    // A hair above the floor's top.
    expect(box.max.y).toBeGreaterThan(FLOOR_Y)
    expect(box.max.y).toBeLessThan(FLOOR_Y + 0.01)
    // The arrow rides the edge it pulls, and says by how much.
    near(arrowCentre(rig, 'side:0'), [0, FLOOR_Y, -2 - OUT])
    expect(labels()).toEqual(['+1 m'])
    expect(stored().nodes).toEqual(NODES)
    expect(history()).toEqual([])
    await rig.send('Up', [from[0], from[1], from[2] - 1])
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
    await act(async () => {})
    expect(ghosts()).toHaveLength(0)
    expect(history()).toEqual(['Resize floor'])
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

  it('gives a held pull up when edit mode is switched on', async () => {
    await open()
    const from = arrowCentre(rig, 'side:0')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0], from[1], from[2] - 3], 1)
    await act(async () => useUI.getState().setEditing(true))
    expect(ghosts()).toHaveLength(0)
    await rig.send('Up', [from[0], from[1], from[2] - 3])
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
    await act(async () => {})
    expect(history()).toEqual([])
  })

  it('stops at the last outline that crosses nothing and has no short side, saying so once', async () => {
    await open()
    // The floor is 2 m deep; pulling the top in until the sides are 0.1 m: 1.9 m.
    await pull('side:0', [[0, 0, 1.5], [0, 0, 5]])
    expect(stored().nodes).toEqual(rect(-2, 0.9, 2, 1))
    expect(toasts(PULL_STOPPED)).toHaveLength(1)
    expect(history()).toEqual(['Resize floor'])
  })

  it('stops at the edge of the lot, saying so once', async () => {
    await open({ nodes: rect(8, -1, 11.5, 1) })
    await pull('side:1', [[2.5, 0, 0], [1, 0, 0]])
    expect(stored().nodes).toEqual(rect(8, -1, 12, 1))
    expect(toasts(OFF_LOT)).toHaveLength(1)
  })

  it('does not stop a pull that leaves a corner it does not move off the lot', async () => {
    await open({ nodes: rect(8, -1, 14, 1) })
    await pull('side:3', [[-2.5, 0, 0], [-1, 0, 0]])
    expect(stored().nodes).toEqual(rect(7, -1, 14, 1))
  })

  it('commits nothing when the floor was changed under the held arrow', async () => {
    await open()
    const from = arrowCentre(rig, 'side:0')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0], from[1], from[2] - 3], 1)
    // Something else changes the floor while the arrow is held (an undo from the keyboard, say).
    await act(async () => useHouse.getState().commit('Move floor point', (draft) => void (draft.floors.f.nodes[0].x = -2.5)))
    await rig.send('Up', [from[0], from[1], from[2] - 3])
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
    await act(async () => {})
    expect(history()).toEqual(['Move floor point'])
    expect(stored().nodes[0]).toEqual({ x: -2.5, z: -1 })
    expect(ghosts()).toHaveLength(0)
  })

  it('commits nothing for a click, or a pull let go where it began', async () => {
    await open()
    await pull('side:0', [])
    await pull('side:0', [[0, 0, -3], [0, 0, 0]])
    expect(history()).toEqual([])
  })
})

// v46 (SPEC v46 rule 26): a floor with Smooth blend is drawn by itself, rounded, while it is pulled.
describe('pulling a floor with Smooth blend', () => {
  /** Presses side:1 and moves it 1 m out, held; returns the release. */
  async function hold() {
    const from = arrowCentre(rig, 'side:1')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0] + 3, from[1], from[2]], 1)
    await rig.send('Move', [from[0] + 1, from[1], from[2]], 1)
    await act(async () => {})
    return async () => {
      await rig.send('Up', [from[0] + 1, from[1], from[2]])
      window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
      await act(async () => {})
    }
  }

  it('shows the pulled floor to the floors it fuses with while held, with no ghost of its own, and lets go on release', async () => {
    await open({ blend: { smoothBlend: true, roundness: 0.5 } })
    const release = await hold()
    const { live, pulling } = useBlendDrag.getState()
    expect(pulling).toBe(true)
    expect(live?.id).toBe('f')
    expect(Math.max(...live!.nodes.map((p) => p.x))).toBeGreaterThan(2.5)
    expect(ghosts()).toHaveLength(0)
    await release()
    expect(useBlendDrag.getState().live).toBeNull()
    expect(history().at(-1)).toBe('Resize floor')
  })

  it('lets go when the arrows go away mid-pull', async () => {
    await open({ blend: { smoothBlend: true, roundness: 0.5 } })
    await hold()
    expect(useBlendDrag.getState().live?.id).toBe('f')
    await act(async () => useUI.getState().setSelected([]))
    expect(useBlendDrag.getState().live).toBeNull()
  })

  it('with Smooth blend off, shows nothing and keeps its ghost, as before', async () => {
    await open()
    const release = await hold()
    expect(useBlendDrag.getState().live).toBeNull()
    expect(ghosts()).toHaveLength(1)
    await release()
  })
})
