// Every kind of object drawn in its own finish: columns, stairs, railings, openings, platforms, roofs.
import { act } from 'react'
import { Color, Mesh, MeshStandardMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLOR_INVALID } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useLookStore } from '../../core/look'
import { useHouse } from '../../core/store'
import type { Finish, HouseDoc, RoofShape, TrimFinish } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { ColumnsLayer } from '../columns/ColumnsLayer'
import { FloorsLayer } from '../floors/FloorsLayer'
import { OpeningsLayer } from '../openings/OpeningsLayer'
import { RoofsLayer } from '../roofs/RoofsLayer'
import { ghostRoofMaterials, roofMaterialsFor } from '../roofs/roofMaterials'
import { FLOOR_HEADROOM } from './patterns'
import { StairsLayer } from '../stairs/StairsLayer'
import { VoidsLayer } from '../voids/VoidsLayer'
import { addOpening, docWith, wall as plainWall } from '../walls/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { stubCanvas } from './canvasStub'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

let rig: Rig
// These describe Classic's materials, and a page starts with New since v51.
beforeEach(() => useLookStore.setState({ look: 'classic' }))
beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

async function open(doc: HouseDoc, content: React.ReactNode, activeLevelId = 'ground') {
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', activeLevelId })
  rig = await mountScene(content)
}

type Standard = Mesh & { material: MeshStandardMaterial }
const standard = () => rig.find(isMesh).filter((m): m is Standard => m.material instanceof MeshStandardMaterial)

describe('columns', () => {
  const column = (finish: TrimFinish) => ({
    id: 'c',
    levelId: 'ground',
    at: { x: 0, z: 0 },
    section: 'square' as const,
    width: 0.3,
    height: 2.4,
    finish,
  })

  it('wear their finish: a wooden one in wood, tinted, and a steel one metallic', async () => {
    const doc = docWith({})
    doc.columns.c = column({ kind: 'wood', color: '#112233' })
    doc.columns.d = { ...column({ kind: 'metal', color: '#6e757d' }), id: 'd', at: { x: 2, z: 0 } }
    await open(doc, <ColumnsLayer />)
    const [wood, steel] = standard().sort((a, b) => a.position.x - b.position.x)
    expect(wood.material.color.getHexString()).toBe('112233')
    expect(steel.material.color.getHexString()).toBe('6e757d')
    expect([steel.material.roughness, steel.material.metalness]).toEqual([0.45, 0.1])
    expect(wood.material.metalness).toBe(0)
  })

  it('shares a material between columns of one finish, and lays the grain in metres', async () => {
    const doc = docWith({})
    doc.columns.c = column({ kind: 'wood', color: 'olive' })
    doc.columns.d = { ...column({ kind: 'wood', color: 'olive' }), id: 'd', at: { x: 2, z: 0 } }
    await open(doc, <ColumnsLayer />)
    const [a, b] = standard()
    expect(a.material).toBe(b.material)
    const uv = a.geometry.getAttribute('uv')
    const us = Array.from({ length: uv.count }, (_, i) => uv.getX(i))
    // The long faces span the column's 2.4 m, not a 0..1 stretched over it.
    expect(Math.max(...us) - Math.min(...us)).toBeGreaterThan(2)
  })
})

describe('stairs', () => {
  const stair = (finish: Finish<'wood' | 'concrete' | 'metal'>) => ({
    id: 's',
    levelId: 'ground',
    at: { x: 0, z: 0 },
    dir: 0 as const,
    width: 1,
    finish,
  })
  const colours = () => [...new Set(standard().map((m) => m.material.color.getHexString()))].sort()

  it('puts wooden treads on steel stringers', async () => {
    const doc = docWith({})
    doc.levels = [{ id: 'ground', height: 3 }, { id: 'l1', height: 3 }]
    doc.stairs.s = stair({ kind: 'wood', color: '#be9060' })
    await open(doc, <StairsLayer />)
    expect(colours()).toEqual(['6e757d', 'be9060'])
  })

  it('makes a concrete stair concrete throughout, matte', async () => {
    const doc = docWith({})
    doc.levels = [{ id: 'ground', height: 3 }, { id: 'l1', height: 3 }]
    doc.stairs.s = stair({ kind: 'concrete', color: '#c8bfae' })
    await open(doc, <StairsLayer />)
    expect(colours()).toEqual(['c8bfae'])
    expect(new Set(standard().map((m) => m.material.metalness))).toEqual(new Set([0]))
  })

  it('makes a metal stair metal throughout', async () => {
    const doc = docWith({})
    doc.levels = [{ id: 'ground', height: 3 }, { id: 'l1', height: 3 }]
    doc.stairs.s = stair({ kind: 'metal', color: 'teal' })
    await open(doc, <StairsLayer />)
    expect(colours()).toEqual(['4e8580'])
    expect(new Set(standard().map((m) => m.material.metalness))).toEqual(new Set([0.1]))
  })
})

