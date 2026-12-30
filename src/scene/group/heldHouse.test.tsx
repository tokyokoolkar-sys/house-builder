// SPEC v57 rule 8: a group that waits is the house's own walls and openings: joined, cut and as high as they are once they have landed.
import { Box3, type BufferGeometry, type Material, type Mesh, type MeshStandardMaterial, Vector3, type Object3D } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { extractGroup, insertClip } from '../../core/group'
import { clipCentre } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { DOOR_SPECS } from '../../features/bar/partPictures'
import { METALS } from '../../features/openings/handles'
import { OpeningMeshes } from '../../features/openings/OpeningMeshes'
import { newRoof } from '../../features/roofs/room'
import { toolChoices } from '../../features/roofs/toolChoices'
import { addOpening, docWith } from '../../features/walls/testDocs'
import { isMesh, mountScene, type Rig } from '../../features/walls/testRig'
import { WallMeshes } from '../../features/walls/WallMeshes'
import { GroupGhost } from '../GroupGhost'
import { placedBy } from '../placing/offset'

let rig: Rig
afterEach(() => rig.unmount())

const STEEL = METALS.steel.slice(1)
type Seen = Record<string, { corners: number; box: number[] }>
const isDrawn = (object: Object3D): boolean => object.visible && (!object.parent || isDrawn(object.parent))
const mm = (box: Box3) => [...box.min.toArray(), ...box.max.toArray()].map((v) => Math.round(v * 1000) + 0)
/** What is drawn, by its colour: how many corners, and the box around them. `stands`: without the panes, which are left out of what waits. */
function seen(stands = false): Seen {
  const all = new Map<string, { corners: number; box: Box3 }>()
  const point = new Vector3()
  for (const { material, geometry, name, matrixWorld } of rig.find(isMesh).filter(isDrawn) as Mesh<BufferGeometry, Material | Material[]>[]) {
    if (name === 'held-roof') continue
    const [position, { index }] = [geometry.getAttribute('position'), geometry]
    const corners = (index ?? position).count
    const parts = Array.isArray(material) ? geometry.groups.map(({ start, count, materialIndex }) => ({ start, count, one: material[materialIndex!] })) : [{ start: 0, count: corners, one: material }]
    for (const { start, count, one } of parts) {
      if (!(one as MeshStandardMaterial).isMeshStandardMaterial || (stands && one.transparent)) continue
      const key = (one as MeshStandardMaterial).color.getHexString()
      const had = all.get(key) ?? { corners: 0, box: new Box3() }
      all.set(key, had)
      had.corners += count
      for (let i = start; i < start + count; i++) had.box.expandByPoint(point.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(matrixWorld))
    }
  }
  return Object.fromEntries([...all].map(([key, { corners, box }]) => [key, { corners, box: mm(box) }]))
}

/** All walls and roofs of the house copied: as they wait over a house without them, and as they are once they stand there. */
async function waitsAndLands(doc: HouseDoc, levels?: Record<Id, Id>) {
  useHouse.getState().load(doc)
  const { doc: loaded } = useHouse.getState()
  const picked: Selection[] = [...Object.keys(loaded.walls).map((id) => ({ kind: 'wall' as const, id })), ...Object.keys(loaded.roofs).map((id) => ({ kind: 'roof' as const, id }))]
  const { clip } = extractGroup(loaded, picked)
  const placement = placedBy(clipCentre(clip), 1, { x: 0, z: 5 })
  const empty = { ...loaded, walls: {}, openings: {}, roofs: {} }
  const landed = insertClip(empty, clip, placement, { freshIds: true, levels })
  if ('error' in landed) throw new Error(landed.error)
  useHouse.getState().load(empty)
  rig = await mountScene(<GroupGhost clip={clip} placement={placement} levels={levels} invalid={false} itself />)
  const waits = seen()
  await rig.unmount()
  useHouse.getState().load(landed.doc)
  useUI.getState().setActiveLevel(landed.doc.levels.at(-1)!.id)
  rig = await mountScene(
    <>
      <WallMeshes />
      <OpeningMeshes />
    </>,
  )
  return { waits, lands: seen(true) }
}

