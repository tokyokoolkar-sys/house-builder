import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Stair, Vec2, Wall } from '../../core/types'
import { dirToward, snapStairFoot, STAIR_ABOVE_FLOOR, STAIR_UPSTAIRS_WALL, stairProblem, stepStairWidth } from './stairRules'
import { LOT_DEFAULT } from '../../core/constants'

const LOT24 = { lot: { w: LOT_DEFAULT, d: LOT_DEFAULT } }

const at = (x: number, z: number): Vec2 => ({ x, z })

/** On the 3 m ground: 4.76 m long (3 m of wall plus the 0.2 m slab), climbing +x from the origin, 1 m wide (z from -0.5 to 0.5). */
const stair: Stair = {
  id: 's1',
  levelId: 'ground',
  at: at(0, 0),
  dir: 0,
  width: 1,
  finish: { kind: 'wood', color: '#be9060' },
}

function docWithWall(a: Vec2, b: Vec2, extra: Partial<Wall> = {}): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 3 })
  doc.walls.w1 = {
    id: 'w1',
    levelId: 'ground',
    a,
    b,
    bulge: 0,
    finish: {
      left: { kind: 'plaster', color: 'chalk' },
      right: { kind: 'plaster', color: 'chalk' },
    },
    ...extra,
  }
  return doc
}

describe('stairProblem: a wall whose body lies to one side of its line (v12)', () => {
  // The line runs along z = 0.6, a→b towards +x, so its left normal points to -z: the stair (z -0.5..0.5) is on its left.
  for (const [offset, refused] of [[0.15, true], [-0.15, false]] as const) {
    it(`${refused ? 'refuses' : 'accepts'} a stair 10 cm from the line when the 30 cm body is on ${refused ? 'its' : 'the other'} side`, () => {
      const doc = docWithWall(at(-1, 0.6), at(6, 0.6), { thickness: 0.3, offset })
      expect(stairProblem(doc, stair)).toBe(refused ? 'crosses a wall' : null)
    })
  }
})

describe('stairProblem: the lot', () => {
  it('accepts a stair wholly on the lot', () => {
    expect(stairProblem(emptyDoc(), stair)).toBeNull()
  })

  it('accepts a stair whose head lies exactly on the lot edge', () => {
    expect(stairProblem(emptyDoc(), { ...stair, at: at(12 - 4.76, 0) })).toBeNull()
  })

  it('refuses a stair whose head reaches past the lot', () => {
    expect(stairProblem(emptyDoc(), { ...stair, at: at(8, 0) })).not.toBeNull()
  })

  it('refuses a stair whose side hangs over the lot edge', () => {
    expect(stairProblem(emptyDoc(), { ...stair, at: at(0, 11.8) })).not.toBeNull()
  })

  it('uses the stair climb (wall height plus slab): a taller level makes a longer stair', () => {
    const doc = emptyDoc()
    const near = { ...stair, at: at(12 - 4.76, 0) }
    doc.levels[0].height = 4
    expect(stairProblem(doc, near)).not.toBeNull()
  })
})

