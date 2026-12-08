// Which handles a selected object shows in build mode and in edit mode (SPEC v9 Q4, Q7), with every
// feature's layer in the scene.
import { act } from 'react'
import type { Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FINISH } from '../core/finishes'
import { useHouse } from '../core/store'
import type { Selection } from '../core/types'
import { useUI } from '../core/ui'
import { ColumnsLayer } from '../features/columns/ColumnsLayer'
import { stubCanvas } from '../features/finishes/canvasStub'
import { FloorsLayer } from '../features/floors/FloorsLayer'
import { OpeningsLayer } from '../features/openings/OpeningsLayer'
import { RoofsLayer } from '../features/roofs/RoofsLayer'
import { StairsLayer } from '../features/stairs/StairsLayer'
import { VoidsLayer } from '../features/voids/VoidsLayer'
import { rect } from '../features/voids/testDocs'
import { addOpening, docWith } from '../features/walls/testDocs'
import { mountScene, type Rig } from '../features/walls/testRig'
import { WallsLayer } from '../features/walls/WallsLayer'
import { groundSubscribers } from './groundPointer'
import { GroupLayer } from './GroupLayer'
import { useGroupDrag } from './group/gestures'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => <group name="line" />, Edges: () => null }))

let rig: Rig

/** One of everything, apart from each other. */
function house() {
  const doc = addOpening(docWith({ w: [-10, -8, -4, -8] }), 'o', 'w', 3, 'windowSmall')
  const finish = { kind: 'plaster', color: 'chalk' } as never
  doc.floors.f = { id: 'f', levelId: 'ground', nodes: rect(1, -9, 5, -5), height: 0, finish: { kind: 'oak', color: 'oak' } as never, sideFinish: finish }
  doc.voids.v = { id: 'v', levelId: 'ground', nodes: rect(7, -9, 9, -7), railing: false, railingFinish: { kind: 'metal', color: '#6e757d' } }
  doc.columns.c = { id: 'c', levelId: 'ground', at: { x: -8, z: 2 }, section: 'square', width: 0.4, height: 3, finish }
  doc.stairs.s = { id: 's', levelId: 'ground', at: { x: -2, z: 4 }, dir: 0, width: 1, finish } as never
  doc.roofs.r = {
    id: 'r',
    levelId: 'ground',
    nodes: rect(4, 2, 10, 6),
    bulges: [0, 0, 0, 0],
    style: 'flat',
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: [0.3, 0.3, 0.3, 0.3],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: DEFAULT_FINISH.slopes(true),
    ends: DEFAULT_FINISH.ends(true),
  }
  return doc
}

async function open(selected: Selection[]) {
  useHouse.getState().load(house())
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', cutaway: 'up', hoveredNode: null, toasts: [] })
  useUI.getState().setSelected(selected)
  rig = await mountScene(
    <>
      <WallsLayer />
      <OpeningsLayer />
      <FloorsLayer />
      <VoidsLayer />
      <ColumnsLayer />
      <StairsLayer />
      <RoofsLayer />
      <GroupLayer />
    </>,
  )
}

const named = (test: (name: string) => boolean) => rig.find((o): o is Object3D => test(o.name)).map((o) => o.name)
const arrows = () => named((n) => n.startsWith('arrow:'))
/** Points, bend spheres and resize handles, by what they are. */
const handles = () => ({
  roofPoints: named((n) => n.startsWith('roof-handle:')).length,
  bend: named((n) => n === 'bend-handle').length,
  resize: named((n) => n.startsWith('resize-')).length,
  dots: rig.find((o): o is Object3D => o.type === 'Mesh' && (o as { geometry?: { type: string } }).geometry?.type === 'CircleGeometry').length,
  /** lines: the turning ring is two (its rim and itself), a floor's or void's outline one */
  ring: named((n) => n === 'line').length,
})
const NONE = { roofPoints: 0, bend: 0, resize: 0, dots: 0, ring: 0 }
const edit = (on: boolean) => act(async () => useUI.getState().setEditing(on))

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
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

describe('build mode and edit mode', () => {
  it.each<[string, Selection, string[]]>([
    ['wall', { kind: 'wall', id: 'w' }, ['arrow:height']],
    ['floor', { kind: 'floor', id: 'f' }, ['arrow:height']],
    ['column', { kind: 'column', id: 'c' }, ['arrow:height', 'arrow:width']],
    ['stair', { kind: 'stair', id: 's' }, ['arrow:left', 'arrow:right']],
    ['door or window', { kind: 'opening', id: 'o' }, ['arrow:head', 'arrow:sill']],
    ['roof', { kind: 'roof', id: 'r' }, ['arrow:overhang:0', 'arrow:overhang:1', 'arrow:overhang:2', 'arrow:overhang:3', 'arrow:thickness']],
  ])('gives a %s its size arrows in build mode only', async (_kind, selection, expected) => {
    await open([selection])
    expect(arrows().sort()).toEqual(expected)
    await edit(true)
    expect(arrows()).toEqual([])
    await edit(false)
    expect(arrows().sort()).toEqual(expected)
  })

  it.each<[string, Selection, Partial<typeof NONE>]>([
    ['wall', { kind: 'wall', id: 'w' }, { bend: 1, ring: 2 }],
    ['floor', { kind: 'floor', id: 'f' }, { dots: 4, ring: 2 }],
    ['void', { kind: 'void', id: 'v' }, { dots: 4, ring: 2 }],
    ['roof', { kind: 'roof', id: 'r' }, { roofPoints: 8, ring: 2 }],
    ['column', { kind: 'column', id: 'c' }, { ring: 2 }],
  ])('gives a %s its points, bends and turning ring in edit mode only', async (_kind, selection, shown) => {
    await open([selection])
    // A floor and a void draw their outline in both modes, as a line too.
    const outline = selection.kind === 'floor' || selection.kind === 'void' ? 1 : 0
    expect(handles()).toEqual({ ...NONE, ring: outline })
    await edit(true)
    expect(handles()).toEqual({ ...NONE, ...shown, ring: (shown.ring ?? 0) + outline })
  })

  it("keeps a door or window's resize handles to build mode", async () => {
    await open([{ kind: 'opening', id: 'o' }])
    expect(handles().resize).toBe(2)
    await edit(true)
    expect(handles().resize).toBe(0)
  })

  it('gives a group the ring in edit mode, and no arrows in either', async () => {
    await open([{ kind: 'wall', id: 'w' }, { kind: 'column', id: 'c' }])
    expect([arrows(), handles().ring]).toEqual([[], 0])
    await edit(true)
    expect([arrows(), handles().ring]).toEqual([[], 2])
  })

  it('draws nothing extra in edit mode with nothing selected', async () => {
    await open([])
    await edit(true)
    expect([arrows(), handles()]).toEqual([[], NONE])
  })
})
