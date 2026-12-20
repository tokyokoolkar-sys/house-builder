// v46 (SPEC v46 rule 15): the + on a selected floor's edge in edit mode adds a point where it is clicked, on any level,
// and a double-click there adds one point and leaves everything behind it alone.
import { Texture } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { levelBase } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { FloorShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { StoredFloors } from '../../features/floors/FloorMeshes'
import { mountScene, type Rig, type World } from '../../features/walls/testRig'

vi.mock('@react-three/drei', async (importOriginal) => ({ ...(await importOriginal<typeof import('@react-three/drei')>()), Html: () => null }))
vi.mock('../../features/floors/textures', () => ({ floorTexture: () => new Texture(), floorThumbnail: () => '' }))

const SQUARE: Vec2[] = [
  { x: -2, z: -2 },
  { x: 2, z: -2 },
  { x: 2, z: 2 },
  { x: -2, z: 2 },
]

let rig: Rig
/** clicks that reached a sheet laid under everything: what the + let through */
let behind = 0

async function open(levelId = 'ground', floor: Partial<FloorShape> = {}) {
  const doc = emptyDoc()
  if (levelId !== 'ground') doc.levels.push({ id: levelId, height: 3 })
  doc.floors.f = { id: 'f', levelId, nodes: SQUARE, finish: DEFAULT_FINISH.floor('paving'), height: 0, sideFinish: DEFAULT_FINISH.wall(), ...floor }
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', editing: true, toasts: [], activeLevelId: levelId })
  useUI.getState().setSelection({ kind: 'floor', id: 'f' })
  behind = 0
  rig = await mountScene(
    <>
      <StoredFloors />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.5} onClick={() => void behind++}>
        <planeGeometry args={[200, 200]} />
      </mesh>
    </>,
  )
}

const stored = () => useHouse.getState().doc.floors.f
const history = () => useHouse.getState().past.map((entry) => entry.label)
/** a point on the plane of the floor's handles, `y` metres up from its level's base */
const onFloor = (x: number, z: number): World => [x, levelBase(useHouse.getState().doc, stored().levelId) + 0.02, z]

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(emptyDoc())
})
afterEach(async () => {
  await rig?.unmount()
  vi.unstubAllGlobals()
})

describe('the + on an edge (SPEC v46 rule 15)', () => {
  it('adds a point where the edge is clicked, and nothing behind it hears the click', async () => {
    await open()
    await rig.click(onFloor(2.1, 0.5))
    expect(stored().nodes).toHaveLength(5)
    expect(stored().nodes[2].x).toBeCloseTo(2, 3)
    expect(stored().nodes[2].z).toBeCloseTo(0.5, 1)
    expect(history()).toEqual(['Add point'])
    expect(useUI.getState().selection).toEqual({ kind: 'floor', id: 'f' })
    expect(behind).toBe(0)
  })

  it('reads the pointer on the floor’s own level, a storey up as on the ground', async () => {
    await open('l1')
    expect(levelBase(useHouse.getState().doc, 'l1')).toBeGreaterThan(2)
    await rig.click(onFloor(2.1, 0.5))
    expect(stored().nodes).toHaveLength(5)
    expect(stored().nodes[2].x).toBeCloseTo(2, 3)
    expect(stored().nodes[2].z).toBeCloseTo(0.5, 1)
  })

  it('takes a double-click’s second press too, so it adds one point and the click behind is never heard', async () => {
    await open()
    await rig.click(onFloor(2.1, 0.5))
    // The second press lands a little further out: off the new point's handle, with no edge spot left there.
    await rig.click(onFloor(2.25, 0.5))
    await rig.send('DoubleClick', onFloor(2.25, 0.5))
    expect(stored().nodes).toHaveLength(5)
    expect(history()).toEqual(['Add point'])
    expect(behind).toBe(0)
  })

  it('a double-click on a point makes it Smooth, one step', async () => {
    await open()
    const corner = onFloor(2, -2)
    await rig.click(corner)
    await rig.click(corner)
    await rig.send('DoubleClick', corner)
    expect(stored().smooth).toEqual([false, true, false, false])
    expect(history()).toEqual(['Smooth point'])
  })

  it('a double-click whose first click added the point leaves the new point Sharp', async () => {
    await open()
    // The second press lands on the new point's handle, which the first click made.
    await rig.click(onFloor(2.05, 0.5))
    await rig.click(onFloor(2.05, 0.5))
    await rig.send('DoubleClick', onFloor(2.05, 0.5))
    expect(stored().nodes).toHaveLength(5)
    expect(stored().smooth ?? []).not.toContain(true)
    expect(history()).toEqual(['Add point'])
  })

  it('lets a press far from any edge through', async () => {
    await open()
    await rig.click(onFloor(5, 5))
    expect(stored().nodes).toHaveLength(4)
    expect(behind).toBe(1)
  })
})
