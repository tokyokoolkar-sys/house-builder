// SPEC v57 rule 8 and 12: what waits to be placed is drawn as itself where the click puts it, turned as it was, red where it cannot go.
import { Box3, Color, type Material, type Mesh, type MeshStandardMaterial, type Object3D } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { COLOR_INVALID } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { extractGroup, insertClip } from '../../core/group'
import { clipCentre } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import type { HouseDoc, Selection, StairStyle } from '../../core/types'
import { DOOR_SPECS } from '../../features/bar/partPictures'
import { newFurniture } from '../../features/furniture/furnitureKinds'
import { METALS } from '../../features/openings/handles'
import { newRoof } from '../../features/roofs/room'
import { toolChoices } from '../../features/roofs/toolChoices'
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
  doc.floors.f = { id: 'f', levelId: id, nodes: [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 4, z: 2 }], finish: DEFAULT_FINISH.floor('tile'), height: 0.4, sideFinish: DEFAULT_FINISH.wall() }
  doc.roofs.r = { ...newRoof('r', { nodes: [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 5, z: 3 }, { x: 0, z: 3 }], bulges: [0, 0, 0, 0] }, { ...toolChoices(), style: 'gable', levelId: id }) }
  doc.furniture = { t: newFurniture('desk', { x: 3, z: 1 }, id, 0, 't') }
  return doc
}
const ALL: Selection[] = [{ kind: 'wall', id: 'w' }, { kind: 'wall', id: 'bent' }, { kind: 'column', id: 'c' }, { kind: 'furniture', id: 't' }, { kind: 'floor', id: 'f' }, { kind: 'roof', id: 'r' }]

let rig: Rig
afterEach(() => rig.unmount())

