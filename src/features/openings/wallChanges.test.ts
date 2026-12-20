// v44 (SPEC v44 F5, F7): what wall and level edits do to openings that run on across walls or up through a floor.
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { deleteLevel, levelHeightProblem } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { HouseDoc, Opening, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { insertWalls } from '../walls/graph'
import { anchored, standingOf } from './runs'
import { NO_WALL, standingProblem, WALL_MEETS } from './stand'

const FINISH: Wall['finish'] = { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } }
function wall(doc: HouseDoc, id: string, a: Vec2, b: Vec2, patch: Partial<Wall> = {}): void {
  doc.walls[id] = { id, levelId: 'ground', a, b, bulge: 0, finish: FINISH, ...patch }
}
function opening(doc: HouseDoc, id: string, wallId: string, offset: number, spec: Partial<Opening> = {}): Opening {
  doc.openings[id] = { id, wallId, offset, flip: false, frame: { kind: 'painted', color: '#ffffff' }, leaf: { kind: 'wood', color: '#b98a5e' }, ...structuredClone(OPENING_PRESETS.windowSmall), ...spec }
  return doc.openings[id]
}
// Two 4 m walls on one line, a 2 m window across their joint at (4, 0), centred 0.5 m into w1's side.
function across(): HouseDoc {
  const doc = emptyDoc()
  wall(doc, 'w1', { x: 0, z: 0 }, { x: 4, z: 0 })
  wall(doc, 'w2', { x: 4, z: 0 }, { x: 8, z: 0 })
  opening(doc, 'o', 'w1', 3.5, { width: 2 })
  return doc
}
const house = () => useHouse.getState().doc

beforeEach(() => {
  useHouse.setState({ doc: emptyDoc(), past: [], future: [] })
  useUI.setState({ selection: null, selected: [], toasts: [] })
})

describe('deleting a wall under part of an opening', () => {
  it('keeps the opening on what is left, red, and deletes it with its last wall', () => {
    useHouse.getState().load(across())
    useHouse.getState().deleteWall('w1')
    const kept = house().openings.o
    expect(kept).toMatchObject({ wallId: 'w2', offset: -0.5, width: 2 })
    expect(standingProblem(house(), kept)).toBe(NO_WALL)
    useHouse.getState().deleteWall('w2')
    expect(house().openings).toEqual({})
  })

  it('keeps one whose own wall stays, red where the other went', () => {
    useHouse.getState().load(across())
    useHouse.getState().deleteWall('w2')
    expect(house().openings.o).toMatchObject({ wallId: 'w1', offset: 3.5 })
    expect(standingProblem(house(), house().openings.o)).toBe(NO_WALL)
  })

  it('deletes an opening with its wall, as before, when it stood on that wall alone', () => {
    const doc = across()
    opening(doc, 'p', 'w2', 3)
    useHouse.getState().load(doc)
    useHouse.getState().deleteWall('w2')
    expect(Object.keys(house().openings)).toEqual(['o'])
  })
})

describe('splitting under an opening', () => {
  it('refuses a wall drawn into a window, at its joint or through its middle', () => {
    expect(insertWalls(across(), [[{ x: 4, z: 0 }, { x: 4, z: 3 }]])).toEqual({ error: "Walls can't cross a door or window" })
    expect(insertWalls(across(), [[{ x: 3.5, z: 0 }, { x: 3.5, z: 3 }]])).toEqual({ error: "Walls can't cross a door or window" })
  })

  it('takes a wall drawn clear of it', () => {
    expect(insertWalls(across(), [[{ x: 6, z: 0 }, { x: 6, z: 3 }]])).toHaveProperty('doc')
  })

  it('is told why by the rule that a third wall breaks', () => {
    const doc = across()
    wall(doc, 't', { x: 4, z: 0 }, { x: 4, z: 3 })
    expect(standingProblem(doc, doc.openings.o)).toBe(WALL_MEETS)
  })
})

// A 6 m wall on the ground (3 m) and one on its line upstairs, a window from 1 m up to 4.5 m through the floor.
function through(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 3 })
  wall(doc, 'g', { x: 0, z: 0 }, { x: 6, z: 0 })
  wall(doc, 'u', { x: 0, z: 0 }, { x: 6, z: 0 }, { levelId: 'l1' })
  opening(doc, 'o', 'g', 3, { sill: 1, height: 3.5 })
  return doc
}

describe('a window through a floor', () => {
  it('stays, red, when the level above goes', () => {
    useHouse.getState().load(through())
    expect(deleteLevel('l1')).toBe(true)
    expect(house().openings.o).toBeDefined()
    expect(standingProblem(house(), house().openings.o)).toBe('Too tall here: lower it to 3 m')
  })

  it('refuses a level height that would end it inside the floor, and takes one that keeps it through', () => {
    // Its head at 3.3 m, 10 cm into the wall above.
    const doc = through()
    doc.openings.o.height = 2.3
    expect(standingProblem(doc, doc.openings.o)).toBeNull()
    expect(levelHeightProblem(doc, 'ground', 3.2)).toBe("A window there would not stand: it can't end inside the floor")
    expect(levelHeightProblem(doc, 'ground', 2.8)).toBeNull()
  })
})

describe('anchoring again (rule 5)', () => {
  it('moves an opening whose centre went past its wall onto the wall under it, mirrored there if that runs the other way', () => {
    const doc = emptyDoc()
    wall(doc, 'w1', { x: 0, z: 0 }, { x: 4, z: 0 })
    wall(doc, 'w2', { x: 8, z: 0 }, { x: 4, z: 0 })
    const o = opening(doc, 'o', 'w1', 5, { width: 1, depth: 'left' })
    expect(anchored(doc, o)).toMatchObject({ wallId: 'w2', offset: 3, flip: true, depth: 'right' })
    // Its world parts are where they were.
    const before = standingOf(doc, o).carriers.map((c) => [c.wall.id, c.from, c.to])
    const after = standingOf(doc, anchored(doc, o)).carriers.map((c) => [c.wall.id, c.from, c.to])
    expect(after).toEqual(before)
  })

  it('leaves one whose centre is on its own wall as it is', () => {
    const doc = across()
    expect(anchored(doc, doc.openings.o)).toBe(doc.openings.o)
  })
})
