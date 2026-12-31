// v55 (SPEC v55 rules 7 and 34): a wall that hangs over the steps, or has an opening the stair goes through, does not stop a
// stair where a walker passes; whatever is allowed the walker climbs and comes down again.
import { describe, expect, it } from 'vitest'
import { STEP_UP } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { levelBase, stairRise } from '../../core/levels'
import { stairPlan, stairPoint } from '../../core/stairs'
import type { HouseDoc, Opening, Stair, StairBend, Vec2, Wall } from '../../core/types'
import { standAt, walkStep, walkWorld, type WalkInput, type WalkState } from '../../scene/walk/walker'
import { addOpening, at } from '../walls/testDocs'
import { STAIR_LOW_WALL, STAIR_THROUGH_WALL, STAIR_UPSTAIRS_WALL, stairProblem } from './stairRules'

const forward: WalkInput = { forward: true, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }

interface Across {
  a: Vec2
  b: Vec2
  base?: number
  bulge?: number
  levelId?: string
  door?: Partial<Opening>
}

/** A storey `height` high with one more on it, this stair on the ground and one wall across it. */
function house(across: Across | null, patch: Partial<Stair> = {}, height = 3): { doc: HouseDoc; stair: Stair } {
  const doc = emptyDoc()
  doc.levels = [
    { id: 'ground', height },
    { id: 'up', height: 3 },
  ]
  const wall = (id: string, levelId: string, a: Vec2, b: Vec2, more: Partial<Wall> = {}) => {
    doc.walls[id] = { id, levelId, a, b, bulge: 0, finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() }, ...more }
  }
  const corners = [at(-9, -9), at(9, -9), at(9, 9), at(-9, 9)]
  for (const levelId of ['ground', 'up']) corners.forEach((a, i) => wall(`${levelId}-${i}`, levelId, a, corners[(i + 1) % 4]))
  if (across) {
    const { a, b, base, bulge = 0, levelId = 'ground', door } = across
    wall('across', levelId, a, b, { bulge, ...(base ? { base } : {}) })
    if (door) Object.assign(addOpening(doc, 'door', 'across', Math.hypot(b.x - a.x, b.z - a.z) / 2).openings.door, door)
  }
  const stair: Stair = { id: 's', levelId: 'ground', at: at(0, 0), dir: 0, width: 0.8, finish: DEFAULT_FINISH.stair(), ...patch }
  doc.stairs.s = stair
  return { doc, stair }
}

/** the middle of a step of the straight stair, counted from 1, with treads 0.28 m deep */
const step = (n: number) => (n - 0.5) * 0.28
/** a wall square across the climb there */
const square = (x: number, more: Partial<Across> = {}): Across => ({ a: at(x, -3), b: at(x, 3), ...more })

/** Along the middle of its flights and over its landings, from before its foot to past its head. */
function routeOf(doc: HouseDoc, stair: Stair): Vec2[] {
  const plan = stairPlan(stair, stairRise(doc, stair))
  const route = [stairPoint(stair, { f: -0.6, s: 0 })]
  plan.flights.forEach((flight, i) => {
    const length = (flight.risers - 1) * flight.going + (i === plan.flights.length - 1 ? 0.6 : 0)
    for (let t = 0; t <= length + 1e-9; t += 0.1) route.push(stairPoint(stair, { f: flight.at.f + flight.along.f * t, s: flight.at.s + flight.along.s * t }))
    const landing = plan.landings[i]
    if (landing) route.push(stairPoint(stair, { f: (landing.from.f + landing.to.f) / 2, s: (landing.from.s + landing.to.s) / 2 }))
  })
  return route
}

