// Switching levels and back leaves every object of the active level pickable again. R3F skips a prop
// whose new value is undefined, so a raycast switched off must be switched back on explicitly.
import { act } from 'react'
import { Mesh, Texture } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { OpeningsLayer } from '../openings/OpeningsLayer'
import { house, rect } from '../voids/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { WallsLayer } from '../walls/WallsLayer'
import { RoofsLayer } from './RoofsLayer'

vi.mock('@react-three/drei', () => ({
  Html: () => null,
  Edges: () => null,
  Line: () => null,
}))
vi.mock('../floors/textures', () => ({
  floorTexture: () => new Texture(),
  floorThumbnail: () => '',
}))

let rig: Rig

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  const doc = house()
  doc.roofs.r = {
    id: 'r',
    levelId: 'ground',
    nodes: rect(-3, -2, 3, 2),
    bulges: [0, 0, 0, 0],
    style: 'flat',
    pitchDeg: 0,
    pitchDegB: 0,
    ridgeAlongFirstEdge: true,
    overhangs: [0.3, 0.3, 0.3, 0.3],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'membrane', color: '#b9ab97' },
    ends: { kind: 'plaster', color: '#a0927f' },
  }
  doc.openings.x = {
    id: 'x',
    wallId: 'ground-0',
    offset: 3,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.windowSmall),
  }
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'paint', selection: null, activeLevelId: 'ground' })
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

it('lets the ground roof, windows and walls take rays again after a visit to the level above (floor tool)', async () => {
  useUI.setState({ tool: 'floor' })
  rig = await mountScene(
    <>
      <WallsLayer />
      <OpeningsLayer />
      <RoofsLayer />
    </>,
  )
  const pickable = () => rig.find(isMesh).filter((mesh) => mesh.raycast === Mesh.prototype.raycast).length
  const before = pickable()
  await act(async () => useUI.getState().setActiveLevel('l1'))
  expect(pickable()).toBeLessThan(before)
  await act(async () => useUI.getState().setActiveLevel('ground'))
  expect(pickable()).toBe(before)
})

it.each(['select', 'paint'] as const)('lets the %s tool pick the ground roof, windows and walls from the level above', async (tool) => {
  useUI.setState({ tool })
  rig = await mountScene(
    <>
      <WallsLayer />
      <OpeningsLayer />
      <RoofsLayer />
    </>,
  )
  const blind = () => rig.find(isMesh).filter((mesh) => mesh.raycast !== Mesh.prototype.raycast && mesh.visible).length
  const before = blind()
  await act(async () => useUI.getState().setActiveLevel('l1'))
  expect(blind()).toBe(before)
})
