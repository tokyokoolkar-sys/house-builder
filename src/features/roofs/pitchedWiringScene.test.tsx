// R2 P2 in the scene: a pitched roof and its dormers are drawn on the faces of the walls under them, and a wall
// thickness edit draws them again, while the stored dormers stay as they are; undo brings the roof back as it was.
import { act } from 'react'
import { Raycaster, Vector3, type Object3D } from 'three'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadManifold } from '../../core/csg'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { setWallThickness } from '../walls/thickness'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { newDormer } from './dormerEdit'
import { fittedDormers } from './dormers'
import { pitchedEdgeFaces } from './edgeSupports'
import { RoofsLayer } from './RoofsLayer'
import { roofSurfaceAt } from './surface'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

const at = (x: number, z: number): Vec2 => ({ x, z })
const NODES = [at(0, 0), at(6, 0), at(6, 4), at(0, 4)]
const roof: RoofShape = {
  id: 'r',
  levelId: 'ground',
  nodes: NODES,
  bulges: [0, 0, 0, 0],
  style: 'gable',
  pitchDeg: 45,
  pitchDegB: 45,
  ridgeAlongFirstEdge: true,
  overhangs: [0, 0, 0, 0],
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'shingle', color: 'sage' },
  ends: { kind: 'plaster', color: 'chalk' },
}

/** Walls under the two eaves only (no room: a thickness edit grows a wall both ways), edge 0 the given thickness. */
function house(thickness: number): HouseDoc {
  const doc = emptyDoc()
  for (const i of [0, 2]) {
    const finish = { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } }
    doc.walls['w' + i] = { id: 'w' + i, levelId: 'ground', a: { ...NODES[i] }, b: { ...NODES[(i + 1) % 4] }, bulge: 0, ...(i === 0 && thickness !== 0.15 ? { thickness } : {}), finish } as Wall
  }
  doc.roofs.r = roof
  return doc
}

/** On slope A, the first spot down from the ridge where a dormer fits on 0.15 walls and not with edge 0 at 0.30. */
function dormerSpot(): Vec2 {
  const [thin, thick] = [house(0.15), house(0.3)]
  for (let z = 2; z > 0; z -= 0.01) {
    const d = newDormer(thin, roof, at(3, z), 'd')
    const on = (doc: HouseDoc) => fittedDormers({ ...roof, dormers: [d] }, 3, pitchedEdgeFaces(doc, roof)).length === 1
    if (on(thin) && !on(thick)) return at(3, z)
  }
  throw new Error('no spot')
}

beforeAll(async () => {
  await loadManifold()
})

describe('a pitched roof in the scene, on its wall faces', () => {
  let rig: Rig
  beforeEach(async () => {
    vi.stubGlobal('window', new EventTarget())
    useHouse.getState().load(emptyDoc())
    useUI.setState({ tool: 'select', selection: null, selected: [], cutaway: 'up', activeLevelId: 'ground', toasts: [] })
    rig = await mountScene(<RoofsLayer />)
  })
  afterEach(async () => {
    await rig.unmount()
    groundSubscribers.clear()
    vi.unstubAllGlobals()
  })

  const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
  const named = (name: string): Object3D[] => {
    const found: Object3D[] = []
    for (const mesh of rig.find(isMesh)) for (let o: Object3D | null = mesh; o; o = o.parent) if (o.name === name && !found.includes(o)) found.push(o)
    return found
  }
  /** The first height a ray straight down meets above the level's floor (the roof stands on its 3 m top), or null. */
  const topAt = (p: Vec2): number | null => {
    const ray = new Raycaster(new Vector3(p.x, 30, p.z), new Vector3(0, -1, 0))
    const hits = ray.intersectObjects(rig.find(isMesh), false).filter((hit) => hit.point.y > 1)
    return hits.length ? hits[0].point.y : null
  }
  /** Where the drawn roof is as roofSurfaceAt reads it, at a point on slope A and one past the plain eave. */
  const expectDrawnOnSurface = () => {
    const { doc } = useHouse.getState()
    for (const p of [at(1, 0.6), at(1, -0.1)]) {
      const surface = roofSurfaceAt(doc, doc.roofs.r, p)
      const drawn = topAt(p)
      if (surface === null) expect(drawn).toBeNull()
      else expect(Math.abs(drawn! - surface.top)).toBeLessThan(1e-3)
    }
  }

  it('draws the roof and its dormer again on a wall thickness edit, keeps the dormer stored, and undo brings both back', async () => {
    const dormer = newDormer(house(0.15), roof, dormerSpot(), 'd')
    const doc = house(0.15)
    doc.roofs.r = { ...roof, dormers: [dormer] }
    await act(async () => useHouse.getState().load(doc))
    await settle()
    expectDrawnOnSurface()
    expect(topAt(at(1, -0.1))).toBeNull()
    expect(named('dormer:d')).toHaveLength(1)
    const before = topAt(at(1, 0.6))!

    await act(async () => void setWallThickness('w0', 0.3))
    await settle()
    expectDrawnOnSurface()
    // The slope lifted onto the thicker wall's outer top corner, and now reaches past the old eave.
    expect(topAt(at(1, 0.6))! - before).toBeGreaterThan(0.05)
    expect(topAt(at(1, -0.1))).not.toBeNull()
    expect(named('dormer:d')).toHaveLength(0)
    expect(useHouse.getState().doc.roofs.r.dormers).toEqual([dormer])

    await act(async () => useHouse.getState().undo())
    await settle()
    expectDrawnOnSurface()
    expect(topAt(at(1, 0.6))).toBeCloseTo(before, 9)
    expect(named('dormer:d')).toHaveLength(1)
    expect(useHouse.getState().doc.roofs.r.dormers).toEqual([dormer])
  })
})
