// v35 (SPEC v35 rules 4, 6): every glass site puts its panes' unit data on the drawn meshes, and a pane keeps its
// paneKey through edits elsewhere in the house and a remount: the traced glass finds panes by it, not by mesh identity.
import { act, type ReactElement } from 'react'
import { Box3, Ray, Vector3, type Mesh, type Object3D } from 'three'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { loadManifold } from '../../core/csg'
import { emptyDoc } from '../../core/doc'
import { useLookStore } from '../../core/look'
import { useHouse } from '../../core/store'
import type { GlassUnit, HouseDoc, Opening, RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { GLASS_UNIT, unitDataOf, type GlassUnitData } from '../../scene/gi/glass/unitData'
import { OpeningMeshes } from '../openings/OpeningMeshes'
import { railingOf } from '../railings/railingPlace'
import { RailingMeshes } from '../railings/RailingMeshes'
import { newDormer } from '../roofs/dormerEdit'
import { RoofsLayer } from '../roofs/RoofsLayer'
import { flatHit } from '../shapes/knife/face'
import { flatRoof, knifed, lot, PLATE } from '../shapes/knife/testFloors'
import { GLASS_THICKNESS } from '../voids/railing'
import { Railing as VoidRailing } from '../voids/RailingMeshes'
import { house as twoStoreys, rect } from '../voids/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { paneKind } from './glassMaterial'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

const at = (x: number, z: number): Vec2 => ({ x, z })
let rig: Rig | undefined

beforeAll(async () => {
  await loadManifold()
})

beforeEach(() => {
  useUI.setState({ tool: 'select', selection: null, selected: [], cutaway: 'up', activeLevelId: 'ground', toasts: [], cameraMode: 'orbit' })
  useLookStore.setState({ look: 'new' })
})

afterEach(async () => {
  await rig?.unmount()
  rig = undefined
  useLookStore.setState({ look: 'classic' })
})

/** The meshes drawn now that carry unit data. */
const panes = (): Mesh[] => rig!.find((o: Object3D): o is Mesh => (o as Mesh).isMesh === true && o.userData[GLASS_UNIT] !== undefined)
const keysNow = () => panes().map((mesh) => unitDataOf(mesh)!.paneKey).sort()

/** A mesh's geometry's depth along its local z. */
const localDepth = (mesh: Mesh) => {
  mesh.geometry.computeBoundingBox()
  const box = mesh.geometry.boundingBox as Box3
  return box.max.z - box.min.z
}

async function draw(doc: HouseDoc, content: ReactElement) {
  await act(async () => useHouse.getState().load(doc))
  rig = await mountScene(content)
}

const commit = (change: (draft: HouseDoc) => void) => act(async () => useHouse.getState().commit('edit', change))

/** A 4 m room, a Double window in its first wall and a Thin one in its third, and a floor. */
function room(unit: GlassUnit = { kind: 'double' }): HouseDoc {
  const doc = emptyDoc()
  const corners = [at(-2, -2), at(2, -2), at(2, 2), at(-2, 2)]
  corners.forEach((a, i) => {
    doc.walls[`g${i}`] = {
      id: `g${i}`,
      levelId: 'ground',
      a,
      b: corners[(i + 1) % 4],
      bulge: 0,
      finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
    }
  })
  const window = (id: string, wallId: string, glassUnit?: GlassUnit): Opening => ({
    id,
    wallId,
    offset: 2,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.windowSmall),
    ...(glassUnit ? { unit: glassUnit } : {}),
  })
  doc.openings.w = window('w', 'g0', unit)
  doc.openings.v = window('v', 'g2')
  doc.floors.f = { id: 'f', levelId: 'ground', nodes: corners, finish: { kind: 'oak', color: '#be9060' }, height: 0, sideFinish: { kind: 'plaster', color: 'chalk' } }
  return doc
}

