// The v23-street reference house (SPEC v23 D3): a house on a street corner, with its context.
import { describe, expect, it } from 'vitest'
import { parseDoc } from '../core/save'
import { referenceHouses } from './referenceHouses'

describe('the v23-street reference house', () => {
  const doc = referenceHouses()['v23-street']

  it('comes last, so the older ids stay', () => {
    expect(Object.keys(referenceHouses()).at(-1)).toBe('v23-street')
  })

  it('has its street context on a 24 m lot', () => {
    expect(doc.lot).toEqual({ w: 24, d: 24 })
    expect(doc.site.context).toEqual({ streets: ['top', 'right'], seed: 23, wind: 225 })
  })

  it('has two rooms, a gable roof, a door in the partition, the front door and two windows', () => {
    expect(Object.values(doc.roofs).map((roof) => roof.style)).toEqual(['gable'])
    expect(Object.values(doc.openings).filter((o) => o.fill === 'door')).toHaveLength(2)
    expect(Object.values(doc.openings).filter((o) => o.fill === 'glass')).toHaveLength(2)
  })

  it('parses as a save', () => {
    const parsed = parseDoc(JSON.stringify(doc))
    expect(parsed).not.toBeInstanceOf(Error)
  })
})