describe('railings', () => {
  it('wear the void\'s railing finish on posts and rail, and leave the glass clear', async () => {
    const doc = docWith({})
    doc.levels = [{ id: 'ground', height: 3 }, { id: 'l1', height: 3 }]
    // The void sits in a room of the upper level, which its railing runs through.
    for (const [i, [x, z]] of [[-4, -4], [4, -4], [4, 4], [-4, 4]].entries()) {
      const [x2, z2] = [[4, -4], [4, 4], [-4, 4], [-4, -4]][i]
      doc.walls[`w${i}`] = { ...plainWall(`w${i}`, [x, z, x2, z2]), levelId: 'l1' }
    }
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: [
        { x: -1, z: -1 },
        { x: 1, z: -1 },
        { x: 1, z: 1 },
        { x: -1, z: 1 },
      ],
      railing: true,
      railingFinish: { kind: 'wood', color: '#445566' },
    }
    await open(doc, <VoidsLayer />, 'l1')
    const colours = new Set(standard().map((m) => m.material.color.getHexString()))
    expect(colours).toContain('445566')
    expect(colours).toContain('cfe6ef')
  })
})

describe('openings', () => {
  function house(frame: TrimFinish, leaf: TrimFinish, preset: 'door' | 'windowSmall', style: 'classic' | 'modern' = 'classic') {
    // v44: in the wall's middle; centred on its end, half of it would stand on no wall and be drawn red (SPEC v44 rule 4).
    const doc = addOpening(docWith({ w: [-3, 0, 3, 0] }), 'o', 'w', 3, preset)
    doc.openings.o = { ...doc.openings.o, frame, leaf, style }
    return doc
  }
  const meshColours = () => standard().map((m) => m.material.color.getHexString())

  it('draws a door\'s frame and leaf in their finishes and its handle brass', async () => {
    await open(house({ kind: 'painted', color: '#111111' }, { kind: 'wood', color: '#222222' }, 'door'), <OpeningsLayer />)
    const colours = meshColours()
    expect(colours.filter((c) => c === '111111')).toHaveLength(1)
    expect(colours.filter((c) => c === '222222')).toHaveLength(1)
    expect(colours).toContain('c9a54a')
  })

  it('draws a modern window\'s frame in the frame finish, thin and metal', async () => {
    await open(house({ kind: 'metal', color: '#333333' }, { kind: 'wood', color: '#222222' }, 'windowSmall', 'modern'), <OpeningsLayer />)
    const frames = standard().filter((m) => m.material.color.getHexString() === '333333')
    // v57: all of one material is one mesh (OpeningMeshes' solidGroups).
    expect(frames).toHaveLength(1)
    // v5's steel frames: shinier than a column's metal.
    expect(new Set(frames.map((m) => [m.material.roughness, m.material.metalness].join()))).toEqual(new Set(['0.4,0.6']))
    expect(standard().some((m) => m.material.color.getHexString() === 'cfe6ef' && m.material.transparent)).toBe(true)
  })

  it('turns a frame red when its opening stands too high', async () => {
    const doc = house({ kind: 'painted', color: '#111111' }, { kind: 'wood', color: '#222222' }, 'door')
    doc.openings.o.sill = 3
    await open(doc, <OpeningsLayer />)
    await act(async () => useUI.getState().setSelection({ kind: 'opening', id: 'o' }))
    expect(meshColours()).toContain(COLOR_INVALID.slice(1).toLowerCase())
  })
})

