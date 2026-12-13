// v26 item 7: load ignores anything that is not a house, so no level subscriber meets an undefined levels list.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from './doc'
import { useHouse } from './store'

beforeEach(() => {
  useHouse.setState({ doc: emptyDoc(), past: [], future: [], canUndo: false, canRedo: false } as never)
})
afterEach(() => vi.restoreAllMocks())

describe('load of something that is not a house', () => {
  it.each([
    ['undefined', undefined],
    ['null', null],
    ['an object with no levels', { walls: {} }],
    ['an empty levels list', { ...emptyDoc(), levels: [] }],
    ['levels that is not a list', { ...emptyDoc(), levels: 'ground' }],
  ])('ignores %s: the doc stays, and one warning is logged', (_name, value) => {
    const before = useHouse.getState().doc
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(() => useHouse.getState().load(value as never)).not.toThrow()
    expect(useHouse.getState().doc).toBe(before)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('still loads a house, clearing the history', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const house = { ...emptyDoc(), site: { latitude: 40, north: 90 } }
    useHouse.getState().load(house)
    expect(useHouse.getState().doc.site).toEqual({ latitude: 40, north: 90 })
    expect(useHouse.getState().past).toHaveLength(0)
    expect(warn).not.toHaveBeenCalled()
  })
})
