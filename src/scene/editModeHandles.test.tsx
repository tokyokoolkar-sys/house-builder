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
import { enterView, leaveView } from '../features/view/view'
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

const SIDES = (count: number) => Array.from({ length: count }, (_, i) => `arrow:side:${i}`)

describe('build mode and edit mode', () => {
  // v57 (SPEC v57 rule 14, before v9 Q4): what has no Points of its own keeps them.
  it.each<[string, Selection, string[]]>([
    // v12: a wall also has its thickness arrow (SPEC v12 rule 9); v57: and one for how high it stands (SPEC v57 rule 16).
    ['wall', { kind: 'wall', id: 'w' }, ['arrow:height', 'arrow:stands', 'arrow:thickness']],
    ['column', { kind: 'column', id: 'c' }, ['arrow:height', 'arrow:stands', 'arrow:width']],
    // v55: and a bend over its one flight and the climb at its last step (SPEC v55 rules 26 and 30).
    ['stair', { kind: 'stair', id: 's' }, ['arrow:bend:0', 'arrow:climb', 'arrow:left', 'arrow:right']],
    ['door or window', { kind: 'opening', id: 'o' }, ['arrow:head', 'arrow:sill']],
  ])('gives a %s its size arrows in build mode and in edit mode', async (_kind, selection, expected) => {
    await open([selection])
    expect(arrows().sort()).toEqual(expected.sort())
    await edit(true)
    expect(arrows().sort()).toEqual(expected.sort())
  })

  it.each<[string, Selection, string[]]>([
    ['floor', { kind: 'floor', id: 'f' }, ['arrow:height', ...SIDES(4)]],
    ['void', { kind: 'void', id: 'v' }, SIDES(4)],
    [
      'roof',
      { kind: 'roof', id: 'r' },
      [...SIDES(4), 'arrow:above', 'arrow:top', 'arrow:wedge:0', 'arrow:wedge:1', 'arrow:wedge:2', 'arrow:wedge:3'],
    ],
  ])('gives a %s its size arrows in build mode only', async (_kind, selection, expected) => {
    await open([selection])
    expect(arrows().sort()).toEqual(expected.sort())
    await edit(true)
    expect(arrows()).toEqual([])
    await edit(false)
    expect(arrows().sort()).toEqual(expected.sort())
  })

  it.each<[string, Selection, Partial<typeof NONE>]>([
    ['wall', { kind: 'wall', id: 'w' }, { bend: 1, ring: 2 }],
    ['floor', { kind: 'floor', id: 'f' }, { dots: 4, ring: 2 }],
    ['void', { kind: 'void', id: 'v' }, { dots: 4, ring: 2 }],
    ['roof', { kind: 'roof', id: 'r' }, { roofPoints: 8, ring: 2 }],
    // v57: alone it has no ring, for turning it changes nothing.
    ['column', { kind: 'column', id: 'c' }, {}],
  ])('gives a %s its points in edit mode only, and its ring in both (v57 rule 17)', async (_kind, selection, shown) => {
    await open([selection])
    // A floor and a void draw their outline in both modes, as a line too.
    const outline = selection.kind === 'floor' || selection.kind === 'void' ? 1 : 0
    // v57: a wall has its bend in both too.
    expect(handles()).toEqual({ ...NONE, bend: shown.bend ?? 0, ring: (shown.ring ?? 0) + outline })
    await edit(true)
    expect(handles()).toEqual({ ...NONE, ...shown, ring: (shown.ring ?? 0) + outline })
  })

  it('gives a stair no turning handle of its own in build mode: it turns by the card row, R and the ring', async () => {
    await open([{ kind: 'stair', id: 's' }])
    const tori = () => rig.find((o): o is Object3D => (o as { geometry?: { type: string } }).geometry?.type === 'TorusGeometry').length
    expect([tori(), handles()]).toEqual([0, { ...NONE, ring: 2 }])
    await edit(true)
    expect([tori(), handles()]).toEqual([0, { ...NONE, ring: 2 }])
  })

  it("keeps a door or window's resize handles in edit mode too (v57)", async () => {
    await open([{ kind: 'opening', id: 'o' }])
    expect(handles().resize).toBe(2)
    await edit(true)
    expect(handles().resize).toBe(2)
  })

  it('draws the ends and the bend of a wall once in either mode (v57)', async () => {
    await open([{ kind: 'wall', id: 'w' }])
    const own = () => [named((n) => n === 'junction-handle').length, named((n) => n === 'bend-handle').length]
    expect(own()).toEqual([2, 1])
    await edit(true)
    expect(own()).toEqual([2, 1])
  })

  it('gives a group the ring in both modes, and no arrows in either', async () => {
    await open([{ kind: 'wall', id: 'w' }, { kind: 'column', id: 'c' }])
    expect([arrows(), handles().ring]).toEqual([[], 2])
    await edit(true)
    expect([arrows(), handles().ring]).toEqual([[], 2])
  })

  it.each<[string, Selection[]]>([
    ['a roof and a floor', [{ kind: 'roof', id: 'r' }, { kind: 'floor', id: 'f' }]],
    ['a floor and a void', [{ kind: 'floor', id: 'f' }, { kind: 'void', id: 'v' }]],
    ['a void and a roof', [{ kind: 'void', id: 'v' }, { kind: 'roof', id: 'r' }]],
  ])('shows only the ring for %s selected together', async (_what, selected) => {
    await open(selected)
    expect(arrows()).toEqual([])
    expect(handles()).toEqual({ ...NONE, ring: 2 })
  })

  it.each<[string, Selection]>([
    ['roof', { kind: 'roof', id: 'r' }],
    ['floor', { kind: 'floor', id: 'f' }],
    ['void', { kind: 'void', id: 'v' }],
  ])('shows no arrows on a %s in view mode, and has them back on leaving it', async (_kind, selection) => {
    await open([selection])
    expect(arrows().length).toBeGreaterThan(0)
    await act(async () => enterView())
    expect(arrows()).toEqual([])
    await act(async () => leaveView())
    expect(arrows().length).toBeGreaterThan(0)
  })

  it('draws nothing extra in edit mode with nothing selected', async () => {
    await open([])
    await edit(true)
    expect([arrows(), handles()]).toEqual([[], NONE])
  })
})
