// The shape tool on walls, the knife, the push arrow and the slide, through R3F's real event system (SPEC v10).
import { act, type ReactNode } from 'react'
import type { Mesh, Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLOR_INVALID, HANDLE_COLOR } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { handleKeyDown, handleRightClick } from '../../core/keyboard'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { arrowCentre, numberOf } from '../../scene/arrowTestKit'
import { heldShape } from '../../scene/group/heldLook'
import { groundSubscribers } from '../../scene/groundPointer'
import { docWith } from '../walls/testDocs'
import { mountScene, type Rig, type World } from '../walls/testRig'
import { WallsLayer } from '../walls/WallsLayer'
import { CUT_WAITS } from './cutLook'
import { resetKnife, useKnife } from './knife/knifeStore'
import { ShapesLayer } from './ShapesLayer'
import { useShapeTool, type ShapeToolKind } from './shapeToolStore'
import { wallSnapBox } from './wallSnap'
import { LOT_DEFAULT } from '../../core/constants'
import { HANDLE_RIM_COLOR } from '../../scene/handleLook'

const LOT_HALF = LOT_DEFAULT / 2

const said = vi.hoisted(() => ({ now: [] as unknown[] }))
// drei's Html and Line need a page and a real renderer.
vi.mock('@react-three/drei', () => ({
  Html: ({ children }: { children: ReactNode }) => (said.now.push(children), null),
  Line: ({ color }: { color: string }) => <group name="knife-line" userData={{ color }} />,
}))

let rig: Rig

/** One 6 m wall along x through the origin, a at x = -3: the camera, in front and above, sees its right face. */
const oneWall = (): HouseDoc => docWith({ w: [-3, 0, 3, 0] })
const FACE = 0.075
/** a point of the wall's near face: metres along from a, metres up */
const on = (along: number, up: number): World => [along - 3, up, FACE]

async function open(doc: HouseDoc, kind: ShapeToolKind | null = 'knife', mode: 'solid' | 'cut' = 'cut') {
  useHouse.getState().load(doc)
  useUI.getState().setTool(kind ? 'shape' : 'select')
  if (kind) useShapeTool.setState({ kind, mode })
  rig = await mountScene(
    <>
      <WallsLayer />
      <ShapesLayer />
    </>,
  )
  const camera = rig.camera()
  camera.position.set(0, 7, 9)
  camera.up.set(0, 1, 0)
  camera.lookAt(0, 1, 0)
  camera.updateMatrixWorld()
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  groundSubscribers.clear()
  resetKnife()
  useUI.setState({ tool: 'select', selection: null, selected: [], toasts: [], viewing: null, editing: false, hoveredNode: null })
})
afterEach(async () => {
  await rig.unmount()
  vi.unstubAllGlobals()
})

const doc = () => useHouse.getState().doc
const shapes = () => Object.values(doc().shapes)
const labels = () => useHouse.getState().past.map((entry) => entry.label)
const named = (name: string) => rig.find((o): o is Object3D => o.name === name)
const ghostMaterial = () => (named('shape-ghost')[0] as Mesh | undefined)?.material
const press = (key: string) =>
  act(async () => handleKeyDown({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false, target: null, preventDefault: () => {} }))
const release = () => act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))

/** Click these points of the face, then the first again to close. */
async function outline(...points: [number, number][]) {
  for (const [along, up] of [...points, points[0]]) await rig.click(on(along, up))
}
const TRIANGLE: [number, number][] = [[2, 0.5], [4, 0.5], [4, 1.5]]

/** Press the push arrow and move it `dz` metres out of the face, without letting go. */
async function pull(dz: number): Promise<World> {
  const [x, y, z] = arrowCentre(rig, 'push')!
  await rig.send('Down', [x, y, z], 1)
  // The rig's screen is 100 px: a long move first, to be past the click slop, then to where the test wants it.
  if (dz !== 0) await rig.send('Move', [x, y, z + 3], 1)
  await rig.send('Move', [x, y, z + dz], 1)
  return [x, y, z + dz]
}
async function push(dz: number) {
  await pull(dz)
  await release()
}

