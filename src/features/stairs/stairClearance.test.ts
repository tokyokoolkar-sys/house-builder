// v25 (SPEC V10-V15): room at a stair's foot and top.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { HouseDoc, Opening, Stair, Vec2, Wall } from '../../core/types'
import { referenceHouses } from '../../dev/referenceHouses'
import { addOpening } from '../walls/testDocs'
import { stairEndWarnings, stairEndZones } from './stairClearance'

const at = (x: number, z: number): Vec2 => ({ x, z })
const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)]

/** On the 3 m ground, climbing +x from the origin to the level above: 4.76 m long, 1 m wide (z -0.5..0.5). */
const stair: Stair = { id: 's1', levelId: 'ground', at: at(0, 0), dir: 0, width: 1, finish: DEFAULT_FINISH.stair() }
const HEAD = 4.76

function wall(id: string, a: Vec2, b: Vec2, extra: Partial<Wall> = {}): Wall {
  return { id, levelId: 'ground', a, b, bulge: 0, finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() }, ...extra }
}

/** The ground and a level above, which has a drawn floor over the whole lot, so the top steps onto floor. */
function house(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 3 })
  doc.floors.f = { id: 'f', levelId: 'up', nodes: rect(-10, -10, 10, 10), finish: DEFAULT_FINISH.floor(), height: 0, sideFinish: DEFAULT_FINISH.wall() }
  doc.stairs.s1 = stair
  return doc
}

/** A 4 m wall across x at this x (0.15 m thick), from z = -2 to 2, so its face nearer the origin is 0.075 m closer. */
const across = (id: string, x: number, extra: Partial<Wall> = {}) => wall(id, at(x, -2), at(x, 2), extra)

const TIGHT = (end: 'foot' | 'top', metres: number) => `Tight at the ${end}: ${metres} m clear (0.6 m is comfortable)`

describe('stairEndWarnings: the foot (V10, V13, V14)', () => {
  it('gives nothing for a stair with room at both ends', () => {
    expect(stairEndWarnings(house(), stair)).toEqual([])
  })

  it('measures a wall 0.09 m in front of the foot', () => {
    const doc = house()
    doc.walls.w = across('w', -0.09 - 0.075)
    expect(stairEndWarnings(doc, stair)).toEqual([TIGHT('foot', 0.09)])
  })

  it('leaves a door in that wall clear, as wide as the door', () => {
    const doc = house()
    doc.walls.w = across('w', -0.09 - 0.075)
    addOpening(doc, 'o', 'w', 2, 'door')
    doc.openings.o = { ...doc.openings.o, width: 1.2 }
    expect(stairEndWarnings(doc, stair)).toEqual([])
  })

  it('counts the wall beside a door narrower than the stair', () => {
    const doc = house()
    doc.walls.w = across('w', -0.09 - 0.075)
    addOpening(doc, 'o', 'w', 2, 'door')
    doc.openings.o = { ...doc.openings.o, width: 0.8 }
    expect(stairEndWarnings(doc, stair)).toEqual([TIGHT('foot', 0.09)])
  })

  it('takes sliding glass at floor height as a doorway, and fixed glass as wall', () => {
    const glass = (change: Partial<Opening>) => {
      const doc = house()
      doc.walls.w = across('w', -0.09 - 0.075)
      addOpening(doc, 'o', 'w', 2, 'glassWall')
      doc.openings.o = { ...doc.openings.o, sill: 0, width: 1.6, ...change }
      return stairEndWarnings(doc, stair)
    }
    expect(glass({})).toEqual([])
    expect(glass({ glazing: 'hinged' })).toEqual([])
    expect(glass({ glazing: 'fixed' })).toEqual([TIGHT('foot', 0.09)])
    expect(glass({ glass: { pattern: 'blocks', size: 0.03, tint: 'clear', roughness: 0, block: { w: 0.235, h: 0.05, joint: 0.006 } } })).toEqual([TIGHT('foot', 0.09)])
  })

  it('steps over a low wall no higher than a step, and not over a taller one', () => {
    const doc = house()
    doc.walls.w = across('w', -0.3, { low: 0.3 })
    expect(stairEndWarnings(doc, stair)).toEqual([])
    doc.walls.w = across('w', -0.3, { low: 0.4 })
    expect(stairEndWarnings(doc, stair)).toEqual([TIGHT('foot', 0.22)])
  })

  it('counts a column, another stair and a placed railing', () => {
    const column = house()
    column.columns.c = { id: 'c', levelId: 'ground', at: at(-0.4, 0.3), section: 'square', width: 0.2, height: 3, finish: DEFAULT_FINISH.steel() }
    expect(stairEndWarnings(column, stair)).toEqual([TIGHT('foot', 0.3)])
    const other = house()
    // Climbing -z past the foot, its side 0.25 m out from it.
    other.stairs.s2 = { ...stair, id: 's2', at: at(-0.75, 3), dir: 3 }
    expect(stairEndWarnings(other, stair)).toEqual([TIGHT('foot', 0.25)])
    const railing = house()
    railing.railings.r = { id: 'r', levelId: 'ground', nodes: [at(-0.5, -2), at(-0.5, 2)], kind: 'bars', height: 1, finish: DEFAULT_FINISH.steel() }
    expect(stairEndWarnings(railing, stair)[0]).toMatch(/^Tight at the foot: 0\.4\d m clear/)
  })

  it('keeps the wall whole at a doorway the walker cannot pass (V13, as the walk\'s doorwayOf)', () => {
    const blocked = (change: Partial<Opening>, extra: Partial<Wall> = {}) => {
      const doc = house()
      doc.walls.w = across('w', -0.09 - 0.075, extra)
      addOpening(doc, 'o', 'w', 2, 'door')
      doc.openings.o = { ...doc.openings.o, sill: 0, width: 1.2, height: 2.1, ...change }
      return stairEndWarnings(doc, stair)
    }
    expect(blocked({})).toEqual([])
    expect(blocked({ shape: 'round' })).toEqual([TIGHT('foot', 0.09)])
    expect(blocked({ height: 1 })).toEqual([TIGHT('foot', 0.09)])
    // On a 0.25 m platform, its sill 0.3 m up: 0.55 m over the floor in front of the stair.
    expect(blocked({ sill: 0.3 }, { base: 0.25 })).toEqual([TIGHT('foot', 0.09)])
  })

  it('reads the lot\'s edge as a drop on the ground', () => {
    const doc = house()
    const near = { ...stair, at: at(-12 + 0.25, 0) }
    doc.stairs.s1 = near
    expect(stairEndWarnings(doc, near)).toEqual([TIGHT('foot', 0.25)])
    const edge = { ...stair, at: at(-12, 0) }
    doc.stairs.s1 = edge
    expect(stairEndWarnings(doc, edge)).toEqual(['No floor to step onto at the foot'])
  })
})

