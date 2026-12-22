// Every glass site draws Classic's own material in Classic (and in Plan with New chosen), and its glass's New material
// in New (SPEC v21 rules R1, R2). Each Classic material is caught as it is drawn and must come back as the same object.
import { act, type ReactElement } from 'react'
import { Color, InstancedMesh, MeshPhysicalMaterial, MeshStandardMaterial, Ray, Vector3, type Material, type Mesh, type Object3D } from 'three'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLOR_INVALID, DEFAULT_GLASS, OPENING_PRESETS } from '../../core/constants'
import { loadManifold } from '../../core/csg'
import { emptyDoc } from '../../core/doc'
import { useLookStore, type Look } from '../../core/look'
import { useHouse } from '../../core/store'
import type { CameraMode, FreeShape, Glass, HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { OpeningMeshes } from '../openings/OpeningMeshes'
import { railingOf } from '../railings/railingPlace'
import { RailingMeshes } from '../railings/RailingMeshes'
import { newDormer } from '../roofs/dormerEdit'
import { RoofsLayer } from '../roofs/RoofsLayer'
import { flatHit } from '../shapes/knife/face'
import { flatRoof, knifed, lot, PLATE } from '../shapes/knife/testFloors'
import { Railing as VoidRailing } from '../voids/RailingMeshes'
import { house as twoStoreys, rect } from '../voids/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { glassMaterial } from './glassMaterial'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

const at = (x: number, z: number): Vec2 => ({ x, z })
const CLASSIC_GLASS = new Color('#cfe6ef').getHex()

let rig: Rig | undefined

beforeAll(async () => {
  await loadManifold()
})

beforeEach(() => {
  useUI.setState({ tool: 'select', selection: null, selected: [], cutaway: 'up', activeLevelId: 'ground', toasts: [], cameraMode: 'orbit' })
  useLookStore.setState({ look: 'classic' })
})

afterEach(async () => {
  await rig?.unmount()
  rig = undefined
  useLookStore.setState({ look: 'classic' })
  useUI.setState({ cameraMode: 'orbit' })
})

const drawnMaterials = (o: Object3D): Material[] => {
  const mesh = o as Mesh
  if (!(mesh.isMesh || o instanceof InstancedMesh)) return []
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material]
}

/** Classic's glass: v20's transparent pale blue at 0.35 */
const isClassicGlass = (m: Material) =>
  m instanceof MeshStandardMaterial && !(m instanceof MeshPhysicalMaterial) && m.transparent && m.opacity === 0.35 && m.color.getHex() === CLASSIC_GLASS

/** The glass meshes drawn now, with their materials: Classic's pale blue, or New's physical glass. */
function glassMeshes(): { mesh: Mesh; material: Material }[] {
  const found = rig!.find((o): o is Mesh => drawnMaterials(o).some((m) => isClassicGlass(m) || m instanceof MeshPhysicalMaterial))
  return found.map((mesh) => ({ mesh, material: mesh.material as Material }))
}

async function setLook(look: Look, cameraMode: CameraMode = 'orbit') {
  await act(async () => {
    useLookStore.setState({ look })
    useUI.setState({ cameraMode })
  })
}

/**
 * Draws the site in Classic, catches its glass material, and checks: New in Plan keeps the very same object; New in
 * Orbit draws `glass`'s material; back to Classic, the same object again. Glass never casts a shadow.
 */
async function checkSite(doc: HouseDoc, content: ReactElement, glass: Glass, count = 1) {
  await act(async () => useHouse.getState().load(doc))
  rig = await mountScene(content)
  const classic = glassMeshes()
  expect(classic.length).toBeGreaterThanOrEqual(count)
  const material = classic[0].material
  expect(isClassicGlass(material)).toBe(true)
  for (const { material: m, mesh } of classic) {
    expect(m).toBe(material)
    expect(mesh.castShadow).toBe(false)
  }

  await setLook('new', 'plan')
  for (const { material: m } of glassMeshes()) expect(m).toBe(material)

  await setLook('new', 'elevation')
  for (const { material: m } of glassMeshes()) expect(m).toBe(material)

  await setLook('new')
  const drawn = glassMeshes()
  expect(drawn).toHaveLength(classic.length)
  for (const { material: m, mesh } of drawn) {
    expect(m).toBe(glassMaterial(glass))
    expect(mesh.castShadow).toBe(false)
  }

  await setLook('classic')
  const again = glassMeshes()
  expect(again).toHaveLength(classic.length)
  for (const { material: m } of again) expect(m).toBe(material)
}

/** A 4 m room on the ground, a window in the middle of its first wall. */
function room(glass?: Glass, bulge = 0): HouseDoc {
  const doc = emptyDoc()
  const corners = [at(-2, -2), at(2, -2), at(2, 2), at(-2, 2)]
  corners.forEach((a, i) => {
    doc.walls[`g${i}`] = {
      id: `g${i}`,
      levelId: 'ground',
      a,
      b: corners[(i + 1) % 4],
      bulge: i === 0 ? bulge : 0,
      finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
    }
  })
  doc.openings.w = {
    id: 'w',
    wallId: 'g0',
    offset: 2,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.windowSmall),
    ...(glass ? { glass } : {}),
  }
  return doc
}

const RIBS: Glass = { pattern: 'ribs', size: 0.02, tint: 'clear', roughness: 0 }