describe('the placement ghost and clicks', () => {
  it('a Cut box over a wall drops into it, and the click adds it attached and selected', async () => {
    await open(oneWall(), 'box', 'cut')
    await rig.send('Move', on(2, 1.5))
    expect(named('shape-ghost')).toHaveLength(1)
    await rig.click(on(2, 1.5))
    expect(shapes()).toHaveLength(1)
    expect(shapes()[0]).toMatchObject({ mode: 'cut', size: { x: 1, y: 1, z: 0.17 }, lift: 1, attach: { wallId: 'w', offset: 2, side: 'right' } })
    expect(labels()).toEqual(['Add shape'])
    expect(useUI.getState().selection).toEqual({ kind: 'shape', id: shapes()[0].id })
    expect(useUI.getState().tool).toBe('shape')
  })

  it('a solid never snaps to a wall', async () => {
    await open(oneWall(), 'box', 'solid')
    await rig.click(on(2, 1.5))
    expect(shapes()[0].attach).toBeUndefined()
  })

  it.each(['box', 'cylinder', 'wedge', 'cone', 'sphere'] as const)('shows a %s under the pointer on the ground, in its own finish', async (kind) => {
    await open(oneWall(), kind, 'solid')
    await rig.send('Move', [1, 0, 2])
    expect(ghostMaterial()).toBe(heldShape(DEFAULT_FINISH.wall(), false))
  })

  it('goes red where a click would be refused', async () => {
    await open(oneWall(), 'box', 'solid')
    const camera = rig.camera()
    camera.position.set(LOT_HALF, 10, 9)
    camera.lookAt(LOT_HALF, 0, 0)
    camera.updateMatrixWorld()
    await rig.send('Move', [LOT_HALF + 0.4, 0, 0])
    expect(ghostMaterial()).toBe(heldShape(DEFAULT_FINISH.wall(), true))
    expect(said.now).toContain('Everything must stay on the lot')
  })

  it('leaves Escape to the hand, which it empties', async () => {
    await open(oneWall(), 'box', 'solid')
    expect(emitToolKey('Escape')).toBe(false)
  })

  it('shows nothing over the one just placed until the pointer is away from it, and a double click places one (SPEC v57 rule 8)', async () => {
    await open(oneWall(), 'box', 'solid')
    await rig.click([1, 0, 2])
    await rig.send('Move', [1.05, 0, 2])
    expect(named('shape-ghost')).toEqual([])
    await rig.click([1, 0, 2])
    expect(shapes()).toHaveLength(1)
    await rig.send('Move', [3, 0, 2])
    expect(named('shape-ghost')).toHaveLength(1)
  })

  it('a cut that waits is the dark of its hole, on the wall and on the ground', async () => {
    await open(oneWall(), 'box', 'cut')
    for (const at of [on(2, 1.5), [1, 0, 2] as World]) {
      await rig.send('Move', at)
      expect(ghostMaterial()).toBe(CUT_WAITS)
    }
  })
})

describe('the knife', () => {
  const points = () => useKnife.getState().outline?.points
  const closed = () => useKnife.getState().outline?.closed

  it('adds snapped points to the face the first one fixed, and closes on the first', async () => {
    await open(oneWall())
    await rig.click(on(2.1, 0.6))
    expect(useKnife.getState().outline).toMatchObject({ face: { wallId: 'w', side: 'right' }, points: [{ x: 2, z: 0.5 }] })
    await rig.click(on(4, 0.5))
    await rig.click(on(4, 1.5))
    expect(closed()).toBe(false)
    await rig.click(on(2, 0.5))
    expect(closed()).toBe(true)
    expect(named('arrow:push')).toHaveLength(1)
    expect(shapes()).toEqual([])
  })

  it('shows red and ignores a click that would cross an edge', async () => {
    await open(oneWall())
    for (const [along, up] of [[2, 0.5], [4, 1.5], [4, 0.5]]) await rig.click(on(along, up))
    await rig.send('Move', on(2, 1.5))
    expect(named('knife-line').at(-1)!.userData.color).toBe(COLOR_INVALID)
    await rig.click(on(2, 1.5))
    expect(points()).toHaveLength(3)
  })

  it('v57: its white line and points have a dark rim, open and closed, for a white wall', async () => {
    await open(oneWall())
    const seen = () => [named('knife-line').map((line) => line.userData.color), named('knife-rim').length, named('knife-point').length]
    for (const [along, up] of [[2, 0.5], [4, 0.5], [4, 1.5]]) await rig.click(on(along, up))
    await rig.send('Move', on(3, 1.5))
    expect(seen()).toEqual([[HANDLE_RIM_COLOR, HANDLE_COLOR], 4, 4])
    await press('Enter')
    expect(seen()).toEqual([[HANDLE_RIM_COLOR, HANDLE_COLOR], 3, 3])
  })

  it('closes on Enter only with three points; Backspace and a right click take points back', async () => {
    await open(oneWall())
    await rig.click(on(2, 0.5))
    await rig.click(on(4, 0.5))
    await press('Enter')
    expect(closed()).toBe(false)
    await rig.click(on(4, 1.5))
    await press('Enter')
    expect(closed()).toBe(true)
    await press('Backspace')
    expect(points()).toHaveLength(2)
    handleRightClick()
    expect(points()).toHaveLength(1)
  })

  it('Escape drops the outline, and a second is the hand’s', async () => {
    await open(oneWall())
    await rig.click(on(2, 0.5))
    await press('Escape')
    expect(useKnife.getState().outline).toBeNull()
    expect(useUI.getState().tool).toBe('shape')
    expect(emitToolKey('Escape')).toBe(false)
  })

  it('draws on a curved wall too (SPEC v50 rule 16)', async () => {
    const curved = oneWall()
    curved.walls.w.bulge = 0.2
    await open(curved)
    await rig.click([0, 1, 0.275])
    expect(useUI.getState().toasts).toEqual([])
    expect(useKnife.getState().outline?.points).toHaveLength(1)
  })

  it('drops the outline when the house changes under it', async () => {
    await open(oneWall())
    await rig.click(on(2, 0.5))
    await act(async () => useHouse.getState().deleteWall('w'))
    expect(useKnife.getState().outline).toBeNull()
  })

  it('pushed out makes an attached solid, in one "Knife" commit, selected', async () => {
    await open(oneWall())
    await outline(...TRIANGLE)
    await push(0.5)
    expect(shapes()[0]).toMatchObject({ kind: 'prism', mode: 'solid', lift: 0.5, size: { x: 2, y: 1, z: 0.5 }, attach: { wallId: 'w', offset: 3, side: 'right' } })
    expect(labels()).toEqual(['Knife'])
    expect(useUI.getState().selection).toEqual({ kind: 'shape', id: shapes()[0].id })
    expect(useKnife.getState().outline).toBeNull()
  })

  it('v57: the arrow of an outline not pushed yet has no number; held, it says which way and how deep', async () => {
    await open(oneWall())
    await outline(...TRIANGLE)
    expect(numberOf('push').read()).toBeNull()
    await pull(0.5)
    expect(numberOf('push').read()).toBe('Out 0.5 m')
    // Seen from its end too, where a number has its handle's word in front.
    numberOf('push').aside = true
    expect(numberOf('push').reads()).toBe('Out 0.5 m')
    await release()
  })

  it('pushed in makes a cut that goes through', async () => {
    await open(oneWall())
    await outline(...TRIANGLE)
    await push(-0.4)
    expect(shapes()[0]).toMatchObject({ mode: 'cut', size: { z: 0.17 } })
  })

  it('let go back at the face places nothing and drops the outline', async () => {
    await open(oneWall())
    await outline(...TRIANGLE)
    const at = await pull(0.5)
    await rig.send('Move', [at[0], at[1], at[2] - 0.5], 1)
    await release()
    expect(shapes()).toEqual([])
    expect(useKnife.getState().outline).toBeNull()
  })

  it('keeps the outline for a click on the arrow, and for Escape in mid push', async () => {
    await open(oneWall())
    await outline(...TRIANGLE)
    await push(0)
    expect(closed()).toBe(true)
    await pull(0.5)
    await press('Escape')
    await release()
    expect(closed()).toBe(true)
    expect(shapes()).toEqual([])
    expect(useUI.getState().tool).toBe('shape')
  })
})

