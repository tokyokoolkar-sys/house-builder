// v57 (SPEC v57 rule 9): the next wall is as the last one was drawn or changed, kept in this browser and never in the house.
import { beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { docWith } from './testDocs'
import { setWallThickness } from './thickness'
import { readWallSettings, useWallSettings } from './wallSettings'

const FIRST = { look: 'wall', thickness: 0.15, drawOn: 'centre' }

beforeEach(() => {
  useWallSettings.setState(useWallSettings.getInitialState())
  useHouse.getState().load(docWith({ w: [0, 0, 4, 0] }))
})

describe('what is kept', () => {
  it('is read back as it was', () => {
    const kept = { look: 'low', thickness: 0.3, drawOn: 'left' }
    expect(readWallSettings(JSON.stringify(kept))).toEqual(kept)
  })

  it.each([null, '', '[', 'null', '3', '{"look":"round","thickness":"thick","drawOn":7}', '{"thickness":9}', '{"thickness":-1}'])('says nothing sensible: %s', (text) => {
    expect(readWallSettings(text)).toEqual(FIRST)
  })

  it('keeps what of it is sensible', () => {
    expect(readWallSettings('{"look":"curve","thickness":99}')).toEqual({ ...FIRST, look: 'curve' })
  })
})

describe('the thickness', () => {
  it('is the one that was set last by hand', () => {
    setWallThickness('w', 0.3)
    expect(useWallSettings.getState().thickness).toBe(0.3)
  })

  it.each([[['w', 'v']], [['v', 'w']]])('of several is that of the one the number stands on, the one selected last: %j', (ids) => {
    const house = docWith({ w: [0, 0, 4, 0], v: [0, 4, 4, 4] })
    house.walls.w.thickness = 0.1
    house.walls.v.thickness = 0.4
    useHouse.getState().load(house)
    useUI.getState().setSelected(ids.map((id) => ({ kind: 'wall', id })))
    setWallThickness(ids, (own) => own + 0.05)
    expect(useWallSettings.getState().thickness).toBeCloseTo(ids[1] === 'w' ? 0.15 : 0.45)
  })

  it('does not come back with an undo or a redo, nor from a house that is opened', () => {
    setWallThickness('w', 0.3)
    useHouse.getState().undo()
    expect(useWallSettings.getState().thickness).toBe(0.3)
    useWallSettings.setState({ thickness: 0.2 })
    useHouse.getState().redo()
    expect(useHouse.getState().doc.walls.w.thickness).toBe(0.3)
    expect(useWallSettings.getState().thickness).toBe(0.2)
    // A change after an undo is a hand's, though nothing is left to do again.
    useHouse.getState().undo()
    setWallThickness('w', 0.35)
    expect(useWallSettings.getState().thickness).toBe(0.35)
    setWallThickness('w', 0.3)
    const other = docWith({ w: [0, 0, 4, 0] })
    other.walls.w.thickness = 0.5
    useHouse.getState().load(other)
    expect(useWallSettings.getState().thickness).toBe(0.3)
  })
})
