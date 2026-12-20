// v45 (SPEC v45 D2): the Clay setting starts from what this browser stored, else Off.
import { describe, expect, it } from 'vitest'
import { startingClay } from './clay'

describe('startingClay', () => {
  it('is the stored setting when it is one, else Off', () => {
    expect(startingClay('on')).toBe('on')
    expect(startingClay('off')).toBe('off')
    for (const stored of [null, undefined, 'clay', 1, true]) expect(startingClay(stored)).toBe('off')
  })
})
