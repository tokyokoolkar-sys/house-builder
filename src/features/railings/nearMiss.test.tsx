// Clicks on railings of every sort, on their bars and just beside them (SPEC v55 rule 46), through R3F's own events.
import { act } from 'react'
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, Raycaster, Vector3, type Object3D, type Scene } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pickOf } from '../../core/pick'
import { useLastPointer } from '../../core/pointer'
import { useHouse } from '../../core/store'
import type { Furniture, HouseDoc, Selection, StairStyle } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { createView } from '../../scene/group/view'
import { HoverTracker } from '../../scene/highlight/HoverTracker'
import { useHover } from '../../scene/highlight/hoverStore'
import { ColumnsLayer } from '../columns/ColumnsLayer'
import { FloorsLayer } from '../floors/FloorsLayer'
import { FurnitureMeshes } from '../furniture/FurnitureMeshes'
import { stubCanvas } from '../finishes/canvasStub'
import { StairMeshes } from '../stairs/StairMeshes'
import { useStairDrag } from '../stairs/stairDrag'
import { VoidsLayer } from '../voids/VoidsLayer'
import { docWith } from '../walls/testDocs'
import { isMesh, mountScene, SIZE, type Rig, type World } from '../walls/testRig'
import { WallsLayer } from '../walls/WallsLayer'
import { RailingLayer } from './RailingLayer'
import { railingOf } from './railingPlace'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

const STYLES: (StairStyle | undefined)[] = [undefined, 'classic', 'steelWood', 'glass', 'plaster']
/** the rig looks down from 20 m: a pixel is about 0.3 m */
const PIXEL = (2 * 20 * Math.tan((75 / 2) * (Math.PI / 180))) / SIZE

let rig: Rig

/** Two storeys of 12 m by 12 m; upstairs a stair's hole at the left, a drawn opening at the right and a railing at the front. */
function house(style?: StairStyle): HouseDoc {
  const ring: [number, number][] = [[-6, -6], [6, -6], [6, 6], [-6, 6]]
  const doc = docWith(Object.fromEntries(ring.map(([x, z], i) => ['w' + i, [x, z, ...ring[(i + 1) % 4]]])))
  doc.levels.push({ id: 'up', height: 3 })
  for (const one of Object.values({ ...doc.walls })) doc.walls['up' + one.id] = { ...structuredClone(one), id: 'up' + one.id, levelId: 'up' }
  doc.stairs.s = { id: 's', levelId: 'ground', at: { x: -4, z: -3 }, dir: 1, width: 1, finish: { kind: 'wood', color: '#be9060' }, railing: true, ...(style ? { style } : {}) }
  doc.voids.v = { id: 'v', levelId: 'up', nodes: [{ x: 2, z: -3 }, { x: 5, z: -3 }, { x: 5, z: 0 }, { x: 2, z: 0 }], railing: true, railingFinish: { kind: 'metal', color: '#6e757d' }, ...(style ? { railingStyle: style } : {}) }
  doc.railings.r = { ...railingOf('r', 'up', [{ x: -1, z: 3 }, { x: 4, z: 3 }], 'bars', 0), ...(style ? { style } : {}) }
  return doc
}

/** a table, picked by its body as every piece is */
const table = (levelId: string, x: number, z: number, width: number, depth: number, height = 0.8): Furniture => ({ id: 't', kind: 'coffee-table', levelId, at: { x, z }, rotationDeg: 0, width, depth, height })

async function open(doc: HouseDoc, level = 'up') {
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', editing: false, viewing: null, selection: null, selected: [], activeLevelId: level, cutaway: 'up' })
  rig = await mountScene(
    <>
      <WallsLayer />
      <FloorsLayer />
      <ColumnsLayer />
      {/* Without its arrows, which would take many of the presses here. */}
      <StairMeshes />
      <VoidsLayer />
      <RailingLayer />
      <FurnitureMeshes />
      <HoverTracker />
    </>,
  )
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  stubCanvas()
  useLastPointer.setState({ kind: 'mouse' })
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  useLastPointer.setState({ kind: 'mouse' })
  vi.unstubAllGlobals()
})

