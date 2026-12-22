// The cut pipeline in the real layers, with manifold (SPEC v10 Q2, Q4, Q10, Q17–Q19, Q22): what a ray meets
// is what is drawn, so a hole is a hole to the picking too.
import { act } from 'react'
import { Matrix4, Mesh, PlaneGeometry, Ray, Raycaster, Vector3, type BufferGeometry, type Object3D } from 'three'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FINISH } from '../../../core/finishes'
import { loadManifold } from '../../../core/csg'
import { emptyDoc } from '../../../core/doc'
import { pickOf } from '../../../core/pick'
import { levelBase, levelTop } from '../../../core/levels'
import { useHouse } from '../../../core/store'
import type { FloorShape, FreeShape, HouseDoc, RoofShape, Vec2 } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { groundSubscribers } from '../../../scene/groundPointer'
import { pickHit } from '../../../scene/highlight/pickMeshes'
import { FloorsLayer } from '../../floors/FloorsLayer'
import { ROOF_CEILING_DROP } from '../../roofs/roofCeiling'
import { RoofsLayer } from '../../roofs/RoofsLayer'
import { addOpening, docWith } from '../../walls/testDocs'
import { isMesh, mountScene, type Rig, type World } from '../../walls/testRig'
import { roomsFor } from '../../walls/useRooms'
import { WallsLayer } from '../../walls/WallsLayer'
import { laidMiddle } from '../flat'
import { faceHit, faceOf, faceWorld, flatHit } from '../knife/face'
import { knifePrism } from '../knife/outline'
import { intoOf } from '../knife/seat'
import { hostSurface } from '../knife/surfaces'
import { flatRoof, knifed, lot, on, PLATE, rooms } from '../knife/testFloors'
import { cutIntoOf, pushed, pushShape, withPush } from '../push'
import { newShape } from '../shapeRules'
import { ShapesLayer } from '../ShapesLayer'
import { CUT_FAILED, setCutDragging, setCutPreview, useCutState } from './cutStore'
import { CUT_FAILED_EDGE, useCutGeometry } from './useCut'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

const HALF = 0.075

/** Every failure toast raised, by id: a repeated message replaces the one on screen, so what is up never counts past 1. */
const raised = new Set<number>()
useUI.subscribe((s, before) => {
  for (const { id, message } of s.toasts) if (message === CUT_FAILED && !before.toasts.some((toast) => toast.id === id)) raised.add(id)
})

let rig: Rig

beforeAll(async () => {
  await loadManifold()
})
beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  raised.clear()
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

/** Effects, the library's promise and the renders they bring. */
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))

async function load(doc: HouseDoc) {
  await act(async () => useHouse.getState().load(doc))
  await settle()
}

const commit = async (mutate: (draft: HouseDoc) => void) => {
  await act(async () => useHouse.getState().commit('Edit', mutate))
  await settle()
}

const cutBox = (id: string, at: Vec2, size = { x: 1, y: 1, z: 0.5 }, lift = 1): FreeShape => ({
  ...newShape(id, 'ground', 'box', 'cut', at),
  lift,
  size,
})

/** The meshes drawing the object with this id. */
const meshesOf = (id: string): Mesh[] =>
  rig.find(isMesh).filter((mesh) => {
    const tag = pickOf(mesh)
    return !!tag && 'selection' in tag && tag.selection.id === id
  })

function root(): Object3D {
  let top: Object3D = rig.find(isMesh)[0]
  while (top.parent) top = top.parent
  return top
}

/** What a ray from `from` toward `to` meets first: an object's id, 'room' for a room's floor, or null. */
function ray(from: World, to: World): string | null {
  const origin = new Vector3(...from)
  const raycaster = new Raycaster(origin, new Vector3(...to).sub(origin).normalize())
  raycaster.camera = rig.camera()
  const hit = pickHit(raycaster, root())
  if (!hit) return null
  return 'selection' in hit.tag ? hit.tag.selection.id : 'room'
}

/** The part a ray meets, for the brush. */
function partHit(from: World, to: World) {
  const origin = new Vector3(...from)
  const raycaster = new Raycaster(origin, new Vector3(...to).sub(origin).normalize())
  raycaster.camera = rig.camera()
  return pickHit(raycaster, root())?.part
}

/** Across a wall along z at (x, y): through it from its left (-z) to its right. */
const across = (x: number, y: number) => ray([x, y, -3], [x, y, 3])

/** Each triangle of a mesh in world space: its corners' centre, its normal and its material group. */
function triangles(mesh: Mesh): { centre: Vector3; normal: Vector3; group: number }[] {
  const geometry = mesh.geometry as BufferGeometry
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  const corner = (i: number) => new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld)
  const count = index ? index.count : position.count
  const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count, materialIndex: 0 }]
  const found: { centre: Vector3; normal: Vector3; group: number }[] = []
  for (const { start, count: size, materialIndex = 0 } of groups) {
    for (let i = start; i < start + size; i += 3) {
      const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)]
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
      found.push({ centre: a.add(b).add(c).divideScalar(3), normal, group: materialIndex })
    }
  }
  return found
}

/** A 6 m wall alone: its free ends each reach half its 0.15 m past their points (SPEC v42 rule F6). */
const LONE = 6 + 0.15

/** The volume a closed mesh holds, in world space. */
function volumeOf(mesh: Mesh): number {
  const geometry = mesh.geometry as BufferGeometry
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  const corner = (i: number) => new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld)
  let six = 0
  for (let i = 0; i < (index ? index.count : position.count); i += 3) six += corner(i).dot(corner(i + 1).cross(corner(i + 2)))
  return six / 6
}

