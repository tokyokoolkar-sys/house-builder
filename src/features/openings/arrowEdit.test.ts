import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import type { OpeningSpec } from '../../core/types'
import { hasSillArrow, withHead, withSill } from './arrowEdit'

const window: OpeningSpec = { ...OPENING_PRESETS.windowSmall, sill: 0.9, height: 1.2 }

describe('withHead', () => {
  it('moves the top of the hole and keeps the sill', () => {
    expect(withHead(window, 2.3)).toEqual({ ...window, sill: 0.9, height: 1.4 })
  })

  it('leaves no float noise behind', () => {
    expect(withHead({ ...window, sill: 0.1 }, 0.4).height).toBe(0.3)
  })
})

describe('withSill', () => {
  it('lowers the sill and keeps the head, so the height grows', () => {
    const lowered = withSill(window, 0.5)
    expect(lowered.sill).toBe(0.5)
    expect(lowered.height).toBe(1.6)
    expect(lowered.sill + lowered.height).toBeCloseTo(window.sill + window.height)
  })

  it('raises it the other way, shrinking the height', () => {
    expect(withSill(window, 1.4)).toMatchObject({ sill: 1.4, height: 0.7 })
  })
})

describe('hasSillArrow', () => {
  it('is for glass and bare holes, not doors', () => {
    expect(hasSillArrow({ fill: 'glass' })).toBe(true)
    expect(hasSillArrow({ fill: 'none' })).toBe(true)
    expect(hasSillArrow({ fill: 'door' })).toBe(false)
    expect(hasSillArrow({ fill: 'doubleDoor' })).toBe(false)
  })
})
