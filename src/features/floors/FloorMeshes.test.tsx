// Drawn floors on the ground: flush to the walls where they carry on, and no lip where they cover no room (SPEC v11 rules 2, 3).
import { Texture } from 'three'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { AUTO_FLOOR_Y, FLOOR_Y } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { HouseDoc, ToolId } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { docWith } from '../walls/testDocs'
import { isMesh, mountScene, worldBox, type Rig } from '../walls/testRig'
import { FloorsLayer } from './FloorsLayer'
import { floorMaterial } from './materials'
import { SLAB_PROUD } from './slab'

// There is no canvas to paint the textures on here.
vi.mock('./textures', () => ({
  floorTexture: () => new Texture(),
  floorThumbnail: () => '',
}))

let rig: Rig

/** A 4 × 3 room on the ground, its walls on the lines x = 0, 4 and z = 0, 3. */
function room(): HouseDoc {
  return docWith({
    n: [0, 0, 4, 0],
    e: [4, 0, 4, 3],
    s: [4, 3, 0, 3],
    w: [0, 3, 0, 0],
  })
}

async function open(doc: HouseDoc, tool: ToolId = 'select') {
  useHouse.getState().load(doc)
  useUI.getState().setTool(tool)
  useUI.setState({ activeLevelId: 'ground' })
  rig = await mountScene(<FloorsLayer />)
}

const stone = () => rig.find(isMesh).filter((m) => m.material === floorMaterial(DEFAULT_FINISH.floor('stone')))

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.clearAllMocks()
  useUI.setState({
    tool: 'select',
    editing: false,
    selection: null,
    hoveredNode: null,
    toasts: [],
    activeLevelId: 'ground',
    floorMaterial: 'tile',
  })
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

/** A terrace on the room's south side, drawn at the wall's corners out to z = 5. */
function withTerrace(doc: HouseDoc, nodes: [number, number][]): HouseDoc {
  doc.floors.t = {
    id: 't',
    levelId: 'ground',
    finish: DEFAULT_FINISH.floor('stone'),
    height: 0,
    sideFinish: { kind: 'plaster', color: 'chalk' },
    nodes: nodes.map(([x, z]) => ({ x, z })),
  }
  return doc
}

describe('drawn floors flush with the walls (SPEC v11 rule 2)', () => {
  it('draws a terrace out to the outer wall faces where its edges carry on the walls', async () => {
    await open(withTerrace(room(), [[0, 3], [4, 3], [4, 5], [0, 5]]))
    const [terrace] = stone()
    const box = worldBox(terrace)
    expect(box.min.x).toBeCloseTo(-0.075 - SLAB_PROUD, 4)
    expect(box.max.x).toBeCloseTo(4 + 0.075 + SLAB_PROUD, 4)
  })

  it('leaves a floor inside the room at its own outline', async () => {
    await open(withTerrace(room(), [[1, 1], [3, 1], [3, 2], [1, 2]]))
    const box = worldBox(stone()[0])
    expect(box.min.x).toBeCloseTo(1)
    expect(box.max.x).toBeCloseTo(3)
  })
})

describe('no lip where a drawn floor covers no room (SPEC v11 rule 3)', () => {
  it('sits a hair under the room floor for a terrace', async () => {
    await open(withTerrace(room(), [[0, 3], [4, 3], [4, 5], [0, 5]]))
    expect(worldBox(stone()[0]).max.y).toBeCloseTo(AUTO_FLOOR_Y - SLAB_PROUD)
  })

  it('keeps FLOOR_Y for a floor that covers part of the room', async () => {
    await open(withTerrace(room(), [[1, 1], [3, 1], [3, 2], [1, 2]]))
    expect(worldBox(stone()[0]).max.y).toBeCloseTo(FLOOR_Y)
  })
})