/** The groups of the faces a cut opened in a straight wall along x at z = 0: inside its thickness, within the cutter's x/y. */
function openedGroups(mesh: Mesh, x: [number, number], y: [number, number]): Set<number> {
  const inside = triangles(mesh).filter(
    ({ centre }) => Math.abs(centre.z) < HALF - 1e-4 && centre.x > x[0] - 1e-4 && centre.x < x[1] + 1e-4 && centre.y > y[0] - 1e-4 && centre.y < y[1] + 1e-4,
  )
  return new Set(inside.map((triangle) => triangle.group))
}

describe('a cut through a wall (SPEC v10 Q17)', () => {
  it('takes the wall away inside the cut: less of it, and every ray through the hole meets what is behind', async () => {
    const doc = docWith({ w: [-3, 0, 3, 0], back: [-3, 2, 3, 2] })
    doc.shapes.c = cutBox('c', { x: 0, z: 0 })
    await load(doc)
    const [mesh] = meshesOf('w')
    // v42 (SPEC v42 rule F6): its free ends reach half its thickness past their points, so it is 6.15 m long.
    expect(volumeOf(mesh)).toBeCloseTo(LONE * 3 * 0.15 - 1 * 1 * 0.15, 4)
    for (const x of [-0.4, 0, 0.4]) for (const y of [1.1, 1.5, 1.9]) expect(across(x, y)).toBe('back')
    expect(across(0.6, 1.5)).toBe('w')
    expect(across(0, 0.9)).toBe('w')
    expect(useCutState.getState().failed.size).toBe(0)
  })

  it('reads the wall line as before: the rooms, its card and its length do not change (SPEC v10 Q4)', async () => {
    const doc = docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] })
    doc.shapes.c = cutBox('c', { x: 0, z: -2 })
    await load(doc)
    expect(roomsFor(useHouse.getState().doc)).toHaveLength(1)
    expect(useHouse.getState().doc.walls.n).toEqual(docWith({ n: [-2, -2, 2, -2] }).walls.n)
  })

  it('keeps both sides’ finishes, each on its own face', async () => {
    const doc = docWith({ w: [-3, 0, 3, 0] })
    doc.walls.w.finish = { left: { kind: 'brick', color: 'clay' }, right: { kind: 'wood', color: 'sand' } }
    doc.shapes.c = cutBox('c', { x: 0, z: 0 })
    await load(doc)
    const [mesh] = meshesOf('w')
    const faces = triangles(mesh).filter(({ normal }) => Math.abs(normal.z) > 0.99)
    // The right side faces +z, the left -z: groups 4 and 5 of the box, wood and brick.
    expect(new Set(faces.filter(({ normal }) => normal.z > 0).map(({ group }) => group))).toEqual(new Set([4]))
    expect(new Set(faces.filter(({ normal }) => normal.z < 0).map(({ group }) => group))).toEqual(new Set([5]))
    expect(partHit([2, 1.5, -3], [2, 1.5, 3])).toBe('sideA')
    expect(partHit([2, 1.5, 3], [2, 1.5, -3])).toBe('sideB')
  })

  it.each([
    ['centred in the wall: the left side', 0, 0.5, 5],
    ['nearer the right face', 0.1, 0.3, 4],
    ['nearer the left face', -0.1, 0.3, 5],
  ])('gives the faces a cut opens the finish of the side it enters from: %s', async (_, z, depth, group) => {
    const doc = docWith({ w: [-3, 0, 3, 0] })
    doc.shapes.c = cutBox('c', { x: 0, z }, { x: 1, y: 1, z: depth })
    await load(doc)
    expect(openedGroups(meshesOf('w')[0], [-0.5, 0.5], [1, 2])).toEqual(new Set([group]))
  })

  it('gives a prism knifed into the right face the right side’s finish, though it goes through', async () => {
    const doc = docWith({ w: [-3, 0, 3, 0] })
    doc.shapes.p = {
      ...newShape('p', 'ground', 'prism', 'cut', { x: 0, z: 0 }),
      lift: 1,
      size: { x: 0.8, y: 0.8, z: 0.17 },
      outline: [
        { x: -0.4, z: 0 },
        { x: 0.4, z: 0 },
        { x: 0.4, z: 0.8 },
        { x: -0.4, z: 0.8 },
      ],
      attach: { wallId: 'w', offset: 3, side: 'right' },
    }
    await load(doc)
    expect(openedGroups(meshesOf('w')[0], [-0.4, 0.4], [1, 1.8])).toEqual(new Set([4]))
    expect(across(0, 1.4)).toBeNull()
  })

  it('cuts a curved wall prism by prism, leaving no seam in the hole', async () => {
    const doc = docWith({ c: [-3, 0, 3, 0] })
    // Bowed toward its left (-z): its middle stands at (0, -1).
    doc.walls.c.bulge = 1
    doc.shapes.k = cutBox('k', { x: 0, z: -1 }, { x: 1, y: 1, z: 0.6 })
    await load(doc)
    for (const x of [-0.3, 0, 0.3]) expect(across(x, 1.5)).toBeNull()
    expect(across(0, 0.8)).toBe('c')
    expect(across(2, 1.5)).toBe('c')
    expect(meshesOf('c').length).toBeGreaterThan(1)
    expect(useCutState.getState().failed.size).toBe(0)
  })

  it('cuts two walls where they meet at a slant, mitred ends and all', async () => {
    const doc = docWith({ a: [-3, 0, 0, 0], b: [0, 0, 2, 2] })
    doc.shapes.k = cutBox('k', { x: 0, z: 0 }, { x: 1, y: 1, z: 1 })
    await load(doc)
    expect(across(0, 1.5)).toBeNull()
    expect(across(0, 0.5)).not.toBeNull()
    expect(useCutState.getState().failed.size).toBe(0)
  })

  it('cuts the piece an upper wall rests on in the slab, as well as the wall', async () => {
    const doc = emptyDoc()
    doc.levels.push({ id: 'l1', height: 3 })
    doc.walls.u = { ...docWith({ u: [-3, 0, 3, 0] }).walls.u, levelId: 'l1' }
    // Level 1's floor is at 3.2; its wall rests on the 0.2 m under it.
    doc.shapes.c = cutBox('c', { x: 0, z: 0 }, { x: 1, y: 0.6, z: 0.5 }, 2.9)
    await act(async () => useUI.setState({ activeLevelId: 'l1' }))
    await load(doc)
    for (const y of [3.1, 3.4]) expect(across(0, y)).toBeNull()
    expect(across(1, 3.1)).toBe('u')
  })

  it('cuts every band of a tall wall, where it rises past the walls of the level above', async () => {
    const doc = docWith({ w: [-3, 0, 3, 0], u: [3, 0, 3, 3] })
    doc.levels.push({ id: 'l1', height: 3 })
    doc.walls.w.height = 6
    // The upper wall starting at w's end gives w a second band, cut differently, from 3 m up.
    doc.walls.u.levelId = 'l1'
    doc.shapes.c = cutBox('c', { x: 0, z: 0 }, { x: 1, y: 1, z: 0.5 }, 4)
    doc.shapes.corner = cutBox('corner', { x: 2.8, z: 0 }, { x: 1, y: 1, z: 0.5 }, 4)
    await act(async () => useUI.setState({ activeLevelId: 'l1' }))
    await load(doc)
    for (const x of [0, 2.6]) expect(across(x, 4.5)).toBeNull()
    for (const y of [2, 5.5]) expect(across(0, y)).toBe('w')
    expect(useCutState.getState().failed.size).toBe(0)
  })

  it('takes its part out beside a window: the hole and the window both apply', async () => {
    const doc = addOpening(docWith({ w: [-3, 0, 3, 0] }), 'o', 'w', 3, 'windowSmall')
    doc.shapes.c = cutBox('c', { x: 0.8, z: 0 })
    await load(doc)
    for (const x of [0, 0.6, 1.1]) expect(across(x, 1.5)).toBeNull()
    expect(across(1.5, 1.5)).toBe('w')
    expect(across(-1.5, 1.5)).toBe('w')
    expect(useCutState.getState().failed.size).toBe(0)
  })

  it.each([
    ['standing on the floor, as a doorway', { x: 1, y: 2, z: 0.5 }, 0, [0.001, 1, 1.99]],
    ['exactly as deep as the wall', { x: 1, y: 1, z: 0.15 }, 1, [1.001, 1.5, 1.999]],
    ['reaching exactly its top', { x: 1, y: 1, z: 0.5 }, 2, [2.001, 2.5, 2.999]],
  ])('leaves no skin behind where a cut is flush with the wall: %s', async (_, size, lift, heights) => {
    const doc = docWith({ w: [-3, 0, 3, 0] })
    doc.shapes.c = cutBox('c', { x: 0, z: 0 }, size, lift)
    await load(doc)
    for (const y of heights) expect(across(0, y)).toBeNull()
    expect(volumeOf(meshesOf('w')[0])).toBeCloseTo(LONE * 3 * 0.15 - size.x * size.y * 0.15, 4)
    expect(useCutState.getState().failed.size).toBe(0)
  })

  it('keeps the carved geometry through commits that change nothing it is cut by', async () => {
    const doc = docWith({ w: [-3, 0, 3, 0], v: [5, -3, 5, 3] })
    doc.shapes.c = cutBox('c', { x: 0, z: 0 })
    await load(doc)
    const carved = meshesOf('w')[0].geometry
    await commit((draft) => void (draft.walls.w.finish.left = { kind: 'brick', color: 'clay' }))
    await commit((draft) => void (draft.walls.v.b = { x: 5, z: 4 }))
    await act(async () => useHouse.getState().undo())
    await act(async () => useHouse.getState().redo())
    expect(meshesOf('w')[0].geometry).toBe(carved)
    // Moving the cut is a change: the hole goes with it.
    await commit((draft) => void (draft.shapes.c.at = { x: 2, z: 0 }))
    expect(meshesOf('w')[0].geometry).not.toBe(carved)
    expect(across(0, 1.5)).toBe('w')
    expect(across(2, 1.5)).toBeNull()
  })
})