describe('stairProblem: walls', () => {
  it('refuses a stair a wall of its level crosses', () => {
    expect(stairProblem(docWithWall(at(2, -3), at(2, 3)), stair)).not.toBeNull()
  })

  it('refuses a short wall standing entirely inside the footprint', () => {
    expect(stairProblem(docWithWall(at(1, 0), at(2, 0)), stair)).not.toBeNull()
  })

  it('accepts a wall alongside whose face touches the side of the stair', () => {
    // Centre line half a wall (0.075) outside the footprint's edge at z = 0.5.
    expect(stairProblem(docWithWall(at(-1, 0.575), at(6, 0.575)), stair)).toBeNull()
  })

  it('forgives a face 5 mm inside the footprint, not 2 cm', () => {
    expect(stairProblem(docWithWall(at(-1, 0.57), at(6, 0.57)), stair)).toBeNull()
    expect(stairProblem(docWithWall(at(-1, 0.555), at(6, 0.555)), stair)).not.toBeNull()
  })

  it('accepts a wall across the head whose face touches it', () => {
    expect(stairProblem(docWithWall(at(4.835, -2), at(4.835, 2)), stair)).toBeNull()
  })

  it('ignores a wall of the level above that stands clear of the hole (v13 rule 18)', () => {
    // The stair reaches the level 'up' (3.2 m), so a wall up there is checked, but this one is well off the hole.
    expect(stairProblem(docWithWall(at(-4, -3), at(-4, 3), { levelId: 'up' }), stair)).toBeNull()
  })

  it('refuses a wall of the level above that crosses the hole it cuts (v13 rule 18)', () => {
    expect(stairProblem(docWithWall(at(2, -3), at(2, 3), { levelId: 'up' }), stair)).toBe(STAIR_UPSTAIRS_WALL)
  })

  it('checks a curved wall along its arc, not its chord', () => {
    // The chord runs 1.5 m outside the stair; bulging 1.4 m (towards -z) brings the middle of the arc into it.
    const bent = docWithWall(at(0, 1.8), at(4, 1.8), { bulge: 1.4 })
    const bentAway = docWithWall(at(0, 1.8), at(4, 1.8), { bulge: -1.4 })
    expect(stairProblem(bent, stair)).not.toBeNull()
    expect(stairProblem(bentAway, stair)).toBeNull()
    expect(stairProblem(docWithWall(at(0, 1.8), at(4, 1.8)), stair)).toBeNull()
  })

  it('checks the upper level stair against the upper level walls', () => {
    const doc = docWithWall(at(2, -3), at(2, 3), { levelId: 'up' })
    expect(stairProblem(doc, { ...stair, levelId: 'up' })).not.toBeNull()
  })
})

describe('snapStairFoot', () => {
  it('rounds to the 0.5 m grid and stays on the lot', () => {
    expect(snapStairFoot(LOT24, at(0.74, -0.26))).toEqual(at(0.5, -0.5))
    expect(snapStairFoot(LOT24, at(15, -12.3))).toEqual(at(12, -12))
  })
})

describe('dirToward', () => {
  const foot = at(1, 1)

  it('picks the 90 degree direction nearest to the pointer', () => {
    expect(dirToward(foot, at(4, 1.5), 3)).toBe(0)
    expect(dirToward(foot, at(1.5, 4), 3)).toBe(1)
    expect(dirToward(foot, at(-4, 0.5), 3)).toBe(2)
    expect(dirToward(foot, at(0.5, -4), 0)).toBe(3)
  })

  it('takes the x axis on a 45 degree tie', () => {
    expect(dirToward(foot, at(3, 3), 3)).toBe(0)
    expect(dirToward(foot, at(-1, -1), 1)).toBe(2)
  })

  it('keeps the last direction while the pointer is on the foot', () => {
    expect(dirToward(foot, at(1, 1), 3)).toBe(3)
  })
})

describe('stepStairWidth', () => {
  it('steps by 0.05 within 0.6..2.0 (v12) without float drift', () => {
    expect(stepStairWidth(1, 1)).toBe(1.05)
    expect(stepStairWidth(1.05, 1)).toBe(1.1)
    expect(stepStairWidth(1.2, 1)).toBe(1.25)
    expect(stepStairWidth(2, 1)).toBe(2)
    expect(stepStairWidth(0.9, -1)).toBe(0.85)
    expect(stepStairWidth(0.6, -1)).toBe(0.6)
  })
})

describe('stairProblem: a climb stops at the floor above (v14 rule 22)', () => {
  it("refuses a climb past the floor above, with the reason", () => {
    const built = emptyDoc()
    built.levels.push({ id: 'up', height: 3 })
    // The floor above is 3.2 m up from the ground here.
    expect(stairProblem(built, { ...stair, climb: 3.5 })).toBe(STAIR_ABOVE_FLOOR)
    expect(stairProblem(built, { ...stair, climb: 3.2 })).toBeNull()
  })

  it('takes no floor above to stop it on the top level', () => {
    expect(stairProblem(emptyDoc(), { ...stair, climb: 3.5 })).not.toBe(STAIR_ABOVE_FLOOR)
  })
})
