import { describe, expect, it } from 'vitest'
import { fieldValue } from './fieldValue'

describe('fieldValue: what typed text asks for', () => {
  const metres = { min: 2.4, max: 4, step: 0.1 }

  it('reads plain numbers, a comma, and a trailing unit', () => {
    expect(fieldValue('3', metres)).toBe(3)
    expect(fieldValue(' 3.2 ', metres)).toBe(3.2)
    expect(fieldValue('3,2', metres)).toBe(3.2)
    expect(fieldValue('3.2 m', metres)).toBe(3.2)
    expect(fieldValue('35°', { min: 15, max: 60, step: 1 })).toBe(35)
    expect(fieldValue('.5', { min: 0, max: 1, step: 0.05 })).toBe(0.5)
  })

  it('rounds to the step and holds the range', () => {
    expect(fieldValue('3.24', metres)).toBe(3.2)
    expect(fieldValue('9', metres)).toBe(4)
    expect(fieldValue('1', metres)).toBe(2.4)
    expect(fieldValue('-1', { min: -1, max: 1, step: 0.05 })).toBe(-1)
  })

  it('gives null for anything that is not a number', () => {
    for (const text of ['', 'abc', '3.2.1', '3 4', 'm', '1e3']) expect(fieldValue(text, metres)).toBeNull()
  })
})
