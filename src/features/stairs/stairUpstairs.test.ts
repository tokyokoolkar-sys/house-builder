import { DEFAULT_FINISH } from '../../core/finishes'
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Stair } from '../../core/types'
import { stairFootprint } from '../../core/stairs'
import { stairRise } from '../../core/levels'
import { stairProblem, STAIR_UPSTAIRS_WALL } from './stairRules'
import { stairHoles } from '../floors/slab'

const finish = DEFAULT_FINISH.stair()
const wallFinish = { left: { kind: 'plaster' as const, color: 'chalk' as const }, right: { kind: 'plaster' as const, color: 'chalk' as const } }

/** Ground, a level 'up' at 3.2 m, and a stair on the ground climbing +x from the origin (1 m wide, 4.76 m long at 3.2 m). */
function house(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 3 })
  doc.stairs.s = { id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0, width: 1, finish }
  return doc
}

const stairOf = (doc: HouseDoc): Stair => doc.stairs.s

describe('a stair that reaches the floor above (v13 rules 17, 18)', () => {
  it('cuts a hole in the level above, as its outline', () => {
    const doc = house()
    expect(stairHoles(doc, 'up')).toEqual([stairFootprint(stairOf(doc), stairRise(doc, stairOf(doc)))])
  })

  it('refuses a wall upstairs that crosses the hole it cuts', () => {
    const doc = house()
    doc.walls.w = { id: 'w', levelId: 'up', a: { x: 2, z: -3 }, b: { x: 2, z: 3 }, bulge: 0, finish: wallFinish }
    expect(stairProblem(doc, stairOf(doc))).toBe(STAIR_UPSTAIRS_WALL)
  })

  it('accepts a wall upstairs that stands clear of the hole', () => {
    const doc = house()
    doc.walls.w = { id: 'w', levelId: 'up', a: { x: -4, z: -3 }, b: { x: -4, z: 3 }, bulge: 0, finish: wallFinish }
    expect(stairProblem(doc, stairOf(doc))).toBeNull()
  })

  it('a stair that ends short of the level above is not checked against its walls', () => {
    const doc = house()
    doc.stairs.s = { ...stairOf(doc), climb: 1.2 }
    doc.walls.w = { id: 'w', levelId: 'up', a: { x: 2, z: -3 }, b: { x: 2, z: 3 }, bulge: 0, finish: wallFinish }
    expect(stairProblem(doc, stairOf(doc))).toBeNull()
    expect(stairHoles(doc, 'up')).toEqual([])
  })
})
