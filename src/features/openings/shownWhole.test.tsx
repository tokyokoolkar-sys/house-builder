// An opening shows wherever its wall is drawn whole: in the copies of a repeat, and up in the gable of a wall that rises to its roof.
import type { Object3D } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { newRoof } from '../roofs/room'
import { toolChoices } from '../roofs/toolChoices'
import { cutHeight } from '../walls/cutStore'
import { addOpening, docWith } from '../walls/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { houseView } from '../../core/view'
import { OpeningMeshes } from './OpeningMeshes'
import { standingProblems } from './stand'

let rig: Rig | undefined
afterEach(async () => {
  await rig?.unmount()
  rig = undefined
  useUI.setState({ cutaway: 'up' })
})

const isDrawn = (object: Object3D): boolean => object.visible && (!object.parent || isDrawn(object.parent))
/** the openings of which something is drawn */
async function shownOf(doc: HouseDoc): Promise<string[]> {
  useHouse.getState().load(doc)
  rig = await mountScene(<OpeningMeshes />)
  const shown = new Set<string>()
  for (const mesh of rig.find(isMesh)) {
    let at: Object3D | null = mesh
    while (at && at.userData.pick?.selection?.kind !== 'opening') at = at.parent
    if (at && isDrawn(mesh)) shown.add(at.userData.pick.selection.id)
  }
  return [...shown].sort()
}

/** a wall with a door, three times */
function thrice(change: (doc: HouseDoc) => void = () => {}): HouseDoc {
  const doc = addOpening(docWith({ w: [0, 0, 4, 0] }), 'a', 'w', 2)
  doc.repeats.r = { id: 'r', members: [{ kind: 'wall', id: 'w' }], along: { x: 0, y: 0, z: 2 }, count: 3 }
  change(doc)
  return doc
}

describe('the openings of a repeated wall', () => {
  it('show in every copy, and go with their walls when those are cut', async () => {
    const all = Object.keys(houseView(thrice()).openings).sort()
    expect(all).toHaveLength(3)
    expect(await shownOf(thrice())).toEqual(all)
    await rig!.unmount()
    useUI.setState({ cutaway: 'down' })
    expect(await shownOf(thrice())).toEqual([])
  })

  it('and a copy is as high as its wall: a low one, and one that rises past its storey', () => {
    for (const [change, high] of [[(doc: HouseDoc) => void (doc.walls.w.low = 1.2), 1.2], [(doc: HouseDoc) => void (doc.levels.push({ id: 'up', height: 3 }), (doc.walls.w.height = 4.5)), 4.5]] as const) {
      useHouse.getState().load(thrice(change))
      const { walls } = houseView(useHouse.getState().doc)
      expect(Object.keys(walls).map(cutHeight)).toEqual([high, high, high])
    }
  })
})

describe('an opening in a wall up to its roof', () => {
  /** a gable end 6 m wide, with a door so high in its middle */
  function gable(height: number, pitch = 40): HouseDoc {
    const doc = docWith({ w: [0, 0, 4, 0], s: [4, 0, 4, 6], t: [4, 6, 0, 6], u: [0, 6, 0, 0] })
    doc.walls.s.toRoof = true
    const [{ id }] = doc.levels
    const nodes = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 6 }, { x: 0, z: 6 }]
    doc.roofs.r = { ...newRoof('r', { nodes, bulges: [0, 0, 0, 0] }, { ...toolChoices(), style: 'gable', levelId: id }), pitchDeg: pitch, pitchDegB: pitch, ridgeAlongFirstEdge: true }
    Object.assign(addOpening(doc, 'a', 's', 3).openings.a, { width: 1, height, sill: 0 })
    return doc
  }

  it('shows though it is higher than its storey, as high as it may be placed there; with its wall cut it goes', async () => {
    expect(await shownOf(gable(4))).toEqual(['a'])
    await rig!.unmount()
    useUI.setState({ cutaway: 'down' })
    expect(await shownOf(gable(4))).toEqual([])
  })

  it('is red, and not an empty hole, when the roof or the wall was made too low for it later (SPEC v44 rule 4)', async () => {
    const low = addOpening(docWith({ w: [0, 0, 4, 0] }), 'a', 'w', 2)
    low.walls.w.low = 1.2
    for (const doc of [gable(4, 10), low]) {
      expect([...standingProblems(doc)]).toEqual(['a'])
      expect(await shownOf(doc)).toEqual(['a'])
      await rig!.unmount()
    }
    rig = undefined
  })
})