describe('stairEndWarnings: the top (V12, V13)', () => {
  it('counts a tall wall rising from below into the level above, and not a wall of the ground alone', () => {
    const doc = house()
    doc.walls.w = across('w', HEAD + 0.2 + 0.075, { heightTo: 'up' })
    expect(stairEndWarnings(doc, stair)).toEqual([TIGHT('top', 0.2)])
    doc.walls.w = across('w', HEAD + 0.2 + 0.075)
    expect(stairEndWarnings(doc, stair)).toEqual([])
  })

  it('keeps a tall wall whole up there although a door parts it on the ground', () => {
    const doc = house()
    doc.walls.w = across('w', HEAD + 0.09 + 0.075, { heightTo: 'up' })
    addOpening(doc, 'o', 'w', 2, 'door')
    doc.openings.o = { ...doc.openings.o, sill: 0, width: 1.2 }
    expect(stairEndWarnings(doc, stair)).toEqual(['Tight at the top: 0.09 m clear (0.6 m is comfortable)'])
  })

  it('counts a wall of the level above, but not one hanging over its floor', () => {
    const doc = house()
    doc.walls.w = across('w', HEAD + 0.2 + 0.075, { levelId: 'up' })
    expect(stairEndWarnings(doc, stair)).toEqual([TIGHT('top', 0.2)])
    doc.walls.w = across('w', HEAD + 0.2 + 0.075, { levelId: 'up', base: 1.8 })
    expect(stairEndWarnings(doc, stair)).toEqual([])
  })

  it('reads a void past the head as no floor', () => {
    // A room upstairs, so the top stands on the level's slab, and a void past the head.
    const doc = emptyDoc()
    doc.levels.push({ id: 'up', height: 3 })
    doc.stairs.s1 = stair
    const corners = [at(-3, -3), at(8, -3), at(8, 3), at(-3, 3)]
    corners.forEach((a, i) => (doc.walls[`u${i}`] = wall(`u${i}`, a, corners[(i + 1) % 4], { levelId: 'up' })))
    expect(stairEndWarnings(doc, stair)).toEqual([])
    doc.voids.v = { id: 'v', levelId: 'up', nodes: rect(HEAD, -1, 6, 1), railing: false, railingFinish: DEFAULT_FINISH.steel() }
    expect(stairEndWarnings(doc, stair)).toEqual(['No floor to step onto at the top'])
    doc.voids.v = { ...doc.voids.v, nodes: rect(HEAD + 0.35, -1, 6, 1) }
    expect(stairEndWarnings(doc, stair)).toEqual([TIGHT('top', 0.35)])
  })

  it('measures a stair climbing to a platform on the platform', () => {
    // A ground-only house: the stair climbs 1.2 m onto a platform; 7 risers, its head 1.68 m out.
    const doc = emptyDoc()
    const low = { ...stair, climb: 1.2 }
    doc.stairs.s1 = low
    const platform = (to: number) => ({ id: 'p', levelId: 'ground', nodes: rect(1.5, -2, to, 2), finish: DEFAULT_FINISH.floor(), height: 1.2, sideFinish: DEFAULT_FINISH.wall() })
    doc.floors.p = platform(1.68 + 0.3)
    expect(stairEndWarnings(doc, low)).toEqual([TIGHT('top', 0.3)])
    doc.floors.p = platform(5)
    expect(stairEndWarnings(doc, low)).toEqual([])
    // A low wall on the ground under the platform's top is not in the way up there; one higher than a step over it is.
    doc.walls.w = across('w', 1.68 + 0.2 + 0.075, { low: 1.4 })
    expect(stairEndWarnings(doc, low)).toEqual([])
    doc.walls.w = across('w', 1.68 + 0.2 + 0.075, { low: 1.6 })
    expect(stairEndWarnings(doc, low)).toEqual([TIGHT('top', 0.2)])
  })
})

