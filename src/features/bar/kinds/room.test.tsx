// v57 (SPEC v57 rule 19): a room in the bar: its name and its colours; its walls make it, so there is nothing to turn, repeat or duplicate.
import { beforeEach, describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID } from '../../../core/constants'
import { setPartColor } from '../../../core/finishEdit'
import { useHouse } from '../../../core/store'
import type { RoomSelection } from '../../../core/types'
import { nameRoom } from '../../rooms/roomLabels'
import { docWith } from '../../walls/testDocs'
import { barThing } from '../barThing'
import { coloursOf } from '../colours'
import { SelectionBar } from '../SelectionBar'
import { markup, names, open } from '../testBar'
import { room } from './room'

const AT: RoomSelection = { kind: 'room', id: 'x', levelId: GROUND_LEVEL_ID, at: { x: 0, z: 0 } }
const bar = () => markup(<SelectionBar />)
const doc = () => useHouse.getState().doc
const colours = () => coloursOf(doc(), barThing()!, {}).map(({ label }) => label)
const house = () => docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] })
const putBack = () => /<button[^>]*aria-label="Put its colours back"[^>]*>/.exec(bar())![0]

beforeEach(() => open(house(), AT))

describe('a room in the bar', () => {
  it('has its name to type, its colours, one of the six icons and More', () => {
    expect(names(bar())).toEqual(['Put its colours back', 'Colour: Floor', 'More'])
    expect(bar()).toContain('aria-label="Room name"')
  })

  it('has a ceiling where a storey is over it', () => {
    expect(colours()).toEqual(['Floor'])
    const made = house()
    made.levels.push({ id: 'up', height: 3 })
    open(made, AT)
    expect(colours()).toEqual(['Floor', 'Ceiling'])
  })

  it('puts its colours back, which is greyed while there are none of its own', () => {
    expect(putBack()).toContain('disabled')
    // Why, in words under the bar: a tooltip does not open on a grey button.
    expect(bar()).toContain('<p>Nothing to put back</p>')
    setPartColor(coloursOf(doc(), barThing()!, {})[0].part, 'forest')
    expect(Object.keys(doc().rooms)).toEqual(['x'])
    expect(putBack()).not.toContain('disabled')
    expect(bar()).not.toContain('Nothing to put back')
    room.thing!.deletes!.run(['x'])
    expect(doc().rooms).toEqual({})
    expect(useHouse.getState().past.map(({ label }) => label).at(-1)).toBe('Reset room')
  })

  it('stays when it is named, though the house keeps nothing else of it', () => {
    nameRoom(AT, 'Kitchen')
    expect(barThing()).toMatchObject({ kind: 'room', id: 'x' })
    useHouse.getState().undo()
    expect(barThing()).toMatchObject({ kind: 'room', id: 'x' })
  })

  it('says where it is by its corners, for it has no mesh of its own', () => {
    const corners = room.thing!.outline!(doc(), 'x').map(({ x, z }) => `${x},${z}`)
    expect(corners.sort()).toEqual(['-2,-2', '-2,2', '2,-2', '2,2'])
    // One no longer there, and one that is not selected, has none.
    expect(room.thing!.outline!(docWith({}), 'x')).toEqual([])
    expect(room.thing!.outline!(doc(), 'other')).toEqual([])
  })
})
