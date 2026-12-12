// v14 (SPEC rule 2): a hidden wall draws nothing, but still makes its room, whose floor still draws.
import { Texture } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { FloorsLayer } from '../floors/FloorsLayer'
import { docWith } from './testDocs'
import { isMesh, mountScene, type Rig } from './testRig'
import { WallMeshes } from './WallMeshes'

// There is no canvas to paint the textures on here.
vi.mock('../floors/textures', () => ({
  floorTexture: () => new Texture(),
  floorThumbnail: () => '',
}))

let rig: Rig

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useUI.setState({ tool: 'select', editing: false, selection: null, selected: [], hoveredNode: null, activeLevelId: 'ground', cutaway: 'up' })
})
afterEach(async () => {
  await rig.unmount()
  vi.unstubAllGlobals()
})

/** The walls a mesh belongs to, by the pick tag on it or above it. */
const drawnWalls = () =>
  new Set(rig.find(isMesh).flatMap((mesh) => {
    const tag = pickOf(mesh)
    return tag && 'selection' in tag && tag.selection.kind === 'wall' ? [tag.selection.id] : []
  }))
const roomFloors = () => rig.find(isMesh).filter((mesh) => pickOf(mesh) && 'room' in pickOf(mesh)!)

describe('a hidden wall', () => {
  it('draws no mesh, while the room it closes still has its floor', async () => {
    const doc = docWith({ w1: [-4, -4, 4, -4], w2: [4, -4, 4, 4], w3: [4, 4, -4, 4], w4: [-4, 4, -4, -4] })
    doc.walls.w1.hidden = true
    useHouse.getState().load(doc)
    rig = await mountScene(
      <>
        <WallMeshes />
        <FloorsLayer />
      </>,
    )
    expect([...drawnWalls()].sort()).toEqual(['w2', 'w3', 'w4'])
    expect(roomFloors()).toHaveLength(1)
  })
})