describe('stairEndWarnings: a spiral (V10)', () => {
  const spiral: Stair = { ...stair, kind: 'spiral' }
  const zonesOf = (doc: HouseDoc) => stairEndZones(doc, spiral)!

  it('puts the foot against the first tread\'s leading edge, on the side the climb comes from, and the top outward', () => {
    const doc = house()
    doc.stairs.s1 = spiral
    const { foot, top } = zonesOf(doc)
    // Turning left (the default) the treads go round towards -s, so one comes onto the first from +s, at +15°.
    const lead = Math.PI / 12
    expect(foot.across.x).toBeCloseTo(Math.cos(lead), 6)
    expect(foot.across.z).toBeCloseTo(Math.sin(lead), 6)
    expect(foot.out.x).toBeCloseTo(-Math.sin(lead), 6)
    expect(foot.out.z).toBeCloseTo(Math.cos(lead), 6)
    expect(top.out.x * (top.origin.x - spiral.at.x) + top.out.z * (top.origin.z - spiral.at.z)).toBeGreaterThan(0)
    expect(stairEndWarnings(doc, spiral)).toEqual([])
  })

  for (const end of ['foot', 'top'] as const) {
    it(`measures a wall 0.2 m out from the ${end}`, () => {
      const doc = house()
      doc.stairs.s1 = spiral
      const zone = zonesOf(doc)[end]
      const d = 0.2 + 0.075
      const middle = at(zone.origin.x + zone.out.x * d, zone.origin.z + zone.out.z * d)
      const a = at(middle.x - zone.across.x * 2, middle.z - zone.across.z * 2)
      const b = at(middle.x + zone.across.x * 2, middle.z + zone.across.z * 2)
      doc.walls.w = wall('w', a, b, { levelId: end === 'top' ? 'up' : 'ground' })
      expect(stairEndWarnings(doc, spiral)).toEqual([TIGHT(end, 0.2)])
    })
  }
})

describe('stairEndWarnings: the reference houses (pinned)', () => {
  it('gives these warnings for every stair', () => {
    const got = Object.entries(referenceHouses()).flatMap(([name, doc]) =>
      Object.values(doc.stairs).map((s) => [name, s.levelId === doc.levels[0].id ? 'ground' : 'upper', stairEndWarnings(doc, s)]),
    )
    expect(got).toEqual([
      ['cottage', 'ground', [TIGHT('foot', 0.42)]],
      ['split-house', 'ground', ['No floor to step onto at the top']],
      ['v15', 'ground', [TIGHT('foot', 0.32)]],
      // The Optical Glass House has room at both ends of both stairs (its walk test calls this rule too).
      ['optical-glass', 'ground', []],
      ['optical-glass', 'upper', []],
    ])
  })
})

describe('stairEndWarnings: a raised platform in a zone (v26, V13)', () => {
  /** A 2 x 2 m platform this high, its near edge `gap` metres in front of the foot (x = -gap), across the stair. */
  const platform = (gap: number, height = 0.45) => {
    const doc = house()
    doc.floors.p = { id: 'p', levelId: 'ground', nodes: rect(-gap - 2, -1, -gap, 1), finish: DEFAULT_FINISH.floor(), height, sideFinish: DEFAULT_FINISH.wall() }
    return doc
  }

  it('counts a platform 0.3 m in front of the foot as in the way, as a wall', () => {
    expect(stairEndWarnings(platform(0.3), stair)).toEqual([TIGHT('foot', 0.3)])
  })

  it('leaves the foot clear with the platform 0.8 m away', () => {
    expect(stairEndWarnings(platform(0.8), stair)).toEqual([])
  })

  it('steps onto a platform no higher than a step, as over a low wall', () => {
    expect(stairEndWarnings(platform(0.3, 0.3), stair)).toEqual([])
  })

  it('does not count the platform a stair stands on, nor one it climbs onto', () => {
    const doc = platform(0.3)
    // The stair moved up onto the platform, its foot 1 m in from the platform's far edge: the platform is its floor.
    doc.stairs.s1 = { ...stair, at: at(-1.3, 0), dir: 2, base: 0.45 }
    expect(stairEndWarnings(doc, doc.stairs.s1).filter((w) => w.includes('foot'))).toEqual([])
  })
})
