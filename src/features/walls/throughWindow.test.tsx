// v56 (SPEC v56 rule 6): inside an opening that goes on through more than one storey, nothing of another wall or of a slab.
import { act } from 'react'
import { Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOOR_MAX_HEIGHT, SLAB_THICKNESS, WALL_HEIGHT } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { HouseDoc, Opening } from '../../core/types'
import { useUI } from '../../core/ui'
import { arcLength } from './arc'
import { FloorsLayer } from '../floors/FloorsLayer'
import { insideOpening } from './insideOpening'
import { addOpening, docWith, type Ends } from './testDocs'
import { isMesh, mountScene, type Rig } from './testRig'
import { WallMeshes } from './WallMeshes'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

let rig: Rig | undefined
beforeEach(() => void vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  rig = undefined
  vi.unstubAllGlobals()
})

const ROOM: Record<string, Ends> = { s: [0, 0, 6, 0], e: [6, 0, 6, 4], n: [6, 4, 0, 4], w: [0, 4, 0, 0] }

/** These walls on the ground and those upstairs (their ids after a 'u'), and in the ground's south wall an opening from `from` to `to` up through the floor. */
function house(upstairs: Record<string, Ends>, from: number, to: number, change: Partial<Opening> = {}): HouseDoc {
  const doc = docWith({ ...ROOM, ...Object.fromEntries(Object.entries(upstairs).map(([id, ends]) => [`u${id}`, ends])) })
  doc.levels.push({ id: 'l1', height: WALL_HEIGHT })
  for (const id of Object.keys(upstairs)) doc.walls[`u${id}`].levelId = 'l1'
  addOpening(doc, 'o', 's', (from + to) / 2, 'windowSmall')
  Object.assign(doc.openings.o, { width: to - from, sill: 1, height: WALL_HEIGHT + SLAB_THICKNESS + 0.3, ...change })
  return doc
}

async function inside(doc: HouseDoc): Promise<Record<string, number>> {
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', selection: null, selected: [], cutaway: 'up', activeLevelId: 'l1', toasts: [] })
  rig = await mountScene(
    <>
      <WallMeshes />
      <FloorsLayer />
    </>,
  )
  await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
  return insideOpening(useHouse.getState().doc, 'o', rig.find(isMesh))
}

/** Upstairs a room that ends at x = 4 over the 6 m wall below, square, slanting out or sharp. */
const SQUARE: Record<string, Ends> = { s: [0, 0, 4, 0], e: [4, 0, 4, 4], n: [4, 4, 0, 4], w: [0, 4, 0, 0] }
const SLANT: Record<string, Ends> = { s: [0, 0, 4, 0], e: [4, 0, 6, 3], n: [6, 3, 0, 4], w: [0, 4, 0, 0] }
const SHARP: Record<string, Ends> = { s: [0, 0, 4, 0], e: [4, 0, 1, 3], w: [1, 3, 0, 0] }
/** Upstairs two rooms, the wall between them standing against the long one at x = 4. */
const TWO: Record<string, Ends> = { s: [0, 0, 4, 0], s2: [4, 0, 6, 0], m: [4, 0, 4, 4], e: [6, 0, 6, 4], n: [6, 4, 4, 4], n2: [4, 4, 0, 4], w: [0, 4, 0, 0] }

describe('SPEC v56 rule 6: an opening through more than one storey', () => {
  it('in the middle of its walls: not the ceiling of the room below either', async () => {
    expect(await inside(house(ROOM, 2, 4))).toEqual({})
  })

  it.each([
    ['from a corner', ROOM, 0, 3],
    ['to a corner', ROOM, 3, 6],
    ['from corner to corner', ROOM, 0, 6],
    ['to a corner of the walls upstairs alone', SQUARE, 2, 4],
    ['to just before it', SQUARE, 2, 3.96],
    ['to a slanting corner', SLANT, 2, 4],
    ['to a sharp corner', SHARP, 2, 4],
    ['to where a wall stands against it upstairs', TWO, 2, 4],
    ['to just before that', TWO, 2, 3.95],
  ])('%s: no piece of the wall there, and no edge of a slab', async (_, upstairs, from, to) => {
    expect(await inside(house(upstairs, from, to))).toEqual({})
  })

  it('a bare hole, and one across a curved wall', async () => {
    expect(await inside(house(SQUARE, 2, 4, { fill: 'none' }))).toEqual({})
    await rig!.unmount()
    const bent = house(ROOM, 3, 6)
    for (const id of ['s', 'us']) bent.walls[id].bulge = 0.5
    bent.openings.o.offset = arcLength(bent.walls.s) - 1.5
    expect(await inside(bent)).toEqual({})
  })

  it('a door as tall as they go (rule 18), through the floor in a tall wall', async () => {
    const door = (height: number) => {
      const doc = house({ m: [3, 0, 3, 4], n: [6, 4, 0, 4], e: [6, 0, 6, 4], w: [0, 4, 0, 0] }, 2, 4, { fill: 'door', sill: 0, height })
      doc.walls.s.heightTo = 'l1'
      return doc
    }
    // The floor it stands on runs in under it, as under any door.
    const threshold = await inside(door(2.1))
    await rig!.unmount()
    expect(Object.keys(threshold)).toEqual(['room ground floor'])
    expect(await inside(door(DOOR_MAX_HEIGHT))).toEqual(threshold)
  })

  it('in a tall wall, a wall upstairs that meets it from the side ends at its face', async () => {
    const doc = house({ m: [3, 0, 3, 4], n: [6, 4, 0, 4], e: [6, 0, 6, 4], w: [0, 4, 0, 0] }, 2, 4)
    doc.walls.s.heightTo = 'l1'
    expect(await inside(doc)).toEqual({})
    // It is still there behind the glass, right up to that face; over the opening's head it goes on into the wall as ever.
    const head = 1 + doc.openings.o.height
    const reach = Math.min(...rig!.find(isMesh).flatMap((mesh) => {
      let node: typeof mesh.parent = mesh
      while (node && !node.userData.pick?.selection) node = node.parent
      if (node?.userData.pick.selection.id !== 'um') return []
      const position = mesh.geometry.getAttribute('position')
      return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)).flatMap(({ y, z }) => (y < head - 0.01 ? [z] : []))
    }))
    expect(reach).toBeCloseTo(0.075, 6)
  })

  it('leaves alone what stands in a window one storey high', async () => {
    const found = await inside(house(ROOM, 0, 3, { height: 1.5 }))
    expect(Object.keys(found)).toEqual(['wall w'])
  })
})
