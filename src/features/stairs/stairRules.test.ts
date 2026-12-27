import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Stair, Vec2, Wall } from '../../core/types'
import { crossesOutline, dirToward, snapStairFoot, STAIR_ABOVE_FLOOR, STAIR_THROUGH_WALL, STAIR_UPSTAIRS_WALL, stairProblem, stepStairWidth, wayAlongWall } from './stairRules'
import { stairRise } from '../../core/levels'
import { stairFootprint } from '../../core/stairs'
import { LOT_DEFAULT } from '../../core/constants'
import { referenceHouses } from '../../dev/referenceHouses'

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
      expect(stairProblem(doc, stair)).toBe(refused ? STAIR_THROUGH_WALL : null)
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

describe('wayAlongWall (SPEC v55 rule 21)', () => {
  // A wall along z = 0 from x -4 to 8 on a lot 24 m square, and another across x = 8.
  const doc = docWithWall(at(-4, 0), at(8, 0))
  const across = (x: number) => ({ ...doc, walls: { ...doc.walls, w2: { ...doc.walls.w1, id: 'w2', a: at(x, -5), b: at(x, 5) } } })

  it('climbs along the nearest wall within 1.5 m, towards the side with more room', () => {
    // 12 m to either edge from the middle; the wall across at x 8 leaves more room towards -x.
    expect(wayAlongWall(doc, 'ground', at(-1, 1), 1)).toBe(0)
    expect(wayAlongWall(doc, 'ground', at(1, 1), 1)).toBe(2)
    expect(wayAlongWall(across(8), 'ground', at(-1, 1), 1)).toBe(2)
    // Next to the wall across it goes along that one.
    expect(wayAlongWall(across(8), 'ground', at(7.5, 1), 0)).toBe(1)
  })

  it('counts the 1.5 m from the face of the wall', () => {
    expect(wayAlongWall(doc, 'ground', at(-1, 1.5), 1)).toBe(0)
    expect(wayAlongWall(doc, 'ground', at(-1, 1.6), 1)).toBe(1)
  })

  it('keeps the last way with no wall near, on another storey, and with the same room either way', () => {
    expect(wayAlongWall(doc, 'ground', at(0, 6), 3)).toBe(3)
    expect(wayAlongWall(doc, 'up', at(-1, 1), 3)).toBe(3)
    expect(wayAlongWall(doc, 'ground', at(0, 1), 2)).toBe(2)
    expect(wayAlongWall(doc, 'ground', at(0, 1), 1)).toBe(0)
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

describe('stairProblem: a wall under a flight or landing (v25 V17-V19)', () => {
  /** A low wall across the stair's x at this x, from z = -2 to 2 (0.15 m thick, so its faces are 0.075 m either side). */
  const lowAcross = (x: number, low: number, extra: Partial<Wall> = {}) => docWithWall(at(x, -2), at(x, 2), { low, ...extra })

  it('allows a 1.0 m low wall where the 3 m stair is high above it, and refuses a 2.6 m one there', () => {
    // At x = 2.925 (the wall's near face) the stringers' underside is about 1.74 m up.
    expect(stairProblem(lowAcross(3, 1), stair)).toBeNull()
    expect(stairProblem(lowAcross(3, 2.6), stair)).toBe(STAIR_THROUGH_WALL)
  })

  it('refuses any wall within the first 0.19 m, where the stringers reach the floor', () => {
    expect(stairProblem(lowAcross(0.1, 0.3), stair)).toBe(STAIR_THROUGH_WALL)
    expect(stairProblem(lowAcross(0.15, 0.3), stair)).toBe(STAIR_THROUGH_WALL)
  })

  it('refuses a wall that rises to the roof, however low it would be', () => {
    expect(stairProblem(lowAcross(3, 1, { toRoof: true }), stair)).toBe(STAIR_THROUGH_WALL)
  })

  it('refuses a full-height wall under the flight', () => {
    expect(stairProblem(docWithWall(at(3, -2), at(3, 2)), stair)).toBe(STAIR_THROUGH_WALL)
  })

  it('refuses any wall under a spiral', () => {
    const spiral: Stair = { ...stair, kind: 'spiral' }
    expect(stairProblem(docWithWall(at(0.5, -2), at(0.5, 2), { low: 0.3 }), spiral)).toBe(STAIR_THROUGH_WALL)
  })

  it('refuses a full-height wall at 45 degrees whose face reaches 0.012 m into the foot corner (as before v25)', () => {
    // The foot's corner (0, -0.5); the face cuts it 0.012 m in along the diagonal, the line 0.075 m behind the face.
    const inward = { x: Math.SQRT1_2, z: Math.SQRT1_2 }
    const tangent = { x: Math.SQRT1_2, z: -Math.SQRT1_2 }
    const centre = at(inward.x * (0.012 - 0.075), -0.5 + inward.z * (0.012 - 0.075))
    const a = at(centre.x - tangent.x * 2, centre.z - tangent.z * 2)
    const b = at(centre.x + tangent.x * 2, centre.z + tangent.z * 2)
    expect(stairProblem(docWithWall(a, b, { low: 2.6 }), stair)).toBe(STAIR_THROUGH_WALL)
    expect(stairProblem(docWithWall(b, a, { low: 2.6 }), stair)).toBe(STAIR_THROUGH_WALL)
  })

  it('allows a wall that only touches the outline', () => {
    // Along the stair's right side, its face on z = 0.5.
    expect(stairProblem(docWithWall(at(-1, 0.575), at(6, 0.575)), stair)).toBeNull()
  })

  it('allows a curved low wall under the high part', () => {
    expect(stairProblem(docWithWall(at(3.5, -2), at(3.5, 2), { low: 1, bulge: 0.2 }), stair)).toBeNull()
    expect(stairProblem(docWithWall(at(3.5, -2), at(3.5, 2), { low: 2.6, bulge: 0.2 }), stair)).toBe(STAIR_THROUGH_WALL)
  })

  it('follows a steeper going: 0.23 lifts the underside', () => {
    // At x = 1.925 the underside is about 1.09 m up at going 0.28 and 1.52 m at 0.23.
    expect(stairProblem(lowAcross(2, 1.4), stair)).toBe(STAIR_THROUGH_WALL)
    expect(stairProblem(lowAcross(2, 1.4), { ...stair, going: 0.23 })).toBeNull()
  })

  describe('the Optical Glass House ground U (0.9 m wide, 3.5 m, going 0.28)', () => {
    // Climbing -x from (-0.35, -3.85) and turning left (+z): the first flight z -4.3 … -3.4, the second -3.4 … -2.5,
    // each 2.52 m long; the landing x -3.77 … -2.87, 1.51 m under its top's 1.75 m.
    const u: Stair = { ...stair, at: at(-0.35, -3.85), dir: 2, width: 0.9, kind: 'u', turn: 'left' }
    const ogh = (a: Vec2, b: Vec2, low: number) => {
      const doc = docWithWall(a, b, { low })
      doc.levels[0].height = 3.3
      return doc
    }

    it('allows a 1.50 m low wall under the landing and refuses a 1.55 m one', () => {
      expect(stairProblem(ogh(at(-3.3, -5), at(-3.3, -2), 1.5), u)).toBeNull()
      expect(stairProblem(ogh(at(-3.3, -5), at(-3.3, -2), 1.55), u)).toBe(STAIR_THROUGH_WALL)
    })

    it('allows about 1.9 m under the second flight, 0.46 m along it', () => {
      // The second flight climbs +x from the landing (x = -2.87); its near face 0.46 m along is at x = -2.41.
      const x = -2.87 + 0.46 + 0.075
      expect(stairProblem(ogh(at(x, -3.35), at(x, -1.5), 1.9), u)).toBeNull()
      expect(stairProblem(ogh(at(x, -3.35), at(x, -1.5), 2), u)).toBe(STAIR_THROUGH_WALL)
    })
  })

  it('gives the pre-v25 answer for full-height walls: 2000 seeded straight, L and U stairs', () => {
    // A small seeded generator (mulberry32), so a failure can be replayed.
    let seed = 25
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const between = (low: number, high: number) => low + (high - low) * random()
    const kinds = [undefined, 'l', 'u'] as const
    let refused = 0
    for (let i = 0; i < 2000; i++) {
      const s: Stair = {
        ...stair,
        at: at(between(-3, 3), between(-3, 3)),
        dir: Math.floor(random() * 4) as Stair['dir'],
        width: between(0.8, 1.2),
        kind: kinds[Math.floor(random() * 3)],
        turn: random() < 0.5 ? 'left' : 'right',
      }
      // A wall somewhere about the stair, straight or curved, with its body to one side or centred.
      const a = at(s.at.x + between(-5, 5), s.at.z + between(-5, 5))
      const b = at(a.x + between(-4, 4), a.z + between(-4, 4))
      const extra: Partial<Wall> = { height: 2.6, thickness: between(0.1, 0.3), offset: random() < 0.3 ? between(-0.1, 0.1) : 0, bulge: random() < 0.2 ? between(-0.5, 0.5) : 0 }
      const doc = docWithWall(a, b, extra)
      const bare = docWithWall(at(100, 100), at(101, 100))
      delete bare.walls.w1
      const rise = stairRise(doc, s)
      const old = stairProblem(bare, s) ?? (crossesOutline(doc.walls.w1, stairFootprint(s, rise)) ? STAIR_THROUGH_WALL : null)
      if (old === STAIR_THROUGH_WALL) refused++
      expect(stairProblem(doc, s), `stair ${i}`).toBe(old)
    }
    // The walls do reach the stairs often enough to test something.
    expect(refused).toBeGreaterThan(200)
  })

  it('leaves every reference stair as it was: each one stands', () => {
    const answers = Object.values(referenceHouses()).flatMap((doc) => Object.values(doc.stairs).map((s) => stairProblem(doc, s)))
    expect(answers).toHaveLength(5)
    expect(answers.every((answer) => answer === null)).toBe(true)
  })
})
