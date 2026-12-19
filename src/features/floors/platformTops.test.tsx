// v43 J3: two platforms of one height that overlap stand at that height; the later is drawn where they overlap and the
// earlier is cut there (F4), so neither is lifted over the other and there is no step where the later one ends.
import { Box3, type Object3D, Texture } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { FloorShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { StoredFloors } from './FloorMeshes'

vi.mock('@react-three/drei', async (importOriginal) => ({ ...(await importOriginal<typeof import('@react-three/drei')>()), Html: () => null }))
vi.mock('./textures', () => ({ floorTexture: () => new Texture(), floorThumbnail: () => '' }))

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]
const platform = (id: string, nodes: Vec2[]): FloorShape => ({ id, levelId: 'ground', nodes, finish: DEFAULT_FINISH.floor('paving'), height: 0.05, sideFinish: DEFAULT_FINISH.wall() })

let rig: Rig

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(emptyDoc())
})
afterEach(async () => {
  await rig?.unmount()
  vi.unstubAllGlobals()
})

describe('platforms of one height overlapping (v43 J3)', () => {
  it('draws both tops at their height, the earlier one cut where the later lies', async () => {
    const doc = emptyDoc()
    doc.floors.a = platform('a', rect(0, 0, 4, 4))
    doc.floors.b = platform('b', rect(3, 1, 5, 3))
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', editing: false, toasts: [] })
    rig = await mountScene(<StoredFloors />)
    const tops = rig.find(isMesh).filter((m) => (m.userData as { pick?: { part?: string } }).pick?.part === 'top')
    expect(tops.length).toBe(2)
    const heights = tops.map((m) => {
      m.updateWorldMatrix(true, false)
      const box = new Box3().setFromObject(m)
      return [box.min.y, box.max.y]
    })
    for (const [low, high] of heights) {
      expect(low).toBeCloseTo(0.05, 6)
      expect(high).toBeCloseTo(0.05, 6)
    }
    // The earlier one's top has nothing where the later one lies.
    const owner = (m: Object3D) => {
      for (let at: Object3D | null = m; at; at = at.parent) {
        const id = (at.userData as { pick?: { selection?: { id?: string } } }).pick?.selection?.id
        if (id) return id
      }
    }
    const earlier = tops.find((m) => owner(m) === 'a')!
    const position = earlier.geometry.getAttribute('position')
    const index = earlier.geometry.getIndex()
    const corner = (i: number) => (index ? index.getX(i) : i)
    const covers = (x: number, z: number) => {
      for (let i = 0; i < (index ?? position).count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => [position.getX(corner(i + k)), position.getZ(corner(i + k))])
        const side = (p: number[], q: number[]) => (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0])
        const [s1, s2, s3] = [side(a, b), side(b, c), side(c, a)]
        if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) return true
      }
      return false
    }
    expect(covers(1, 2)).toBe(true)
    expect(covers(3.5, 2)).toBe(false)
  })
})
