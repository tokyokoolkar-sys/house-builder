// An upper wall stands on the slab's thickness even where no room puts a slab under it.
import { act } from 'react'
import { Vector3, type BufferGeometry, type Mesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadManifold } from '../../core/csg'
import { SLAB_THICKNESS, WALL_HEIGHT } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { newShape } from '../shapes/shapeRules'
import { docWith, wall } from './testDocs'
import { isMesh, mountScene, worldBox, type Rig } from './testRig'
import { WallsLayer } from './WallsLayer'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

/** The area of a mesh's faces whose world normal points straight up. */
function upArea(mesh: Mesh): number {
  mesh.updateWorldMatrix(true, false)
  const geometry = mesh.geometry as BufferGeometry
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  const corner = (i: number) => new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld)
  let area = 0
  for (let i = 0; i < (index ? index.count : position.count); i += 3) {
    const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)]
    const normal = b.clone().sub(a).cross(c.clone().sub(a))
    if (normal.y > normal.length() * 0.99) area += normal.length() / 2
  }
  return area
}

describe('the slab under a wall with no floor', () => {
  let rig: Rig
  afterEach(async () => {
    await rig.unmount()
    groundSubscribers.clear()
    vi.unstubAllGlobals()
  })
  beforeEach(() => vi.stubGlobal('window', new EventTarget()))

  /** A ground wall, and one on the level above standing on it with no room around it. */
  async function open() {
    const doc = docWith({ g: [0, 0, 4, 0] })
    doc.levels.push({ id: 'up', height: WALL_HEIGHT })
    doc.walls.u = { ...wall('u', [0, 0, 4, 0]), levelId: 'up' }
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', activeLevelId: 'up' })
    rig = await mountScene(<WallsLayer />)
  }

  const boxes = () =>
    rig
      .find(isMesh)
      .filter((m) => Array.isArray(m.material))
      .map(worldBox)

  it('fills the slab-thick gap between the wall below and the wall above', async () => {
    await open()
    const all = boxes()
    const lowest = Math.min(...all.filter((b) => b.max.y > WALL_HEIGHT + 1e-6).map((b) => b.min.y))
    expect(lowest).toBeCloseTo(WALL_HEIGHT, 6)
    // Nothing is left open: some mesh covers every height up to the upper floor.
    const covered = all.some((b) => b.min.y <= WALL_HEIGHT + 1e-6 && b.max.y >= WALL_HEIGHT + SLAB_THICKNESS - 1e-6)
    expect(covered).toBe(true)
  })

  it('draws no rest where a room’s slab lies under the wall (v43 J3): the slab fills that strip', async () => {
    const square: Record<string, [number, number, number, number]> = { s: [0, 0, 4, 0], e: [4, 0, 4, 4], n: [4, 4, 0, 4], w: [0, 4, 0, 0] }
    const doc = docWith(square)
    doc.levels.push({ id: 'up', height: WALL_HEIGHT })
    for (const [id, line] of Object.entries(square)) doc.walls[`u${id}`] = { ...wall(`u${id}`, line), levelId: 'up' }
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', activeLevelId: 'up' })
    rig = await mountScene(<WallsLayer />)
    const strip = boxes().filter((b) => b.max.y > WALL_HEIGHT + 1e-6 && b.min.y < WALL_HEIGHT + SLAB_THICKNESS - 1e-6)
    expect(strip).toEqual([])
  })

  it('draws only the stretch of the rest past the slab where a wall runs on beyond its room (v43 J3)', async () => {
    const square: Record<string, [number, number, number, number]> = { s: [0, 0, 4, 0], e: [4, 0, 4, 4], n: [4, 4, 0, 4], w: [0, 4, 0, 0] }
    const doc = docWith(square)
    doc.levels.push({ id: 'up', height: WALL_HEIGHT })
    for (const [id, line] of Object.entries(square)) doc.walls[`u${id}`] = { ...wall(`u${id}`, line), levelId: 'up' }
    // The upper south wall runs 2 m on past the room's east wall.
    doc.walls.us.b = { x: 6, z: 0 }
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', activeLevelId: 'up' })
    rig = await mountScene(<WallsLayer />)
    const strip = rig
      .find(isMesh)
      .map(worldBox)
      .filter((b) => b.max.y > WALL_HEIGHT + 1e-6 && b.min.y < WALL_HEIGHT + SLAB_THICKNESS - 1e-6)
    expect(strip).toHaveLength(1)
    expect(strip[0].min.x).toBeCloseTo(4.075, 6)
    expect(strip[0].max.x).toBeCloseTo(6.075, 6)
  })

  it('carves what is left of a rest with a cut shape, as the whole rest is (v43 J3)', async () => {
    await loadManifold()
    const square: Record<string, [number, number, number, number]> = { s: [0, 0, 4, 0], e: [4, 0, 4, 4], n: [4, 4, 0, 4], w: [0, 4, 0, 0] }
    const doc = docWith(square)
    doc.levels.push({ id: 'up', height: WALL_HEIGHT })
    for (const [id, line] of Object.entries(square)) doc.walls[`u${id}`] = { ...wall(`u${id}`, line), levelId: 'up' }
    doc.walls.us.b = { x: 6, z: 0 }
    // From the ground, 2.5 to 3.5 m about (5, 0): through the rest past the room (3 to 3.2), 1 m of its 2.
    doc.shapes.c = { ...newShape('c', 'ground', 'box', 'cut', { x: 5, z: 0 }), lift: 2.5, size: { x: 1, y: 1, z: 1 } }
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', activeLevelId: 'up' })
    rig = await mountScene(<WallsLayer />)
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
    const strip = rig.find(isMesh).filter((mesh) => {
      const box = worldBox(mesh)
      return box.max.y > WALL_HEIGHT + 1e-6 && box.min.y < WALL_HEIGHT + SLAB_THICKNESS - 1e-6
    })
    expect(strip).toHaveLength(1)
    expect(upArea(strip[0])).toBeCloseTo(1 * 0.15, 4)
  })

  it('gives a ground wall nothing below the ground', async () => {
    await open()
    expect(Math.min(...boxes().map((b) => b.min.y))).toBeCloseTo(0, 6)
  })
})
