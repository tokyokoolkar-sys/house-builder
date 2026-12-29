// The layer in the real scene: what its view sees among the features' own meshes and handles, and
// that the ring and the ghost are drawn.
import { act } from 'react'
import { Raycaster, Scene, Vector3, type Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { selectedClip } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import type { Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { stubCanvas } from '../../features/finishes/canvasStub'
import { useColumnDrag } from '../../features/columns/columnDrag'
import { ColumnsLayer } from '../../features/columns/ColumnsLayer'
import { FloorsLayer } from '../../features/floors/FloorsLayer'
import { StairsLayer } from '../../features/stairs/StairsLayer'
import { docWith } from '../../features/walls/testDocs'
import { mountScene, type Rig } from '../../features/walls/testRig'
import { WallsLayer } from '../../features/walls/WallsLayer'
import { groundSubscribers } from '../groundPointer'
import { GroupLayer } from '../GroupLayer'
import { useGroupDrag } from './gestures'
import { createView } from './view'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => <group name="line" />, Edges: () => null }))

let rig: Rig

function house() {
  const doc = docWith({ w: [-6, -4, -2, -4] })
  const finish = { kind: 'plaster', color: 'chalk' } as never
  doc.floors.f = {
    id: 'f',
    levelId: 'ground',
    nodes: [{ x: 1, z: -5 }, { x: 5, z: -5 }, { x: 5, z: -1 }, { x: 1, z: -1 }],
    height: 0,
    finish: { kind: 'oak', color: 'oak' } as never,
    sideFinish: finish,
  }
  doc.columns.c = { id: 'c', levelId: 'ground', at: { x: -4, z: 2 }, section: 'square', width: 0.4, height: 3, finish }
  doc.stairs.s = { id: 's', levelId: 'ground', at: { x: 0, z: 4 }, dir: 0, width: 1, finish } as never
  return doc
}

// No frame is ever run: arrows would size themselves for the rig's 100 px canvas and cover whole objects.
// In edit mode, where the dots and the ring are.
async function open(...selected: Selection[]) {
  useHouse.getState().load(house())
  useUI.setState({ tool: 'select', editing: true, activeLevelId: 'ground', toasts: [] })
  useUI.getState().setSelected(selected)
  rig = await mountScene(
    <>
      <WallsLayer />
      <FloorsLayer />
      <ColumnsLayer />
      <StairsLayer />
      <GroupLayer />
    </>,
  )
}

/** what the layer's own view finds under a world point, through the rig's straight-down camera */
function under(x: number, y: number, z: number) {
  let scene: Object3D = rig.find((o): o is Object3D => o.type === 'Mesh')[0]
  while (scene.parent) scene = scene.parent
  const view = createView(
    () => ({ camera: rig.camera(), scene: scene as Scene, raycaster: new Raycaster() }),
    () => ({ left: 0, top: 0, width: 100, height: 100 }),
  )
  return view.under(view.project(new Vector3(x, y, z))!)
}

const tagOf = (found: ReturnType<typeof under>) => (found.tag && 'selection' in found.tag ? found.tag.selection.kind : null)
const lines = () => rig.find((o): o is Object3D => o.name === 'line')

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  // The finishes draw on canvases, and the layer puts its selection box on the page.
  stubCanvas()
  const make = document.createElement.bind(document)
  Object.assign(document, {
    body: { append: () => {} },
    createElement: (tag: string) => Object.assign(make(tag), { style: {}, remove: () => {} }),
  })
})
afterEach(async () => {
  await rig.unmount()
  useGroupDrag.setState({ drag: null, box: null, ringHover: false })
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('the view in the real scene', () => {
  it('sees each body as its object, never as a handle', async () => {
    await open()
    for (const [kind, x, y, z] of [
      ['wall', -4, 3, -4],
      ['floor', 3, 0, -3],
      ['column', -4, 3, 2],
      ['stair', 1, 1, 4],
    ] as const) {
      const found = under(x, y, z)
      expect([kind, tagOf(found), found.handle]).toEqual([kind, kind, false])
    }
    expect(under(7, 0, 7)).toMatchObject({ handle: false, tag: null })
  })

  it('leaves a selected floor’s node dots to the floor', async () => {
    await open({ kind: 'floor', id: 'f' })
    expect(under(1, 0.03, -5).handle).toBe(true)
    // Away from the corners and the height arrow, the floor is still its own to slide.
    expect(under(2, 0, -2).handle).toBe(false)
  })

  it('leaves a selected wall’s bend dot to the wall', async () => {
    await open({ kind: 'wall', id: 'w' })
    expect(under(-4, 3, -4).handle).toBe(true)
  })
})

describe('GroupLayer', () => {
  it('draws no ring with nothing selected', async () => {
    await open()
    const without = lines().length
    await rig.unmount()
    await open({ kind: 'column', id: 'c' }, { kind: 'wall', id: 'w' })
    expect(without).toBe(0)
    expect(lines().length).toBeGreaterThan(0)
  })

  it('leaves the ring out while the column is shown elsewhere by its own drag (v57)', async () => {
    await open({ kind: 'column', id: 'c' })
    const { doc } = useHouse.getState()
    const column = { ...doc.columns.c, at: { x: 3, z: 3 } }
    await act(async () => useColumnDrag.setState({ drag: { id: 'c', kind: 'move', column, start: { x: 0, y: 0 }, grip: null, doc } }))
    expect(lines()).toHaveLength(0)
    await act(async () => useColumnDrag.setState({ drag: null }))
    expect(lines().length).toBeGreaterThan(0)
  })

  it('draws the ring with Edit mode and without (v57 rule 17)', async () => {
    await open({ kind: 'column', id: 'c' }, { kind: 'wall', id: 'w' })
    const editing = lines().length
    await act(async () => useUI.getState().setEditing(false))
    expect(lines()).toHaveLength(editing)
    await act(async () => useUI.getState().setTool('wall'))
    expect(lines()).toHaveLength(0)
  })

  it('draws the ghost while a drag is under way', async () => {
    await open({ kind: 'wall', id: 'w' }, { kind: 'column', id: 'c' })
    const meshes = () => rig.find((o): o is Object3D => o.type === 'Mesh').length
    const before = meshes()
    const placement = { centre: { x: 0, z: 0 }, offset: { x: 1, z: 0 } }
    await act(async () => useGroupDrag.setState({ drag: { kind: 'slide', clip: selectedClip().clip, placement, invalid: false } }))
    expect(meshes()).toBeGreaterThan(before)
  })
})
