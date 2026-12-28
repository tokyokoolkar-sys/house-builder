import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { RoofShape } from '../../core/types'
import { degrees, fieldsFor, metres, withField } from './fields'

const roof = (patch: Partial<RoofShape> = {}): RoofShape => ({
  id: 'r',
  levelId: 'ground',
  nodes: [
    { x: 0, z: 0 },
    { x: 4, z: 0 },
    { x: 4, z: 3 },
    { x: 0, z: 3 },
  ],
  bulges: [0, 0, 0, 0],
  style: 'gable',
  pitchDeg: 35,
  pitchDegB: 35,
  ridgeAlongFirstEdge: true,
  overhangs: [0.3, 0.3, 0.3, 0.3],
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: DEFAULT_FINISH.slopes(false),
  ends: DEFAULT_FINISH.ends(false),
  ...patch,
})

describe('fieldsFor', () => {
  it('gives each style the values it has: thickness for flat, one pitch for a cone, two for a gable', () => {
    expect(fieldsFor('flat').map((f) => f.label)).toEqual(['Overhang', 'Above walls', 'Thickness'])
    expect(fieldsFor('cone').map((f) => f.label)).toEqual(['Overhang', 'Above walls', 'Pitch'])
    expect(fieldsFor('gable').map((f) => f.label)).toEqual(['Overhang', 'Above walls', 'Pitch A', 'Pitch B'])
  })

  it('uses the ranges of the arrows: 0 to 2 m overhang, 5° to 60° (SPEC v56 rule 17), the base within 1 m, thickness 0.1 to 0.5 m', () => {
    const rules = Object.fromEntries([...fieldsFor('flat'), ...fieldsFor('gable')].map((f) => [f.key, f.rule]))
    expect(rules.overhang).toMatchObject({ min: 0, max: 2, step: 0.05 })
    expect(rules.baseOffset).toMatchObject({ min: -1, max: 1, step: 0.05 })
    expect(rules.slabThickness).toMatchObject({ min: 0.1, max: 0.5, step: 0.05 })
    expect(rules.pitchDeg).toMatchObject({ min: 5, max: 60, step: 1 })
  })

  it('reads lengths in metres and pitches in degrees', () => {
    expect(metres(0.3)).toBe('0.30 m')
    expect(degrees(35)).toBe('35°')
    expect(degrees(35.04)).toBe('35°')
    expect(degrees(35.3)).toBe('35.3°')
  })
})

describe('withField', () => {
  it('changes the selected edge\'s overhang only', () => {
    expect(withField(roof({ style: 'flat' }), 'overhang', 0.8, 2).overhangs).toEqual([0.3, 0.3, 0.8, 0.3])
  })

  it('changes a gable\'s slopes one at a time', () => {
    expect(withField(roof(), 'pitchDeg', 50, 0)).toMatchObject({ pitchDeg: 50, pitchDegB: 35 })
    expect(withField(roof(), 'pitchDegB', 20, 0)).toMatchObject({ pitchDeg: 35, pitchDegB: 20 })
  })

  it('gives a cone one overhang on every edge and one pitch', () => {
    const cone = roof({ style: 'cone', nodes: [{ x: -2, z: 0 }, { x: 2, z: 0 }], bulges: [2, 2], overhangs: [0.3, 0.3] })
    expect(withField(cone, 'overhang', 0.6, 0).overhangs).toEqual([0.6, 0.6])
    expect(withField(cone, 'pitchDeg', 45, 0)).toMatchObject({ pitchDeg: 45, pitchDegB: 45 })
  })

  it('sets base height and thickness as they are', () => {
    expect(withField(roof(), 'baseOffset', -0.4, 0).baseOffset).toBe(-0.4)
    expect(withField(roof({ style: 'flat' }), 'slabThickness', 0.4, 0).slabThickness).toBe(0.4)
  })
})
