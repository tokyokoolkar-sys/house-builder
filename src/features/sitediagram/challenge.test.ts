// v23 (SPEC v23 D2): the challenge doc maker (given a random source) and the brief's text.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc } from '../../core/types'
import { isLotEmpty } from '../../core/bulldoze'
import { challengeDoc, challengeStreets, briefLines } from './challenge'

/** A random source that returns the values in turn, then 0. */
const sequence = (...values: number[]) => {
  let at = 0
  return () => (at < values.length ? values[at++] : 0)
}

describe('challengeDoc', () => {
  it('makes an empty lot with one street side when the first draw is under 0.6', () => {
    const doc = challengeDoc(sequence(0.1, 0.2, 0.5, 0.25))
    expect(isLotEmpty(doc)).toBe(true)
    expect(doc.lot).toEqual(emptyDoc().lot)
    expect(doc.site.context).toEqual({ streets: ['top'], seed: Math.floor(0.5 * 2_147_483_647), wind: 45 * 2 })
    expect(doc.site.latitude).toBe(35)
    expect(doc.site.north).toBe(0)
  })

  it('makes two adjacent sides when the draw is 0.6 or more', () => {
    expect(challengeStreets(sequence(0.9, 0.7))).toEqual(['left', 'top'])
    expect(challengeStreets(sequence(0.1, 0.9))).toEqual(['top', 'right'])
    expect(challengeStreets(sequence(0.6, 0.5))).toEqual(['bottom'])
    expect(challengeStreets(sequence(0.3, 0.7))).toEqual(['right', 'bottom'])
  })

  it('keeps the seed and wind valid for any draw', () => {
    for (const draw of [0, 0.25, 0.5, 0.999999]) {
      const { context } = challengeDoc(() => draw).site
      expect(Number.isInteger(context!.seed)).toBe(true)
      expect(context!.seed).toBeGreaterThanOrEqual(0)
      expect(context!.seed).toBeLessThanOrEqual(2 ** 31 - 1)
      expect(context!.wind % 45).toBe(0)
      expect(context!.wind).toBeGreaterThanOrEqual(0)
      expect(context!.wind).toBeLessThan(360)
    }
  })
})

describe('briefLines', () => {
  it('states the lot, the street, the wind, the sun in June and December, and the advice', () => {
    const doc: HouseDoc = { ...emptyDoc(), site: { latitude: 35, north: 0, context: { streets: ['top', 'right'], seed: 7, wind: 225 } } }
    const lines = briefLines(doc)
    expect(lines[0]).toBe('Lot: 24 x 24 m')
    expect(lines[1]).toBe('Street: Top and Right')
    expect(lines[2]).toBe('Wind from SW')
    expect(lines[3]).toMatch(/^Sun, true north: sunrise ENE in June, ESE in December; sunset WNW in June, WSW in December\.$/)
    expect(lines.at(-1)).toBe('Keep it simple: plain forms that fit the street.')
  })

  it('has no street or wind lines on a lot without a street', () => {
    const lines = briefLines(emptyDoc())
    expect(lines).toContain('Street: none')
    expect(lines.some((line) => line.startsWith('Wind'))).toBe(false)
  })
})
