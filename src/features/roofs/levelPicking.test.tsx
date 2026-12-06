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

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))
vi.mock('./shingles', () => ({ shingleTexture: () => new Texture() }))
vi.mock('../floors/textures', () => ({ floorTexture: () => new Texture(), floorThumbnail: () => '' }))

let rig: Rig

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  const doc = house()
  doc.roofs.r = {
    id: 'r', levelId: 'ground', nodes: rect(-3, -2, 3, 2), bulges: [0, 0, 0, 0], style: 'flat', pitchDeg: 0,
    ridgeAlongFirstEdge: true, overhang: 0.3, baseOffset: 0, slabThickness: 0.2,
  }
  doc.openings.x = { id: 'x', wallId: 'ground-0', offset: 3, flip: false, ...structuredClone(OPENING_PRESETS.windowSmall) }
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', selection: null, activeLevelId: 'ground' })
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

it('picks the ground roof, windows and walls again after a visit to the level above', async () => {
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
