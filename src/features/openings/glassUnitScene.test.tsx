// v34 (SPEC v34 rules 5, 7, 11): a glass unit as drawn: each pane's material, the spacers, and the bounced light's rays.
import { act } from 'react'
import { Color, MeshPhysicalMaterial, MeshStandardMaterial, type Mesh, type Object3D } from 'three'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_GLASS, OPENING_PRESETS } from '../../core/constants'
import { loadManifold } from '../../core/csg'
import { emptyDoc } from '../../core/doc'
import { useLookStore, type Look } from '../../core/look'
import { useHouse } from '../../core/store'
import type { GlassUnit, HouseDoc, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { giMeshes } from '../../scene/gi/giSource'
import { glassMaterial } from '../glass/glassMaterial'
import { paneOpacity } from '../glass/glassUnit'
import { mountScene, type Rig } from '../walls/testRig'
import { OpeningMeshes } from './OpeningMeshes'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

const CLASSIC_GLASS = new Color('#cfe6ef').getHex()
const SPACER = new Color('#3a3d41').getHex()
const at = (x: number, z: number): Vec2 => ({ x, z })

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
})

/** A 4 m room with a window in the middle of its first wall, of this unit; `bulge` bends that wall. */
function room(unit: GlassUnit | undefined, bulge = 0): HouseDoc {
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
    ...(unit ? { unit } : {}),
  }
  return doc
}

const meshes = () => rig!.find((o): o is Mesh => (o as Mesh).isMesh === true)
const isPhysical = (mesh: Mesh) => mesh.material instanceof MeshPhysicalMaterial
const classicPanes = () => meshes().filter((m) => m.material instanceof MeshStandardMaterial && !isPhysical(m) && m.material.transparent && m.material.color.getHex() === CLASSIC_GLASS)
const spacers = () => meshes().filter((m) => m.material instanceof MeshStandardMaterial && (m.material as MeshStandardMaterial).color.getHex() === SPACER)

async function draw(doc: HouseDoc, look: Look = 'classic') {
  await act(async () => useHouse.getState().load(doc))
  useLookStore.setState({ look })
  rig = await mountScene(<OpeningMeshes />)
}

async function setLook(look: Look) {
  await act(async () => useLookStore.setState({ look }))
}

const sceneOf = (o: Object3D): Object3D => (o.parent ? sceneOf(o.parent) : o)

describe('a glass unit as drawn (SPEC v34 rules 5, 7)', () => {
  it('draws Thin as one pane in the Classic glass at 0.35, as before', async () => {
    await draw(room(undefined))
    const panes = classicPanes()
    expect(panes).toHaveLength(1)
    expect((panes[0].material as MeshStandardMaterial).opacity).toBe(0.35)
    expect(spacers()).toHaveLength(0)
  })

  it.each<[GlassUnit, number]>([
    [{ kind: 'double' }, 2],
    [{ kind: 'triple' }, 3],
  ])('draws %o as n Classic panes that together are as clear as one, with a spacer in each gap', async (unit, n) => {
    await draw(room(unit))
    const panes = classicPanes()
    expect(panes).toHaveLength(n)
    const material = panes[0].material as MeshStandardMaterial
    for (const pane of panes) expect(pane.material).toBe(material)
    expect(material.opacity).toBeCloseTo(paneOpacity(0.35, n), 12)
    expect(1 - (1 - material.opacity) ** n).toBeCloseTo(0.35, 12)
    expect(material.depthWrite).toBe(false)
    const rings = spacers()
    expect(rings).toHaveLength(n - 1)
    for (const ring of rings) {
      expect(ring.castShadow).toBe(false)
      expect((ring.material as MeshStandardMaterial).metalness).toBe(0)
      expect((ring.material as MeshStandardMaterial).transparent).toBe(false)
    }
  })

  it("draws a Double's panes in New in the unit's glass material, and its spacer slightly metallic", async () => {
    await draw(room({ kind: 'double' }))
    await setLook('new')
    const panes = meshes().filter(isPhysical)
    expect(panes).toHaveLength(2)
    for (const pane of panes) expect(pane.material).toBe(glassMaterial(DEFAULT_GLASS, { kind: 'double' }))
    const [ring] = spacers()
    expect((ring.material as MeshStandardMaterial).metalness).toBeGreaterThan(0)
    expect((ring.material as MeshStandardMaterial).metalness).toBeLessThan(0.5)
  })

  it('leaves the panes and the spacers out of the bounced light, as it leaves the one pane out', async () => {
    for (const look of ['classic', 'new'] as const) {
      await draw(room({ kind: 'triple' }), look)
      const traced = giMeshes(sceneOf(meshes()[0]))
      expect(traced.length).toBeGreaterThan(0)
      for (const mesh of [...spacers(), ...classicPanes(), ...meshes().filter(isPhysical)]) expect(traced).not.toContain(mesh)
      await rig!.unmount()
      rig = undefined
    }
  })

  it('keeps the one-pane glass sweep on a curved wall (SPEC v34 rule 1)', async () => {
    await draw(room({ kind: 'triple' }, 0.5))
    const panes = classicPanes()
    expect(panes).toHaveLength(1)
    expect((panes[0].material as MeshStandardMaterial).opacity).toBe(0.35)
    expect(spacers()).toHaveLength(0)
  })
})
