import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, OpeningSpec } from '../../core/types'
import { sizeProblem, specProblem } from './placement'

const hole = (patch: Partial<OpeningSpec> = {}): OpeningSpec => ({ ...OPENING_PRESETS.windowSmall, fill: 'none', ...patch })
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
    for (const spec of Object.values(OPENING_PRESETS)) expect(sizeProblem(spec)).toBeNull()
  })

  it('wants at least 30 cm of width and height', () => {
    expect(sizeProblem(hole({ width: 0.3, height: 0.3 }))).toBeNull()
    expect(sizeProblem(hole({ width: 0.2 }))).toBe('At least 30 cm wide')
    expect(sizeProblem(hole({ height: 0.2 }))).toBe('At least 30 cm tall')
  })

  it('keeps 10 cm of wall on top, and allows a top of exactly 2.9 despite float noise', () => {
    expect(sizeProblem(hole({ sill: 1.2, height: 1.7 }))).toBeNull()
    expect(sizeProblem(hole({ sill: 1.2, height: 1.8 }))).toBe('Too tall: keep 10 cm of wall on top')
  })

  it('does not let glass or a hole start below the floor', () => {
    expect(sizeProblem(hole({ sill: 0 }))).toBeNull()
    expect(sizeProblem(hole({ sill: -0.1 }))).toBe("Can't go below the floor")
  })

  it('stands doors on the floor, 1.9 to 2.6 m tall', () => {
    expect(sizeProblem(door({ height: 1.9 }))).toBeNull()
    expect(sizeProblem(door({ height: 2.6 }))).toBeNull()
    expect(sizeProblem(door({ height: 1.8 }))).toBe('Doors are 1.9 to 2.6 m tall')
    expect(sizeProblem(double({ height: 2.7 }))).toBe('Doors are 1.9 to 2.6 m tall')
    expect(sizeProblem(door({ sill: 0.1 }))).toBe('Doors stand on the floor')
  })

  it('wants a door at least 0.6 m wide and a double door at least 1 m', () => {
    expect(sizeProblem(door({ width: 0.6 }))).toBeNull()
    expect(sizeProblem(door({ width: 0.5 }))).toBe('A door is at least 60 cm wide')
    expect(sizeProblem(double({ width: 1 }))).toBeNull()
    expect(sizeProblem(double({ width: 0.9 }))).toBe('A double door is at least 1 m wide')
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
