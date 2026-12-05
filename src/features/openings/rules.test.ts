import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { openingTopLimit } from '../../core/levels'
import type { HouseDoc, OpeningSpec } from '../../core/types'
import { sizeProblem, specProblem } from './placement'

const hole = (patch: Partial<OpeningSpec> = {}): OpeningSpec => ({ ...OPENING_PRESETS.windowSmall, fill: 'none', ...patch })
// A 3 m level: a hole's top may reach 2.9 m.
const sizeOn3m = (spec: OpeningSpec) => sizeProblem(spec, openingTopLimit(3))
const door = (patch: Partial<OpeningSpec> = {}): OpeningSpec => ({ ...OPENING_PRESETS.door, ...patch })
const double = (patch: Partial<OpeningSpec> = {}): OpeningSpec => ({ ...OPENING_PRESETS.doubleDoor, ...patch })

// A 6 m wall along +x with a door centred at 4: it spans [3.55, 4.45].
function house(): HouseDoc {
  const doc = emptyDoc()
  doc.walls.w = { id: 'w', levelId: 'ground', a: { x: 0, z: 0 }, b: { x: 6, z: 0 }, bulge: 0, paint: { left: 'chalk', right: 'chalk' } }
  doc.openings.d = { id: 'd', wallId: 'w', offset: 4, flip: false, ...structuredClone(OPENING_PRESETS.door) }
  return doc
}

describe('sizeProblem: the rules that need no wall', () => {
  it('accepts every preset', () => {
    for (const spec of Object.values(OPENING_PRESETS)) expect(sizeOn3m(spec)).toBeNull()
  })

  it('wants at least 30 cm of width and height', () => {
    expect(sizeOn3m(hole({ width: 0.3, height: 0.3 }))).toBeNull()
    expect(sizeOn3m(hole({ width: 0.2 }))).toBe('At least 30 cm wide')
    expect(sizeOn3m(hole({ height: 0.2 }))).toBe('At least 30 cm tall')
  })

  it('keeps 10 cm of wall on top, and allows a top of exactly 2.9 despite float noise', () => {
    expect(sizeOn3m(hole({ sill: 1.2, height: 1.7 }))).toBeNull()
    expect(sizeOn3m(hole({ sill: 1.2, height: 1.8 }))).toBe('Too tall: the top may reach 2.9 m here')
  })

  it('does not let glass or a hole start below the floor', () => {
    expect(sizeOn3m(hole({ sill: 0 }))).toBeNull()
    expect(sizeOn3m(hole({ sill: -0.1 }))).toBe("Can't go below the floor")
  })

  it('stands doors on the floor, 1.9 to 2.6 m tall', () => {
    expect(sizeOn3m(door({ height: 1.9 }))).toBeNull()
    expect(sizeOn3m(door({ height: 2.6 }))).toBeNull()
    expect(sizeOn3m(door({ height: 1.8 }))).toBe('Doors are 1.9 to 2.6 m tall')
    expect(sizeOn3m(double({ height: 2.7 }))).toBe('Doors are 1.9 to 2.6 m tall')
    expect(sizeOn3m(door({ sill: 0.1 }))).toBe('Doors stand on the floor')
  })

  it('wants a door at least 0.6 m wide and a double door at least 1 m', () => {
    expect(sizeOn3m(door({ width: 0.6 }))).toBeNull()
    expect(sizeOn3m(door({ width: 0.5 }))).toBe('A door is at least 60 cm wide')
    expect(sizeOn3m(double({ width: 1 }))).toBeNull()
    expect(sizeOn3m(double({ width: 0.9 }))).toBe('A double door is at least 1 m wide')
  })
})

describe('specProblem: the one rule for placing, resizing, dragging and editing', () => {
  it('is null for a spec that fits', () => {
    expect(specProblem(house(), 'w', hole(), 1.5)).toBeNull()
  })

  it('reports the size before the wall', () => {
    expect(specProblem(house(), 'w', hole({ width: 0.2 }), 0)).toBe('At least 30 cm wide')
  })

  it('keeps the span 10 cm from both ends', () => {
    // 0.8 wide: the span starts at offset - 0.4.
    expect(specProblem(house(), 'w', hole(), 0.5)).toBeNull()
    expect(specProblem(house(), 'w', hole(), 0.45)).toBe('Too close to the wall end')
    expect(specProblem(house(), 'w', hole(), 5.55)).toBe('Too close to the wall end')
  })

  it('refuses an overlap, but not with the opening itself', () => {
    expect(specProblem(house(), 'w', hole(), 3.2)).toBe('Overlaps another opening')
    expect(specProblem(house(), 'w', door(), 4.2, 'd')).toBeNull()
  })

  it('refuses an opening too wide for a curve', () => {
    const doc = house()
    doc.openings = {}
    // A half circle of radius 3: a 1.6 m opening bows about 11 cm from its chord.
    doc.walls.w.bulge = 3
    expect(specProblem(doc, 'w', hole({ width: 1.6 }), 4)).toBe('Too wide for this curve')
    expect(specProblem(doc, 'w', hole({ width: 0.8 }), 4)).toBeNull()
  })

  it('says so when the wall is gone', () => {
    expect(specProblem(house(), 'missing', hole(), 1.5)).toBe('No wall there')
  })
})

describe('the top limit is the wall level\'s height less 10 cm', () => {
  it('a 2.7 m level keeps a hole to 2.6 m', () => {
    const doc = house()
    delete doc.openings.d
    doc.levels[0].height = 2.7
    expect(specProblem(doc, 'w', hole({ width: 1, sill: 0, height: 2.6 }), 3)).toBeNull()
    expect(specProblem(doc, 'w', hole({ width: 1, sill: 0, height: 2.7 }), 3)).toBe('Too tall: the top may reach 2.6 m here')
  })

  it('under a level above, also keeps clear of its 20 cm slab', () => {
    const doc = house()
    delete doc.openings.d
    doc.levels.push({ id: 'l1', height: 3 })
    expect(specProblem(doc, 'w', hole({ width: 1, sill: 0, height: 2.7 }), 3)).toBeNull()
    expect(specProblem(doc, 'w', hole({ width: 1, sill: 0, height: 2.8 }), 3)).toBe('Too tall: the top may reach 2.7 m here')
  })
})