describe("openings' panes (SPEC v35 rule 4)", () => {
  it("each pane mesh carries its unit, keyed by the opening's id", async () => {
    await draw(room(), <OpeningMeshes />)
    const drawn = panes()
    expect(drawn).toHaveLength(3)
    const units = drawn.map((mesh) => unitDataOf(mesh) as GlassUnitData)
    expect(units.filter((u) => u.key.startsWith('w@'))).toHaveLength(2)
    expect(units.filter((u) => u.key.startsWith('v@'))).toHaveLength(1)
    for (const mesh of drawn) {
      const unit = unitDataOf(mesh)!
      expect(localDepth(mesh)).toBeCloseTo(unit.unitKind === 'double' ? 0.004 : 0.01, 9)
      // Clear default glass with unit data: traced.
      expect(paneKind(mesh, mesh.material as never)).toBe(1)
    }
  })

  it('bent glass is marked bent and passes through', async () => {
    const doc = room()
    doc.walls.g0.bulge = 0.5
    await draw(doc, <OpeningMeshes />)
    const bent = panes().filter((mesh) => unitDataOf(mesh)!.key.startsWith('w'))
    expect(bent.length).toBeGreaterThan(0)
    for (const mesh of bent) {
      expect(unitDataOf(mesh)!.bent).toBe(true)
      expect(paneKind(mesh, mesh.material as never)).toBe(2)
    }
  })

  it('an edit elsewhere and a remount keep every paneKey; an edit of the opening itself may change them', async () => {
    await draw(room(), <OpeningMeshes />)
    const before = keysNow()
    const meshes = new Set(panes())
    // Another wall moved (away from both windows), and a floor changed.
    await commit((draft) => {
      draft.walls.g1.b = at(2.5, 2)
      draft.walls.g2.a = at(2.5, 2)
    })
    await commit((draft) => {
      draft.floors.f.height = 0.2
      draft.floors.f.finish = { kind: 'oak', color: '#806040' }
    })
    expect(keysNow()).toEqual(before)
    // Drawn again from scratch: new meshes, the same keys.
    await rig!.unmount()
    rig = await mountScene(<OpeningMeshes />)
    expect(panes().some((mesh) => meshes.has(mesh))).toBe(false)
    expect(keysNow()).toEqual(before)
    // The opening's own unit changed: its panes are other panes.
    await commit((draft) => {
      draft.openings.w.unit = { kind: 'triple' }
    })
    const after = keysNow()
    expect(after).toHaveLength(4)
    expect(after.filter((key) => key.startsWith('w'))).not.toEqual(before.filter((key) => key.startsWith('w')))
    expect(after.filter((key) => key.startsWith('v'))).toEqual(before.filter((key) => key.startsWith('v')))
  })
})

describe('a hole through a roof carries its unit (SPEC v50 rule 15)', () => {
  it.each(['square', 'upright'] as const)('two panes along its own axis, traced, keyed by its shape and kept through edits elsewhere (%s)', async (lean) => {
    const doc = lot([], [flatRoof('r', PLATE, { style: 'gable' })])
    const { ref } = flatHit(doc, 'ground', new Ray(new Vector3(0.4, 20, -1.2), new Vector3(0, -1, 0)))!
    doc.shapes.k = { ...knifed(doc, ref, [at(2, 1), at(3, 1), at(3, 1.6), at(2, 1.6)], { mode: 'cut', depth: 9, through: 'slab' }), ...(lean === 'upright' ? { lean } : {}) }
    await draw(doc, <RoofsLayer />)
    const drawn = panes()
    expect(drawn).toHaveLength(2)
    for (const mesh of drawn) {
      const unit = unitDataOf(mesh)!
      expect(unit).toMatchObject({ unitKind: 'double', depth: 0.024, glass: 0.008 })
      expect(unit.key).toBe('skylight:k:0')
      expect(localDepth(mesh)).toBeCloseTo(0.004, 6)
      expect(paneKind(mesh, mesh.material as never)).toBe(1)
      // Its two faces look out of the slope and into it.
      const normal = new Vector3(0, 0, 1).transformDirection(mesh.matrixWorld)
      expect(normal.y).toBeCloseTo(Math.cos((35 * Math.PI) / 180), 6)
    }
    const [low, high] = drawn.map((mesh) => new Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as never).getCenter(new Vector3()).z).sort((a, b) => a - b)
    expect(high - low).toBeCloseTo(0.02, 6)
    const before = keysNow()
    expect(new Set(before).size).toBe(2)
    await commit((draft) => void (draft.levels[1].height = 3.4))
    expect(keysNow()).toEqual(before)
  })
})