/** The height a walker ends at, sent along the route point by point for up to 20 s. */
function walk(doc: HouseDoc, route: Vec2[], below: number, there: (feet: number) => boolean): number {
  const world = walkWorld(doc)
  let state: WalkState = standAt(world, route[0], below)!
  let k = 0
  const gap = (p: Vec2) => Math.hypot(p.x - state.position.x, p.z - state.position.z)
  for (let i = 0; i < 600 && !there(state.position.y); i++) {
    while (k < route.length - 1 && gap(route[k]) < 0.4) k++
    const yaw = Math.atan2(state.position.x - route[k].x, state.position.z - route[k].z)
    state = walkStep(world, { ...state, yaw }, forward, 1 / 30)
  }
  return state.position.y
}

/** 'both ways', or what of the two the walker cannot do. */
function walked({ doc, stair }: { doc: HouseDoc; stair: Stair }): string {
  const top = levelBase(doc, 'up')
  const route = routeOf(doc, stair)
  const up = walk(doc, route, STEP_UP, (feet) => feet >= top - 0.02) >= top - 0.02
  const down = walk(doc, [...route].reverse(), top + STEP_UP, (feet) => feet <= 0.05) <= 0.05
  return up && down ? 'both ways' : [up ? '' : 'not up', down ? '' : 'not down'].filter(Boolean).join(', ')
}

const problemOf = ({ doc, stair }: { doc: HouseDoc; stair: Stair }) => stairProblem(doc, stair)

/** What the rule says of these cases, and that the walker does as it says: at two widths, with the handrails that stand in its way. */
const LOW = STAIR_LOW_WALL
const widths = [0.8, 0.6].flatMap((width) => (['auto', 'both'] as const).map((handrail) => ({ width, handrail })))

describe('measured with the walker, straight stairs of 3.2 m (v55 rule 7)', () => {
  const hanging = (n: number, base: number): Across => square(step(n), { base })
  const doorway = (n: number, height: number, more: Partial<Opening> = {}): Across => square(step(n), { door: { width: 1.2, height, sill: 0, ...more } })
  it.each([
    ['a wall over step 1 from 2.0 m', hanging(1, 2), LOW],
    ['a wall over step 1 from 2.2 m', hanging(1, 2.2), LOW],
    ['a wall over step 1 from 2.4 m', hanging(1, 2.4), null],
    ['a wall over step 3 from 2.0 m', hanging(3, 2), LOW],
    ['a wall over step 3 from 2.2 m', hanging(3, 2.2), LOW],
    ['a wall over step 3 from 2.4 m', hanging(3, 2.4), LOW],
    ['a wall over step 3 from 2.6 m', hanging(3, 2.6), LOW],
    ['a wall over step 3 from 2.8 m', hanging(3, 2.8), null],
    ['a wall over step 6 from 2.0 m', hanging(6, 2), LOW],
    ['a wall over step 6 from 2.2 m', hanging(6, 2.2), LOW],
    ['a wall over step 6 from 2.4 m', hanging(6, 2.4), LOW],
    ['a wall from 2.0 m that step 12 reaches into', hanging(12, 2), STAIR_THROUGH_WALL],
    ['a door of 2.1 m at step 1', doorway(1, 2.1), LOW],
    ['a door of 2.4 m at step 1', doorway(1, 2.4), null],
    ['a door of 2.4 m at step 4', doorway(4, 2.4), LOW],
    ['a door of 2.4 m at step 14', doorway(14, 2.4), STAIR_THROUGH_WALL],
    ['a door with a side in the stair', doorway(1, 2.4, { offset: 3.35 }), STAIR_THROUGH_WALL],
  ])('%s', (_, across, reason) => {
    for (const patch of widths) {
      const made = house(across, patch)
      expect(problemOf(made)).toBe(reason)
      // Past a door's side that stands in the stair a narrow walker may still squeeze: that one is refused for touching.
      if (reason !== STAIR_THROUGH_WALL) expect(walked(made)).toMatch(reason === null ? /^both ways$/ : /^not/)
    }
  })
})

