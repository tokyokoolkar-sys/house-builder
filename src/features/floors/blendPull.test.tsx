// v46 (SPEC v46 rule 26): a blended floor pulled by its arrow is drawn by itself, rounded, while held, and the
// blended floor it fuses with follows it; let go, both draw the committed house.
import { act } from 'react'
import { Box3, Texture, type Mesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { FloorShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { arrowCentre } from '../../scene/arrowTestKit'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { useBlendDrag } from './blendDrag'
import { StoredFloors } from './FloorMeshes'
import { FloorSideArrows } from './FloorSideArrows'

vi.mock('@react-three/drei', async (importOriginal) => ({ ...(await importOriginal<typeof import('@react-three/drei')>()), Html: () => null }))
// A drag too slow to round live stops rounding (blendDrag's latch, tested there): a busy machine must not trip it here.
vi.mock('../../core/constants', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../core/constants')>()), BLEND_LIVE_MS: Infinity }))
vi.mock('./textures', () => ({ floorTexture: () => new Texture(), floorThumbnail: () => '' }))

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]
const platform = (id: string, nodes: Vec2[]): FloorShape => ({ id, levelId: 'ground', nodes, finish: DEFAULT_FINISH.floor('paving'), height: 0.3, sideFinish: DEFAULT_FINISH.wall(), smoothBlend: true, roundness: 0.5 })

let rig: Rig

/** The lowest z any mesh lying within x 2..4 reaches: g's share, which grows past z = -1 only where it fills a corner. */
function gReach(): number {
  let low = Infinity
  for (const mesh of rig.find(isMesh) as Mesh[]) {
    const box = new Box3().setFromObject(mesh)
    if (box.min.x > 1.999 && box.max.x < 4.001 && box.max.x > 3.9) low = Math.min(low, box.min.z)
  }
  return low
}
/** The farthest -z any mesh starting at x = -2 reaches: f as drawn (its half of the filled corner past x = 2 included). */
function fReach(): number {
  let low = Infinity
  for (const mesh of rig.find(isMesh) as Mesh[]) {
    const box = new Box3().setFromObject(mesh)
    if (box.min.x > -2.001 && box.min.x < -1.9 && box.max.x < 2.6 && box.max.x > 1.9) low = Math.min(low, box.min.z)
  }
  return low
}

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  vi.unstubAllGlobals()
})

describe('pulling a blended floor that fuses with another (SPEC v46 rule 26)', () => {
  it('draws the pulled floor and the fused corner live, and the committed house on release', async () => {
    const doc = emptyDoc()
    doc.floors.f = platform('f', rect(-2, -1, 2, 1))
    doc.floors.g = platform('g', rect(2, -1, 4, 1))
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', editing: false, toasts: [] })
    useUI.getState().setSelected([{ kind: 'floor', id: 'f' }])
    rig = await mountScene(
      <>
        <StoredFloors />
        <FloorSideArrows />
      </>,
    )
    // f's top edge (edge 0, z = -1) pulled 1 m out: the two meet in a corner at (2, -1), which fills.
    expect(gReach()).toBeCloseTo(-1, 6)
    const from = arrowCentre(rig, 'side:0')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0], from[1], from[2] - 3], 1)
    await rig.send('Move', [from[0], from[1], from[2] - 1], 1)
    await act(async () => {})
    expect(useBlendDrag.getState().pulling).toBe(true)
    expect(fReach()).toBeCloseTo(-2, 1)
    expect(gReach()).toBeLessThan(-1.05)
    await rig.send('Up', [from[0], from[1], from[2] - 1])
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
    await act(async () => {})
    expect(useBlendDrag.getState().live).toBeNull()
    expect(useHouse.getState().doc.floors.f.nodes).toEqual(rect(-2, -2, 2, 1))
    expect(gReach()).toBeLessThan(-1.05)
  })
})
