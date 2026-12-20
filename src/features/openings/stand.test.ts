// v44 (SPEC v44 rules 3, 4): where an opening may be placed, and when a placed one no longer stands.
import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Opening, OpeningSpec, Vec2, Wall } from '../../core/types'
import { specProblem } from './placement'
import { IN_FLOOR, NO_WALL, NOT_LEVEL, ONLY_RECT_CROSSES, OVERLAPS, PARTS_DIFFER, standingProblem, standingProblems, TOO_CLOSE, WALL_MEETS } from './stand'

const FINISH: Wall['finish'] = { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } }
function wall(doc: HouseDoc, id: string, a: Vec2, b: Vec2, patch: Partial<Wall> = {}): void {
  doc.walls[id] = { id, levelId: 'ground', a, b, bulge: 0, finish: FINISH, ...patch }
}
const glass = (patch: Partial<OpeningSpec> = {}): OpeningSpec => ({ ...OPENING_PRESETS.windowSmall, ...patch })
function opening(doc: HouseDoc, id: string, wallId: string, offset: number, spec: OpeningSpec): Opening {
  doc.openings[id] = { id, wallId, offset, flip: false, frame: { kind: 'painted', color: '#ffffff' }, leaf: { kind: 'wood', color: '#b98a5e' }, ...structuredClone(spec) }
  return doc.openings[id]
}
// Two 4 m walls on one line, meeting at (4, 0).
function line(): HouseDoc {
  const doc = emptyDoc()
  wall(doc, 'w1', { x: 0, z: 0 }, { x: 4, z: 0 })
  wall(doc, 'w2', { x: 4, z: 0 }, { x: 8, z: 0 })
  return doc
}

describe('placing along a run (rule 3b, 3c)', () => {
  it('takes a window or a door across a joint, and says why where it cannot cross', () => {
    expect(specProblem(line(), 'w1', glass({ width: 2 }), 4)).toBeNull()
    expect(specProblem(line(), 'w1', OPENING_PRESETS.doubleDoor, 4)).toBeNull()
    const third = line()
    wall(third, 't', { x: 4, z: 0 }, { x: 4, z: 3 })
    expect(specProblem(third, 'w1', glass({ width: 2 }), 4)).toBe(WALL_MEETS)
    const thick = line()
    thick.walls.w2.thickness = 0.3
    expect(specProblem(thick, 'w1', glass({ width: 2 }), 4)).toBe(PARTS_DIFFER)
    const raised = line()
    raised.walls.w2.base = 0.5
    expect(specProblem(raised, 'w1', glass({ width: 2 }), 4)).toBe(NOT_LEVEL)
    expect(specProblem(line(), 'w1', glass({ width: 2, shape: 'arch', rise: 0.4 }), 4)).toBe(ONLY_RECT_CROSSES)
  })

  it('keeps the margin from the run ends, never from a joint it crosses', () => {
    // 10 cm from the run's far end is fine; 5 cm is too close.
    expect(specProblem(line(), 'w2', glass({ width: 2 }), 2.9)).toBeNull()
    expect(specProblem(line(), 'w2', glass({ width: 2 }), 2.95)).toBe(TOO_CLOSE)
    // Right over the joint, 0 cm from each wall's end there.
    expect(specProblem(line(), 'w1', glass({ width: 1 }), 3.5)).toBeNull()
  })
})

describe('openings one above another (rule 3e)', () => {
  it('stacks windows and a window over a door, refusing any that share a stretch and heights', () => {
    const doc = line()
    opening(doc, 'low', 'w1', 2, glass({ sill: 0.3, height: 0.8 }))
    expect(specProblem(doc, 'w1', glass({ sill: 1.5, height: 0.8 }), 2)).toBeNull()
    // Touching heights are fine; sharing any is not.
    expect(specProblem(doc, 'w1', glass({ sill: 1.1, height: 0.8 }), 2)).toBeNull()
    expect(specProblem(doc, 'w1', glass({ sill: 1, height: 0.8 }), 2)).toBe(OVERLAPS)
    const door = line()
    opening(door, 'd', 'w1', 2, OPENING_PRESETS.door)
    expect(specProblem(door, 'w1', glass({ sill: 2.2, height: 0.6 }), 2)).toBeNull()
  })

  it('finds an overlap on the next wall of the run, and ignores the opening being changed', () => {
    const doc = line()
    const across = opening(doc, 'a', 'w1', 4, glass({ width: 2 }))
    expect(specProblem(doc, 'w2', glass(), 0.6)).toBe(OVERLAPS)
    expect(specProblem(doc, 'w2', glass(), 1.4)).toBeNull()
    expect(specProblem(doc, 'w1', across, 3.9, 'a')).toBeNull()
  })
})

// A 6 m wall on the ground (3 m) and one on the same line on the level above.
function storeys(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 3 })
  wall(doc, 'g', { x: 0, z: 0 }, { x: 6, z: 0 })
  wall(doc, 'u', { x: 0, z: 0 }, { x: 6, z: 0 }, { levelId: 'l1' })
  return doc
}

describe('through a floor (rule 3d)', () => {
  it('takes a window up to the top of the wall above, never ending inside the floor', () => {
    expect(specProblem(storeys(), 'g', glass({ sill: 1, height: 3.5 }), 3)).toBeNull()
    expect(specProblem(storeys(), 'g', glass({ sill: 1, height: 5.2 }), 3)).toBeNull()
    expect(specProblem(storeys(), 'g', glass({ sill: 1, height: 5.3 }), 3)).toBe('Too tall: the top may reach 6.2 m here')
    expect(specProblem(storeys(), 'g', glass({ sill: 1, height: 2.1 }), 3)).toBe(IN_FLOOR)
  })

  it('keeps a door to its own wall', () => {
    const doc = storeys()
    doc.levels[0].height = 2.4
    expect(specProblem(doc, 'g', { ...OPENING_PRESETS.door, height: 2.5 }, 3)).toBe('Too tall: the top may reach 2.4 m here')
  })
})

describe('a placed opening that no longer stands (rule 4)', () => {
  it('is red when the wall under part of it goes, and says why', () => {
    const doc = line()
    const across = opening(doc, 'a', 'w1', 4, glass({ width: 2 }))
    expect(standingProblem(doc, across)).toBeNull()
    delete doc.walls.w2
    doc.walls = { ...doc.walls }
    expect(standingProblem(doc, across)).toBe(NO_WALL)
    const third = line()
    wall(third, 't', { x: 4, z: 0 }, { x: 4, z: 3 })
    expect(standingProblem(third, opening(third, 'a', 'w1', 4, glass({ width: 2 })))).toBe(WALL_MEETS)
    expect(standingProblems(third)).toEqual(new Set(['a']))
  })

  it('counts neither the end margin nor overlaps, but does count too tall', () => {
    const doc = line()
    // A door 5 cm from its wall's free end, as one reference house has.
    const near = opening(doc, 'n', 'w1', 0.5, OPENING_PRESETS.door)
    near.offset = 0.5
    near.width = 0.9
    expect(standingProblem(doc, near)).toBeNull()
    opening(doc, 'm', 'w1', 0.6, OPENING_PRESETS.door)
    expect(standingProblems(doc).size).toBe(0)
    const tall = opening(doc, 't', 'w2', 2, glass({ sill: 2, height: 1.2 }))
    expect(standingProblem(doc, tall)).toBe('Too tall here: lower it to 3 m')
  })

  it('is red without its wall', () => {
    const doc = line()
    const o = opening(doc, 'o', 'gone', 1, glass())
    expect(standingProblem(doc, o)).toBe(NO_WALL)
  })
})