const floor = (id: string, nodes: Vec2[], height = 0): FloorShape => ({
  id,
  levelId: 'ground',
  nodes,
  finish: DEFAULT_FINISH.floor('oak'),
  height,
  sideFinish: DEFAULT_FINISH.wall(),
})
const square = (half: number): Vec2[] => [
  { x: -half, z: -half },
  { x: half, z: -half },
  { x: half, z: half },
  { x: -half, z: half },
]
const down = (x: number, z: number) => ray([x, 3, z], [x, -1, z])

describe('a cut through a floor (SPEC v10 Q17, Q22)', () => {
  it('opens a drawn floor where it overlaps it, and draws only the top and the hole’s rim', async () => {
    const doc = emptyDoc()
    doc.floors.f = floor('f', square(2))
    doc.shapes.c = cutBox('c', { x: 0, z: 0 }, { x: 1, y: 1, z: 1 }, 0)
    await load(doc)
    expect(down(0, 0)).toBeNull()
    expect(down(1.5, 1.5)).toBe('f')
    const [mesh] = meshesOf('f')
    // No underside and no outer edge: only what the uncut sheet showed, and the hole's rim.
    const shown = triangles(mesh)
    expect(shown.every(({ normal }) => normal.y > -0.5)).toBe(true)
    expect(shown.filter(({ normal }) => Math.abs(normal.y) < 0.5).every(({ centre }) => Math.abs(centre.x) <= 0.5 + 1e-4 && Math.abs(centre.z) <= 0.5 + 1e-4)).toBe(true)
  })

  it('opens a platform through its top, keeping its sides', async () => {
    const doc = emptyDoc()
    doc.floors.p = floor('p', square(2), 0.5)
    doc.shapes.c = cutBox('c', { x: 0, z: 0 }, { x: 1, y: 1, z: 1 }, 0)
    await load(doc)
    expect(down(0, 0)).toBeNull()
    expect(down(1.5, 1.5)).toBe('p')
    expect(partHit([1.5, 3, 1.5], [1.5, -1, 1.5])).toBe('top')
    expect(partHit([-5, 0.25, 1.5], [5, 0.25, 1.5])).toBe('sides')
  })

  it('opens the slab of an upper room (SPEC v14 rule 17; v10 left it whole)', async () => {
    const doc = docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] })
    doc.levels.push({ id: 'l1', height: 3 })
    for (const wall of Object.values(doc.walls)) wall.levelId = 'l1'
    // Level 1's floor is at 3.2, on 0.2 m of slab.
    doc.shapes.c = cutBox('c', { x: 0, z: 0 }, { x: 1, y: 1, z: 1 }, 2.8)
    await act(async () => useUI.setState({ activeLevelId: 'l1' }))
    await load(doc)
    expect(ray([0, 6, 0], [0, 0, 0])).toBeNull()
    expect(ray([1.5, 6, 1.5], [1.5, 0, 1.5])).toBe('room')
  })

  it('makes a pit in a room’s floor, and the room is still a room', async () => {
    // A wall ending on the room's north side from outside puts a point on a straight run of its outline.
    const doc = docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2], spur: [0, -2, 0, -4] })
    doc.shapes.c = cutBox('c', { x: 0, z: 0 }, { x: 1, y: 1, z: 1 }, 0)
    await load(doc)
    expect(down(0, 0)).toBeNull()
    expect(down(1, 1)).toBe('room')
    expect(roomsFor(useHouse.getState().doc)).toHaveLength(1)
    expect(useCutState.getState().failed.size).toBe(0)
  })
})

