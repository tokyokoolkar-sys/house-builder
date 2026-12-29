// SPEC v57 rule 14: "1.30 m", "15 cm", "35°"; typed with or without its unit, comma or point.
import { describe, expect, it } from 'vitest'
import { draftOf, sizeText, thinText, typedSize, unitOf, type Unit } from './typedSize'

describe('how a number reads', () => {
  it('metres to the centimetre, a thickness in centimetres', () => {
    expect([1.3, 0, -0.001, 12.345].map(sizeText)).toEqual(['1.30 m', '0.00 m', '0.00 m', '12.35 m'])
    expect([0.15, 0.125, 0.1].map(thinText)).toEqual(['15 cm', '12.5 cm', '10 cm'])
  })

  it('its unit is told from how it reads', () => {
    const units: Record<string, Unit> = { '1.30 m': 'm', '15 cm': 'cm', '35°': '°', 'Radius 3 m': 'm', '1.00 m wide': 'm', '3 in all': '', '9 steps': '', '2 more': '' }
    for (const [text, unit] of Object.entries(units)) expect(unitOf(text), text).toBe(unit)
  })

  it('the field begins with the bare number, with what the label rounds off', () => {
    expect([draftOf(1.3, 'm'), draftOf(1.234, 'm'), draftOf(0.125, 'cm'), draftOf(35, '°'), draftOf(3, ''), draftOf(-0, 'm')]).toEqual(['1.3', '1.234', '12.5', '35', '3', '0'])
  })
})

describe('what a typed one asks for', () => {
  const cases: [string, Unit, number | null][] = [
    ['1.5', 'm', 1.5],
    ['1,5', 'm', 1.5],
    [' 1.5 m ', 'm', 1.5],
    ['150cm', 'm', 1.5],
    ['1500 mm', 'm', 1.5],
    ['.5', 'm', 0.5],
    ['2.', 'm', 2],
    ['-0.2', 'm', -0.2],
    ['\u22120.2', 'm', -0.2],
    ['15', 'cm', 0.15],
    ['15 cm', 'cm', 0.15],
    ['0.2', 'cm', 0.2],
    ['0.2 m', 'cm', 0.2],
    ['0.5 cm', 'cm', 0.005],
    ['35', '°', 35],
    ['35,5°', '°', 35.5],
    ['35 deg', '°', 35],
    ['4', '', 4],
    ['', 'm', null],
    ['m', 'm', null],
    ['1.5.2', 'm', null],
    ['1,234.5', 'm', null],
    ['abc', 'm', null],
    ['35°', 'm', null],
    ['3 m', '°', null],
    ['3 m', '', null],
  ]
  it.each(cases)('%j where it reads in %j: %j', (text, unit, value) => {
    const found = typedSize(text, unit)
    if (value === null) expect(found).toBeNull()
    else expect(found).toBeCloseTo(value, 9)
  })

  it('what the field begins with gives the value back', () => {
    for (const unit of ['m', 'cm', '°', ''] as const) for (const value of [1, 0.25, 0.1, 40, 0.005]) {
      const given = Number(draftOf(value, unit))
      expect(typedSize(draftOf(value, unit), unit)).toBeCloseTo(unit === 'cm' && given >= 1 ? given / 100 : given, 9)
    }
  })
})