describe('platforms', () => {
  it('wear the top finish above and the side finish round the edge', async () => {
    const doc = docWith({})
    doc.floors.f = {
      id: 'f',
      levelId: 'ground',
      nodes: [
        { x: 0, z: 0 },
        { x: 2, z: 0 },
        { x: 2, z: 2 },
        { x: 0, z: 2 },
      ],
      finish: { kind: 'tile', color: '#aa0000' },
      height: 0.5,
      sideFinish: { kind: 'brick', color: '#00aa00' },
    }
    await open(doc, <FloorsLayer />)
    const colours = standard().map((m) => m.material.color.getHexString())
    // A floor pattern is stored darker by its headroom, so the top's colour is raised by as much.
    expect(colours).toContain(new Color('#aa0000').multiplyScalar(FLOOR_HEADROOM ** 2.2).getHexString())
    expect(colours).toContain('00aa00')
    // The sides lie along their edges, in metres.
    const sides = standard().find((m) => m.material.color.getHexString() === '00aa00')!
    const us = sides.geometry.getAttribute('uv')
    expect(Math.max(...Array.from({ length: us.count }, (_, i) => Math.abs(us.getX(i))))).toBeGreaterThan(1)
  })
})

describe('roofs', () => {
  const roof = (over: Partial<RoofShape>): RoofShape => ({
    id: 'r',
    levelId: 'ground',
    nodes: [
      { x: -2, z: -2 },
      { x: 2, z: -2 },
      { x: 2, z: 2 },
      { x: -2, z: 2 },
    ],
    bulges: [0, 0, 0, 0],
    style: 'gable',
    pitchDeg: 30,
    pitchDegB: 30,
    ridgeAlongFirstEdge: true,
    overhangs: [0.3, 0.3, 0.3, 0.3],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: DEFAULT_FINISH.slopes(false),
    ends: DEFAULT_FINISH.ends(false),
    ...over,
  })

  it('draws gable slopes and ends in their finishes, the ends on both sides', () => {
    const m = roofMaterialsFor({ slopes: { kind: 'metal', color: 'teal' }, ends: { kind: 'brick', color: '#a85d42' } })
    expect(m.slope.color.getHexString()).toBe('4e8580')
    expect(m.ends.color.getHexString()).toBe('a85d42')
    expect(m.ends.side).toBe(2)
  })

  it('draws a flat roof\'s edge in the ends finish and its top in the slopes finish', () => {
    const m = roofMaterialsFor({ slopes: { kind: 'membrane', color: '#b9ab97' }, ends: { kind: 'plaster', color: '#a0927f' } })
    expect(m.slab[0].color.getHexString()).toBe('b9ab97')
    expect(m.slab[1].color.getHexString()).toBe('a0927f')
    expect(roofMaterialsFor({ slopes: DEFAULT_FINISH.slopes(true), ends: DEFAULT_FINISH.ends(true) }).slab[1]).toBe(m.slab[1])
  })

  it('draws a membrane plain on a pitched roof and seamed on a flat one', () => {
    stubCanvas()
    const m = roofMaterialsFor({ slopes: { kind: 'membrane', color: '#b9ab97' }, ends: DEFAULT_FINISH.ends(false) })
    expect(m.slope.map).toBeNull()
    expect(m.slab[0].map).not.toBeNull()
  })

  it('lays a gable\'s pattern in half metres and a flat roof\'s in metres', () => {
    stubCanvas()
    const m = roofMaterialsFor({ slopes: { kind: 'clayTile', color: 'terracotta' }, ends: DEFAULT_FINISH.ends(false) })
    expect(m.slope.map!.repeat.x).toBe(1)
    expect(m.slab[0].map!.repeat.x).toBe(2)
  })

  it('goes red when invalid and translucent as a ghost, keeping its pattern', () => {
    const finishes = { slopes: DEFAULT_FINISH.slopes(false), ends: DEFAULT_FINISH.ends(false) }
    const red = roofMaterialsFor(finishes, 'invalid')
    expect(red.slope.color.getHexString()).toBe(COLOR_INVALID.slice(1).toLowerCase())
    expect(red.slope.transparent).toBe(true)
    expect(roofMaterialsFor(finishes).slope).toBe(roofMaterialsFor(finishes).slope)
    expect(ghostRoofMaterials().slope.opacity).toBe(0.5)
  })

  it('draws a gable end wall with texture coordinates in metres', async () => {
    const doc = docWith({})
    doc.roofs.r = roof({ ends: { kind: 'brick', color: '#a85d42' } })
    await open(doc, <RoofsLayer />)
    const [mesh] = rig.find(isMesh).filter((m) => Array.isArray(m.material))
    const group = mesh.geometry.groups.find((g) => g.materialIndex === 1)!
    const uv = mesh.geometry.getAttribute('uv')
    const us = Array.from({ length: group.count }, (_, i) => uv.getX(group.start + i))
    // An end is as wide as the walls: 4 m.
    expect(Math.max(...us) - Math.min(...us)).toBeGreaterThan(3)
  })
})