describe('a knife cut in a floor or a flat roof (SPEC v50 rule 8)', () => {
  /** Whether the ray upwards from the room below meets that room's ceiling. */
  const ceilingOver = (x: number, z: number, isCeiling = (mesh: Mesh) => pickOf(mesh)?.part === 'ceiling') => {
    const raycaster = new Raycaster(new Vector3(x, 1, z), new Vector3(0, 1, 0))
    raycaster.camera = rig.camera()
    const shown = rig.find(isMesh).filter(isCeiling)
    return shown.some((mesh) => {
      mesh.raycast = Mesh.prototype.raycast
      return raycaster.intersectObject(mesh, false).length > 0
    })
  }
  /** The height of what a ray down from here lands on. */
  const landing = (x: number, y: number, z: number) => {
    const raycaster = new Raycaster(new Vector3(x, y, z), new Vector3(0, -1, 0))
    raycaster.camera = rig.camera()
    return raycaster.intersectObject(root(), true).find((hit) => isMesh(hit.object) && pickOf(hit.object))!.point.y
  }
  const L = [{ x: 1, z: 1 }, { x: 3, z: 1 }, { x: 3, z: 2 }, { x: 2, z: 2 }, { x: 2, z: 3 }, { x: 1, z: 3 }]

  it.each([
    ['a room’s floor', false],
    ['a drawn floor over a room', true],
  ])('goes through %s and the ceiling under it, as an L; 3 cm short of through the ceiling is whole', async (_name, laid) => {
    const doc = rooms()
    if (laid) doc.floors.f = { ...floor('f', square(1.9)), levelId: 'up' }
    const base = levelBase(doc, 'up')
    const over = new Ray(new Vector3(0, base + 3, 0), new Vector3(0, -1, 0))
    const { ref } = flatHit(doc, 'up', over)!
    const face = faceOf(doc, ref)!
    const full = pushed(-5, face.into)!
    // In the L's long arm, and in the corner it leaves out.
    const [arm, corner] = [{ x: 1.5, z: 2.5 }, { x: 2.5, z: 2.5 }].map((q) => faceWorld(face, q))
    doc.shapes.k = knifePrism(doc, face, L, full, 'k')
    await act(async () => useUI.setState({ activeLevelId: 'up' }))
    await load(doc)
    // Straight down past the slab, onto the floor of the room below; beside it, onto the floor cut.
    expect(landing(arm[0], base + 2, arm[2])).toBeLessThan(0.1)
    expect(landing(corner[0], base + 2, corner[2])).toBeCloseTo(face.origin.y, 6)
    expect(ceilingOver(arm[0], arm[2])).toBe(false)
    expect(ceilingOver(corner[0], corner[2])).toBe(true)
    await commit((draft) => {
      draft.shapes.k.size.z = (face.into as number) - 0.031
      delete draft.shapes.k.through
    })
    expect(ceilingOver(arm[0], arm[2])).toBe(true)
  })

  it('goes through a flat roof’s slab', async () => {
    const doc = lot([], [flatRoof('r', PLATE)])
    // Without its glass, which a ray meets too.
    doc.shapes.k = { ...knifed(doc, on({ kind: 'roof', id: 'r' }), L, pushed(-5, 0.2)!), open: true }
    await rig.unmount()
    rig = await mountScene(<RoofsLayer />)
    await load(doc)
    const middle = faceWorld(faceOf(doc, on({ kind: 'roof', id: 'r' }))!, { x: 1.5, z: 2.5 })
    const beside = faceWorld(faceOf(doc, on({ kind: 'roof', id: 'r' }))!, { x: 2.5, z: 2.5 })
    expect(ray([middle[0], 6, middle[2]], [middle[0], 0, middle[2]])).toBeNull()
    expect(ray([beside[0], 6, beside[2]], [beside[0], 0, beside[2]])).toBe('r')
  })

  // SPEC v50 rule 16: a ray square to the face meets nothing where the outline is, and the wall right beside it.
  const bows = [0.25, -0.25, 1.4, -1.4]
  it.each(bows.flatMap((bulge) => (['left', 'right'] as const).map((side) => [bulge, side] as const)))('goes through a curved wall as it is drawn (bow %f, %s side), and a niche in it leaves its back', async (bulge, side) => {
    const doc = docWith({ w: [-1.4, -0.6, 1.4, 0.5] })
    doc.walls.w.bulge = bulge
    const face = faceOf(doc, { wallId: 'w', side })!
    const middle = face.curve!.length / 2
    const outline = [{ x: middle - 0.6, z: 1 }, { x: middle + 0.6, z: 1 }, { x: middle + 0.6, z: 2 }, { x: middle - 0.6, z: 2 }]
    const met = (by: number, far = 0.4) =>
      [[-0.6 - by, 1.5], [0.6 + by, 1.5], [0, 1 - by], [0.3, 2 + by], [0.55, 1 - by]].map(([x, z]) => {
        const at = { x: middle + x, z }
        return ray(faceWorld(face, at, 0.4), faceWorld(face, at, -far))
      })
    for (const through of [true, false]) {
      doc.shapes.k = knifed(doc, face.ref, outline, pushed(through ? -5 : -0.1, face.into)!)
      await load(structuredClone(doc))
      expect(met(-0.02)).toEqual(Array(5).fill(through ? null : 'w'))
      expect(met(0.02)).toEqual(Array(5).fill('w'))
    }
    expect(useCutState.getState().failed.size).toBe(0)
    // The niche's back is 0.1 m in all along the arc, its texture in metres round it and up from the ground.
    const origin = new Vector3()
    for (const x of [-0.5, -0.17, 0.2, 0.5]) {
      const [from, to] = [faceWorld(face, { x: middle + x, z: 1.5 }, 0.4), faceWorld(face, { x: middle + x, z: 1.5 })].map((q) => new Vector3(...q))
      const caster = new Raycaster(origin.copy(from), to.clone().sub(from).normalize())
      caster.camera = rig.camera()
      const [first] = caster.intersectObject(root(), true).filter(({ object }) => isMesh(object) && pickOf(object))
      expect(first.distance).toBeCloseTo(0.5, 3)
      expect(first.uv!.x).toBeCloseTo(side === 'right' ? x : -x, 2)
      expect(first.uv!.y).toBeCloseTo(1.5, 3)
    }
  })

  // SPEC v50 rules 11 to 13: along the way the cut goes in, a ray meets nothing in it and the roof right beside it.
  const HOLE = [{ x: 0, z: 0 }, { x: 0.8, z: 0 }, { x: 0.8, z: 0.5 }, { x: 0, z: 0.5 }]
  const slopeRays = (doc: HouseDoc, near: Vec2, lean: 'square' | 'upright', short = 0) => {
    const { ref } = flatHit(doc, 'ground', new Ray(new Vector3(near.x, 20, near.z), new Vector3(0, -1, 0)))!
    const face = faceOf(doc, ref)!
    const from = faceHit(face, new Ray(new Vector3(near.x, 20, near.z), new Vector3(0, -1, 0)))!
    const points = HOLE.map(({ x, z }) => ({ x: from.x + x, z: from.z + z }))
    const shape: FreeShape = { ...knifePrism(doc, face, points, { mode: 'cut', depth: 0.1 }, 'k'), open: true, ...(lean === 'upright' ? { lean } : {}) }
    const into = intoOf(hostSurface(doc, shape.host!, laidMiddle(shape))!, shape) as number
    doc.shapes.k = short ? { ...shape, size: { ...shape.size, z: into - short } } : withPush(shape, pushed(-5, into)!)
    const way = lean === 'upright' ? { x: 0, y: 1, z: 0 } : face.out
    // From 1 m outside the face to 1 m inside it, 3 cm inside and outside each side of the outline.
    return (by: number) =>
      [[0.4, -by], [0.4, 0.5 + by], [-by, 0.25], [0.8 + by, 0.25]].map(([x, z]) => {
        const at = faceWorld(face, { x: from.x + x, z: from.z + z })
        const along = (far: number): World => [at[0] + way.x * far, at[1] + way.y * far, at[2] + way.z * far]
        return ray(along(1), along(-1))
      })
  }
  const slopes: [string, Partial<RoofShape>, Vec2][] = [
    ['a gable at 20°', { style: 'gable', pitchDeg: 20, pitchDegB: 20 }, { x: -0.4, z: -1.4 }],
    ['a gable at 50°', { style: 'gable', pitchDeg: 50, pitchDegB: 50 }, { x: -0.4, z: -1.4 }],
    ['a hip’s end', { style: 'hip', pitchDeg: 40 }, { x: 2.6, z: -0.4 }],
    ['a shed', { style: 'shed', pitchDeg: 25 }, { x: -0.4, z: 0 }],
    ['a mansard’s steep foot', { style: 'mansard' }, { x: -0.4, z: -1.85 }],
  ]

  it.each(slopes.flatMap((row) => (['square', 'upright'] as const).map((lean) => [...row, lean] as const)))('goes through %s as wide as it is drawn, and short of through leaves it whole (%s, %s, %s)', async (_name, patch, near, lean) => {
    await rig.unmount()
    rig = await mountScene(<RoofsLayer />)
    for (const short of [0, 0.03]) {
      const doc = lot([], [flatRoof('r', PLATE, patch)])
      const met = slopeRays(doc, near, lean, short)
      await load(doc)
      expect(met(-0.03)).toEqual(Array(4).fill(short ? 'r' : null))
      expect(met(0.03)).toEqual(Array(4).fill('r'))
    }
    expect(useCutState.getState().failed.size).toBe(0)
  })

  // SPEC v50 rule 17: straight down, a ray meets nothing in the outline as it is wrapped, and the cone right beside it.
  it.each([15, 35, 60].flatMap((pitch) => [0.3, 2.9].map((turn) => [pitch, turn] as const)))('goes through a cone at %s° as wide as it is drawn, at %s round it, and a niche in it is as deep all over', async (pitchDeg, turn) => {
    await rig.unmount()
    rig = await mountScene(<RoofsLayer />)
    const doc = lot([], [flatRoof('r', [{ x: -3, z: 0 }, { x: 3, z: 0 }], { style: 'cone', bulges: [3, 3], overhangs: [0, 0], pitchDeg, pitchDegB: pitchDeg })])
    const over = new Ray(new Vector3(1.9 * Math.cos(turn), 20, 1.9 * Math.sin(turn)), new Vector3(0, -1, 0))
    const face = faceOf(doc, flatHit(doc, 'ground', over)!.ref)!
    const from = faceHit(face, over)!
    const outline = [{ x: from.x - 0.7, z: from.z - 0.4 }, { x: from.x + 0.7, z: from.z - 0.4 }, { x: from.x + 0.7, z: from.z + 0.4 }, { x: from.x - 0.7, z: from.z + 0.4 }]
    const met = (by: number) =>
      [[0, 0.4 + by], [0.5, 0.4 + by], [-0.6, -0.4 - by], [0.7 + by, 0.1], [-0.7 - by, -0.3]].map(([x, z]) => {
        const [px, y, pz] = faceWorld(face, { x: from.x + x, z: from.z + z })
        return ray([px, y + 1, pz], [px, 0, pz])
      })
    const made = (depth: number) => knifed(doc, face.ref, outline, pushed(depth, cutIntoOf(doc, knifed(doc, face.ref, outline, { mode: 'cut', depth: 0.1 })))!)
    doc.shapes.k = { ...made(-9), open: true }
    await load(structuredClone(doc))
    expect(met(-0.03)).toEqual(Array(5).fill(null))
    expect(met(0.03)).toEqual(Array(5).fill('r'))
    doc.shapes.k = made(-0.1)
    await load(structuredClone(doc))
    expect(met(-0.03)).toEqual(Array(5).fill('r'))
    for (const [x, z] of [[0, 0.3], [0.6, -0.3], [-0.6, 0.3]]) {
      const [px, y, pz] = faceWorld(face, { x: from.x + x, z: from.z + z })
      expect(landing(px, y + 1, pz)).toBeCloseTo(y - 0.1, 2)
    }
    expect(useCutState.getState().failed.size).toBe(0)
  })

  it('opens a cone and the flat ceiling right under it in one push', async () => {
    const doc = docWith({ a: [-1.4, -1.4, 1.4, -1.4], b: [1.4, -1.4, 1.4, 1.4], c: [1.4, 1.4, -1.4, 1.4], d: [-1.4, 1.4, -1.4, -1.4] })
    const nodes = [{ x: -3, z: 0 }, { x: 0, z: -3 }, { x: 3, z: 0 }, { x: 0, z: 3 }]
    doc.roofs.r = flatRoof('r', nodes, { style: 'cone', bulges: nodes.map(() => 3 - 3 * Math.SQRT1_2), pitchDeg: 35, pitchDegB: 35, ceiling: 'flat' })
    const over = new Ray(new Vector3(0.7, 20, 0.1), new Vector3(0, -1, 0))
    const face = faceOf(doc, flatHit(doc, 'ground', over)!.ref)!
    const from = faceHit(face, over)!
    const outline = [{ x: from.x - 0.3, z: from.z - 0.3 }, { x: from.x + 0.3, z: from.z - 0.3 }, { x: from.x + 0.3, z: from.z + 0.3 }, { x: from.x - 0.3, z: from.z + 0.3 }]
    doc.shapes.k = { ...knifed(doc, face.ref, outline, pushed(-9, cutIntoOf(doc, knifed(doc, face.ref, outline, { mode: 'cut', depth: 0.1 })))!), open: true }
    await rig.unmount()
    rig = await mountScene(<RoofsLayer />)
    await load(doc)
    const hung = levelTop(doc, 'ground') - ROOF_CEILING_DROP
    const ceiling = (x: number, z: number) => ceilingOver(x, z, (mesh) => Math.abs(mesh.position.y - hung) < 1e-9)
    expect([ceiling(0.7, 0.1), ceiling(-0.7, 0.1)]).toEqual([false, true])
    // From the room up to the sky.
    expect([ray([0.7, 1, 0.1], [0.7, 9, 0.1]), ray([-0.7, 1, 0.1], [-0.7, 9, 0.1])]).toEqual([null, 'r'])
  })

  it('opens the flat ceiling under a slope only when pushed on through it', async () => {
    const doc = rooms()
    doc.levels.pop()
    for (const id of Object.keys(doc.walls)) if (doc.walls[id].levelId === 'up') delete doc.walls[id]
    doc.roofs.r = flatRoof('r', PLATE, { style: 'gable', ceiling: 'flat' })
    slopeRays(doc, { x: -0.4, z: -1.4 }, 'square')
    await rig.unmount()
    rig = await mountScene(<RoofsLayer />)
    await load(doc)
    // A roof's ceiling has no tag of its own: it is the mesh hung just under the walls' top.
    const hung = levelTop(doc, 'ground') - ROOF_CEILING_DROP
    const over = (px: number, pz: number) => ceilingOver(px, pz, (mesh) => Math.abs(mesh.position.y - hung) < 1e-9)
    const { x, z } = laidMiddle(useHouse.getState().doc.shapes.k)
    expect(over(x, z)).toBe(true)
    await act(async () => void pushShape('k', -9))
    await settle()
    const shape = useHouse.getState().doc.shapes.k
    expect(shape.through).toBe('ceiling')
    // Square to the slope it lands towards the ridge of where it went in.
    const { out } = faceOf(useHouse.getState().doc, flatHit(useHouse.getState().doc, 'ground', new Ray(new Vector3(-0.4, 20, -1.4), new Vector3(0, -1, 0)))!.ref)!
    const far = (laidMiddle(shape).y - (levelTop(useHouse.getState().doc, 'ground') - levelBase(useHouse.getState().doc, 'ground'))) / out.y
    const [lx, lz] = [x - out.x * far, z - out.z * far]
    expect([over(lx, lz), over(lx, lz - 0.6), over(lx + 0.6, lz)]).toEqual([false, true, true])
    expect(useCutState.getState().failed.size).toBe(0)
  })
})

