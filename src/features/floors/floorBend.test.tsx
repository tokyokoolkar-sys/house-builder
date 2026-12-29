// v19 (SPEC rule 6): a selected floor's edges bend by the sphere at their middle, in edit mode, as a roof's do.
import { act } from 'react'
import { Mesh, SphereGeometry, Texture } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { FloorShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { StoredFloors } from './FloorMeshes'
import { BEND_LABEL } from './useEdgeBend'
import { waterLevel } from './water'

vi.mock('@react-three/drei', async (importOriginal) => ({ ...(await importOriginal<typeof import('@react-three/drei')>()), Html: () => null }))
vi.mock('./textures', () => ({ floorTexture: () => new Texture(), floorThumbnail: () => '' }))

const SQUARE: Vec2[] = [
  { x: -2, z: -2 },
  { x: 2, z: -2 },
  { x: 2, z: 2 },
  { x: -2, z: 2 },
]

let rig: Rig

async function open(floor: Partial<FloorShape> = {}, editing = true) {
  const doc = emptyDoc()
  doc.floors.f = { id: 'f', levelId: 'ground', nodes: SQUARE, finish: DEFAULT_FINISH.floor('paving'), height: 0, sideFinish: DEFAULT_FINISH.wall(), ...floor }
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', editing, toasts: [] })
  useUI.getState().setSelection({ kind: 'floor', id: 'f' })
  rig = await mountScene(<StoredFloors />)
}

// The bend spheres, not their rims.
const spheres = () => rig.find(isMesh).filter((m) => m.geometry.type === 'SphereGeometry' && (m.geometry as SphereGeometry).parameters.radius === 0.11 && m.parent?.type === 'Group')
const at = (m: Mesh) => m.getWorldPosition(m.position.clone()).toArray()
const stored = () => useHouse.getState().doc.floors.f
const history = () => useHouse.getState().past.map((entry) => entry.label)

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(emptyDoc())
})
afterEach(async () => {
  await rig?.unmount()
  vi.unstubAllGlobals()
})

describe('bending a floor edge', () => {
  it('shows one sphere per edge at its middle in edit mode, none out of it', async () => {
    await open({ bulges: [1, 0, 0, 0] })
    const middles = spheres().map(at)
    expect(middles).toHaveLength(4)
    expect(middles[0][0]).toBeCloseTo(0, 6)
    expect(middles[0][2]).toBeCloseTo(-3, 6)
    await rig.unmount()
    await open({}, false)
    expect(spheres()).toHaveLength(0)
  })

  it('bends the edge with a drag, as one undo step named "Bend floor edge"', async () => {
    await open()
    const [edge0] = spheres()
    await rig.send('Down', at(edge0), 1)
    await rig.send('Move', [0, 0, -4], 1)
    await act(async () => void window.dispatchEvent(new Event('pointerup')))
    expect(stored().bulges?.[0]).toBeCloseTo(2, 6)
    expect(stored().bulges?.slice(1)).toEqual([0, 0, 0])
    expect(history()).toEqual([BEND_LABEL])
    useHouse.getState().undo()
    expect(stored()).not.toHaveProperty('bulges')
  })

  it('straightens the edge on a double-click', async () => {
    await open({ bulges: [1, 0, 0.5, 0] })
    const [edge0] = spheres()
    const press = async () => {
      await rig.send('Down', at(edge0), 1)
      await rig.send('Up', at(edge0))
      await act(async () => void window.dispatchEvent(new Event('pointerup')))
    }
    // v57: with only its second press here (the first selected the floor) it is no double-click of the handle's.
    await press()
    await rig.send('DoubleClick', at(edge0))
    expect(stored().bulges).toEqual([1, 0, 0.5, 0])
    await press()
    await press()
    await rig.send('DoubleClick', at(edge0))
    expect(stored().bulges).toEqual([0, 0, 0.5, 0])
    expect(history()).toEqual([BEND_LABEL])
  })
})

describe('a pool', () => {
  it('draws its water surface 5 cm under the ground only when sunk, and it takes no ray', async () => {
    await open({ finish: DEFAULT_FINISH.floor('water'), height: -0.6 }, false)
    const surfaces = rig.find(isMesh).filter((m) => m.renderOrder === 1)
    expect(surfaces).toHaveLength(1)
    expect(surfaces[0].geometry.getAttribute('position').getY(0)).toBeCloseTo(-0.05, 6)
    const hits: unknown[] = []
    surfaces[0].raycast(undefined as never, hits as never)
    expect(hits).toHaveLength(0)
    await rig.unmount()
    await open({ finish: DEFAULT_FINISH.floor('water'), height: 0 }, false)
    expect(rig.find(isMesh).filter((m) => m.renderOrder === 1)).toHaveLength(0)
    expect(waterLevel(stored())).toBeNull()
  })
})
