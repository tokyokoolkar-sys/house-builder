import { beforeEach, describe, expect, it } from 'vitest'
import { setPartColor, setPartKind } from '../../core/finishEdit'
import { handleKeyDown } from '../../core/keyboard'
import { useHouse } from '../../core/store'
import type { RoomSelection } from '../../core/types'
import { useUI } from '../../core/ui'
import { thingRecord } from '../bar/kinds'
import { docWith } from '../walls/testDocs'
import { resetRooms, roomPart } from './roomEdit'
import { roomSelectionAt } from './roomFinish'

/** An 8 × 4 house split into a west and an east room. */
const load = () =>
  useHouse.getState().load(docWith({ n: [0, 0, 8, 0], e: [8, 0, 8, 4], s: [8, 4, 0, 4], w: [0, 4, 0, 0], mid: [4, 0, 4, 4] }))

const labels = () => useHouse.getState().past.map((entry) => entry.label)
const rooms = () => Object.values(useHouse.getState().doc.rooms)
const select = (x: number, z: number): RoomSelection => {
  const selection = roomSelectionAt(useHouse.getState().doc, 'ground', { x, z })!
  useUI.getState().setSelection(selection)
  return selection
}

beforeEach(() => {
  load()
  useUI.getState().setSelection(null)
})

describe('a room’s first edit', () => {
  it('pins a finish at the clicked point in the same commit, the other part at its default', () => {
    const selection = select(1, 1)
    expect(rooms()).toEqual([])
    expect(setPartKind(roomPart(selection, 'floor'), 'carpet')).toBe(true)
    expect(rooms()).toEqual([
      {
        id: selection.id,
        levelId: 'ground',
        at: { x: 1, z: 1 },
        floor: { kind: 'carpet', color: '#a99f91' },
        ceiling: { kind: 'plaster', color: 'chalk' },
      },
    ])
    expect(labels()).toEqual(['Room floor finish'])
    useHouse.getState().undo()
    expect(rooms()).toEqual([])
  })

  it('is only changed by the second', () => {
    const selection = select(1, 1)
    setPartKind(roomPart(selection, 'floor'), 'tile')
    setPartColor(roomPart(selection, 'ceiling'), 'sky')
    expect(rooms()).toHaveLength(1)
    expect(rooms()[0].floor.kind).toBe('tile')
    expect(rooms()[0].ceiling.color).toBe('sky')
    expect(labels()).toEqual(['Room floor finish', 'Room ceiling colour'])
  })

  it('commits nothing for the default it already has', () => {
    const selection = select(1, 1)
    expect(setPartKind(roomPart(selection, 'floor'), 'oak')).toBe(false)
    expect(rooms()).toEqual([])
    expect(labels()).toEqual([])
  })

  it('does nothing once no room contains the point', () => {
    const selection = select(1, 1)
    useHouse.getState().commit('Delete wall', (draft) => void delete draft.walls.mid)
    useHouse.getState().commit('Delete wall', (draft) => void delete draft.walls.n)
    expect(setPartKind(roomPart(selection, 'floor'), 'tile')).toBe(false)
    expect(rooms()).toEqual([])
  })
})

describe('Delete on a room', () => {
  const press = () => handleKeyDown({ key: 'Delete', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false, target: null, preventDefault: () => {} })

  it('resets a finished room in one commit', () => {
    const selection = select(1, 1)
    setPartKind(roomPart(selection, 'floor'), 'tile')
    press()
    expect(rooms()).toEqual([])
    expect(labels()).toEqual(['Room floor finish', 'Reset room'])
    expect(useUI.getState().selection).toBeNull()
  })

  it('does nothing for a room without a finish', () => {
    select(1, 1)
    press()
    expect(labels()).toEqual([])
    expect(useUI.getState().selection?.kind).toBe('room')
    expect(resetRooms(useUI.getState().selection!.id)).toBe(false)
  })
})

// v57: a room without a colour has no record in the house, and is there as long as its walls close it.
describe('a selected room', () => {
  const selected = () => useUI.getState().selection?.kind ?? null
  const house = () => useHouse.getState()

  it.each([['without a colour', false], ['with one', true]])('%s goes with the walls that close it, by a delete and by an undo', (_which, coloured) => {
    const selection = select(1, 1)
    if (coloured) setPartKind(roomPart(selection, 'floor'), 'tile')
    house().commit('Delete wall', (draft) => void delete draft.walls.mid)
    // Still a closed room, of the two.
    expect(selected()).toBe('room')
    house().commit('Delete wall', (draft) => void delete draft.walls.n)
    expect(selected()).toBeNull()
  })

  it('goes when the drawing of its walls is undone', () => {
    house().load(docWith({}))
    house().commit('Draw room', (draft) => void Object.assign(draft.walls, docWith({ n: [0, 0, 4, 0], e: [4, 0, 4, 4], s: [4, 4, 0, 4], w: [0, 4, 0, 0] }).walls))
    select(1, 1)
    expect(selected()).toBe('room')
    house().undo()
    expect(selected()).toBeNull()
  })

  it('stays with every other change, and when its first colour is undone', () => {
    const selection = select(1, 1)
    house().commit('Thickness', (draft) => void (draft.walls.mid.thickness = 0.3))
    expect(selected()).toBe('room')
    setPartKind(roomPart(selection, 'floor'), 'tile')
    expect(selected()).toBe('room')
  })
})

describe('the rooms feature', () => {
  it('offers the Room card', () => {
    expect(thingRecord('room')?.deletes).toBeDefined()
  })
})
