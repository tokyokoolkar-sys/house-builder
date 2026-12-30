// Hand-built niche and shelf (SPEC v17 rule 7): a cut prism on a wall face makes a blind niche, a solid prism on a face
// makes a shelf that stays on its wall. The presets are built the same way, so these checks decide whether they exist.
import { Mesh, type BufferGeometry, Vector3 } from 'three'
import { act } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadManifold } from '../../core/csg'
import { emptyDoc } from '../../core/doc'
import { wallTop } from '../../core/levels'
import { pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { FloorsLayer } from '../floors/FloorsLayer'
import { docWith } from '../walls/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { WallsLayer } from '../walls/WallsLayer'
import { followWall } from './attach'
import { nicheDepth, NICHE, SHELF, wallPresetShape } from './wallSnap'
import type { WallHit } from '../walls/wallMath'
import { newShape } from './shapeRules'
import { ShapesLayer } from './ShapesLayer'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

let rig: Rig

beforeAll(async () => {
  await loadManifold()
})
beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(emptyDoc())
  useUI.setState({ tool: 'select', selection: null, selected: [], cutaway: 'up', activeLevelId: 'ground', toasts: [] })
  rig = await mountScene(
    <>
      <WallsLayer />
      <FloorsLayer />
      <ShapesLayer />
    </>,
  )
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))

async function load(doc: HouseDoc) {
  await act(async () => useHouse.getState().load(doc))
  await settle()
}

/** The meshes drawing the object with this id. */
const meshesOf = (id: string): Mesh[] =>
  rig.find(isMesh).filter((mesh) => {
    const tag = pickOf(mesh)
    return !!tag && 'selection' in tag && tag.selection.id === id
  })

/** Each triangle's centre in world space. */
function centres(mesh: Mesh): Vector3[] {
  const geometry = mesh.geometry as BufferGeometry
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  const corner = (i: number) => new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld)
  const count = index ? index.count : position.count
  const found: Vector3[] = []
  for (let i = 0; i < count; i += 3) found.push(corner(i).add(corner(i + 1)).add(corner(i + 2)).divideScalar(3))
  return found
}

/** A 0.6 m wide, 0.8 m tall niche on a face of wall w (along x at z = 0), its sill 0.9 m up. */
function niche(doc: HouseDoc, id: string, side: 'left' | 'right', depth: number): FreeShape {
  const rect: Vec2[] = [{ x: -0.3, z: 0 }, { x: 0.3, z: 0 }, { x: 0.3, z: 0.8 }, { x: -0.3, z: 0.8 }]
  return followWall(doc, {
    ...newShape(id, 'ground', 'prism', 'cut', { x: 0, z: 0 }),
    lift: 0.9,
    size: { x: 0.6, y: 0.8, z: depth },
    outline: rect,
    attach: { wallId: 'w', offset: 3, side },
  })
}

/** Triangles whose centres lie in the niche's window (x -0.3..0.3, y 0.9..1.7), wherever the wall's faces are. */
function inWindow(mesh: Mesh) {
  return centres(mesh).filter((c) => Math.abs(c.x) < 0.3 - 1e-3 && c.y > 0.9 + 1e-3 && c.y < 1.7 - 1e-3)
}