describe('a wall that hangs over the steps (v55 rule 7)', () => {
  it('over the second flight of an L', () => {
    // Three steps, a landing, then along +z: the wall hangs over the second flight's first steps in a storey of 4 m.
    const bent = (base: number) => house({ a: at(-2, 0.7), b: at(4, 0.7), base }, { bends: [{ steps: 4, turn: 'right' }] }, 4)
    expect(problemOf(bent(2.6))).toBe(STAIR_LOW_WALL)
    expect(problemOf(bent(3.2))).toBeNull()
    expect(walked(bent(3.2))).toBe('both ways')
  })

  it('never a curved one, and never one that stands on the floor', () => {
    expect(problemOf(house(square(step(1), { base: 2.6, bulge: 0.3 })))).toBe(STAIR_THROUGH_WALL)
    expect(problemOf(house(square(step(1))))).toBe(STAIR_THROUGH_WALL)
  })
})

describe('a wall with an opening the stair goes through (v55 rule 7)', () => {
  const door = (x: number, more: Partial<Opening>, base?: number) => house(square(x, { base, door: { width: 1.2, height: 2.4, sill: 0, ...more } }))
  it('one as wide as the stair and high enough', () => {
    expect(problemOf(door(step(1), {}))).toBeNull()
    expect(walked(door(step(1), {}))).toBe('both ways')
    // A side that only touches the stair does not stand in it: 0.2 m free each side when centred.
    expect(problemOf(door(step(1), { offset: 3.2 }))).toBeNull()
  })

  it('v57: glass that swings, as wood does (SPEC v57 rule 55)', () => {
    expect(problemOf(door(step(1), { fill: 'glass', glazing: 'hinged' }))).toBeNull()
    expect(walked(door(step(1), { fill: 'glass', glazing: 'hinged' }))).toBe('both ways')
  })

  it('not a round one, not fixed glass, not one with its bottom over the lowest step, not one in a wall that hangs', () => {
    expect(problemOf(door(step(1), { shape: 'round', width: 2.4 }))).toBe(STAIR_THROUGH_WALL)
    expect(problemOf(door(step(1), { fill: 'glass', glazing: 'fixed' }))).toBe(STAIR_THROUGH_WALL)
    expect(problemOf(door(step(1), { sill: 0.25 }))).toBe(STAIR_THROUGH_WALL)
    // Walk takes a wall that hangs for whole, doors and all.
    const hung = door(step(3), { height: 1, sill: 0 }, 1.9)
    expect(problemOf(hung)).toBe(STAIR_LOW_WALL)
    expect(walked(hung)).not.toBe('both ways')
  })

  it('not one Walk cannot take for a doorway: no floor and no step a step or less under its bottom, at its middle', () => {
    // The stair goes through its side; its middle is beside the stair, over the floor 0.35 m lower.
    const beside = door(0.9, { width: 2.4, height: 2.55, sill: 0.35, offset: 3.7 })
    expect(walked(beside)).not.toBe('both ways')
    expect(problemOf(beside)).toBe(STAIR_LOW_WALL)
    // The same door, its bottom one step over the floor, and one with its middle over the steps.
    const near = door(0.9, { width: 2.4, height: 2.65, sill: 0.3, offset: 3.7 })
    expect(problemOf(near)).toBeNull()
    expect(walked(near)).toBe('both ways')
    const over = door(0.9, { width: 2.4, height: 2.6, sill: 0.35 })
    expect(problemOf(over)).toBeNull()
    expect(walked(over)).toBe('both ways')
  })

  it('an arch counts to where its sides end', () => {
    expect(problemOf(door(step(1), { shape: 'arch', height: 2.6 }))).toBe(STAIR_LOW_WALL)
    expect(problemOf(door(step(1), { shape: 'arch', height: 2.95 }))).toBeNull()
  })
})

