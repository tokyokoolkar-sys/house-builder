import { describe, expect, it } from 'vitest'
import { contextExtent } from '../features/site/street'
import type { StreetContext } from '../core/types'
import { extentSpan, viewExtent } from './viewExtent'

const context: StreetContext = { streets: ['top'], seed: 7, wind: 0 }
const at = (w: number, d: number, withContext: boolean) => ({
  lot: { w, d },
  site: { latitude: 0, north: 0, ...(withContext ? { context } : {}) },
})

describe('viewExtent', () => {
  it('is the lot itself without a context', () => {
    expect(viewExtent(at(20, 12, false))).toEqual({ minX: -10, maxX: 10, minZ: -6, maxZ: 6 })
    expect(viewExtent({ lot: { w: 24, d: 24 } })).toEqual({ minX: -12, maxX: 12, minZ: -12, maxZ: 12 })
  })

  it("is the context's extent with one", () => {
    expect(viewExtent(at(20, 12, true))).toEqual(contextExtent({ w: 20, d: 12 }))
    expect(extentSpan(at(20, 12, true))).toBe(20 + 68)
  })

  it('is held to 120 m on a big lot', () => {
    expect(extentSpan(at(60, 60, true))).toBe(120)
    expect(extentSpan(at(60, 60, false))).toBe(60)
  })
})
