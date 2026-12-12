import { afterEach, describe, expect, it } from 'vitest'
import { addHeld, pickHeld, useStickyKeys } from './stickyKeys'
import { useUI } from './ui'

afterEach(() => {
  useStickyKeys.setState({ add: false, pick: false })
  useUI.setState({ tool: 'select' })
})

describe('sticky Shift and Alt (SPEC v20 20c rule 4)', () => {
  it('reads Shift and Alt as the keys do, with the toggles off', () => {
    expect(addHeld({ shiftKey: false })).toBe(false)
    expect(addHeld({ shiftKey: true })).toBe(true)
    expect(pickHeld({ altKey: false })).toBe(false)
    expect(pickHeld({ altKey: true })).toBe(true)
  })

  it('holds Shift and Alt on while their toggles are on, until they are turned off', () => {
    useStickyKeys.getState().setAdd(true)
    useStickyKeys.getState().setPick(true)
    expect(addHeld({ shiftKey: false })).toBe(true)
    expect(pickHeld({ altKey: false })).toBe(true)
    useStickyKeys.getState().setAdd(false)
    expect(addHeld({ shiftKey: false })).toBe(false)
    expect(pickHeld({ altKey: false })).toBe(true)
  })

  it('turns both toggles off when the tool changes', () => {
    useUI.setState({ tool: 'paint' })
    useStickyKeys.getState().setAdd(true)
    useStickyKeys.getState().setPick(true)
    useUI.setState({ tool: 'select' })
    expect(useStickyKeys.getState()).toMatchObject({ add: false, pick: false })
  })
})
