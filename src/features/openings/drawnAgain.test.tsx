// v56: a window is drawn again only when something of it changed (MemoOpeningMesh). Whatever changes, the windows drawn are those of
// the same house loaded anew, and one that has nothing to do with it keeps its parts.
import { act, createElement } from 'react'
import { Color, Matrix4, type Mesh, type MeshStandardMaterial } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useLookStore } from '../../core/look'
import { pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { HouseDoc, Opening } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { arcOf, wallLength, wallPointAt } from '../walls'
import { wall } from '../walls/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { OpeningMeshes } from './OpeningMeshes'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))
/** the windows whose parts were worked out, in turn: each time one is drawn from an opening of a new house */
const made = vi.hoisted((): string[] => [])
vi.mock('./openingModel', async (load) => {
  const real = await load<typeof import('./openingModel')>()
  return { ...real, openingParts: (...given: Parameters<typeof real.openingParts>) => (made.push((given[0] as Opening).id), real.openingParts(...given)) }
})
vi.mock('./bentOpening', async (load) => {
  const real = await load<typeof import('./bentOpening')>()
  return { ...real, bentOpeningParts: (...given: Parameters<typeof real.bentOpeningParts>) => (made.push((given[1] as Opening).id), real.bentOpeningParts(...given)) }
})

const opening = (id: string, wallId: string, offset: number, preset: keyof typeof OPENING_PRESETS = 'windowSmall'): Opening =>
  ({ id, wallId, offset, flip: false, frame: DEFAULT_FINISH.wall(), leaf: DEFAULT_FINISH.wall(), ...structuredClone(OPENING_PRESETS[preset]) }) as Opening

/** Two storeys: four walls round a room with a door or a window in each, one wall on from a corner, one that bends, and one arc in
 * two walls with a window across the joint. */
function house(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 2.8 })
  const lines = { n: [0, 0, 6, 0], e: [6, 0, 6, 5], s: [6, 5, 0, 5], w: [0, 5, 0, 0], on: [6, 0, 10, 0], bent: [10, 0, 10, 5] } as const
  for (const { id: levelId } of doc.levels)
    for (const [name, [ax, az, bx, bz]] of Object.entries(lines)) {
      const id = `${levelId}-${name}`
      doc.walls[id] = { ...wall(id, [ax, az, bx, bz]), levelId, ...(name === 'bent' ? { bulge: 0.6 } : {}) }
      doc.openings[`o-${id}`] = opening(`o-${id}`, id, 2, name === 's' ? 'door' : 'windowSmall')
    }
  const arc = { ...wall('arc', [20, 0, 28, 0]), bulge: 1.5 }
  const middle = wallPointAt(arc, wallLength(arc) / 2)
  const bulge = arcOf(arc)!.radius * (1 - Math.cos(arcOf(arc)!.sweep / 4))
  doc.walls.arc1 = { ...arc, id: 'arc1', levelId: 'up', b: middle, bulge }
  doc.walls.arc2 = { ...arc, id: 'arc2', levelId: 'up', a: { ...middle }, bulge }
  doc.openings['o-arc'] = { ...opening('o-arc', 'arc1', wallLength(doc.walls.arc1) - 0.2), width: 1.6 }
  return doc
}

let rig: Rig
beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useUI.setState({ tool: 'select', activeLevelId: 'up', cutaway: 'up', cameraMode: 'orbit', selection: null, selected: [] })
  useHouse.getState().load(house())
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})
const mount = async () => void (rig = await mountScene(createElement(OpeningMeshes)))

const round = (values: ArrayLike<number>) => Array.from(values, (v) => Math.round(v * 1e5) / 1e5 + 0).join()
/** Every part drawn: whose it is, where, its shape, what it is drawn in, and whether it shows, casts and can be picked. */
const parts = () =>
  rig.find(isMesh).map((mesh: Mesh) => {
    const material = mesh.material as MeshStandardMaterial
    let shown = true
    for (let up: Mesh['parent'] = mesh; up; up = up.parent) shown &&= up.visible
    const { position, uv } = mesh.geometry.attributes
    return JSON.stringify([
      pickOf(mesh), mesh.userData, shown, mesh.castShadow, mesh.raycast.toString().length > 20,
      round(new Matrix4().copy(mesh.matrixWorld).elements), round(position.array), round(uv.array),
      new Color().copy(material.color).getHexString(), material.emissiveIntensity, material.opacity, material.transparent, material.type, material.roughness, material.metalness,
    ])
  })