describe('a cut through a solid shape (SPEC v10 Q17)', () => {
  it('carves the solid, and a ray meets the carved surface', async () => {
    const doc = emptyDoc()
    doc.shapes.s = newShape('s', 'ground', 'box', 'solid', { x: 3, z: 3 })
    doc.shapes.k = { ...newShape('k', 'ground', 'sphere', 'cut', { x: 3, z: 3 }), lift: 0.5, size: { x: 0.6, y: 0.6, z: 0.6 } }
    await load(doc)
    const [mesh] = meshesOf('s')
    const volume = volumeOf(mesh)
    expect(volume).toBeLessThan(0.92)
    expect(volume).toBeGreaterThan(0.88)
    const origin = new Vector3(3, 5, 3)
    const raycaster = new Raycaster(origin, new Vector3(0, -1, 0))
    raycaster.camera = rig.camera()
    expect(pickHit(raycaster, root())?.mesh).toBe(mesh)
    expect(raycaster.intersectObject(mesh)[0].point.y).toBeCloseTo(0.5, 2)
  })

  it('does not cut another cut: its ghost stays whole', async () => {
    const doc = emptyDoc()
    doc.shapes.a = cutBox('a', { x: 0, z: 0 }, { x: 1, y: 1, z: 1 })
    doc.shapes.b = cutBox('b', { x: 0.5, z: 0 }, { x: 1, y: 1, z: 1 })
    await act(async () => useUI.setState({ tool: 'shape' }))
    await load(doc)
    expect(volumeOf(meshesOf('a')[0])).toBeCloseTo(1, 4)
  })

  it('leaves a solid alone that no cut reaches, and cuts nothing with a solid', async () => {
    const doc = docWith({ w: [-3, 0, 3, 0] })
    doc.shapes.s = { ...newShape('s', 'ground', 'box', 'solid', { x: 0, z: 0 }), lift: 1 }
    await load(doc)
    expect(meshesOf('w')[0].geometry.type).toBe('BoxGeometry')
  })
})

