// v57: whatever a picture of the row leaves in the house, and what it has in the hand, is drawn with shaders that were made ahead.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Mesh, RepeatWrapping, type LineSegments, type Object3D, type Texture } from 'three'
import { act, Suspense, type ReactNode } from 'react'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useLookStore } from '../../core/look'
import { useHouse } from '../../core/store'
import type { FloorFinishKind, FurnitureKind, HouseDoc, StairStyle, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { meshSort, standInsFor } from '../../scene/gi/shapesAhead'
import { ColumnMeshes } from '../columns/ColumnMeshes'
import { StoredFloors } from '../floors/FloorMeshes'
import { HeldFloor } from '../floors/HeldFloor'
import { FurnitureGhost } from '../furniture/FurnitureGhost'
import { useFurnitureGhost } from '../furniture/furnitureGhostStore'
import { FURNITURE_KIND_IDS, newFurniture } from '../furniture/furnitureKinds'
import { FurnitureMeshes } from '../furniture/FurnitureMeshes'
import { OpeningMeshes } from '../openings/OpeningMeshes'
import { newRailing } from '../railings/railingEdit'
import { RAILING_LOOKS } from '../railings/railingLook'
import { RailingGhost, RailingMeshes } from '../railings/RailingMeshes'
import { newDormer } from '../roofs/dormerEdit'
import { newRoof } from '../roofs/room'
import { RoofMeshes } from '../roofs/RoofMeshes'
import { toolChoices } from '../roofs/toolChoices'
import { StairMeshes } from '../stairs/StairMeshes'
import { StairParts } from '../stairs/StairParts'
import { shapedFor } from '../stairs/stairEdit'
import { FIRST_STAIR, newStair } from '../stairs/stairSettings'
import { mountScene, type Rig } from '../walls/testRig'
import { WallMeshes } from '../walls/WallMeshes'
import { PARTS } from './handsParts'
import { KINDS } from './kinds'
import { DOOR_SPECS, FLOOR_FINISH_PICTURES, ROOF_PICTURES, WINDOW_SPECS } from './partPictures'
import { STAIR_PICTURES } from './pictures'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))
// Without a page a pattern is an empty texture, which is not set to repeat as a drawn one is.
const { tiled } = vi.hoisted(() => ({ tiled: <A extends unknown[]>(draw: (...of: A) => Texture | null) => (...of: A) => {
  const texture = draw(...of)
  if (texture) texture.wrapS = texture.wrapT = 1000 satisfies typeof RepeatWrapping
  return texture
} }))
vi.mock('../finishes/textures', async (real) => { const module = await real<typeof import('../finishes/textures')>(); return { ...module, finishTexture: tiled(module.finishTexture) } })
vi.mock('../finishes/normalMaps', async (real) => { const module = await real<typeof import('../finishes/normalMaps')>(); return { ...module, finishNormalMap: tiled(module.finishNormalMap) } })

const square = (x: number, z: number, side = 4): Vec2[] => [{ x, z }, { x: x + side, z }, { x: x + side, z: z + side }, { x, z: z + side }]

/** One of all that the strips can place, each on ground of its own. */
function everything(): HouseDoc {
  const doc = emptyDoc()
  const levelId = doc.levels[0].id
  const chalk = DEFAULT_FINISH.wall()
  const brick = { kind: 'brick', color: '#aa5544' } as const
  const specs = [...Object.values(DOOR_SPECS), ...Object.values(WINDOW_SPECS)]
  doc.walls.long = { id: 'long', levelId, a: { x: 0, z: 0 }, b: { x: 60, z: 0 }, bulge: 0, finish: { left: chalk, right: brick } }
  specs.forEach((spec, i) => (doc.openings[`o${i}`] = { ...structuredClone(spec), id: `o${i}`, wallId: 'long', offset: 3 + i * 5, flip: false, frame: DEFAULT_FINISH.frame(spec.style), leaf: DEFAULT_FINISH.leaf() }))
  FLOOR_FINISH_PICTURES.forEach(({ look }, i) => (doc.floors[look] = { id: look, levelId, height: 0, nodes: square(i * 5, 5), bulges: [0, 0, 0, 0], finish: DEFAULT_FINISH.floor(look as FloorFinishKind), sideFinish: chalk }))
  RAILING_LOOKS.forEach((look, i) => (doc.railings[look] = newRailing(look, { levelId, base: 0 }, [{ x: i * 5, z: 12 }, { x: i * 5 + 3, z: 12 }], { look, height: 1 })!))
  STAIR_PICTURES.forEach(({ look }, i) => {
    const style = look === 'plain' || look === 'spiral' ? undefined : (look as StairStyle)
    doc.stairs[look] = newStair(doc, { id: look, levelId, at: { x: i * 6, z: 20 }, dir: 0, width: 1 }, { ...shapedFor(FIRST_STAIR, look, 2.7), style })
  })
  ROOF_PICTURES.forEach(({ look: style }, i) => {
    const roof = newRoof(style, { nodes: square(i * 6, 30), bulges: [0, 0, 0, 0] }, { ...toolChoices(), levelId, style })
    doc.roofs[style] = style === 'gable' ? { ...roof, dormers: [newDormer(doc, roof, { x: 2, z: 31 }, 'dormer')] } : roof
  })
  FURNITURE_KIND_IDS.forEach((kind, i) => (doc.furniture[kind] = newFurniture(kind, { x: i * 3, z: 40 }, levelId, 0, kind)))
  for (const section of ['square', 'round'] as const) doc.columns[section] = { id: section, levelId, at: { x: section === 'round' ? 2 : 0, z: 50 }, section, width: 0.3, height: 2.7, finish: DEFAULT_FINISH.steel() }
  return doc
}