const twoStoreys = (doc: HouseDoc): HouseDoc => {
  doc.levels.push({ id: 'up', height: 3 })
  return doc
}
const slider = (doc: HouseDoc, id: Id, wallId: Id, offset: number, size: { width: number; height: number }) =>
  Object.assign(addOpening(doc, id, wallId, offset).openings[id], structuredClone(DOOR_SPECS.glass), size)

describe('what waits is what lands', () => {
  it.each<[string, boolean, () => HouseDoc]>([
    ['glass that turns a corner: a window, not two sliding doors', false, () => {
      const doc = docWith({ w: [0, 0, 4, 0], s: [4, 0, 4, 4] })
      slider(doc, 'a', 'w', 3.1, { width: 1.8, height: 2.1 })
      slider(doc, 'b', 's', 0.9, { width: 1.8, height: 2.1 })
      return doc
    }],
    ['high glass in a wall through two storeys: it slides', true, () => {
      const doc = twoStoreys(docWith({ w: [0, 0, 5, 0] }))
      doc.walls.w.heightTo = 'up'
      slider(doc, 'a', 'w', 2.5, { width: 2, height: 3.2 })
      return doc
    }],
    ['a sliding door in a wall that bends', true, () => {
      const doc = docWith({ w: [0, 0, 5, 0] })
      doc.walls.w.bulge = 0.3
      slider(doc, 'a', 'w', 2.5, { width: 2, height: 2.1 })
      return doc
    }],
    ['a low wall', false, () => {
      const doc = docWith({ w: [0, 0, 4, 0] })
      doc.walls.w.low = 1.2
      return doc
    }],
    ['a wall of its own height, over its storey', false, () => {
      const doc = twoStoreys(docWith({ w: [0, 0, 4, 0], s: [4, 0, 4, 4] }))
      doc.walls.w.height = 4.5
      return doc
    }],
    ['walls that meet at a slant and in a T', false, () => docWith({ w: [0, 0, 4, 0], s: [4, 0, 6, 2], t: [4, 0, 4, -3], u: [0, 0, 0, 3] })],
    ['a window over the joint of two walls', false, () => {
      const doc = docWith({ w: [0, 0, 4, 0], s: [4, 0, 8, 0] })
      addOpening(doc, 'a', 'w', 3.8, 'windowSmall')
      return doc
    }],
    ['walls up to their roof', false, () => {
      const doc = docWith({ w: [0, 0, 4, 0], s: [4, 0, 4, 3], t: [4, 3, 0, 3], u: [0, 3, 0, 0] })
      for (const id of ['s', 'u']) doc.walls[id].toRoof = true
      const [{ id }] = doc.levels
      doc.roofs.r = { ...newRoof('r', { nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }, { x: 0, z: 3 }], bulges: [0, 0, 0, 0] }, { ...toolChoices(), style: 'gable', levelId: id }) }
      return doc
    }],
  ])('%s', async (_, slides, house) => {
    const { waits, lands } = await waitsAndLands(house())
    expect(Object.keys(waits)).not.toEqual([])
    expect(waits).toEqual(lands)
    expect([STEEL in waits, STEEL in lands]).toEqual([slides, slides])
  })

  it('put a storey higher, a wall that rose to that storey is as high as it will be there', async () => {
    const doc = twoStoreys(docWith({ w: [0, 0, 4, 0] }))
    doc.walls.w.heightTo = 'up'
    const { waits, lands } = await waitsAndLands(doc, { [doc.levels[0].id]: 'up' })
    const top = (all: Seen) => Math.max(...Object.values(all).map(({ box }) => box[4]))
    expect(top(waits)).toBe(top(lands))
  })
})