describe('a wall over a spiral (v55 rule 7)', () => {
  /** eight treads up to a loft, round from the first at +x towards +z, and a wall across its first treads' outer half */
  const loft = (base: number, x = 0.85) => house({ a: at(x, -3), b: at(x, 3), base }, { kind: 'spiral', turn: 'right', width: 1, climb: 1.5 })

  it('is passed under where the treads there are low enough, and never where it meets the post', () => {
    const free = loft(2.6)
    expect(problemOf(free)).toBeNull()
    const { post, radius, treads } = stairPlan(free.stair, stairRise(free.doc, free.stair)).spiral!
    const mid = (post + radius) / 2
    const route = [at(mid, -1.2), ...treads.map(({ angle }) => at(mid * Math.cos(angle), mid * Math.sin(angle)))]
    const top = treads[treads.length - 1].top
    expect(walk(free.doc, route, STEP_UP, (feet) => feet >= top - 0.02)).toBeCloseTo(top)
    expect(walk(free.doc, [...route].reverse(), top + STEP_UP, (feet) => feet <= 0.05)).toBeLessThanOrEqual(0.05)
    expect(problemOf(loft(2))).toBe(STAIR_LOW_WALL)
    expect(problemOf(loft(2.6, 0))).toBe(STAIR_THROUGH_WALL)
  })
})

describe('a wall upstairs over the hole (v55 rule 7)', () => {
  it('refuses the stair where it stands on the floor the hole would take away (v13 rule 18), however far below the steps are', () => {
    for (const x of [step(1), step(2), 2]) expect(problemOf(house(square(x, { levelId: 'up' })))).toBe(STAIR_UPSTAIRS_WALL)
  })

  it('lets it be where it hangs over its floor, high enough over the steps', () => {
    const low = house(square(step(2), { levelId: 'up', base: 0.6 }))
    expect(problemOf(low)).toBeNull()
    expect(walked(low)).toBe('both ways')
  })
})

describe('a wall that hangs upstairs over the top steps (v55 rule 7)', () => {
  // The floor one arrives on is a riser over the last step, and a body stands on it until all of it is on the steps.
  it.each([
    ['3.2 m, over the last step but one', 3.2, 4.729],
    ['3.6 m, over the end of the last step', 3.6, 5.878],
  ])('leaves 1.8 m over that floor too: a storey of %s', (_, height, x) => {
    const hung = (base: number) => house({ a: at(-2, -x), b: at(2, -x), levelId: 'up', base }, { dir: 3, width: 0.9 }, height)
    expect(problemOf(hung(1.75))).toBe(STAIR_UPSTAIRS_WALL)
    expect(walked(hung(1.75))).not.toBe('both ways')
    expect(problemOf(hung(1.8))).toBeNull()
    expect(walked(hung(1.8))).toBe('both ways')
  })

  it('only where that floor is near: 0.5 m before the head the steps count alone', () => {
    // In a storey of 3 m the head is 4.76 m on; the wall is 0.15 m thick.
    const hung = (x: number) => house(square(x, { levelId: 'up', base: 1.7 }))
    expect(problemOf(hung(4.76 - 0.075 - 0.49))).toBe(STAIR_UPSTAIRS_WALL)
    expect(problemOf(hung(4.76 - 0.075 - 0.51))).toBeNull()
    expect(walked(hung(4.76 - 0.075 - 0.51))).toBe('both ways')
  })

  it('whatever is allowed the walker climbs and comes down: 300 random ones', () => {
    let seed = 11
    const next = (count: number) => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
      return Math.floor((seed / 2 ** 32) * count)
    }
    const stuck: string[] = []
    let allowed = 0
    for (let tries = 0; tries < 6000 && allowed < 300; tries++) {
      const bends: StairBend[] = next(2) ? [{ steps: 3 + next(6), turn: next(2) ? 'left' : 'right', ...(next(3) ? {} : { half: true }) }] : []
      const patch: Partial<Stair> = { width: 0.6 + next(9) * 0.05, dir: next(4) as Stair['dir'], going: [undefined, 0.23, 0.3][next(3)], handrail: (['auto', 'both', undefined] as const)[next(3)], bends }
      const height = [2.4, 3, 3.2, 3.6][next(4)]
      const alone = house(null, patch, height)
      if (problemOf(alone)) continue
      const flight = stairPlan(alone.stair, stairRise(alone.doc, alone.stair)).flights.at(-1)!
      const { at: foot, along } = flight
      // One less than 0.01 m into the stair only touches it, and is not asked.
      const t = (flight.risers - 1) * flight.going + 0.064 - next(1000) / 1000
      const spot = (s: number) => stairPoint(alone.stair, { f: foot.f + along.f * t - along.s * s, s: foot.s + along.s * t + along.f * s })
      const across: Across = { a: spot(-2), b: spot(2), levelId: 'up', base: 1.4 + next(15) * 0.05 }
      const made = house(across, patch, height)
      if (problemOf(made)) continue
      allowed++
      const result = walked(made)
      if (result !== 'both ways') stuck.push(`${result}: ${JSON.stringify({ height, patch, t, base: across.base })}`)
    }
    expect(allowed).toBe(300)
    expect(stuck).toEqual([])
  })
})