/** A house with a cut box in the wall, selected under the select tool. */
async function selectedBox() {
  const initial = oneWall()
  initial.shapes.b = wallSnapBox(initial, { wallId: 'w', along: 3, y: 1.5, side: 'right', point: { x: 0, z: FACE } }, 'b', 0.5)!
  await open(initial, null)
  await act(async () => useUI.getState().setSelection({ kind: 'shape', id: 'b' }))
}

describe('dragging an attached shape’s body', () => {
  const front = 0.085
  const drag = async (to: World) => {
    await rig.send('Down', [0, 1.5, front], 1)
    await rig.send('Move', to, 1)
  }

  it('slides it along the wall, one "Move shape" commit on release', async () => {
    await selectedBox()
    await drag([1, 1.5, front])
    expect(labels()).toEqual([])
    await release()
    expect(doc().shapes.b).toMatchObject({ lift: 1, attach: { offset: 4 }, at: { x: 1, z: 0 } })
    expect(labels()).toEqual(['Move shape'])
  })

  it('detaches it when dragged well off the wall', async () => {
    await selectedBox()
    await drag([0, 0, 3])
    await release()
    expect(doc().shapes.b.attach).toBeUndefined()
    expect(labels()).toEqual(['Move shape'])
  })

  it('gives up on Escape', async () => {
    await selectedBox()
    await drag([1, 1.5, front])
    await press('Escape')
    await release()
    expect(labels()).toEqual([])
  })
})

describe('a selected prism’s push arrow', () => {
  async function selectedPrism() {
    await open(oneWall())
    await outline(...TRIANGLE)
    await push(0.5)
    const [prism] = shapes()
    await act(async () => {
      useUI.getState().setTool('select')
      useUI.getState().setSelection({ kind: 'shape', id: prism.id })
    })
  }

  it('dragged back past the face turns the solid into a cut, one "Push" commit', async () => {
    await selectedPrism()
    await push(-0.6)
    expect(shapes()[0]).toMatchObject({ mode: 'cut', size: { z: 0.1 } })
    expect(labels()).toEqual(['Knife', 'Push'])
  })

  it('is build mode’s only', async () => {
    await selectedPrism()
    expect(named('arrow:push')).toHaveLength(1)
    await act(async () => useUI.getState().setEditing(true))
    expect(named('arrow:push')).toHaveLength(0)
  })
})