const isDrawn = (object: Object3D): boolean => object.visible && (!object.parent || isDrawn(object.parent))
/** All that is drawn but the plane the pointer is read on. */
const meshes = () => rig.find(isMesh).filter(isDrawn).filter(({ material }) => (material as Material).name !== '' || !(material as { isMeshBasicMaterial?: boolean }).isMeshBasicMaterial) as Mesh[]
const box = () => {
  const { min, max } = meshes().reduce((all, mesh) => all.union(new Box3().setFromObject(mesh)), new Box3())
  // To the millimetre: a roof's eaves end on half a centimetre, which a hair of the turn's sine rounds either way.
  return [...min.toArray(), ...max.toArray()].map((v) => Number(v.toFixed(3)) + 0)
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
    // One mesh for all of one material (asOne); heldHouse.test.tsx compares its parts with those of the door that stands.
    expect(steel()).toBe(1)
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

describe('what waits turns red, and hides its own far sides', () => {
  const all = () => rig.find(isMesh).filter(isDrawn) as Mesh[]
  const depth = () => all().find(({ name }) => name === 'still-depth')!

  it('by its materials alone: a refusal and the way back build nothing, and it is as it was', async () => {
    useHouse.getState().load(house())
    const { clip } = extractGroup(useHouse.getState().doc, ALL)
    const draw = (invalid: boolean) => <GroupGhost clip={clip} placement={placedBy(clipCentre(clip), 0, { x: 0, z: 5 })} invalid={invalid} itself />
    const now = () => all().map(({ geometry, material }) => [geometry.uuid, ...[material].flat().map(({ uuid }) => uuid)])
    rig = await mountScene(draw(false))
    const [before, built] = [now(), all().map(({ geometry }) => geometry.uuid)]
    await rig.render(draw(true))
    expect(all().map(({ geometry }) => geometry.uuid)).toEqual(built)
    const hues = meshes().flatMap(({ material }) => [material].flat()).map((material) => (material as MeshStandardMaterial).color.getHex())
    expect(new Set(hues)).toEqual(new Set([new Color(COLOR_INVALID).getHex()]))
    await rig.render(draw(false))
    expect(now()).toEqual(before)
  })

  it('drawn up in bites it is put together when all of it is there, and says so then', async () => {
    useHouse.getState().load(house())
    const { clip } = extractGroup(useHouse.getState().doc, ALL)
    const placement = placedBy(clipCentre(clip), 0, { x: 0, z: 5 })
    let whole: boolean[] = []
    const onWhole = (now: boolean) => void whole.push(now)
    const built = () => rig.find(isMesh).filter(({ name }) => name === 'held-still').length
    rig = await mountScene(<GroupGhost clip={clip} placement={placement} invalid={false} itself onWhole={onWhole} />)
    expect([built(), whole]).toEqual([0, [false]])
    // It slides meanwhile, which holds nothing up.
    await rig.render(<GroupGhost clip={clip} placement={placedBy(clipCentre(clip), 0, { x: 1, z: 5 })} invalid={false} itself onWhole={onWhole} />)
    for (let i = 0; i < 3; i++) await rig.frame()
    expect(built()).toBeGreaterThan(0)
    expect(whole).toEqual([false, true])
    const [inBites, corners] = [box(), depth().geometry.getAttribute('position').count]
    // A finger that lifts takes it away, and its next press starts again: none of it shows until it is whole again.
    await rig.unmount()
    whole = []
    rig = await mountScene(<GroupGhost clip={clip} placement={placement} invalid={false} itself onWhole={onWhole} />)
    expect(whole).toEqual([false])
    await rig.unmount()
    rig = await mountScene(<GroupGhost clip={clip} placement={placedBy(clipCentre(clip), 0, { x: 1, z: 5 })} invalid={false} itself />)
    expect([inBites, corners]).toEqual([box(), depth().geometry.getAttribute('position').count])
  })

  it('its depth is one mesh of all its solids, without a colour, drawn before them', async () => {
    useHouse.getState().load(house())
    const { clip } = extractGroup(useHouse.getState().doc, ALL.filter(({ kind }) => kind !== 'floor' && kind !== 'furniture'))
    rig = await mountScene(<GroupGhost clip={clip} placement={placedBy(clipCentre(clip), 1, { x: 0, z: 5 })} invalid={false} itself />)
    expect((depth().material as Material).colorWrite).toBe(false)
    expect(meshes().every(({ renderOrder }) => renderOrder > depth().renderOrder)).toBe(true)
    const around = new Box3().setFromObject(depth())
    const { min, max } = around
    expect([...min.toArray(), ...max.toArray()].map((v) => Number(v.toFixed(3)) + 0)).toEqual(box())
    const corners = ({ geometry }: Mesh) => (geometry.index ?? geometry.getAttribute('position')).count
    expect(corners(depth())).toBe(meshes().reduce((sum, mesh) => sum + corners(mesh), 0))
  })
})

describe('a floor and an opening in one that wait', () => {
  const upstairs = (style?: StairStyle): HouseDoc => {
    const doc = docWith({})
    doc.levels.push({ id: 'up', height: 3 })
    const ring = [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 2 }, { x: 0, z: 2 }]
    doc.floors.f = { id: 'f', levelId: 'up', nodes: ring.map(({ x, z }) => ({ x: x * 2, z: z * 2 })), finish: DEFAULT_FINISH.floor('tile'), height: 0, sideFinish: DEFAULT_FINISH.wall() }
    doc.voids.v = { id: 'v', levelId: 'up', nodes: ring, railing: true, railingFinish: DEFAULT_FINISH.steel(), ...(style ? { railingStyle: style } : {}) }
    return doc
  }
  const draw = (clip: ReturnType<typeof extractGroup>['clip'], z: number, invalid = false) => <GroupGhost clip={clip} placement={placedBy(clipCentre(clip), 0, { x: 0, z })} invalid={invalid} itself />
  const geometries = () => meshes().map(({ geometry }) => geometry.uuid)

  it.each([undefined, 'classic'] as const)('are drawn once, with the railing (%s), and a slide or a refusal builds nothing', async (style) => {
    useHouse.getState().load(upstairs(style))
    const { clip } = extractGroup(useHouse.getState().doc, [{ kind: 'floor', id: 'f' }, { kind: 'void', id: 'v' }])
    rig = await mountScene(draw(clip, 0))
    const named = (name: string) => rig.find(isMesh).filter((mesh) => mesh.name === name)
    expect([named('held-floor').length, named('held-void').length]).toEqual([1, 1])
    expect(meshes().length).toBeGreaterThan(3)
    const before = geometries()
    await rig.render(draw(clip, 5))
    expect(geometries()).toEqual(before)
    await rig.render(draw(clip, 5, true))
    const hues = rig.find(isMesh).filter(({ name }) => name.startsWith('held-')).map(({ material }) => (material as MeshStandardMaterial).color.getHex())
    expect(new Set(hues)).toEqual(new Set([new Color(COLOR_INVALID).getHex()]))
    expect(named('held-floor')[0].geometry.uuid).toBe(before.find((id) => id === named('held-floor')[0].geometry.uuid))
  })
})