describe('one-pane sites carry their drawn thickness (SPEC v35 rule 4)', () => {
  it('a placed glass railing: each size of panel a one-pane unit of its thickness', async () => {
    const doc = emptyDoc()
    doc.railings.r = railingOf('r', doc.levels[0].id, [at(0, 0), at(3, 0), at(3, 2)], 'glass', 0)
    await draw(doc, <RailingMeshes />)
    const drawn = panes()
    expect(drawn.length).toBeGreaterThan(0)
    for (const mesh of drawn) {
      const unit = unitDataOf(mesh)!
      expect(unit).toMatchObject({ unitKind: 'thin', z: 0 })
      expect(unit.key.startsWith('railing:r:')).toBe(true)
      expect(unit.depth).toBeCloseTo(localDepth(mesh), 9)
      expect(unit.glass).toBe(unit.depth)
      expect(paneKind(mesh, mesh.material as never)).toBe(1)
    }
  })

  it("a void's railing: each panel a one-pane unit of GLASS_THICKNESS, known by where it stands", async () => {
    const doc = twoStoreys()
    doc.voids.v = { id: 'v', levelId: 'l1', nodes: rect(-1, -1, 1, 1), railing: true, railingFinish: { kind: 'metal', color: '#6e757d' } }
    await draw(doc, <VoidRailing shape={doc.voids.v} pickable />)
    const drawn = panes()
    expect(drawn.length).toBeGreaterThanOrEqual(4)
    const keys = new Set(drawn.map((mesh) => unitDataOf(mesh)!.paneKey))
    expect(keys.size).toBe(drawn.length)
    for (const mesh of drawn) {
      expect(unitDataOf(mesh)!.key.startsWith('void:v:')).toBe(true)
      expect(unitDataOf(mesh)!.depth).toBe(GLASS_THICKNESS)
      expect(localDepth(mesh)).toBeCloseTo(GLASS_THICKNESS, 9)
    }
  })

  it("a dormer's window: a one-pane unit of the pane's own depth, keyed by its dormer", async () => {
    const roof: RoofShape = {
      id: 'r',
      levelId: 'ground',
      nodes: [at(-4, -4), at(4, -4), at(4, 4), at(-4, 4)],
      bulges: [0, 0, 0, 0],
      style: 'gable',
      pitchDeg: 45,
      pitchDegB: 45,
      ridgeAlongFirstEdge: true,
      overhangs: [0.3, 0.3, 0.3, 0.3],
      baseOffset: 0,
      slabThickness: 0.2,
      slopes: { kind: 'shingle', color: 'sage' },
      ends: { kind: 'plaster', color: 'chalk' },
    }
    const doc = emptyDoc()
    doc.roofs.r = { ...roof, dormers: [newDormer(doc, roof, at(0, -3.2), 'a')] }
    await draw(doc, <RoofsLayer />)
    const drawn = panes()
    expect(drawn).toHaveLength(1)
    const [mesh] = drawn
    expect(unitDataOf(mesh)).toMatchObject({ unitKind: 'thin', z: 0, key: expect.stringMatching(/^dormer:r:a@/) })
    expect(unitDataOf(mesh)!.depth).toBeCloseTo(localDepth(mesh), 9)
    expect(paneKind(mesh, mesh.material as never)).toBe(1)
  })
})
