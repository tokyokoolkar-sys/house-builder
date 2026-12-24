// v45 (SPEC v45 D2), v53 (SPEC v53 rule 20): the Clay setting starts from what this browser stored, else On.
import { describe, expect, it } from 'vitest'
import { CLAY_KEY, startingClay } from './clay'

describe('startingClay', () => {
  it('is the stored setting when it is one, else On', () => {
    expect(startingClay('on')).toBe('on')
    expect(startingClay('off')).toBe('off')
    for (const stored of [null, undefined, 'clay', 1, true]) expect(startingClay(stored)).toBe('on')
  })

  it('is not read from where v45 kept it, so everyone starts in clay', () => {
    expect(CLAY_KEY).not.toBe('house-builder:clay')
  })
})
