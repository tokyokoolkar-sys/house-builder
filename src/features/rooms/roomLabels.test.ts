import { beforeEach, describe, expect, it } from 'vitest'
import { pointInPolygon } from '../../core/geometry'
import { useHouse } from '../../core/store'
import type { HouseDoc, RoomLabel, RoomSelection } from '../../core/types'
import { roomsFor } from '../walls/useRooms'
import { at, docWith, wall } from '../walls/testDocs'
import { roomAt, roomSelectionAt } from './roomFinish'
import { labelFor, labelPoint, nameRoom, selectedName } from './roomLabels'

/** An 8 x 4 room with nothing inside. */
const room = (): HouseDoc => docWith({ n: [0, 0, 8, 0], e: [8, 0, 8, 4], s: [8, 4, 0, 4], w: [0, 4, 0, 0] })
const label = (id: string, x: number, z: number, name = 'Living', levelId = 'ground'): RoomLabel => ({ id, levelId, at: at(x, z), name })
const roomOf = (doc: HouseDoc, x: number, z: number) => roomAt(roomsFor(doc, 'ground'), at(x, z))!

describe('labelFor (SPEC v22 N1)', () => {
  it('is the label whose point lies in the room; the first by id when there are several', () => {
    const doc = room()
    doc.roomLabels.b = label('b', 6, 1, 'Second')
    doc.roomLabels.a = label('a', 1, 1, 'First')
    expect(labelFor(doc, 'ground', roomOf(doc, 4, 2))?.name).toBe('First')
  })

  it('stays with the part holding its point when a wall splits the room; the other part has no name', () => {
    const doc = room()
    doc.roomLabels.a = label('a', 1, 1)
    doc.walls.mid = wall('mid', [4, 0, 4, 4])
    expect(labelFor(doc, 'ground', roomOf(doc, 1, 1))?.id).toBe('a')
    expect(labelFor(doc, 'ground', roomOf(doc, 6, 1))).toBeUndefined()
  })

  it('ignores a label on another level, and keeps one that lies in no room', () => {
    const doc = room()
    doc.levels.push({ id: 'l1', height: 3 })
    doc.roomLabels.a = label('a', 1, 1, 'Up', 'l1')
    doc.roomLabels.b = label('b', 20, 20, 'Nowhere')
    expect(labelFor(doc, 'ground', roomOf(doc, 1, 1))).toBeUndefined()
    expect(Object.keys(doc.roomLabels)).toEqual(['a', 'b'])
  })
})

describe('labelPoint (SPEC v22 N2)', () => {
  it("is the label's point when the room has one", () => {
    const doc = room()
    const rooms = roomsFor(doc, 'ground')
    expect(labelPoint(rooms[0], rooms, label('a', 1, 3))).toEqual(at(1, 3))
  })

  it('is near the middle of a plain room, and inside an L-shaped one, out of a nested room', () => {
    const plain = room()
    const p = labelPoint(roomsFor(plain, 'ground')[0], roomsFor(plain, 'ground'))
    expect(p.x).toBeCloseTo(4, 1)
    expect(p.z).toBeCloseTo(2, 1)
    const l = docWith({ a: [0, 0, 6, 0], b: [6, 0, 6, 1], c: [6, 1, 1, 1], d: [1, 1, 1, 6], e: [1, 6, 0, 6], f: [0, 6, 0, 0] })
    const lRooms = roomsFor(l, 'ground')
    // The L's centroid lies outside it, in the missing corner.
    expect(pointInPolygon(labelPoint(lRooms[0], lRooms), lRooms[0].polygon)).toBe(true)
    const nested = docWith({ n: [0, 0, 8, 0], e: [8, 0, 8, 8], s: [8, 8, 0, 8], w: [0, 8, 0, 0], i1: [2, 2, 6, 2], i2: [6, 2, 6, 6], i3: [6, 6, 2, 6], i4: [2, 6, 2, 2] })
    const rooms = roomsFor(nested, 'ground')
    const outer = roomOf(nested, 1, 1)
    expect(roomAt(rooms, labelPoint(outer, rooms))?.id).toBe(outer.id)
  })
})

describe('naming a room from its card', () => {
  const doc = () => useHouse.getState().doc
  const select = (x: number, z: number): RoomSelection => roomSelectionAt(doc(), 'ground', at(x, z))!

  beforeEach(() => {
    const house = room()
    house.walls.mid = wall('mid', [4, 0, 4, 4])
    useHouse.getState().load(house)
  })

  it('pins a new label at the selection point, one undo step, and never a finish', () => {
    expect(nameRoom(select(1, 1), '  Kitchen ')).toBe(true)
    expect(Object.values(doc().roomLabels)).toEqual([expect.objectContaining({ levelId: 'ground', at: at(1, 1), name: 'Kitchen' })])
    expect(doc().rooms).toEqual({})
    expect(selectedName(doc(), select(2, 3))).toBe('Kitchen')
    expect(selectedName(doc(), select(6, 1))).toBe('')
    expect(useHouse.getState().past).toHaveLength(1)
    useHouse.getState().undo()
    expect(doc().roomLabels).toEqual({})
  })

  it('renames the label already there, does nothing for the same name, and an empty name removes it', () => {
    nameRoom(select(1, 1), 'Kitchen')
    const [id] = Object.keys(doc().roomLabels)
    expect(nameRoom(select(3, 3), 'Dining')).toBe(true)
    expect(Object.keys(doc().roomLabels)).toEqual([id])
    expect(doc().roomLabels[id]).toMatchObject({ at: at(1, 1), name: 'Dining' })
    expect(nameRoom(select(3, 3), ' Dining')).toBe(false)
    expect(nameRoom(select(3, 3), '   ')).toBe(true)
    expect(doc().roomLabels).toEqual({})
    expect(useHouse.getState().past).toHaveLength(3)
  })

  it('with the dividing wall gone, clearing the room removes both labels in it, and naming keeps only the shown one', () => {
    nameRoom(select(1, 1), 'Kitchen')
    nameRoom(select(6, 1), 'Dining')
    useHouse.getState().commit('Remove wall', (draft) => void delete draft.walls.mid)
    const past = useHouse.getState().past.length
    expect(Object.keys(doc().roomLabels)).toHaveLength(2)
    const shown = selectedName(doc(), select(6, 1))
    expect(nameRoom(select(6, 1), 'Living')).toBe(true)
    expect(Object.values(doc().roomLabels).map((l) => l.name)).toEqual(['Living'])
    expect(useHouse.getState().past).toHaveLength(past + 1)
    useHouse.getState().undo()
    expect(Object.keys(doc().roomLabels)).toHaveLength(2)
    expect(selectedName(doc(), select(6, 1))).toBe(shown)
    expect(nameRoom(select(6, 1), '')).toBe(true)
    expect(doc().roomLabels).toEqual({})
    expect(selectedName(doc(), select(1, 1))).toBe('')
    expect(useHouse.getState().past).toHaveLength(past + 1)
  })

  it('clips a long name to 40 characters', () => {
    nameRoom(select(1, 1), 'y'.repeat(50))
    expect(Object.values(doc().roomLabels)[0].name).toBe('y'.repeat(40))
  })
})
