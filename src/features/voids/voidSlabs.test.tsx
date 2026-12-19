// Voids on the automatic floors: upper room slabs lose them, the ground never does.
import { act } from 'react'
import { Mesh, Texture } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AUTO_FLOOR_Y, SLAB_THICKNESS } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { AutoFloors } from '../floors/AutoFloors'
import { isMesh, mountScene, worldBox, type Rig } from '../walls/testRig'
import { addWall, at, house, rect, ROOM_AREA } from './testDocs'

// There is no canvas to paint the textures on here.
vi.mock('../floors/textures', () => ({
  floorTexture: () => new Texture(),
  floorThumbnail: () => '',
}))

let rig: Rig

async function open(activeLevelId = 'l1', doc = house()) {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(doc)
  useUI.setState({ activeLevelId, tool: 'select' })
  rig = await mountScene(<AutoFloors />)
}

afterEach(async () => {
  await rig.unmount()
  vi.unstubAllGlobals()
})

/** Slabs are the meshes with a material for the top and one for the rest. */
const slabs = () => rig.find(isMesh).filter((m) => Array.isArray(m.material))

/** The area of the slab's upward faces. */
function topArea(mesh: Mesh): number {
  const p = mesh.geometry.getAttribute('position')
  let area = 0
  for (let i = mesh.geometry.groups[0].start; i < mesh.geometry.groups[0].count; i += 3) {
    area +=
      ((p.getZ(i + 1) - p.getZ(i)) * (p.getX(i + 2) - p.getX(i)) -
        (p.getX(i + 1) - p.getX(i)) * (p.getZ(i + 2) - p.getZ(i))) /
      2
  }
  return area
}

const commit = (label: string, mutate: Parameters<ReturnType<typeof useHouse.getState>['commit']>[1]) =>
  act(async () => useHouse.getState().commit(label, mutate))

describe('voids in the automatic floors', () => {
  it("cuts a void out of the upper room's slab, and follows it through edit and undo", async () => {
    await open()
    expect(topArea(slabs()[0])).toBeCloseTo(ROOM_AREA, 3)
    await commit(
      'Add void',
      (draft) =>
        void (draft.voids.v = {
          id: 'v',
          levelId: 'l1',
          nodes: rect(-1, -1, 1, 1),
          railing: true,
          railingFinish: { kind: 'metal', color: '#6e757d' },
        }),
    )
    expect(topArea(slabs()[0])).toBeCloseTo(ROOM_AREA - 4, 3)
    await commit('Move void point', (draft) => void (draft.voids.v.nodes = rect(-1, -1, 2, 1)))
    expect(topArea(slabs()[0])).toBeCloseTo(ROOM_AREA - 6, 3)
    await act(async () => useHouse.getState().undo())
    await act(async () => useHouse.getState().undo())
    expect(topArea(slabs()[0])).toBeCloseTo(ROOM_AREA, 3)
  })

  it('keeps the slab as thick as before, resting on the wall tops below', async () => {
    const doc = house()
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: rect(-1, -1, 1, 1),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    await open('l1', doc)
    const box = worldBox(slabs()[0])
    expect([box.min.y, box.max.y]).toEqual([expect.closeTo(3.2 - SLAB_THICKNESS), expect.closeTo(3.2 + AUTO_FLOOR_Y)])
  })

  it('cuts the union of a void and the stair hole under it', async () => {
    const doc = house()
    // 3 m of wall and the 0.2 m slab rise 3.2 m in 18 steps: 17 treads of 0.28 m from x = -3 to 1.76, 1 m wide.
    doc.stairs.s = {
      id: 's',
      levelId: 'ground',
      at: { x: -3, z: 0 },
      dir: 0,
      width: 1,
      finish: { kind: 'wood', color: '#be9060' },
    }
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: rect(0, -1, 2, 1),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    await open('l1', doc)
    // The stair's 4.76 m², the void's 4, less the 1.76 × 1 they share.
    expect(topArea(slabs()[0])).toBeCloseTo(ROOM_AREA - (4.76 + 4 - 1.76), 3)
  })

  it('cuts only the part of a void that is over the room', async () => {
    const doc = house()
    // Half of this 2 × 2 reaches past the slab's outer face at x = 3.077.
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: rect(2.077, -1, 4.077, 1),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    await open('l1', doc)
    expect(topArea(slabs()[0])).toBeCloseTo(ROOM_AREA - 2, 3)
  })

  it("lets a wall stand over a void: each room's slab beside it is still cut", async () => {
    const doc = house()
    addWall(doc, 'across', 'l1', at(0, -2), at(0, 2))
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: rect(-1, -1, 1, 1),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    await open('l1', doc)
    // Two 3 × 4 rooms, each slab reaching 0.077 past its outer centre lines and losing its side of the void. v42 (SPEC
    // v42 rule F3): they meet on the line of the wall between them, and the earlier keeps the two corner squares over
    // the outer walls at its ends that both reached.
    const half = 3.077 * 4.154
    const corners = 2 * 0.077 * 0.077
    expect(slabs().map(topArea).sort((p, q) => q - p)).toEqual([expect.closeTo(half + corners - 2, 3), expect.closeTo(half - corners - 2, 3)])
  })

  it('never cuts the ground floor', async () => {
    const doc = house()
    doc.voids.v = {
      id: 'v',
      levelId: 'ground',
      nodes: rect(-1, -1, 1, 1),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    await open('ground', doc)
    const [floor] = rig.find(isMesh)
    floor.geometry.computeBoundingBox()
    expect(floor.geometry.getAttribute('position').count).toBe(4)
  })
})
