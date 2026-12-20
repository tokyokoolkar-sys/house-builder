// The v21 reference house (SPEC v21 rule U4): one of each kind of glass.
import { describe, expect, it } from 'vitest'
import { referenceHouses } from './referenceHouses'

describe('the v21 reference house', () => {
  const doc = referenceHouses().v21
  const openings = Object.values(doc.openings)
  const railings = Object.values(doc.railings)

  it('comes right before v21-lights, so the older ids stay', () => {
    expect(Object.keys(referenceHouses()).slice(-5)).toEqual(['v21', 'v21-lights', 'v23-street', 'optical-glass', 'v44'])
  })

  it('has a glass-block wall, clear', () => {
    expect(openings.find((o) => o.fill === 'glass' && o.glass?.pattern === 'blocks')).toMatchObject({
      glass: { size: 0.19, tint: 'clear', roughness: 0 },
    })
  })

  it('has a bronze clear wall with 6 panes across and 3 down', () => {
    expect(openings.find((o) => o.glass?.tint === 'bronze')).toMatchObject({ panes: { across: 6, down: 3 }, glass: { pattern: 'none' } })
  })

  it('has a ribbed window and a frosted window', () => {
    expect(openings.find((o) => o.glass?.pattern === 'ribs')).toMatchObject({ fill: 'glass', glass: { size: 0.02 } })
    expect(openings.find((o) => o.glass?.roughness === 0.6)).toMatchObject({ fill: 'glass' })
  })

  it('has a raised deck with a hammered glass railing', () => {
    expect(railings.filter((r) => r.kind === 'glass')).not.toHaveLength(0)
    expect(railings.filter((r) => r.kind === 'glass').every((r) => r.glass?.pattern === 'hammered' && r.glass.size === 0.05)).toBe(true)
    expect(Object.values(doc.floors).some((f) => f.finish.kind === 'deck' && f.height > 0)).toBe(true)
  })
})
