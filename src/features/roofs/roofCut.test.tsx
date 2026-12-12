import { act } from 'react'
import { Vector3, type BufferGeometry, type Mesh, type Object3D } from 'three'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadManifold } from '../../core/csg'
import { pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { newShape } from '../shapes/shapeRules'
import { useCutState } from '../shapes/cut/cutStore'
import { docWith } from '../walls/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { solidInfo } from '../../core/csg'
import { emptyDoc } from '../../core/doc'
import { referenceHouses } from '../../dev/referenceHouses'
import { pickHit } from '../../scene/highlight/pickMeshes'
import { Raycaster } from 'three'
import { FloorsLayer } from '../floors/FloorsLayer'
import { newRoof } from './room'
import { GABLE_END_CLOSING, GABLE_ENDS, GABLE_SLOPES, roofCutPieces, roofGeometry, SLAB_TRIM } from './roofGeometry'
import { RoofsLayer } from './RoofsLayer'
import type { RoofShape, RoofStyle } from '../../core/types'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

const square: Vec2[] = [{ x: -2, z: -2 }, { x: 2, z: -2 }, { x: 2, z: 2 }, { x: -2, z: 2 }]
const L_PLAN: Vec2[] = [{ x: -3, z: -3 }, { x: 3, z: -3 }, { x: 3, z: -1 }, { x: -1, z: -1 }, { x: -1, z: 3 }, { x: -3, z: 3 }]

function roofOver(style: RoofStyle, patch: Partial<RoofShape> = {}): RoofShape {
  const nodes = style === 'cone' ? [{ x: -2, z: 0 }, { x: 2, z: 0 }] : square
  const bulges = style === 'cone' ? [2, 2] : [0, 0, 0, 0]
  return {
    ...newRoof('r', { nodes, bulges }, { levelId: 'ground', style, pitchDeg: 35, pitchDegB: 35, ridgeAlongFirstEdge: true, overhang: 0.3, baseOffset: 0, slabThickness: 0.2 }),
    ...patch,
  }
}

beforeAll(async () => {
  await loadManifold()
})

describe('a roof as the solids a cut needs (SPEC v14 rule 17)', () => {
  it.each([
    ['flat', roofOver('flat')],
    ['gable', roofOver('gable')],
    ['gable with uneven pitches', roofOver('gable', { pitchDegB: 50 })],
    ['cone', roofOver('cone')],
    ['flat with a curved edge', roofOver('flat', { bulges: [0, 1, 0, 0] })],
    // v15 (SPEC v15 rule 16)
    ['shed', roofOver('shed', { highEdge: 1 })],
    ['butterfly with uneven pitches', roofOver('butterfly', { pitchDeg: 20, pitchDegB: 40 })],
    ['hip', roofOver('hip')],
    ['hip with uneven overhangs', roofOver('hip', { overhangs: [0, 0.5, 0.2, 0.3] })],
    ['hip on an L', roofOver('hip', { nodes: L_PLAN, bulges: L_PLAN.map(() => 0), overhangs: L_PLAN.map(() => 0.3) })],
  ])('makes every piece of a %s roof a closed solid', (_, roof) => {
    const drawn = roofGeometry(roof)
    for (const { solid } of roofCutPieces(roof, drawn)) {
      const info = solidInfo(solid)
      expect(info).not.toBeInstanceOf(Error)
      expect((info as { volume: number }).volume).toBeGreaterThan(0)
    }
  })

  it('makes a gable four pieces: two slopes in the slopes’ finish, two ends in theirs, closed by faces never drawn', () => {
    const roof = roofOver('gable')
    const pieces = roofCutPieces(roof, roofGeometry(roof))
    expect(pieces.map(({ faceGroup, hiddenGroup }) => [faceGroup, hiddenGroup])).toEqual([
      [GABLE_SLOPES, undefined],
      [GABLE_SLOPES, undefined],
      [GABLE_ENDS, GABLE_END_CLOSING],
      [GABLE_ENDS, GABLE_END_CLOSING],
    ])
  })

  it('closes what is left of a gable end that an "up to roof" wall partly takes (SPEC v15 rule 19)', () => {
    const roof = roofOver('gable')
    // The ridge runs along x; the end on x = 2 loses its first half.
    const raised = [[{ x: 2, z: -2 }, { x: 2, z: 0 }]] as const
    const pieces = roofCutPieces(roof, roofGeometry(roof, undefined, false, undefined, raised), undefined, raised)
    expect(pieces.length).toBeGreaterThanOrEqual(4)
    for (const { solid } of pieces) expect(solidInfo(solid)).not.toBeInstanceOf(Error)
  })

  it('cuts every roof of the reference houses as a closed solid', () => {
    for (const doc of Object.values(referenceHouses())) {
      for (const roof of Object.values(doc.roofs)) {
        for (const { solid } of roofCutPieces(roof, roofGeometry(roof))) expect(solidInfo(solid)).not.toBeInstanceOf(Error)
      }
    }
  })
})

describe('a cut through a roof (SPEC v14 rule 17)', () => {
  let rig: Rig
  beforeEach(async () => {
    vi.stubGlobal('window', new EventTarget())
    useHouse.getState().load(emptyDoc())
    useUI.setState({ tool: 'select', selection: null, selected: [], cutaway: 'up', activeLevelId: 'ground', toasts: [] })
    rig = await mountScene(
      <>
        <FloorsLayer />
        <RoofsLayer />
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
  const commit = async (mutate: (draft: HouseDoc) => void) => {
    await act(async () => useHouse.getState().commit('Edit', mutate))
    await settle()
  }
  const roofMesh = (): Mesh => rig.find(isMesh).find((mesh) => {
    const tag = pickOf(mesh)
    return !!tag && 'selection' in tag && tag.selection.kind === 'roof'
  })!
  const cutBox = (at: Vec2, size: FreeShape['size'], lift: number): FreeShape => ({ ...newShape('c', 'ground', 'box', 'cut', at), lift, size })

  function root(): Object3D {
    let top: Object3D = rig.find(isMesh)[0]
    while (top.parent) top = top.parent
    return top
  }
  /** What a ray meets first: an object's id, 'room' for a room's floor, or null. */
  function ray(from: [number, number, number], to: [number, number, number]): string | null {
    const origin = new Vector3(...from)
    const raycaster = new Raycaster(origin, new Vector3(...to).sub(origin).normalize())
    raycaster.camera = rig.camera()
    const hit = pickHit(raycaster, root())
    if (!hit) return null
    return 'selection' in hit.tag ? hit.tag.selection.id : 'room'
  }
  /** The faces of a mesh inside a box's section on the plan (world), with their normals and groups. */
  function facesIn(mesh: Mesh, at: Vec2, half: number): { normal: Vector3; group: number }[] {
    const geometry = mesh.geometry as BufferGeometry
    const position = geometry.getAttribute('position')
    const corner = (i: number) => new Vector3().fromBufferAttribute(position, i)
    return geometry.groups.flatMap(({ start, count, materialIndex = 0 }) => {
      const found = []
      for (let i = start; i < start + count; i += 3) {
        const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)]
        const centre = a.clone().add(b).add(c).divideScalar(3)
        if (Math.abs(centre.x - at.x) > half + 1e-4 || Math.abs(centre.z - at.z) > half + 1e-4) continue
        found.push({ normal: b.clone().sub(a).cross(c.clone().sub(a)).normalize(), group: materialIndex })
      }
      return found
    })
  }

  it('opens a flat roof, the hole’s sides in its edge’s finish', async () => {
    const doc = docWith({})
    doc.roofs.r = roofOver('flat')
    await load(doc)
    const uncut = roofMesh().geometry
    await commit((draft) => void (draft.shapes.c = cutBox({ x: 0, z: 0 }, { x: 1, y: 1, z: 1 }, 2.5)))
    const mesh = roofMesh()
    expect(mesh.geometry).not.toBe(uncut)
    expect(ray([0, 6, 0], [0, -1, 0])).toBeNull()
    expect(ray([1, 6, 1], [1, -1, 1])).toBe('r')
    const sides = facesIn(mesh, { x: 0, z: 0 }, 0.5).filter(({ normal }) => Math.abs(normal.y) < 0.5)
    expect(sides.length).toBeGreaterThan(0)
    expect(new Set(sides.map(({ group }) => group))).toEqual(new Set([SLAB_TRIM]))
    expect(useCutState.getState().failed.size).toBe(0)
  })

  it('opens a gable’s slope, the hole’s sides in the slopes’ finish, and keeps the other slope and both ends', async () => {
    const doc = docWith({})
    doc.roofs.r = roofOver('gable')
    await load(doc)
    const uncut = roofMesh().geometry
    const uncutCount = uncut.getAttribute('position').count
    // Ridge along x at z = 0: the box stands through the -z slope, halfway down.
    await commit((draft) => void (draft.shapes.c = cutBox({ x: 0, z: -1 }, { x: 0.6, y: 3, z: 0.6 }, 2.5)))
    const mesh = roofMesh()
    expect(mesh.geometry).not.toBe(uncut)
    expect(mesh.geometry.getAttribute('position').count).not.toBe(uncutCount)
    expect(ray([0, 9, -1], [0, -1, -1])).toBeNull()
    expect(ray([0, 9, 1], [0, -1, 1])).toBe('r')
    const sides = facesIn(mesh, { x: 0, z: -1 }, 0.3).filter(({ normal }) => Math.abs(normal.y) < 0.5)
    expect(sides.length).toBeGreaterThan(0)
    expect(new Set(sides.map(({ group }) => group))).toEqual(new Set([GABLE_SLOPES]))
    // Both ends still there: their faces in the ends' group.
    expect(mesh.geometry.groups.some(({ materialIndex }) => materialIndex === GABLE_ENDS)).toBe(true)
    expect(useCutState.getState().failed.size).toBe(0)
  })

  it('keeps normals and uvs on every face of a gable cut in one slope only', async () => {
    const doc = docWith({})
    doc.roofs.r = roofOver('gable')
    await load(doc)
    const uncut = roofMesh().geometry
    await commit((draft) => void (draft.shapes.c = cutBox({ x: 0, z: -1 }, { x: 0.6, y: 3, z: 0.6 }, 2.5)))
    const geometry = roofMesh().geometry
    expect(geometry).not.toBe(uncut)
    const count = geometry.getAttribute('position').count
    for (const name of ['normal', 'uv']) {
      expect(uncut.getAttribute(name)).toBeDefined()
      expect(geometry.getAttribute(name)?.count).toBe(count)
    }
  })

  it('opens a gable’s end wall', async () => {
    const doc = docWith({})
    doc.roofs.r = roofOver('gable')
    await load(doc)
    expect(ray([0, 3.3, 0], [5, 3.3, 0])).toBe('r')
    // The east end stands at x = 2, from 3 m up to the ridge.
    await commit((draft) => void (draft.shapes.c = cutBox({ x: 2, z: 0 }, { x: 0.6, y: 0.4, z: 0.6 }, 3.1)))
    expect(ray([0, 3.3, 0], [5, 3.3, 0])).toBeNull()
    expect(ray([0, 3.3, 1], [5, 3.3, 1])).toBe('r')
    expect(useCutState.getState().failed.size).toBe(0)
  })

  it('opens a cone', async () => {
    const doc = docWith({})
    doc.roofs.r = roofOver('cone')
    await load(doc)
    await commit((draft) => void (draft.shapes.c = cutBox({ x: 1, z: 0 }, { x: 0.6, y: 4, z: 0.6 }, 2.5)))
    expect(ray([1, 9, 0], [1, -1, 0])).toBeNull()
    expect(ray([-1, 9, 0], [-1, -1, 0])).toBe('r')
    expect(useCutState.getState().failed.size).toBe(0)
  })

  it('draws the very geometry it had while no cut reaches it', async () => {
    const doc = docWith({})
    doc.roofs.r = roofOver('gable')
    await load(doc)
    const uncut = roofMesh().geometry
    await commit((draft) => void (draft.shapes.c = cutBox({ x: 10, z: 10 }, { x: 1, y: 1, z: 1 }, 0)))
    expect(roofMesh().geometry).toBe(uncut)
  })
})