it('is what the same house loaded anew shows, whatever of it changed', async () => {
  const at = (d: HouseDoc, id: string) => d.openings[`o-${id}`]
  const ui = (state: Record<string, unknown>) => () => useUI.setState(state)
  const steps: [what: string, step: ((d: HouseDoc) => void) | { go: () => void }][] = [
    ['a wall moved', (d) => void ((d.walls['up-n'].a.z = -1), (d.walls['up-n'].b.z = -1))],
    ['a wall thicker', (d) => void (d.walls['up-e'].thickness = 0.4)],
    ['a wall off its line', (d) => void (d.walls['up-e'].offset = 0.1)],
    ['a straight wall bent', (d) => void (d.walls['up-w'].bulge = 0.7)],
    ['and more', (d) => void (d.walls['up-w'].bulge = 0.9)],
    ['the bent wall moved', (d) => void ((d.walls['up-bent'].a.x = 10.5), (d.walls['up-bent'].b.x = 10.5))],
    ['straight again', (d) => void delete (d.walls['up-w'] as { bulge?: number }).bulge],
    ['the wall an arc goes on in, bent more', (d) => void ((d.walls.arc2.bulge += 0.05), (d.walls.arc2.b.z = 0.1))],
    ['a wall lower than its window', (d) => void (d.walls['up-on'].height = 1)],
    ['the wall as before', { go: () => useHouse.getState().undo() }],
    ['a wall on a platform', (d) => void (d.walls['up-on'].base = 0.4)],
    ['along its wall', (d) => void (at(d, 'up-e').offset = 3)],
    ['wider, higher, lower', (d) => void Object.assign(at(d, 'up-e'), { width: 1.7, height: 1.1, sill: 0.6 })],
    ['turned', (d) => void (at(d, 'up-s').flip = true)],
    ['deeper in its wall', (d) => void (at(d, 'up-e').depth = 'left')],
    ['of many panes', (d) => void (at(d, 'up-on').panes = { across: 3, down: 2 })],
    ['a door in its place', (d) => void Object.assign(at(d, 'up-on'), structuredClone(OPENING_PRESETS.door))],
    ['its frame painted', (d) => void (at(d, 'up-e').frame = { kind: 'metal', color: '#112233' } as never)],
    ['its leaf painted', (d) => void (at(d, 'up-s').leaf = { kind: 'wood', color: '#443322' } as never)],
    ['another shape', (d) => void (at(d, 'up-n').shape = 'arch')],
    ['another fill', (d) => void (at(d, 'up-n').fill = 'none')],
    ['round a corner', (d) => void (Object.assign(at(d, 'up-e'), { offset: 1, width: 2 }), Object.assign(at(d, 'up-n'), { fill: 'glass', shape: 'rect', offset: 5, width: 2, sill: at(d, 'up-e').sill, height: at(d, 'up-e').height }))],
    ['its twin gone', (d) => void delete d.openings['o-up-n']],
    ['the twin back', { go: () => useHouse.getState().undo() }],
    ['hidden', (d) => void (at(d, 'up-e').hidden = true)],
    ['its wall hidden', (d) => void (d.walls['up-s'].hidden = true)],
    ['up through the floor', (d) => void Object.assign(at(d, 'ground-e'), { sill: 0.5, height: 4 })],
    ['the storey below higher', (d) => void (d.levels[0].height = 3.3)],
    ['all of it undone', { go: () => Array.from({ length: 6 }, () => useHouse.getState().undo()) }],
    ['one done again', { go: () => useHouse.getState().redo() }],
    ['one picked', { go: ui({ selection: { kind: 'opening', id: 'o-up-e' }, selected: [{ kind: 'opening', id: 'o-up-e' }] }) }],
    ['the wall tool', { go: ui({ tool: 'wall' }) }],
    ['the ground floor', { go: ui({ activeLevelId: 'ground', tool: 'select' }) }],
    ['its walls down', { go: ui({ cutaway: 'down' }) }],
    ['the plan', { go: ui({ cameraMode: 'plan', cutaway: 'up' }) }],
    ['back upstairs', { go: ui({ cameraMode: 'orbit', activeLevelId: 'up' }) }],
    ['the other look', { go: () => useLookStore.setState({ look: useLookStore.getState().look === 'new' ? 'classic' : 'new' } as never) }],
  ]
  await mount()
  const seen = new Set<string>()
  for (const [what, step] of steps) {
    await act(async () => (typeof step === 'function' ? useHouse.getState().commit(what, step) : step.go()))
    const kept = parts()
    await rig.unmount()
    await mount()
    expect(parts(), what).toEqual(kept)
    seen.add(kept.join())
  }
  expect(seen.size).toBeGreaterThan(steps.length - 9)
})

it('draws only the windows a change has to do with again', async () => {
  await mount()
  const all = Object.keys(useHouse.getState().doc.openings)
  expect([...new Set(made)].sort()).toEqual([...all].sort())
  const again = async (what: string, step: (d: HouseDoc) => void) => {
    made.length = 0
    await act(async () => useHouse.getState().commit(what, step))
    return [...new Set(made)].sort()
  }
  // The bent ones each time: the line they are drawn along is new with the house. A straight one has a new line too, and is not drawn along it.
  const bent = ['o-arc', 'o-ground-bent', 'o-up-bent']
  expect(await again('nothing of them', (d) => void d.customColors.push('#123456'))).toEqual(bent)
  expect(await again('a wall', (d) => void ((d.walls['up-on'].a.x = 7), (d.walls['up-on'].b.z = 1)))).toEqual([...bent, 'o-up-on'])
  expect(await again('a window along', (d) => void (d.openings['o-ground-e'].offset = 3))).toEqual([...bent, 'o-ground-e'].sort())
})
