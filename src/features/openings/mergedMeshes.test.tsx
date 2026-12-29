// SPEC v57 (sliding door and handles): an opening's solid parts are drawn as one mesh a material, a sliding door's panes one each.
import { act, createElement } from 'react'
import type { Mesh, MeshStandardMaterial } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { HouseDoc, Opening } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { docWith } from '../walls/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { OpeningMeshes } from './OpeningMeshes'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

let rig: Rig
beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useUI.setState({ tool: 'select', activeLevelId: 'ground', cutaway: 'up', cameraMode: 'orbit', selection: null, selected: [] })
  useHouse.getState().load(house())
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})
const mount = async () => void (rig = await mountScene(createElement(OpeningMeshes)))

/** a wall with a door, and a sliding door of glass beside it, the glass 2.1 m high on the floor */
function house(): HouseDoc {
  const doc = docWith({ w: [0, 0, 6, 0] })
  const frame = DEFAULT_FINISH.frame('classic')
  const leaf = DEFAULT_FINISH.leaf()
  doc.openings.d = { id: 'd', wallId: 'w', offset: 1.5, flip: false, frame, leaf, ...structuredClone(OPENING_PRESETS.door) } as Opening
  doc.openings.g = { id: 'g', wallId: 'w', offset: 4.2, flip: false, frame, leaf, ...structuredClone(OPENING_PRESETS.windowSmall), fill: 'glass', sill: 0, width: 1.8, height: 2.1, style: 'modern', panes: { across: 2, down: 1 } } as Opening
  return doc
}

/** the meshes of one opening, and what each is drawn in: a colour name by its material */
const colours: Record<string, string> = { brass: 'c9a54a', steel: 'b9bec4', glass: 'cfe6ef' }
const of = (id: string) =>
  rig.find(isMesh).filter((mesh: Mesh) => JSON.stringify(pickOf(mesh)).includes(`"${id}"`))
const kindOf = (mesh: Mesh) => {
  // a pane is told by its glass unit, its material being the glass's own
  if (mesh.userData.glassUnit !== undefined) return 'glass'
  const hex = (mesh.material as MeshStandardMaterial).color.getHexString()
  return Object.keys(colours).find((name) => colours[name] === hex) ?? 'other'
}

it('a door has one mesh each for its frame, its leaf and its levers', async () => {
  await mount()
  const kinds = of('d').map(kindOf)
  expect(kinds.filter((k) => k === 'brass')).toHaveLength(1)
  expect(kinds.filter((k) => k === 'other')).toHaveLength(2)
})

it('a sliding door has one mesh each for its frame and its steel, and one for each pane', async () => {
  await mount()
  const kinds = of('g').map(kindOf)
  expect(kinds.filter((k) => k === 'steel')).toHaveLength(1)
  expect(kinds.filter((k) => k === 'glass')).toHaveLength(2)
  expect(kinds.filter((k) => k === 'other')).toHaveLength(1)
})

it('a change of the frame colour keeps the same geometry', async () => {
  await mount()
  const frame = () => of('g').find((mesh) => kindOf(mesh) === 'other')!
  const before = frame().geometry
  await act(async () => useHouse.getState().commit('frame colour', (d) => void (d.openings.g.frame = { kind: 'metal', color: '#112233' } as never)))
  expect(frame().geometry).toBe(before)
})

it('lowering the wall until the glass reaches its top draws a glass wall, with no steel', async () => {
  await mount()
  expect(of('g').map(kindOf)).toContain('steel')
  // a wall under 3 m is lowered by its `low` (as the look tests lower one)
  await act(async () => useHouse.getState().commit('wall lower', (d) => void (d.walls.w.low = 2.1)))
  expect(of('g').map(kindOf)).not.toContain('steel')
})