/** The sorts of all that is seen under it, and one thing's name for each. */
function sortsOf(root: Object3D): Map<string, string> {
  const found = new Map<string, string>()
  root.traverse((object) => {
    if (!(object instanceof Mesh || 'isLineSegments' in object)) return
    const mesh = object as Mesh | LineSegments
    for (const material of [mesh.material].flat()) if (material.visible) found.set(meshSort(mesh as Mesh, material), `${mesh.parent?.name || mesh.parent?.parent?.userData.pick?.selection?.id || '?'} ${material.type}`)
  })
  return found
}

let rig: Rig | null = null
const shown = async (what: ReactNode) => {
  await rig?.unmount()
  rig = await mountScene(
    <Suspense>
      <group name="shown">{what}</group>
    </Suspense>,
  )
  const there = () => rig!.find((o): o is Object3D => o.name === 'shown')[0]
  // What a Screen wears is drawn first.
  for (let i = 0; i < 200 && !there(); i++) await act(async () => new Promise((resolve) => setTimeout(resolve, 50)))
  return there()
}

beforeEach(async () => {
  useUI.setState({ tool: 'select', selection: null, selected: [], activeLevelId: 'ground' })
  await act(async () => useHouse.getState().load(everything()))
})
afterEach(async () => {
  await rig?.unmount()
  rig = null
})

const pointer = { current: { x: 0, z: 0 } }
const LAYERS: [string, () => ReactNode][] = [
  ['the walls', () => <WallMeshes />],
  ['the doors and windows', () => <OpeningMeshes />],
  ['the floors', () => <StoredFloors />],
  ['the railings', () => <RailingMeshes />],
  ['the stairs', () => <StairMeshes />],
  ['the roofs', () => <RoofMeshes />],
  ['the furniture', () => <FurnitureMeshes />],
  ['the columns', () => <ColumnMeshes />],
  ['a railing in the hand', () => Object.values(useHouse.getState().doc.railings).map((railing) => <RailingGhost key={railing.id} railing={railing} />)],
  ['a stair in the hand', () => Object.values(useHouse.getState().doc.stairs).flatMap((stair) => (['ghost', 'invalid'] as const).map((look) => <StairParts key={stair.id + look} stair={stair} height={2.7} base={0} look={look} />))],
  ['a floor in the hand', () => FLOOR_FINISH_PICTURES.flatMap(({ look }) => [false, true].map((invalid) => <HeldFloor key={look + invalid} outline={square(0, 0)} finish={DEFAULT_FINISH.floor(look as FloorFinishKind)} sideFinish={DEFAULT_FINISH.wall()} height={0.4} invalid={invalid} />))],
]

for (const look of ['new', 'classic'] as const)
  it(`in ${look}: what stands in the house and what is in the hand has its shaders made ahead`, async () => {
    useLookStore.setState({ look })
    const made = new Set<string>()
    for (const Piece of PARTS) for (const one of standInsFor(await shown(<Piece />))) made.add(one.userData.shapeKey as string)
    const missing: string[] = []
    const check = (name: string, root: Object3D) => {
      const sorts = sortsOf(root)
      expect(sorts.size, name).toBeGreaterThan(0)
      for (const [sort, of] of sorts) if (!made.has(sort)) missing.push(`${name}: ${of} ${sort}`)
    }
    for (const [name, Layer] of LAYERS) check(name, await shown(<Layer />))
    for (const kind of ['tree', 'sofa', 'ceiling-light'] as FurnitureKind[]) {
      useFurnitureGhost.setState({ ghost: newFurniture(kind, { x: 0, z: 0 }, 'ground', 0, 'ghost') })
      check(`a ${kind} in the hand`, await shown(<FurnitureGhost pointer={pointer} />))
    }
    expect(missing).toEqual([])
  }, 30_000)

it('every part of the row that has pictures makes its own ahead, or has a finish alone', () => {
  const plain = ['wall', 'floor', 'column', 'saved']
  const parts = KINDS.flatMap(({ parts = [] }) => parts).filter(({ strip }) => strip)
  expect(parts.filter(({ ahead }) => !ahead).map(({ id }) => id).sort()).toEqual([...plain].sort())
})