it('counts a step whose edge lies exactly as far from the wall as a body reaches: Walk stands on it', () => {
  // The wall upstairs hangs from 4.3 m; the sixth step of the second flight, 2.53 m up, begins 0.5 m from its face.
  const edge = house({ ...square(0, { levelId: 'up', base: 0.6 }), a: at(-4.5, -0.9), b: at(3.5, -0.9) }, { width: 0.65, going: 0.23, bends: [{ steps: 7, turn: 'left' }] }, 3.5)
  expect(walked(edge)).toBe('not down')
  expect(problemOf(edge)).toBe(STAIR_UPSTAIRS_WALL)
})

it('whatever is allowed the walker climbs and comes down: 400 random walls over random stairs', () => {
  let seed = 7
  const next = (count: number) => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
    return Math.floor((seed / 2 ** 32) * count)
  }
  const stuck: string[] = []
  let [allowed, doors] = [0, 0]
  for (let tries = 0; tries < 20000 && allowed < 400; tries++) {
    const bends: StairBend[] | undefined = next(2) ? [{ steps: 2 + next(6), turn: next(2) ? 'left' : 'right', ...(next(3) ? {} : { half: true }) }] : undefined
    const patch: Partial<Stair> = {
      width: 0.6 + next(13) * 0.05,
      going: [undefined, 0.23, 0.3][next(3)],
      handrail: (['auto', 'both', undefined] as const)[next(3)],
      bends,
    }
    const height = 3 + next(5) * 0.25
    if (problemOf(house(null, patch, height))) continue
    // Across the stair at any slant, so that it runs over whatever part of it lies there.
    const [x, z, angle] = [next(50) * 0.1 - 0.5, next(40) * 0.1 - 2, (next(12) * Math.PI) / 12]
    const [dx, dz] = [Math.cos(angle) * 4, Math.sin(angle) * 4]
    const levelId = next(4) ? 'ground' : 'up'
    const door = next(3) ? { width: 1 + next(31) * 0.1, height: 2 + next(9) * 0.1, sill: next(15) * 0.05, offset: 4 + (next(31) - 15) * 0.1 } : undefined
    const base = levelId === 'up' || door ? next(8) * 0.15 : 1.8 + next(16) * 0.1
    const across: Across = { a: at(x - dx, z - dz), b: at(x + dx, z + dz), base, levelId, door }
    const made = house(across, patch, height)
    // Only what the rule lets through: one clear of the outline was allowed before.
    if (problemOf(made) || !problemOf(house({ ...across, base: undefined, door: undefined, bulge: 1e-4 }, patch, height))) continue
    allowed++
    if (door) doors++
    const result = walked(made)
    if (result !== 'both ways') stuck.push(`${result}: ${JSON.stringify({ height, patch, across })}`)
  }
  expect(allowed).toBe(400)
  expect(doors).toBeGreaterThan(80)
  expect(stuck).toEqual([])
})
