import { beforeEach, describe, expect, it } from 'vitest'
import type { HouseDoc, RoomFinish } from '../../core/types'
import { useUI } from '../../core/ui'
import { roomsFor } from '../walls/useRooms'
import { at, docWith } from '../walls/testDocs'
import { roomAt, roomFinishFor, roomSelectionAt, selectRoomAt } from './roomFinish'

/** An 8 × 4 house split by a wall at x = 4 into a west and an east room. */
const house = (): HouseDoc =>
  docWith({ n: [0, 0, 8, 0], e: [8, 0, 8, 4], s: [8, 4, 0, 4], w: [0, 4, 0, 0], mid: [4, 0, 4, 4] })

const pinned = (id: string, x: number, z: number, levelId = 'ground'): RoomFinish => ({
  id,
  levelId,
  at: at(x, z),
  floor: { kind: 'carpet', color: 'rose' },
  ceiling: { kind: 'plaster', color: 'sky' },
})

const westRoom = (doc: HouseDoc) => roomAt(roomsFor(doc, 'ground'), at(1, 1))!
const eastRoom = (doc: HouseDoc) => roomAt(roomsFor(doc, 'ground'), at(6, 1))!

describe('roomAt', () => {
  it('finds the room under the point, and none outside every room', () => {
    const doc = house()
    expect(westRoom(doc)).toBeDefined()
    expect(eastRoom(doc).id).not.toBe(westRoom(doc).id)
    expect(roomAt(roomsFor(doc, 'ground'), at(10, 1))).toBeUndefined()
  })

  it('takes the inner room when rooms nest', () => {
    const doc = docWith({
      n: [0, 0, 8, 0],
      e: [8, 0, 8, 8],
      s: [8, 8, 0, 8],
      w: [0, 8, 0, 0],
      in1: [3, 3, 5, 3],
      in2: [5, 3, 5, 5],
      in3: [5, 5, 3, 5],
      in4: [3, 5, 3, 3],
    })
    const rooms = roomsFor(doc, 'ground')
    expect(rooms).toHaveLength(2)
    const inner = roomAt(rooms, at(4, 4))!
    expect(inner.wallIds.sort()).toEqual(['in1', 'in2', 'in3', 'in4'])
    expect(roomAt(rooms, at(1, 1))!.id).not.toBe(inner.id)
  })
})

describe('roomFinishFor', () => {
  it('is the finish pinned in that room, and none in a room without one', () => {
    const doc = house()
    doc.rooms.a = pinned('a', 2, 2)
    expect(roomFinishFor(doc, 'ground', westRoom(doc))).toBe(doc.rooms.a)
    expect(roomFinishFor(doc, 'ground', eastRoom(doc))).toBeUndefined()
  })

  it('ignores a finish pinned on another level or where no room is', () => {
    const doc = house()
    doc.levels.push({ id: 'l1', height: 3 })
    doc.rooms.up = pinned('up', 2, 2, 'l1')
    doc.rooms.out = pinned('out', 20, 20)
    expect(roomFinishFor(doc, 'ground', westRoom(doc))).toBeUndefined()
  })

  it('takes the first in doc order when two points fall in one room', () => {
    const doc = house()
    doc.rooms.first = pinned('first', 1, 1)
    doc.rooms.second = pinned('second', 3, 3)
    expect(roomFinishFor(doc, 'ground', westRoom(doc))?.id).toBe('first')
  })
})

describe('roomSelectionAt', () => {
  it('names the finish already pinned in the room, at its own point', () => {
    const doc = house()
    doc.rooms.a = pinned('a', 2, 2)
    expect(roomSelectionAt(doc, 'ground', at(3, 1))).toEqual({ kind: 'room', id: 'a', levelId: 'ground', at: at(2, 2) })
  })

  it('gives a fresh id pinned at the click when the room has no finish yet', () => {
    const selection = roomSelectionAt(house(), 'ground', at(6, 1))!
    expect(selection).toMatchObject({ kind: 'room', levelId: 'ground', at: at(6, 1) })
    expect(selection.id).toMatch(/\w{8}-/)
  })

  it('is undefined outside every room', () => {
    expect(roomSelectionAt(house(), 'ground', at(-3, 1))).toBeUndefined()
  })
})

describe('selectRoomAt', () => {
  beforeEach(() => useUI.setState({ selection: { kind: 'wall', id: 'n' } }))

  it('selects the room under the point', () => {
    selectRoomAt(house(), 'ground', at(6, 1))
    expect(useUI.getState().selection).toMatchObject({ kind: 'room', levelId: 'ground' })
  })

  it('clears the selection where there is no room', () => {
    selectRoomAt(house(), 'ground', at(-3, 1))
    expect(useUI.getState().selection).toBeNull()
  })
})