describe('a cut that cannot be made (SPEC v10 Q19)', () => {
  const flat = (): FreeShape => ({
    ...newShape('p', 'ground', 'prism', 'cut', { x: 0, z: 0 }),
    lift: 1,
    size: { x: 1, y: 1, z: 0.2 },
    // Every point on one line: a prism with no area, which manifold cannot cut with.
    outline: [
      { x: -0.5, z: 0 },
      { x: 0, z: 0 },
      { x: 0.5, z: 0 },
    ],
  })
  const failedToasts = () => raised.size

  it('leaves the target uncut, marks the cutter failed with a red edge, toasts once, and changes no doc', async () => {
    const doc = docWith({ w: [-3, 0, 3, 0] })
    doc.shapes.p = flat()
    await load(doc)
    expect(meshesOf('w')[0].geometry.type).toBe('BoxGeometry')
    expect([...useCutState.getState().failed]).toEqual(['p'])
    expect(failedToasts()).toBe(1)
    expect(useHouse.getState().past).toEqual([])
    await act(async () => useUI.getState().setSelection({ kind: 'shape', id: 'p' }))
    const edges = rig.find((o): o is Object3D => o.type === 'LineSegments')
    expect(edges.map((line) => (line as unknown as { material: unknown }).material)).toEqual([CUT_FAILED_EDGE])
  })

  it('fails the bad cutter alone: the others on the same wall still cut', async () => {
    const doc = docWith({ w: [-3, 0, 3, 0] })
    doc.shapes.p = flat()
    doc.shapes.c = cutBox('c', { x: 2, z: 0 })
    await load(doc)
    expect(across(2, 1.5)).toBeNull()
    expect([...useCutState.getState().failed]).toEqual(['p'])
  })

  it('draws a target that is no closed solid as it is, and marks its cutter failed', async () => {
    const open = new PlaneGeometry(2, 2)
    function Sheet() {
      return <mesh name="sheet" geometry={useCutGeometry('open-sheet', open, new Matrix4())} />
    }
    const doc = emptyDoc()
    doc.shapes.c = cutBox('c', { x: 0, z: 0 }, { x: 1, y: 1, z: 1 }, 0)
    await load(doc)
    await rig.unmount()
    rig = await mountScene(<Sheet />)
    await settle()
    const [sheet] = rig.find(isMesh).filter((mesh) => mesh.name === 'sheet')
    expect(sheet.geometry).toBe(open)
    expect([...useCutState.getState().failed]).toEqual(['c'])
    expect(failedToasts()).toBe(1)
  })

  it('does not toast again while a curved wall it fails on is reshaped', async () => {
    const doc = docWith({ w: [-3, 0, 3, 0] })
    doc.walls.w.bulge = 1
    doc.shapes.p = { ...flat(), at: { x: 0, z: -1 } }
    await load(doc)
    expect(failedToasts()).toBe(1)
    await commit((draft) => void (draft.walls.w.bulge = 1.05))
    expect(useCutState.getState().failed.has('p')).toBe(true)
    expect(failedToasts()).toBe(1)
  })

  it('forgets the failure once the cutter is gone, and toasts again when it fails again', async () => {
    const doc = docWith({ w: [-3, 0, 3, 0] })
    doc.shapes.p = flat()
    await load(doc)
    await commit((draft) => void delete draft.shapes.p)
    expect(useCutState.getState().failed.size).toBe(0)
    raised.clear()
    await act(async () => useHouse.getState().undo())
    await settle()
    expect(useCutState.getState().failed.has('p')).toBe(true)
    expect(failedToasts()).toBe(1)
  })
})

