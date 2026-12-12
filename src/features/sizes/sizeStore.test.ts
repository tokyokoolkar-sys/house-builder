import { beforeEach, describe, expect, it } from 'vitest'
import { currentTypedSize, sizeKey, useTypedSizeStore } from './sizeStore'

beforeEach(() => useTypedSizeStore.getState().clear())

describe('typed size store', () => {
  it('types, edits and clears the text', () => {
    const { type, back } = useTypedSizeStore.getState()
    type('4')
    type('2')
    type('x')
    expect(useTypedSizeStore.getState().text).toBe('42x')
    back()
    expect(useTypedSizeStore.getState().text).toBe('42')
    expect(currentTypedSize()).toEqual({ a: 42 })
  })

  it('Backspace and Escape take a typed size, and fall through when there is none', () => {
    expect(sizeKey('Backspace')).toBe(false)
    expect(sizeKey('Escape')).toBe(false)
    useTypedSizeStore.getState().type('4')
    useTypedSizeStore.getState().type('.')
    expect(sizeKey('Backspace')).toBe(true)
    expect(useTypedSizeStore.getState().text).toBe('4')
    expect(sizeKey('Escape')).toBe(true)
    expect(useTypedSizeStore.getState().text).toBe('')
  })
})
