// v56: the first ghost of a visit is not held up by its shaders: all it is ever drawn with is made ahead, and is kept while it is away.
import { act } from 'react'
import { Material, MeshBasicMaterial, type Group, type Mesh, type Object3D } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { cancelPlacing } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import type { HouseDoc, Opening, OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'
import { meshSort, setAheadCompiler } from '../../scene/gi/shapesAhead'
import { wall } from '../walls/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { useOpeningGhost } from './ghostStore'
import { OpeningGhost } from './OpeningGhost'
import { useResizePreview } from './resizeStore'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

/** A straight wall and a bent one, each with every sort of opening on it, in both styles, whole and in panes, one of them arched. */
function house(): HouseDoc {
  const doc = emptyDoc()
  doc.walls.straight = wall('straight', [0, 0, 60, 0])
  doc.walls.bent = { ...wall('bent', [0, 10, 60, 10]), bulge: 6 }
  const finish = { frame: { kind: 'metal', color: '#112233' }, leaf: { kind: 'painted', color: '#445566' } } as const
  const more: Partial<OpeningSpec>[] = [{}, { style: 'modern' }, { panes: { across: 2, down: 3 } }]
  for (const wallId of ['straight', 'bent']) {
    const specs = [...Object.values(OPENING_PRESETS).flatMap((preset) => more.map((other) => ({ ...preset, ...other }))), { ...OPENING_PRESETS.windowTall, shape: 'round' }]
    specs.forEach((spec, i) => (doc.openings[`${wallId}-${i}`] = { id: `${wallId}-${i}`, wallId, offset: 2 + i * 3.4, flip: false, ...finish, ...structuredClone(spec) } as Opening))
  }
  return doc
}

let rig: Rig
let made: Set<string>
const compiler = { compileShapes: async (group: Group) => void group.children.forEach((child) => made.add(child.userData.shapeKey as string)) }
const drawn = () => {
  const found: Mesh[] = []
  rig.find((o): o is Object3D => o.name === 'opening-ghost').forEach((ghost) => ghost.traverse((o) => void (isMesh(o) && found.push(o))))
  return found
}
const show = (id: string | null, by = 0.4) =>
  act(async () => {
    const opening = id === null ? null : useHouse.getState().doc.openings[id]
    if (opening) useOpeningGhost.getState().show({ wallId: opening.wallId, offset: opening.offset + by, movingId: opening.id })
    else useOpeningGhost.getState().hide()
  })

beforeEach(async () => {
  cancelPlacing()
  made = new Set()
  useUI.setState({ tool: 'select', selection: null, selected: [], activeLevelId: 'ground', toasts: [] })
  await act(async () => useHouse.getState().load(house()))
  await act(async () => useOpeningGhost.getState().hide())
  useResizePreview.setState({ preview: null })
})
afterEach(async () => {
  await rig.unmount()
  setAheadCompiler(null)
})

it('is drawn, whatever it is of, with nothing that was not made before it showed', async () => {
  setAheadCompiler(compiler)
  rig = await mountScene(<OpeningGhost />)
  expect(drawn()).toEqual([])
  expect(made.size).toBeGreaterThan(1)
  const before = new Set(made)
  const seen = new Set<string>()
  for (const id of Object.keys(useHouse.getState().doc.openings))
    // On its own place a little further, and on another opening, where it cannot go.
    for (const by of [0.1, 3.3]) {
      await show(id, by)
      expect(drawn().length, id).toBeGreaterThan(0)
      for (const mesh of drawn()) {
        seen.add(meshSort(mesh))
        expect(before.has(meshSort(mesh)), `${id} ${meshSort(mesh)}`).toBe(true)
      }
    }
  // Nor is anything made for nothing.
  expect(seen).toEqual(before)
})

it('is made as soon as there is something to make it, and again when that comes back', async () => {
  rig = await mountScene(<OpeningGhost />)
  expect(made.size).toBe(0)
  setAheadCompiler(compiler)
  await act(async () => {})
  const first = made.size
  expect(first).toBeGreaterThan(1)
  setAheadCompiler(null)
  made.clear()
  setAheadCompiler(compiler)
  await act(async () => {})
  expect(made.size).toBe(first)
  // Not for a ghost that is gone.
  await rig.unmount()
  made.clear()
  setAheadCompiler(compiler)
  await act(async () => {})
  expect(made.size).toBe(0)
})

it('comes back with the materials it went with, and lets go of none', async () => {
  const gone = vi.spyOn(Material.prototype, 'dispose')
  rig = await mountScene(<OpeningGhost />)
  const materials = () => drawn().map((mesh) => mesh.material)
  for (const id of ['straight-0', 'straight-6', 'bent-0', 'bent-6']) {
    await show(id)
    const first = materials()
    expect(first.some((material) => material instanceof MeshBasicMaterial && material.opacity < 0.5)).toBe(true)
    await show(null)
    expect(drawn()).toEqual([])
    await show(id)
    expect(materials().every((material, i) => material === first[i])).toBe(true)
  }
  expect(gone).not.toHaveBeenCalled()
  gone.mockRestore()
})

it('passing from a straight wall to a bent one and back, it is in one piece, as one that shows there first', async () => {
  rig = await mountScene(<OpeningGhost />)
  const places = () => drawn().map((mesh) => mesh.position.toArray())
  for (const kind of ['0', '6']) {
    await show(`bent-${kind}`)
    const bent = places()
    await show(null)
    await show(`straight-${kind}`)
    const straight = places()
    expect(straight).not.toEqual(bent)
    await show(`bent-${kind}`)
    expect(places()).toEqual(bent)
    await show(`straight-${kind}`)
    expect(places()).toEqual(straight)
    await show(null)
  }
})