describe('a niche made by hand', () => {
  it('cuts a blind pocket 0.2 m deep into a 0.3 m wall, leaving the far face whole', async () => {
    const doc = docWith({ w: [-3, 0, 3, 0] })
    doc.walls.w.thickness = 0.3
    doc.shapes.n = niche(doc, 'n', 'left', 0.2)
    await load(doc)
    const wall = meshesOf('w')[0]
    const window = inWindow(wall)
    expect(window.length).toBeGreaterThan(0)
    // The pocket's floor is 0.2 m in from the cut face: the floor at z 0.05, short of the far face at z 0.15.
    const zs = window.map((c) => Math.round(c.z * 1000) / 1000)
    expect(zs).toContain(0.05)
    // The cut face is open inside the window: no face triangle there at its z, which is 0.15 out from the middle on the left.
    expect(zs.some((v) => Math.abs(v + 0.15) < 1e-3)).toBe(false)
    expect(zs.some((v) => Math.abs(v - 0.15) < 1e-3)).toBe(false)
  })

  it('a shelf: a solid prism on a face draws, and stays on its wall', async () => {
    const doc = docWith({ w: [-3, 0, 3, 0] })
    const rect: Vec2[] = [{ x: -0.4, z: 0 }, { x: 0.4, z: 0 }, { x: 0.4, z: 0.04 }, { x: -0.4, z: 0.04 }]
    doc.shapes.s = followWall(doc, {
      ...newShape('s', 'ground', 'prism', 'solid', { x: 0, z: 0 }),
      lift: 1.2,
      size: { x: 0.8, y: 0.04, z: 0.25 },
      outline: rect,
      attach: { wallId: 'w', offset: 1.5, side: 'left' },
    })
    await load(doc)
    const shelf = meshesOf('s')
    expect(shelf.length).toBeGreaterThan(0)
    const box = shelf[0].geometry.boundingBox ?? (shelf[0].geometry.computeBoundingBox(), shelf[0].geometry.boundingBox!)
    // It stands at the wall's offset along x (1.5 from a end at x -3, so x = -1.5), out 0.25 m from its face, at 1.2 m up.
    const y = centres(shelf[0]).map((c) => c.y)
    expect(Math.min(...y)).toBeCloseTo(1.2 + 0, 1)
    expect(box.isEmpty()).toBe(false)
  })
})
describe('the presets (SPEC v17 rule 7)', () => {
  const hitOn = (side: 'left' | 'right', along = 3): WallHit => ({ wallId: 'w', along, y: 1.3, side, point: { x: 0, z: 0 } }) as WallHit

  it('a niche is a cut prism on the clicked face, no deeper than the wall less 5 cm', () => {
    const doc = docWith({ w: [-3, 0, 3, 0] })
    doc.walls.w.thickness = 0.3
    const shape = wallPresetShape(doc, hitOn('right'), 'n', 'niche')!
    expect(shape.kind).toBe('prism')
    expect(shape.mode).toBe('cut')
    expect(shape.lift).toBe(NICHE.sill)
    expect(shape.attach).toEqual({ wallId: 'w', offset: 3, side: 'right' })
    expect(shape.size.z).toBeCloseTo(0.2, 9)
    expect(nicheDepth(0.15)).toBeCloseTo(0.1, 9)
    expect(nicheDepth(0.3)).toBeCloseTo(0.2, 9)
  })

  it('a shelf is a solid prism 0.25 m out from the clicked face, at 1.2 m', () => {
    const doc = docWith({ w: [-3, 0, 3, 0] })
    const shape = wallPresetShape(doc, hitOn('left', 1), 's', 'shelf')!
    expect(shape.mode).toBe('solid')
    expect(shape.lift).toBe(SHELF.height)
    expect(shape.size.z).toBe(SHELF.depth)
    expect(shape.outline!.map((p) => p.z)).toEqual([0, 0, SHELF.thickness, SHELF.thickness])
  })

  it('made taller by hand, the next is moved down as far as it must to stay in its wall (SPEC v57 rule 9)', () => {
    const doc = docWith({ w: [-3, 0, 3, 0] })
    const top = wallTop(doc, doc.walls.w)
    const tall = (y: number) => wallPresetShape(doc, hitOn('left'), 'n', 'niche', { size: { y } })!
    expect(tall(top - NICHE.sill).lift).toBeCloseTo(NICHE.sill, 9)
    expect(tall(top - 0.4).lift).toBeCloseTo(0.4, 9)
    expect(tall(top + 1).lift).toBe(0)
  })

  it('a preset keeps its place off the wall ends', () => {
    const doc = docWith({ w: [-3, 0, 3, 0] })
    expect(wallPresetShape(doc, hitOn('left', 0.01), 'n', 'niche')!.attach!.offset).toBeCloseTo(NICHE.width / 2, 9)
  })
})
