// SPEC v6 Q17: an upper level's slab rests on the wall tops below, so floor to floor = wall height + slab.
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS, SLAB_THICKNESS } from './constants'
import { emptyDoc } from './doc'
import { addLevel, levelBase, levelTop, setLevelHeight, stackTop, stairClimb, wallRisesInto, wallsOnLevel, wallTop } from './levels'
import { stairRise, stairRisers } from './stairs'
import { useHouse } from './store'
import type { HouseDoc, Stair, Wall } from './types'
import { useUI } from './ui'
import { slabHoles } from '../features/floors/slab'
import { openingTopFor } from '../features/openings/limit'
import { overLimit } from '../features/openings/stand'
import { specProblem } from '../features/openings/placement'

const wall = (id: string, levelId: string, extra: Partial<Wall> = {}): Wall => ({
  id,
  levelId,
  a: { x: 0, z: 0 },
  b: { x: 4, z: 0 },
  bulge: 0,
  finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
  ...extra,
})

/** Four levels with mixed wall heights: 3, 2.5, 3.4, 4. */
function four(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'a', height: 2.5 }, { id: 'b', height: 3.4 }, { id: 'c', height: 4 })
  return doc
}

beforeEach(() => {
  useHouse.getState().load(emptyDoc())
  useUI.setState({ activeLevelId: 'ground', toasts: [], selection: null })
})

describe('levelBase: wall height plus the slab, for every level below', () => {
  it('is 0 on a single level, whose top is its wall height', () => {
    const doc = emptyDoc()
    expect(levelBase(doc, 'ground')).toBe(0)
    expect(levelTop(doc, 'ground')).toBe(3)
    expect(stackTop(doc)).toBe(3)
  })

  it('adds a slab for each level passed, with mixed heights', () => {
    const doc = four()
    expect([levelBase(doc, 'a'), levelBase(doc, 'b'), levelBase(doc, 'c')]).toEqual([3.2, 5.9, 9.5])
    expect(levelTop(doc, 'c')).toBe(13.5)
    expect(stackTop(doc)).toBe(13.5)
  })

  it('leaves exactly the slab between one level\'s wall top and the next level\'s floor', () => {
    const doc = four()
    for (const [below, above] of [['ground', 'a'], ['a', 'b'], ['b', 'c']]) {
      expect(levelBase(doc, above) - levelTop(doc, below)).toBeCloseTo(SLAB_THICKNESS, 9)
    }
  })
})

describe('stairs climb from floor to floor', () => {
  it('reads wall height plus the slab on every level, the top one too', () => {
    const doc = four()
    expect(doc.levels.map(({ id }) => stairClimb(doc, id))).toEqual([3.2, 2.7, 3.6, 4.2])
  })

  it('has risers that add up to the climb, and a hole sized for it', () => {
    const doc = four()
    const stair: Stair = {
      id: 's',
      levelId: 'a',
      at: { x: 0, z: 0 },
      dir: 0,
      width: 1,
      finish: { kind: 'wood', color: '#be9060' },
    }
    doc.stairs.s = stair
    expect(stairRise(stairClimb(doc, 'a')) * stairRisers(stairClimb(doc, 'a'))).toBeCloseTo(2.7, 9)
    // 2.7 m: 15 risers, 14 treads of 0.28 m
    const [hole] = slabHoles(doc, 'b')
    expect(Math.max(...hole.map((p) => p.x))).toBeCloseTo(14 * 0.28, 9)
  })
})

describe('tall walls', () => {
  it('reach the wall top of the level they name, and the top of the stack at most', () => {
    const doc = four()
    expect(wallTop(doc, wall('t', 'ground', { heightTo: 'c' }))).toBe(13.5)
    expect(wallTop(doc, wall('t', 'ground', { heightTo: 'a' }))).toBe(5.7)
    expect(wallTop(doc, wall('t', 'ground', { height: 99 }))).toBe(13.5)
  })

  it('rise into a level only above its floor: ending on the wall top below is not tall', () => {
    const doc = four()
    expect(wallRisesInto(doc, wall('t', 'ground', { height: 3 }), 'a')).toBe(false)
    expect(wallRisesInto(doc, wall('t', 'ground', { height: 3.2 }), 'a')).toBe(false)
    expect(wallRisesInto(doc, wall('t', 'ground', { height: 3.3 }), 'a')).toBe(true)
    expect(wallRisesInto(doc, wall('t', 'ground', { heightTo: 'c' }), 'c')).toBe(true)
    expect(wallRisesInto(doc, wall('t', 'ground', { heightTo: 'b' }), 'c')).toBe(false)
  })

  it('count for the rooms of the levels they rise through, up to the top level', () => {
    const doc = four()
    doc.walls.t = wall('t', 'ground', { heightTo: 'c' })
    expect(['a', 'b', 'c'].map((id) => wallsOnLevel(doc, id).length)).toEqual([1, 1, 1])
  })
})

describe('openings reach their own wall top', () => {
  const window = (doc: HouseDoc, id: string, sill: number, height: number) => {
    doc.openings.x = {
      id: 'x',
      wallId: id,
      offset: 2,
      flip: false,
      frame: { kind: 'painted', color: '#f6f1e7' },
      leaf: { kind: 'wood', color: '#b98a5e' },
      ...structuredClone(OPENING_PRESETS.windowSmall),
      sill,
      height,
    }
    return doc.openings.x
  }

  it('exactly at the wall top is fine under a slab; a hair above is refused', () => {
    const doc = four()
    doc.walls.g = wall('g', 'ground')
    doc.walls.u = wall('u', 'a')
    expect(openingTopFor(doc, doc.walls.g)).toBe(3)
    expect(specProblem(doc, 'g', { ...OPENING_PRESETS.windowSmall, sill: 1.2, height: 1.8 }, 2)).toBeNull()
    // v44 (SPEC v44 rule 3d): u stands on g's line above it, so a hair above carries on up and would end in the floor.
    expect(specProblem(doc, 'g', { ...OPENING_PRESETS.windowSmall, sill: 1.2, height: 1.9 }, 2)).toBe("It can't end inside the floor")
  })

  it('addLevel turns nothing red', () => {
    const doc = emptyDoc()
    doc.walls.g = wall('g', 'ground')
    window(doc, 'g', 1.2, 1.8)
    useHouse.getState().load(doc)
    addLevel()
    const after = useHouse.getState().doc
    expect(overLimit(after, after.openings.x)).toBeNull()
  })

  it('lowering the level under one turns it red, and setLevelHeight refuses to', () => {
    const doc = emptyDoc()
    doc.walls.g = wall('g', 'ground')
    window(doc, 'g', 1.2, 1.8)
    useHouse.getState().load(doc)
    expect(setLevelHeight('ground', 2.8)).toBe(false)
    // A commit that does lower it anyway (nothing in the app does today) leaves the window red.
    useHouse.getState().commit('Lower', (draft) => void (draft.levels[0].height = 2.8))
    const lowered = useHouse.getState().doc
    expect(overLimit(lowered, lowered.openings.x)).toBe(2.8)
  })
})