/** a point on the floor upstairs */
const up = (x: number, z: number): World => [x, 3.2, z]
/** What a click there selects, starting from nothing. */
async function clicked(at: World): Promise<Selection | null> {
  await act(async () => useUI.getState().setSelection(null))
  await rig.click(at)
  return useUI.getState().selection
}
const railing = { kind: 'railing', id: 'r' }

/** The middles of the faces of a mesh that look up from more than 0.9 m over the floor upstairs. */
function topOf(mesh: Mesh): World[] {
  const { position, normal } = mesh.geometry.attributes
  const index = mesh.geometry.index
  const found: World[] = []
  const place = new Matrix4()
  for (let k = 0; k < (mesh instanceof InstancedMesh ? mesh.count : 1); k++) {
    if (mesh instanceof InstancedMesh) mesh.getMatrixAt(k, place)
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      const [a, b, c] = [0, 1, 2].map((j) => index?.getX(i + j) ?? i + j)
      if (normal.getY(a) < 0.9) continue
      const middle = new Vector3()
      for (const v of [a, b, c]) middle.add(new Vector3().fromBufferAttribute(position, v).divideScalar(3))
      middle.applyMatrix4(place).applyMatrix4(mesh.matrixWorld)
      if (middle.y > 3.2 + 0.9) found.push([middle.x, middle.y, middle.z])
    }
  }
  return found
}
const view = () => createView(() => ({ camera: rig.camera(), scene: sceneOf(), raycaster: new Raycaster() }), () => ({ left: 0, top: 0, width: SIZE, height: SIZE }))
function sceneOf(): Scene {
  let top: Object3D = rig.find(isMesh)[0]
  while (top.parent) top = top.parent
  return top as Scene
}