describe('glass sites (SPEC v21 rules R1, R2)', () => {
  it('an opening without glass of its own: Classic, else the default glass', async () => {
    await checkSite(room(), <OpeningMeshes />, DEFAULT_GLASS)
  })

  it("an opening's own glass, rect", async () => {
    await checkSite(room(RIBS), <OpeningMeshes />, RIBS)
  })

  it("an opening's own glass, round", async () => {
    const doc = room(RIBS)
    Object.assign(doc.openings.w, { shape: 'round', width: 1, height: 1 })
    await checkSite(doc, <OpeningMeshes />, RIBS)
  })

  it("an opening's own glass, bent along a curved wall", async () => {
    await checkSite(room(RIBS, 0.5), <OpeningMeshes />, RIBS)
  })

  it('an invalid (red) opening keeps Classic red glass in New', async () => {
    const doc = room(RIBS)
    doc.openings.w.sill = 2.9
    await act(async () => useHouse.getState().load(doc))
    useUI.setState({ selection: { kind: 'opening', id: 'w' } })
    rig = await mountScene(<OpeningMeshes />)
    await setLook('new')
    const physical = rig.find((o): o is Mesh => drawnMaterials(o).some((m) => m instanceof MeshPhysicalMaterial))
    expect(physical).toHaveLength(0)
    // Its glass is still drawn, in Classic's red.
    const red = new Color(COLOR_INVALID).getHex()
    const glass = rig.find((o): o is Mesh => drawnMaterials(o).some((m) => m instanceof MeshStandardMaterial && m.transparent && m.opacity === 0.35 && m.color.getHex() === red))
    expect(glass.length).toBeGreaterThan(0)
  })

  it("a placed glass railing: its own glass, or the default", async () => {
    const hammered: Glass = { pattern: 'hammered', size: 0.05, tint: 'green', roughness: 0.1 }
    const doc = emptyDoc()
    doc.railings.r = { ...railingOf('r', doc.levels[0].id, [at(0, 0), at(3, 0), at(3, 2)], 'glass', 0), glass: hammered }
    await checkSite(doc, <RailingMeshes />, hammered)
  })

  it('a placed glass railing without glass of its own', async () => {
    const doc = emptyDoc()
    doc.railings.r = railingOf('r', doc.levels[0].id, [at(0, 0), at(3, 0)], 'glass', 0)
    await checkSite(doc, <RailingMeshes />, DEFAULT_GLASS)
  })

  it("a void's railing: the default glass", async () => {
    const doc = twoStoreys()
    doc.voids.v = { id: 'v', levelId: 'l1', nodes: rect(-1, -1, 1, 1), railing: true, railingFinish: { kind: 'metal', color: '#6e757d' } }
    await checkSite(doc, <VoidRailing shape={doc.voids.v} pickable />, DEFAULT_GLASS, 4)
  })

  it("a dormer's window: the default glass", async () => {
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
    await checkSite(doc, <RoofsLayer />, DEFAULT_GLASS)
  })
})

describe('a hole through a roof (SPEC v50 rule 15)', () => {
  const holed = (style: RoofShape['style'], patch: Partial<FreeShape> = {}) => {
    const doc = lot([], [flatRoof('r', PLATE, { style })])
    const { ref } = flatHit(doc, 'ground', new Ray(new Vector3(0.4, 20, -1.2), new Vector3(0, -1, 0)))!
    doc.shapes.k = { ...knifed(doc, ref, [at(2, 1), at(3, 1), at(3, 1.6), at(2, 1.6)], { mode: 'cut', depth: 9, through: 'slab' }), ...patch }
    return doc
  }

  it.each(['flat', 'gable'] as const)('in a %s roof: clear double glass, or its own', async (style) => {
    // One pane's own look: two of Classic's panes together cover what one does.
    await checkSite(holed(style, { unit: { kind: 'thin' }, glass: RIBS }), <RoofsLayer />, RIBS)
    await rig!.unmount()
    await act(async () => useHouse.getState().load(holed(style)))
    await setLook('new')
    rig = await mountScene(<RoofsLayer />)
    const drawn = glassMeshes()
    expect(drawn).toHaveLength(2)
    for (const { material, mesh } of drawn) {
      expect(material).toBe(glassMaterial(DEFAULT_GLASS, { kind: 'double' }))
      expect(mesh.castShadow).toBe(false)
    }
  })

  it('has none when it is open, a niche, or its roof is hidden or cut away', async () => {
    const shown = async (doc: HouseDoc) => {
      await act(async () => useHouse.getState().load(doc))
      return glassMeshes().length
    }
    await setLook('new')
    rig = await mountScene(<RoofsLayer />)
    expect(await shown(holed('gable'))).toBe(2)
    expect(await shown(holed('gable', { open: true }))).toBe(0)
    expect(await shown(holed('gable', { through: undefined, size: { x: 1, y: 0.6, z: 0.04 } }))).toBe(0)
    const hidden = holed('gable')
    hidden.roofs.r.hidden = true
    expect(await shown(hidden)).toBe(0)
    expect(await shown(holed('gable'))).toBe(2)
    await act(async () => useUI.setState({ cutaway: 'down' }))
    expect(glassMeshes()).toHaveLength(0)
  })
})

describe('glass UVs on the drawn panes (SPEC v21 rule R5)', () => {
  it("a tall window's glass runs u across it and v up it, in metres", async () => {
    const doc = room(RIBS)
    Object.assign(doc.openings.w, { width: 0.6, height: 1.6 })
    await act(async () => useHouse.getState().load(doc))
    rig = await mountScene(<OpeningMeshes />)
    const [{ mesh }] = glassMeshes()
    const position = mesh.geometry.getAttribute('position')
    const normal = mesh.geometry.getAttribute('normal')
    const uv = mesh.geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(normal.getZ(i)) < 0.5) continue
      expect(uv.getX(i)).toBeCloseTo(position.getX(i), 9)
      expect(uv.getY(i)).toBeCloseTo(position.getY(i), 9)
    }
  })
})
