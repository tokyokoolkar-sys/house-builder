// The measure tool reads its own rays against the house (SPEC v14 rule 12): floors, room floors, roofs, stairs and
// solid shapes answer them under the measure tool as under select, and under a drawing tool they still stay silent.
import { act } from 'react'
import { Raycaster, Vector3, type Mesh, type Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { HouseDoc, ToolId } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { newRoof } from '../roofs/room'
import { RoofsLayer } from '../roofs/RoofsLayer'
import { newShape } from '../shapes/shapeRules'
import { ShapesLayer } from '../shapes/ShapesLayer'
import { docWith } from '../walls/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { FloorsLayer } from './FloorsLayer'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

let rig: Rig
beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(docWith({}))
  rig = await mountScene(
    <>
      <FloorsLayer />
      <RoofsLayer />
      <ShapesLayer />
    </>,
  )
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

const square = [{ x: -2, z: -2 }, { x: 2, z: -2 }, { x: 2, z: 2 }, { x: -2, z: 2 }]

/** A room at the middle, a drawn floor at +x, a solid box at -x, a flat roof over the room, and a level 1 above. */
function house(): HouseDoc {
  const doc = docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] })
  doc.levels.push({ id: 'l1', height: 3 })
  doc.floors.f = { id: 'f', levelId: 'ground', nodes: [{ x: 4, z: -1 }, { x: 6, z: -1 }, { x: 6, z: 1 }, { x: 4, z: 1 }], finish: DEFAULT_FINISH.floor('oak'), height: 0, sideFinish: DEFAULT_FINISH.wall() }
  doc.shapes.s = { ...newShape('s', 'ground', 'box', 'solid', { x: -5, z: 0 }) }
  doc.roofs.r = newRoof('r', { nodes: square, bulges: [0, 0, 0, 0] }, { levelId: 'ground', style: 'flat', pitchDeg: 35, pitchDegB: 35, ridgeAlongFirstEdge: true, overhang: 0, baseOffset: 0, slabThickness: 0.2 })
  return doc
}

async function setUp(tool: ToolId, activeLevelId: string) {
  await act(async () => {
    useHouse.getState().load(house())
    useUI.setState({ tool, selection: null, selected: [], cutaway: 'up', activeLevelId })
  })
  await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
}

/** What a ray straight down at (x, z) meets first, as the measure tool asks: a selection's id, 'room', or null. */
function down(x: number, z: number, from = 9): string | null {
  let root: Object3D = rig.find(isMesh)[0]
  while (root.parent) root = root.parent
  const meshes: Mesh[] = []
  root.traverse((o) => void (isMesh(o) && meshes.push(o)))
  const caster = new Raycaster(new Vector3(x, from, z), new Vector3(0, -1, 0))
  caster.camera = rig.camera()
  for (const hit of caster.intersectObjects(meshes, false)) {
    for (let o: Object3D | null = hit.object; o; o = o.parent) {
      const tag = pickOf(o)
      if (tag && 'selection' in tag) return tag.selection.id
      if (tag && 'room' in tag) return 'room'
    }
  }
  return null
}

describe('house surfaces under the measure tool', () => {
  it('lands on a roof below the active level, a drawn floor, a room floor and a solid shape', async () => {
    await setUp('measure', 'l1')
    expect(down(0, 0)).toBe('r')
    expect(down(5, 0)).toBe('f')
    expect(down(-5, 0)).toBe('s')
    await setUp('measure', 'ground')
    // Under the roof (the ray starts below it): the room's floor.
    expect(down(0, 0, 2)).toBe('room')
  })

  it('selects nothing by a click on them', async () => {
    await setUp('measure', 'ground')
    const roof = rig.find(isMesh).find((mesh) => (pickOf(mesh) as { selection?: { id: string } } | undefined)?.selection?.id === 'r')!
    expect((roof as unknown as { __r3f?: { handlers?: Record<string, unknown> } }).__r3f?.handlers?.onClick).toBeUndefined()
  })

  it('leaves them silent under the wall tool, as before', async () => {
    await setUp('wall', 'l1')
    expect(down(0, 0)).toBeNull()
    expect(down(5, 0)).toBeNull()
    expect(down(-5, 0)).toBeNull()
    await setUp('wall', 'ground')
    expect(down(0, 0, 2)).toBeNull()
  })
})
