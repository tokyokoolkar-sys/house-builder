// Dormers and mansards in the scene (SPEC v17 rules 11, 12): drawn from the view, placed by a click, and a cut through
// a mansard's many solids.
import { act } from 'react'
import { Box3, Raycaster, Vector3, type MeshStandardMaterial, type Object3D } from 'three'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { INVALID_OPACITY } from '../../core/constants'
import { loadManifold } from '../../core/csg'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { turningRing } from '../../scene/group/gestures'
import { pickHit } from '../../scene/highlight/pickMeshes'
import { newShape } from '../shapes/shapeRules'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { armDormer, newDormer, useDormerPlacing } from './dormerEdit'
import { RoofsLayer } from './RoofsLayer'
import { roofSurfaceAt } from './surface'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

const at = (x: number, z: number): Vec2 => ({ x, z })
const roofOf = (style: RoofShape['style'], patch: Partial<RoofShape> = {}): RoofShape => ({
  id: 'r',
  levelId: 'ground',
  nodes: [at(-4, -4), at(4, -4), at(4, 4), at(-4, 4)],
  bulges: [0, 0, 0, 0],
  style,
  pitchDeg: 45,
  pitchDegB: 45,
  ridgeAlongFirstEdge: true,
  overhangs: [0.3, 0.3, 0.3, 0.3],
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'shingle', color: 'sage' },
  ends: { kind: 'plaster', color: 'chalk' },
  ...patch,
})

beforeAll(async () => {
  await loadManifold()
})

describe('dormers and mansards in the scene', () => {
  let rig: Rig
  beforeEach(async () => {
    vi.stubGlobal('window', new EventTarget())
    useHouse.getState().load(emptyDoc())
    useUI.setState({ tool: 'select', selection: null, selected: [], cutaway: 'up', activeLevelId: 'ground', toasts: [] })
    rig = await mountScene(<RoofsLayer />)
  })
  afterEach(async () => {
    armDormer(null)
    await rig.unmount()
    groundSubscribers.clear()
    vi.unstubAllGlobals()
  })

  const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
  async function load(doc: HouseDoc) {
    await act(async () => useHouse.getState().load(doc))
    await settle()
  }
  const named = (name: string): Object3D[] => {
    const found: Object3D[] = []
    for (const mesh of rig.find(isMesh)) {
      for (let o: Object3D | null = mesh; o; o = o.parent) if (o.name === name && !found.includes(o)) found.push(o)
    }
    return found
  }
  function root(): Object3D {
    let top: Object3D = rig.find(isMesh)[0]
    while (top.parent) top = top.parent
    return top
  }
  /** What a ray straight down at the point meets first: an object's id, or null. */
  function down(p: Vec2): string | null {
    const raycaster = new Raycaster(new Vector3(p.x, 30, p.z), new Vector3(0, -1, 0))
    raycaster.camera = rig.camera()
    const hit = pickHit(raycaster, root())
    return hit && 'selection' in hit.tag ? hit.tag.selection.id : null
  }

  it('draws a roof’s dormer as part of that roof', async () => {
    const doc = emptyDoc()
    doc.roofs.r = roofOf('gable', { dormers: [newDormer(doc, roofOf('gable'), at(0, -3.2), 'a')] })
    await load(doc)
    expect(named('dormer:a')).toHaveLength(1)
    // Straight down through the dormer's roof: it is the roof's.
    expect(down(at(0, -2.6))).toBe('r')
  })

  it('places a dormer where the roof is clicked once "Add dormer" is armed, and disarms', async () => {
    const doc = emptyDoc()
    doc.roofs.r = roofOf('gable')
    await load(doc)
    await act(async () => useUI.getState().setSelection({ kind: 'roof', id: 'r' }))
    armDormer('r')
    const y = roofSurfaceAt(useHouse.getState().doc, useHouse.getState().doc.roofs.r, at(0.5, -3))!.top
    await rig.click([0.5, y, -3])
    await settle()
    const dormers = useHouse.getState().doc.roofs.r.dormers ?? []
    expect(dormers).toHaveLength(1)
    expect(dormers[0].at.x).toBeCloseTo(0.5, 1)
    expect(dormers[0].at.z).toBeCloseTo(-3, 1)
    expect(useDormerPlacing.getState().roofId).toBeNull()
    expect(useHouse.getState().past).toHaveLength(1)
    expect(named(`dormer:${dormers[0].id}`)).toHaveLength(1)
  })

  it('what a click would place goes along with the pointer as itself, and the handles of its roof wait', async () => {
    const doc = emptyDoc()
    doc.roofs.r = roofOf('gable', { dormers: [newDormer(doc, roofOf('gable'), at(-2, -3), 'a')] })
    await load(doc)
    await act(async () => useUI.getState().setSelection({ kind: 'roof', id: 'r' }))
    const handles = () => rig.find((o): o is Object3D => /^(arrow|roof-handle):/.test(o.name)).length
    const over = async (x: number, z: number) => {
      await rig.send('Move', [x, roofSurfaceAt(useHouse.getState().doc, useHouse.getState().doc.roofs.r, at(x, z))!.top, z])
      await settle()
    }
    expect(handles()).toBeGreaterThan(0)
    await over(1.5, -3)
    expect(named('dormer:waiting')).toHaveLength(0)
    await act(async () => armDormer('r'))
    expect(handles()).toBe(0)
    expect(turningRing()).toBeNull()
    await over(1.5, -3)
    const [waiting] = named('dormer:waiting')
    const middle = new Box3().setFromObject(waiting).getCenter(new Vector3())
    expect(middle.x).toBeCloseTo(1.5, 1)
    // Over the other one there is no room: red, and a click says why.
    const red = () => rig.find(isMesh).some((mesh) => mesh.parent?.name === 'dormer:waiting' && (mesh.material as MeshStandardMaterial).opacity === INVALID_OPACITY)
    expect(red()).toBe(false)
    await over(-2, -2.9)
    expect(red()).toBe(true)
    expect(useHouse.getState().past).toHaveLength(0)
    await act(async () => armDormer(null))
    expect([named('dormer:waiting').length, handles() > 0]).toEqual([0, true])
  })

  it('cuts every part of a mansard a cut shape passes through, and leaves the others drawn', async () => {
    const doc = emptyDoc()
    doc.roofs.r = roofOf('mansard', { pitchDeg: 70, pitchDegB: 70, pitchDegUpper: 20, breakHeight: 1.8, overhangs: [0.1, 0.1, 0.1, 0.1] })
    await load(doc)
    const probes = [at(0, -3.7), at(3.7, 0), at(0, 3.7), at(-3.7, 0), at(0.3, -1), at(1, 0.3), at(-0.3, 1), at(-1, -0.3)]
    for (const p of probes) expect(down(p)).toBe('r')
    await act(async () => useHouse.getState().commit('Cut', (draft) => void (draft.shapes.c = { ...newShape('c', 'ground', 'box', 'cut', at(0, 0)), lift: 3.5, size: { x: 0.6, y: 4, z: 0.6 } })))
    await settle()
    expect(down(at(0.05, 0.1))).toBeNull()
    for (const p of probes) expect(down(p)).toBe('r')
  })
})
