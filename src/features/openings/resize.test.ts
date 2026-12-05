import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { resized, resizeEdges, type Placed } from './resize'

// A 0.9 m wide hole centred at 2: it spans [1.55, 2.45], from 1.2 up to 2.0.
const base: Placed = {
  spec: { ...OPENING_PRESETS.windowSmall, fill: 'none', width: 0.9, height: 0.8, sill: 1.2 },
  offset: 2,
}
const span = ({ spec, offset }: Placed) => [offset - spec.width / 2, offset + spec.width / 2]

describe('resizeEdges', () => {
  it('gives doors no bottom edge', () => {
    expect(resizeEdges('door')).toEqual(['start', 'end', 'top'])
    expect(resizeEdges('doubleDoor')).toEqual(['start', 'end', 'top'])
    expect(resizeEdges('glass')).toEqual(['start', 'end', 'top', 'bottom'])
    expect(resizeEdges('none')).toEqual(['start', 'end', 'top', 'bottom'])
  })
})

describe('resized', () => {
  it('snaps the far edge to 0.1 m along the wall and keeps the near one', () => {
    const next = resized(base, 'end', 2.83)
    expect(span(next)[0]).toBeCloseTo(1.55, 9)
    expect(span(next)[1]).toBeCloseTo(2.8, 9)
    expect(next.spec.width).toBe(1.25)
    // The offset moves by half the change in width: (1.25 - 0.9) / 2.
    expect(next.offset).toBe(2.175)
  })

  it('snaps the near edge and keeps the far one', () => {
    const next = resized(base, 'start', 1.02)
    expect(span(next)[0]).toBeCloseTo(1, 9)
    expect(span(next)[1]).toBeCloseTo(2.45, 9)
    expect(next.spec.width).toBe(1.45)
    expect(next.offset).toBe(1.725)
  })

  it('moves the top edge: the height changes, the sill stays', () => {
    const next = resized(base, 'top', 2.37)
    expect(next.spec).toMatchObject({ sill: 1.2, height: 1.2, width: 0.9 })
    expect(next.offset).toBe(2)
  })

  it('moves the bottom edge: sill and height change together, the top stays', () => {
    const next = resized(base, 'bottom', 0.58)
    expect(next.spec).toMatchObject({ sill: 0.6, height: 1.4 })
    expect(next.offset).toBe(2)
  })

  it('stores no float noise', () => {
    expect(resized(base, 'bottom', 0.3).spec).toMatchObject({ sill: 0.3, height: 1.7 })
  })

  it('stops one step short of the opposite edge instead of turning inside out', () => {
    expect(resized(base, 'end', 0).spec.width).toBe(0.1)
    expect(resized(base, 'start', 9).spec.width).toBe(0.1)
    expect(resized(base, 'top', 0).spec.height).toBe(0.1)
    expect(resized(base, 'bottom', 5).spec).toMatchObject({ sill: 1.9, height: 0.1 })
  })

  it('lets an edge go where the rules forbid, so the preview can show red', () => {
    expect(resized(base, 'bottom', -0.2).spec).toMatchObject({ sill: -0.2, height: 2.2 })
    expect(resized(base, 'top', 3.4).spec.height).toBe(2.2)
  })
})
