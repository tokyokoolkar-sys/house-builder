// v55 (SPEC v55 rule 39): what the strip makes ahead is what a pick then draws, whatever it is of, and it leaves nothing in the scene.
import { act } from 'react'
import { Color, DoubleSide, InstancedMesh, Mesh, BoxGeometry, MeshStandardMaterial, type Group } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { HouseDoc, Selection } from '../../core/types'
import { setAheadCompiler, meshSort, standInsFor } from '../../scene/gi/shapesAhead'
import { RailingMeshes } from '../railings/RailingMeshes'
import { screenFacade } from '../railings/screen/screenFace'
import { StairMeshes } from '../stairs/StairMeshes'
import { StoredVoids } from '../voids/VoidMeshes'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { toggleChange } from './barStore'
import { barThing } from './barThing'
import { LooksAhead } from './LooksAhead'
import { pickChange, type AnyLook } from './looks'
import { barHouse, open } from './testBar'

const wait = (ms: number) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)))
/** the sorts of what is seen: no lines of a selection, nor what only catches the pointer */
const sortsIn = (rig: Rig) => rig.find((o): o is Mesh => isMesh(o) && !!o.geometry.attributes.position && !Array.isArray(o.material) && o.material.visible && o.material.depthTest).map((mesh) => meshSort(mesh))

/** The bar's house with walls round both its storeys: a railing stands round a hole only where there is a floor beside it. */
function walled(): HouseDoc {
  const doc = barHouse({ stair: { railing: true, handrail: 'both' } })
  const corners = [
    { x: -6, z: -6 },
    { x: 6, z: -6 },
    { x: 6, z: 6 },
    { x: -6, z: 6 },
  ]
  const plaster = { kind: 'plaster', color: 'chalk' } as const
  for (const { id: levelId } of doc.levels) corners.forEach((a, i) => (doc.walls[levelId + i] = { id: levelId + i, levelId, a, b: corners[(i + 1) % 4], bulge: 0, finish: { left: plaster, right: plaster } }))
  return doc
}

let made: Set<string>
let rig: Rig | null = null

beforeEach(() => {
  made = new Set()
  setAheadCompiler({ compileShapes: async (group: Group) => void group.children.forEach((child) => made.add(child.userData.shapeKey as string)) })
})
afterEach(async () => {
  setAheadCompiler(null)
  await rig?.unmount()
  rig = null
})

describe('the shaders of the strip’s styles', () => {
  // Not plain glass: it has the windows' shader. A Screen is below.
  const things: [Selection, () => React.ReactNode, AnyLook[]][] = [
    [{ kind: 'stair', id: 's' }, () => <StairMeshes />, ['plain']],
    [{ kind: 'railing', id: 'r' }, () => <RailingMeshes />, ['plain-solid', 'plain-picket', 'plain-bars']],
    [{ kind: 'void', id: 'v' }, () => <StoredVoids />, ['plain']],
  ]
  for (const [thing, Layer, plain] of things)
    it(`of a ${thing.kind}: each one a pick draws was made while the strip was open`, async () => {
      open(walled(), thing)
      rig = await mountScene(
        <>
          <Layer />
          <LooksAhead />
        </>,
      )
      const before = sortsIn(rig)
      await act(async () => toggleChange(thing.kind as 'stair'))
      await wait(400)
      expect(made.size).toBeGreaterThan(3)
      expect(sortsIn(rig)).toEqual(before)
      for (const look of ['classic', 'steelWood', 'glass', 'plaster', ...plain] as const) {
        await act(async () => pickChange(barThing()!, look))
        expect(sortsIn(rig).filter((sort) => !made.has(sort)), look).toEqual([])
      }
    })

  // A Slat is made to measure, so all its copies are whole; as high as it comes, all are cut.
  it.each(['stretch', 'fixed'] as const)('of a Screen too, once its picture is drawn: %s', async (fit) => {
    const thing = { kind: 'railing', id: 'r' } as const
    const doc = walled()
    const facade = screenFacade()
    doc.railings.r.facade = { ...facade, pattern: { ...facade.pattern!, fit } }
    open(doc, thing)
    rig = await mountScene(
      <>
        <RailingMeshes />
        <LooksAhead />
      </>,
    )
    await act(async () => toggleChange('railing'))
    const coloured = () => [...made].filter((sort) => sort.includes('"vertexColors","true"') || sort.startsWith('[[["normal",3,false],["position",3,false],["uv",2,false]],true,true'))
    for (let i = 0; i < 100 && coloured().length < 2; i++) await wait(50)
    expect(coloured()).toHaveLength(2)
    await act(async () => pickChange(barThing()!, 'plain-screen'))
    const drawn = () => sortsIn(rig!).filter((sort) => coloured().includes(sort))
    for (let i = 0; i < 60 && drawn().length === 0; i++) await wait(50)
    expect(drawn()[0]).toContain(fit === 'fixed' ? '"vertexColors","true"' : '"vertexColors","false"')
    expect(sortsIn(rig).filter((sort) => !made.has(sort))).toEqual([])
  })

  it('of what the thing wears are kept, for when a pick is taken back', async () => {
    open(barHouse({ stair: { kind: 'spiral' } }), { kind: 'stair', id: 's' })
    rig = await mountScene(
      <>
        <StairMeshes />
        <LooksAhead />
      </>,
    )
    await act(async () => toggleChange('stair'))
    await wait(400)
    // No style is a spiral: all that is made is what it wears.
    expect([...made].sort()).toEqual([...new Set(sortsIn(rig))].sort())
    expect(made.size).toBeGreaterThan(0)
  })

  it('are not made before the strip is open, nor without anything to make them ahead', async () => {
    open(barHouse(), { kind: 'stair', id: 's' })
    rig = await mountScene(<LooksAhead />)
    await wait(300)
    expect(made.size).toBe(0)
    setAheadCompiler(null)
    await act(async () => toggleChange('stair'))
    await wait(300)
    expect(made.size).toBe(0)
  })
})

describe('the sorts of meshes', () => {
  const mesh = (material: MeshStandardMaterial) => new Mesh(new BoxGeometry(), material)
  const plain = mesh(new MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 }))

  it('another colour or roughness is the same sort; another side, see-through or many copies is not', () => {
    expect(meshSort(mesh(new MeshStandardMaterial({ color: '#123456', roughness: 0.85 })))).toBe(meshSort(plain))
    for (const material of [new MeshStandardMaterial({ side: DoubleSide }), new MeshStandardMaterial({ transparent: true }), new MeshStandardMaterial({ roughness: 0 })]) expect(meshSort(mesh(material))).not.toBe(meshSort(plain))
    const copies = new InstancedMesh(plain.geometry, plain.material, 3)
    expect(meshSort(copies)).not.toBe(meshSort(plain))
    const coloured = new InstancedMesh(plain.geometry, plain.material, 3)
    coloured.setColorAt(0, new Color('#123456'))
    expect(meshSort(coloured)).not.toBe(meshSort(copies))
    expect(meshSort(standInsFor(coloured)[0])).toBe(meshSort(coloured))
  })

  it('one stands in for all of its sort, with a geometry of its own', () => {
    const root = new Mesh(new BoxGeometry(), plain.material)
    root.add(plain, mesh(new MeshStandardMaterial({ color: '#123456' })))
    const [one, ...others] = standInsFor(root)
    expect(others.length).toBe(0)
    expect(meshSort(one)).toBe(meshSort(plain))
    expect(one.geometry).not.toBe(plain.geometry)
  })
})
