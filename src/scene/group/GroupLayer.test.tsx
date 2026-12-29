// The layer in the real scene: what its view sees among the features' own meshes and handles, and
// that the ring and the ghost are drawn.
import { act } from 'react'
import { Raycaster, Scene, Vector3, type Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { selectedClip } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import { giveUpDrags } from '../../core/pointer'
import type { Selection, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { stubCanvas } from '../../features/finishes/canvasStub'
import { beginColumnDrag, useColumnDrag } from '../../features/columns/columnDrag'
import { ColumnsLayer } from '../../features/columns/ColumnsLayer'
import { newFurniture } from '../../features/furniture/furnitureKinds'
import { FloorsLayer } from '../../features/floors/FloorsLayer'
import { useStairDrag } from '../../features/stairs/stairDrag'
import { StairsLayer } from '../../features/stairs/StairsLayer'
import { docWith } from '../../features/walls/testDocs'
import { mountScene, type Rig } from '../../features/walls/testRig'
import { WallsLayer } from '../../features/walls/WallsLayer'
import { heldNumbers, numberOf } from '../arrowTestKit'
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

  it('leaves the ring out while the stair is carried off by its own drag, not while it is only pressed (v57)', async () => {
    await open({ kind: 'stair', id: 's' })
    const ring = lines().length
    expect(ring).toBeGreaterThan(0)
    const { doc } = useHouse.getState()
    const held = (at: Vec2) => act(async () => useStairDrag.setState({ drag: { stair: { ...doc.stairs.s, at }, start: { x: 0, y: 0 }, grip: { y: 0, offset: { x: 0, z: 0 } }, doc } }))
    await held(doc.stairs.s.at)
    expect(lines()).toHaveLength(ring)
    await held({ x: 3, z: 3 })
    expect(lines()).toHaveLength(0)
    await act(async () => useStairDrag.setState({ drag: null }))
    expect(lines()).toHaveLength(ring)
  })

  it('has a press that turns out to be the ring’s taken from what it was given to (v57)', async () => {
    await open({ kind: 'column', id: 'c' }, { kind: 'wall', id: 'w' })
    const { columns } = useHouse.getState().doc
    const target = { setPointerCapture: () => {}, releasePointerCapture: () => {} }
    beginColumnDrag(columns.c, 'move', { pointerId: 1, clientX: 0, clientY: 0, target, point: new Vector3() } as never)
    expect(useColumnDrag.getState().drag).not.toBeNull()
    giveUpDrags(1)
    expect(useColumnDrag.getState().drag).toBeNull()
    expect(useHouse.getState().past).toHaveLength(0)
  })

  it('draws the ring with Edit mode and without (v57 rule 17)', async () => {
    await open({ kind: 'column', id: 'c' }, { kind: 'wall', id: 'w' })
    const editing = lines().length
    await act(async () => useUI.getState().setEditing(false))
    expect(lines()).toHaveLength(editing)
    await act(async () => useUI.getState().setTool('wall'))
    expect(lines()).toHaveLength(0)
  })

  it('tells the angle of a piece that is selected alone, and turns it to a typed one in one undo step (v57 rule 14)', async () => {
    await open()
    await act(async () => {
      useHouse.getState().commit('Add', (draft) => void (draft.furniture.t = newFurniture('dining-table-4', { x: 2, z: 5 }, 'ground', 90, 't')))
      useUI.getState().setSelected([{ kind: 'furniture', id: 't' }])
    })
    expect(numberOf('ring').reads()).toBe('90°')
    await act(async () => numberOf('ring').ask(22.5))
    expect(useHouse.getState().doc.furniture.t).toMatchObject({ rotationDeg: 22.5, at: { x: 2, z: 5 } })
    expect(useHouse.getState().past.map(({ label }) => label)).toEqual(['Add', 'Rotate 1 object'])
    // As it will stand while it is turned, not how far.
    const { clip } = selectedClip()
    await act(async () => useGroupDrag.setState({ drag: { kind: 'turn', degrees: -30, clip, placement: { centre: { x: 2, z: 5 }, angle: 0 }, invalid: false } }))
    expect(heldNumbers()).toEqual(['352.5°'])
  })

  it('says of anything else only how far it is turned, while it is (v57 rule 14)', async () => {
    await open({ kind: 'floor', id: 'f' })
    expect([numberOf('ring').reads(), numberOf('ring').typed()]).toEqual([null, false])
    const { clip } = selectedClip()
    await act(async () => useGroupDrag.setState({ drag: { kind: 'turn', degrees: 15, clip, placement: { centre: { x: 3, z: -3 }, angle: 0 }, invalid: false } }))
    expect([heldNumbers(), numberOf('ring').typed()]).toEqual([['15°'], false])
  })

  it('keeps its number on the ring, before the eye from wherever one looks (v57 rule 15)', async () => {
    await open({ kind: 'floor', id: 'f' })
    const camera = rig.camera()
    // A floor of 4 by 4 m about (3, -3).
    for (const { at, up, side } of [
      { at: new Vector3(3, 20, -3), up: new Vector3(0, 0, -1), side: { x: 0, z: 1 } },
      { at: new Vector3(3, 5, 12), up: new Vector3(0, 1, 0), side: { x: 0, z: 1 } },
      { at: new Vector3(-15, 5, -3), up: new Vector3(0, 1, 0), side: { x: -1, z: 0 } },
    ]) {
      camera.position.copy(at)
      camera.up.copy(up)
      camera.lookAt(3, 0, -3)
      camera.updateMatrixWorld()
      const { x, z } = numberOf('ring').props.at()!
      const far = Math.hypot(x - 3, z + 3)
      expect(far).toBeGreaterThan(2)
      expect([(x - 3) / far, (z + 3) / far].map((n) => Math.round(n * 1e6) / 1e6 + 0)).toEqual([side.x, side.z])
    }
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
