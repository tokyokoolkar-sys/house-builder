// SPEC v57 rule 8 and 12: what waits to be placed is drawn as itself where the click puts it, turned as it was, red where it cannot go.
import { Box3, type Material, type Mesh, type MeshStandardMaterial } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { COLOR_INVALID } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { extractGroup, insertClip } from '../../core/group'
import { clipCentre } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import type { HouseDoc, Selection } from '../../core/types'
import { DOOR_SPECS } from '../../features/bar/partPictures'
import { newFurniture } from '../../features/furniture/furnitureKinds'
import { METALS } from '../../features/openings/handles'
import { addOpening, docWith } from '../../features/walls/testDocs'
import { isMesh, mountScene, type Rig } from '../../features/walls/testRig'
import { GroupGhost } from '../GroupGhost'
import { placedBy } from '../placing/offset'

function house(): HouseDoc {
  const doc = docWith({ w: [0, 0, 4, 0], bent: [0, 3, 4, 3] })
  const [{ id }] = doc.levels
  doc.walls.bent.bulge = 0.4
  addOpening(doc, 'd', 'w', 1.2)
  addOpening(doc, 'g', 'bent', 2, 'windowSmall')
  doc.columns.c = { id: 'c', levelId: id, at: { x: 1, z: 1 }, section: 'square', width: 0.3, height: 2, finish: DEFAULT_FINISH.steel() }
  doc.furniture = { t: newFurniture('desk', { x: 3, z: 1 }, id, 0, 't') }
  return doc
}
const ALL: Selection[] = [{ kind: 'wall', id: 'w' }, { kind: 'wall', id: 'bent' }, { kind: 'column', id: 'c' }, { kind: 'furniture', id: 't' }]

let rig: Rig
afterEach(() => rig.unmount())

/** All that is drawn but the plane the pointer is read on. */
const meshes = () => rig.find(isMesh).filter(({ material }) => (material as Material).name !== '' || !(material as { isMeshBasicMaterial?: boolean }).isMeshBasicMaterial) as Mesh[]
const box = () => {
  const { min, max } = meshes().reduce((all, mesh) => all.union(new Box3().setFromObject(mesh)), new Box3())
  return [...min.toArray(), ...max.toArray()].map((v) => Number(v.toFixed(2)))
}

describe('what waits to be placed', () => {
  it.each([0, 1, 2, 3])('stands where it lands, %i quarter turns', async (turns) => {
    useHouse.getState().load(house())
    const { doc } = useHouse.getState()
    const { clip } = extractGroup(doc, ALL)
    const placement = placedBy(clipCentre(clip), turns, { x: 0, z: 5 })
    rig = await mountScene(<GroupGhost clip={clip} placement={placement} invalid={false} itself />)
    const waits = box()
    await rig.unmount()
    // The same things as they are once they have landed, copied from there and not moved.
    const landed = insertClip(doc, clip, placement, { freshIds: true })
    if ('error' in landed) throw new Error(landed.error)
    useHouse.getState().load(landed.doc)
    const there = extractGroup(landed.doc, landed.selected).clip
    rig = await mountScene(<GroupGhost clip={there} placement={placedBy(clipCentre(there), 0, { x: 0, z: 0 })} invalid={false} itself />)
    expect(waits).toEqual(box())
  })

  it.each([0, 0.4])('a sliding door waits as one, with its bars and rails in steel (wall bent by %d)', async (bulge) => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    doc.walls.w.bulge = bulge
    addOpening(doc, 'd', 'w', 2)
    Object.assign(doc.openings.d, structuredClone(DOOR_SPECS.glass))
    useHouse.getState().load(doc)
    const clip = () => extractGroup(useHouse.getState().doc, [{ kind: 'wall', id: 'w' }]).clip
    const steel = () => meshes().filter(({ material }) => !Array.isArray(material) && (material as MeshStandardMaterial).color.getHexString() === METALS.steel.slice(1)).length
    const draw = () => <GroupGhost clip={clip()} placement={placedBy(clipCentre(clip()), 0, { x: 0, z: 5 })} invalid={false} itself />
    rig = await mountScene(draw())
    expect(steel()).toBe(4)
    await rig.unmount()
    // Fixed glass is no door: it has none of that.
    doc.openings.d.glazing = 'fixed'
    useHouse.getState().load(structuredClone(doc))
    rig = await mountScene(draw())
    expect(steel()).toBe(0)
  })

  it('has its own finishes, its doors and windows in their holes, and is red all over where it cannot go', async () => {
    useHouse.getState().load(house())
    const { clip } = extractGroup(useHouse.getState().doc, ALL)
    const colours = () => new Set(meshes().flatMap(({ material }) => (Array.isArray(material) ? material : [material])).map((material) => `#${(material as MeshStandardMaterial).color.getHexString()}`))
    const draw = (invalid: boolean) => <GroupGhost clip={clip} placement={placedBy(clipCentre(clip), 0, { x: 0, z: 5 })} invalid={invalid} itself />
    rig = await mountScene(draw(false))
    expect(colours().size).toBeGreaterThan(2)
    // Walls, column, desk, and the parts of a door and a window.
    expect(meshes().length).toBeGreaterThan(8)
    await rig.unmount()
    rig = await mountScene(draw(true))
    expect([...colours()].map((colour) => colour.toLowerCase())).toEqual([COLOR_INVALID.toLowerCase()])
  })
})
