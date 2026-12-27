// v55 (SPEC v55 rules 39, 42 and 49): the railing round a drawn opening: none, Plain or in a style.
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import { STYLE_COLOURS } from '../../core/stairStyles'
import { useRailingSettings } from '../railings/railingSettings'
import { house } from './testDocs'
import { addVoid, setVoidLook, voidLookOf } from './voidEdits'

const square = [
  { x: -1, z: -1 },
  { x: 1, z: -1 },
  { x: 1, z: 1 },
  { x: -1, z: 1 },
]
const only = () => Object.values(useHouse.getState().doc.voids)[0]

beforeEach(() => {
  useHouse.getState().load(house())
  useRailingSettings.setState({ look: 'plain-bars', height: 1 })
})

describe('setVoidLook', () => {
  it('is one step to undo for each picture, and none for the one it has', () => {
    addVoid('l1', square)
    const { id } = only()
    const steps = () => useHouse.getState().past.length
    for (const look of ['classic', 'plain', 'glass', 'none', 'plaster', 'none', 'plain'] as const) {
      const before = steps()
      setVoidLook(id, look)
      expect(voidLookOf(only())).toBe(look)
      setVoidLook(id, look)
      expect(steps()).toBe(before + 1)
    }
    expect(only()).not.toHaveProperty('railingStyle')
    expect(only().railingFinish).toEqual(DEFAULT_FINISH.steel())
  })

  it('brings the railing back as it was when it is only switched off and on', () => {
    addVoid('l1', square)
    const { id } = only()
    setVoidLook(id, 'steelWood')
    const styled = only()
    setVoidLook(id, 'none')
    setVoidLook(id, 'steelWood')
    expect(only()).toEqual(styled)
  })
})

describe('a new opening', () => {
  it('takes the style the Railing tool used last, and is Plain for a kind without one', () => {
    useRailingSettings.setState({ look: 'glass', height: 1.2 })
    addVoid('l1', square)
    expect(voidLookOf(only())).toBe('glass')
    expect(only().railingRail).toEqual(STYLE_COLOURS.glass.wood.trim)
    expect(only().railingPicked).toBeUndefined()
    useHouse.getState().load(house())
    useRailingSettings.setState({ look: 'plain-picket', height: 1.2 })
    addVoid('l1', square)
    expect(voidLookOf(only())).toBe('plain')
  })
})