describe('cuts while a shape is dragged (SPEC v10 Q18)', () => {
  let frames: FrameRequestCallback[] = []
  const nextFrame = async () => {
    const due = frames
    frames = []
    await act(async () => due.forEach((callback) => callback(0)))
  }

  beforeEach(() => {
    frames = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
  })
  afterEach(() => setCutDragging(false))

  it('holds a dragged solid’s last cut while degraded, and cuts it where it ends up', async () => {
    const doc = emptyDoc()
    doc.shapes.s = newShape('s', 'ground', 'box', 'solid', { x: 3, z: 3 })
    doc.shapes.k = { ...newShape('k', 'ground', 'sphere', 'cut', { x: 3, z: 3 }), lift: 0.5, size: { x: 0.6, y: 0.6, z: 0.6 } }
    await load(doc)
    const held = meshesOf('s')[0].geometry
    setCutDragging(true)
    await act(async () => useCutState.setState({ degraded: true }))
    // Far from the cut: the hole it last had stays on it all the same.
    await commit((draft) => void (draft.shapes.s.at = { x: 6, z: 3 }))
    expect(meshesOf('s')[0].geometry).toBe(held)
    await act(async () => setCutDragging(false))
    await settle()
    expect(meshesOf('s')[0].geometry).not.toBe(held)
    expect(volumeOf(meshesOf('s')[0])).toBeCloseTo(1, 4)
  })

  it('follows the drag each frame, and once a frame’s cutting took over 30 ms only the ghost moves until it ends', async () => {
    const doc = docWith({ w: [-3, 0, 3, 0] })
    doc.shapes.c = cutBox('c', { x: 0, z: 0 })
    await load(doc)
    setCutDragging(true)
    setCutPreview([cutBox('c', { x: 1.5, z: 0 })])
    await nextFrame()
    expect(across(1.5, 1.5)).toBeNull()
    expect(across(0, 1.5)).toBe('w')

    // This frame's cut is slow: every reading of the clock is 40 ms on.
    let clock = 0
    const slow = vi.spyOn(performance, 'now').mockImplementation(() => (clock += 40))
    setCutPreview([cutBox('c', { x: -1.5, z: 0 })])
    await nextFrame()
    slow.mockRestore()
    expect(across(-1.5, 1.5)).toBeNull()

    setCutPreview([cutBox('c', { x: 2, z: 0 })])
    await nextFrame()
    expect(useCutState.getState().degraded).toBe(true)
    expect(across(2, 1.5)).toBe('w')
    expect(across(-1.5, 1.5)).toBeNull()

    // Released without a commit (Escape): the stored cut comes back, once.
    await act(async () => setCutDragging(false))
    await settle()
    expect(useCutState.getState().degraded).toBe(false)
    expect(across(0, 1.5)).toBeNull()
    expect(across(-1.5, 1.5)).toBe('w')
  })
})