describe('a click just beside a railing', () => {
  it.each(STYLES)('is on it: %s, one of its own', async (style) => {
    await open(house(style))
    expect(await clicked(up(1.5, 3 + 4 * PIXEL))).toEqual(railing)
    expect(await clicked(up(1.5, 3 + 9 * PIXEL))).not.toEqual(railing)
  })

  it.each(STYLES)('is on the stair or the opening whose railing it is: %s', async (style) => {
    await open(house(style))
    // The stair climbs toward +z from z = -3, so its hole's side runs along x = -4 + 0.5.
    expect(await clicked(up(-3.5 + 2 * PIXEL, -1.5))).toEqual({ kind: 'stair', id: 's' })
    expect(await clicked(up(5 + 2 * PIXEL, -1.5))).toEqual({ kind: 'void', id: 'v' })
  })

  it('reaches farther for a finger', async () => {
    await open(house())
    useLastPointer.setState({ kind: 'touch' })
    expect(await clicked(up(1.5, 3 + 9 * PIXEL))).toEqual(railing)
  })

  it('goes to a small thing it hits, and to the railing where that is a floor', async () => {
    const doc = house()
    doc.columns.c = { id: 'c', levelId: 'up', at: { x: 1.5, z: 4 }, section: 'square', width: 0.6, height: 2.5, finish: { kind: 'painted', color: 'chalk' } }
    await open(doc)
    expect(await clicked([1.5, 3.4, 4.25])).toEqual({ kind: 'column', id: 'c' })
    expect(await clicked(up(3, 4))).toEqual(railing)
  })

  it('is on a railing it hits or just misses under an unseen thing', async () => {
    const doc = house()
    doc.railings.r.kind = 'solid'
    await open(doc)
    const lid = new Mesh(new BoxGeometry(12, 0.1, 12))
    lid.position.y = 6
    lid.visible = false
    const above = rig.find((o): o is Group => o instanceof Group && Object.hasOwn(o.userData, 'pick') && (o.userData.pick as { selection?: Selection }).selection?.kind === 'void')[0]
    above.add(lid)
    expect(await clicked([1.5, 4.2, 3])).toEqual(railing)
    expect(await clicked(up(1.5, 3 + 4 * PIXEL))).toEqual(railing)
  })

  it('is on it with furniture somewhere behind, on the storey below too', async () => {
    const doc = house()
    doc.furniture.t = table('ground', 1.5, 4, 3, 3)
    await open(doc)
    expect(await clicked(up(1.5, 3 + 4 * PIXEL))).toEqual(railing)
  })

  it('is not on one that furniture hides', async () => {
    const doc = house()
    // From straight above, a table 2.4 m high over the railing, and the click just past the table.
    doc.furniture.t = table('up', 1.5, 3, 3, 0.8, 2.4)
    await open(doc)
    expect(await clicked(up(1.5, 3 + 4 * PIXEL))).not.toEqual(railing)
  })

  it('is never on a locked one: it goes to what it hits', async () => {
    for (const style of [undefined, 'glass'] as const) {
      const doc = house(style)
      doc.railings.r.locked = true
      doc.voids.v.locked = true
      await open(doc)
      expect(await clicked(up(1.5, 3 + 4 * PIXEL))).toMatchObject({ kind: 'room' })
      expect(await clicked(up(5 + 2 * PIXEL, -1.5))).toMatchObject({ kind: 'room' })
      await rig.unmount()
    }
    await open(house())
  })

  it('is not on one a floor hides', async () => {
    const doc = house()
    doc.railings.r.levelId = 'ground'
    await open(doc)
    expect(await clicked(up(1.5, 3 + 2 * PIXEL))).not.toEqual(railing)
  })

  it('is not on one of a storey that is not shown, nor on a hidden one, until it is shown again', async () => {
    const doc = house()
    doc.railings.r.hidden = true
    await open(doc)
    expect(await clicked(up(1.5, 4))).not.toEqual(railing)
    await act(async () => useHouse.getState().commit('Show', (draft) => void delete draft.railings.r.hidden))
    expect(await clicked(up(1.5, 4))).toEqual(railing)
    await act(async () => useUI.setState({ activeLevelId: 'ground' }))
    expect(await clicked(up(1.5, 4))).not.toEqual(railing)
  })

  it('is what is hovered, and what a Shift-click is on, with no handle there', async () => {
    await open(house('steelWood'))
    await rig.send('Move', up(1.5, 3 + 4 * PIXEL))
    await rig.frame()
    expect(useHover.getState().hover?.selection).toEqual(railing)
    const pixels = { x: SIZE / 2 + (1.5 * 20) / (20 - 3.2) / PIXEL, y: SIZE / 2 + ((3 + 3 * PIXEL) * 20) / (20 - 3.2) / PIXEL }
    expect(view().under(pixels)).toMatchObject({ handle: false, tag: { selection: railing } })
  })

  it('selects nothing under another tool', async () => {
    await open(house())
    await act(async () => useUI.getState().setTool('measure'))
    expect(await clicked(up(1.5, 4))).toBeNull()
  })
})

describe('a press on a railing', () => {
  it('that travels selects nothing', async () => {
    await open(house('classic'))
    await rig.send('Down', up(1.5, 3), 1)
    await rig.send('Up', up(-1, 1))
    await rig.send('Click', up(-1, 1))
    expect(useUI.getState().selection).toBeNull()
  })

  it.each(STYLES)('upstairs round a selected stair does not move the stair, furniture behind or not: %s', async (style) => {
    const doc = house(style)
    doc.furniture.t = table('ground', -4, -1, 3, 6, 0.4)
    await open(doc)
    await act(async () => useUI.getState().setSelection({ kind: 'stair', id: 's' }))
    // From straight above only the top of the handrail is sure to be hit: the middle of a face that looks up there.
    const above = rig.find(isMesh).flatMap((mesh) => {
      const tag = pickOf(mesh)
      return tag && 'selection' in tag && tag.selection.kind === 'stair' ? topOf(mesh) : []
      // The stair's own posts are at its head.
    }).filter(([, , z]) => z < -0.5)
    expect(above.length).toBeGreaterThan(0)
    for (const [x, y, z] of above) {
      await rig.send('Down', [x, y, z], 1)
      expect(useStairDrag.getState().drag, JSON.stringify([x, y, z])).toBeNull()
      await rig.send('Up', [x, y, z])
    }
  })
})
