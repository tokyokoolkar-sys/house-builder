// v26: an L or U stair climbs from its foot to the floor above at every width from 0.6 m, with any handrail. The outer
// handrail used to be drawn straight across the landing from the first flight's head to the next flight's foot, so it
// stood in the walker's way on the landing at every width (and on screen it crossed the landing at hand height).
// v55 (SPEC v55 rule 13): so does a stair of several landings.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { STEP_UP } from '../../core/constants'
import { levelBase, stairRise } from '../../core/levels'
import { stairPlan, stairPoint } from '../../core/stairs'
import type { HouseDoc, Stair, StairBend, Vec2 } from '../../core/types'
import { styledStair } from '../../core/stairStyles'
import { stairRails } from '../../features/stairs/handrails'
import { openSides } from '../../features/stairs/openSides'
import { stairProblem } from '../../features/stairs/stairRules'
import { addWall, at, house, rect } from '../../features/voids/testDocs'
import { stairParts } from './meets'
import { standAt, walkStep, walkWorld, type WalkInput, type WalkState } from './walker'

const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }

/** The stair's route: along the middle of each flight, the landing's middle between them, and on past the arrival, within the 0.6 m a stair keeps clear there. */
function routeOf(doc: HouseDoc, stair: Stair): Vec2[] {
  const plan = stairPlan(stair, stairRise(doc, stair))
  const route: Vec2[] = []
  plan.flights.forEach((flight, i) => {
    const length = (flight.risers - 1) * flight.going
    const last = i === plan.flights.length - 1
    for (let t = 0; t <= length + (last ? 0.5 : 0) + 1e-9; t += 0.1) {
      route.push(stairPoint(stair, { f: flight.at.f + flight.along.f * t, s: flight.at.s + flight.along.s * t }))
    }
    if (plan.landings[i]) {
      const { from, to } = plan.landings[i]
      route.push(stairPoint(stair, { f: (from.f + to.f) / 2, s: (from.s + to.s) / 2 }))
    }
  })
  return route
}

/** Walks the route point by point, on to the next one within 0.4 m of it; the feet it ends on, `there` or at most 25 s later in steps of `dt`. */
function walk(doc: HouseDoc, start: Vec2, below: number, route: Vec2[], there: (feet: number) => boolean, dt: number): number {
  const world = walkWorld(doc)
  let state: WalkState = standAt(world, start, below)!
  let k = 0
  const near = (j: number) => Math.hypot(route[j].x - state.position.x, route[j].z - state.position.z)
  for (let i = 0; i * dt < 25 && !there(state.position.y); i++) {
    while (k < route.length - 1 && near(k) < 0.4) k++
    const target = route[k]
    state = { ...state, yaw: Math.atan2(-(target.x - state.position.x), -(target.z - state.position.z)) }
    state = walkStep(world, state, { ...still, forward: true }, dt)
  }
  return state.position.y
}

const climb = (doc: HouseDoc, stair: Stair, top: number, dt = 1 / 60): number =>
  walk(doc, stairPoint(stair, { f: -0.4, s: 0 }), STEP_UP, routeOf(doc, stair), (feet) => feet >= top - 0.02, dt)

/** From the end of the route upstairs back to its foot, where the first step is under the body. */
function descend(doc: HouseDoc, stair: Stair, top: number, dt = 1 / 60): number {
  const route = [stairPoint(stair, { f: -0.4, s: 0 }), ...routeOf(doc, stair)].reverse()
  return walk(doc, route[0], top + STEP_UP, route, (feet) => feet <= 0.2, dt)
}

/** house() (a 6 x 4 room on the ground and on 'l1'), with an L or U stair on the ground climbing +x to 'l1'. */
function withStair(kind: 'l' | 'u', width: number, turn: 'left' | 'right', handrail: Stair['handrail']): { doc: HouseDoc; stair: Stair } {
  const doc = house()
  // The first flight along z = -1 (turning right) or z = 1 (left), so the turn is towards the room's middle.
  const stair: Stair = {
    id: 's',
    levelId: 'ground',
    at: at(-2.3, turn === 'right' ? -1 : 1),
    dir: 0,
    width,
    finish: { kind: 'wood', color: '#be9060' },
    kind,
    turn,
    railing: true,
    handrail,
  }
  doc.stairs.s = stair
  return { doc, stair }
}

describe('a narrow L or U stair, handrails and all (v26)', () => {
  const cases = (['u', 'l'] as const).flatMap((kind) =>
    [0.6, 0.7, 0.9].flatMap((width) =>
      (['left', 'right'] as const).flatMap((turn) => ([undefined, 'left', 'right', 'both'] as const).map((handrail) => ({ kind, width, turn, handrail }))),
    ),
  )
  it.each(cases.map((c) => [`${c.kind} ${c.width} m turning ${c.turn}, handrail ${c.handrail ?? 'none'}`, c] as const))(
    'the walker climbs a %s from its foot to the floor above',
    (_, { kind, width, turn, handrail }) => {
      const { doc, stair } = withStair(kind, width, turn, handrail)
      const top = levelBase(doc, 'l1')
      expect(climb(doc, stair, top)).toBeGreaterThanOrEqual(top - 0.02)
    },
  )
})

describe('a narrow stair of several landings, handrails and all (v55)', () => {
  const shapes: [string, StairBend[]][] = [
    ['a half turn with a well', [{ steps: 9, turn: 'right', half: true }]],
    ['two quarter turns, right and left', [{ steps: 5, turn: 'right' }, { steps: 5, turn: 'left' }]],
    ['two quarter turns to the right', [{ steps: 6, turn: 'right' }, { steps: 5, turn: 'right' }]],
  ]
  const cases = shapes.flatMap(([name, bends]) => (['auto', 'both'] as const).map((handrail) => [name, handrail, bends] as const))
  it.each(cases)('the walker climbs %s, handrail %s', (_, handrail, bends) => {
    const { doc } = withStair('l', 0.6, 'right', handrail)
    const { kind: _kind, turn: _turn, ...rest } = doc.stairs.s
    void [_kind, _turn]
    const stair: Stair = { ...rest, at: at(-1.6, -1), bends }
    doc.stairs.s = stair
    const top = levelBase(doc, 'l1')
    expect(stairProblem(doc, stair)).toBeNull()
    expect(climb(doc, stair, top)).toBeGreaterThanOrEqual(top - 0.02)
  })

  it('beside a wall "auto" stops the walker with the handrails that are drawn, no others', () => {
    const { doc } = withStair('l', 0.6, 'right', undefined)
    const stair: Stair = { ...doc.stairs.s, at: at(-2.3, -1.625) }
    const rails = (handrail: Stair['handrail']) => stairParts(doc, { ...stair, handrail }).blockers.length - stairParts(doc, stair).blockers.length
    // The room's wall runs along its first flight's left.
    const drawn = stairRails({ width: 0.6, handrail: 'auto' }, stairPlan({ ...stair, going: undefined }, stairRise(doc, stair)), openSides(doc, stair))
    expect(rails('auto')).toBe(drawn.reduce((sum, { points }) => sum + points.length - 1, 0))
    expect(rails('auto')).toBeLessThan(rails('both'))
  })
})

/** A room of 20 x 20 m on two storeys, the lower one `height` high, with this stair in it. */
function hall(height: number, patch: Partial<Stair>): { doc: HouseDoc; stair: Stair; top: number } {
  const doc = emptyDoc()
  doc.levels = [
    { id: 'ground', height },
    { id: 'l1', height: 3 },
  ]
  const room = rect(-10, -10, 10, 10)
  for (const levelId of ['ground', 'l1']) room.forEach((a, i) => addWall(doc, `${levelId}-${i}`, levelId, a, room[(i + 1) % 4]))
  const stair: Stair = { id: 's', levelId: 'ground', at: at(0, 0), dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' }, ...patch }
  doc.stairs.s = stair
  return { doc, stair, top: levelBase(doc, 'l1') }
}
const right = (steps: number): StairBend => ({ steps, turn: 'right' })
const left = (steps: number): StairBend => ({ steps, turn: 'left' })
const half = (bend: StairBend): StairBend => ({ ...bend, half: true })

describe('a stair in a finished style (v55 rule 18)', () => {
  const STYLES = ['classic', 'steelWood', 'glass', 'plaster'] as const
  const shapes: [string, number, Partial<Stair>][] = [
    ['straight', 3, {}],
    ['one quarter turn', 3, { bends: [right(8)] }],
    ['one half turn', 3, { bends: [half(left(8))] }],
    ['two landings', 3, { bends: [right(6), left(5)] }],
    ['passing over itself, three quarter turns', 4, { bends: [right(6), right(5), right(2)] }],
    ['passing over itself, a quarter and a half turn', 4, { bends: [left(7), half(left(6))] }],
  ]
  const cases = STYLES.flatMap((style) => shapes.flatMap(([name, height, patch]) => [0.6, 0.8, 1].map((width) => [style, name, width, height, patch] as const)))
  it.each(cases)('%s, %s, %f m wide: the walker climbs it and comes down again, handrails both sides and the railing upstairs', (style, _, width, height, patch) => {
    const { doc, stair: plain, top } = hall(height, { ...patch, width, handrail: 'both', railing: true })
    const stair = styledStair(plain, style)
    doc.stairs.s = stair
    expect(stairProblem(doc, stair)).toBeNull()
    expect(stairParts(doc, stair).blockers.length).toBeGreaterThan(0)
    expect(climb(doc, stair, top)).toBeGreaterThanOrEqual(top - 0.02)
    expect(descend(doc, stair, top)).toBeLessThanOrEqual(0.2)
  })

  // Its last flight ends where the well of the turn before it opens beside the arrival: the railing round that corner is held by
  // the head's post, which must not grow into the way.
  it.each(STYLES)('%s: off its head and back on, past a corner of the hole beside it', (style) => {
    const { doc, stair: plain, top } = hall(3, { width: 0.6, going: 0.3, handrail: 'both', railing: true, bends: [right(4), right(6), half(left(6))] })
    const stair = styledStair(plain, style)
    doc.stairs.s = stair
    expect(climb(doc, stair, top)).toBeGreaterThanOrEqual(top - 0.02)
    expect(descend(doc, stair, top)).toBeLessThanOrEqual(0.2)
  })
})

describe('a close half turn in a finished style (v55 rules 12 and 18)', () => {
  const STYLES = ['classic', 'steelWood', 'glass', 'plaster'] as const
  const shapes: [string, (turn: 'left' | 'right') => Partial<Stair>][] = [
    ['an old U', (turn) => ({ kind: 'u', turn })],
    ['an old U, its second flight short', (turn) => ({ kind: 'u', turn, split: 9 })],
    ['a half turn, close', (turn) => ({ bends: [{ steps: 8, turn, half: true, close: true }] })],
    ['a half turn, close, its second flight short', (turn) => ({ bends: [{ steps: 9, turn, half: true, close: true }] })],
  ]
  const cases = shapes.flatMap(([name, make]) => [0.6, 0.65, 0.7, 0.8].map((width) => [name, width, make] as const))
  // At 0.6 m the walker turns with a hand's breadth to spare: what stands at the inner corner must not stand on the landing.
  it.each(cases)('%s, %f m wide: no style stops the walker where Plain does not, up or down', (_, width, make) => {
    const stopped: string[] = []
    let walked = 0
    for (const height of [2.45, 2.6, 3, 3.4])
      for (const turn of ['left', 'right'] as const) {
        const { doc, stair: plain, top } = hall(height, { ...make(turn), width, handrail: 'both', railing: true })
        if (stairProblem(doc, plain)) continue
        for (const dt of [1 / 60, 1 / 30, 1 / 10]) {
          const stops = (stair: Stair) => {
            const own = { ...doc, stairs: { s: stair } }
            return { up: climb(own, stair, top, dt) < top - 0.02, down: descend(own, stair, top, dt) > 0.2 }
          }
          const before = stops(plain)
          for (const style of STYLES) {
            walked++
            const now = stops(styledStair(plain, style))
            for (const way of ['up', 'down'] as const) if (now[way] && !before[way]) stopped.push(`${style} ${way}, storey ${height} m, turning ${turn}, ${dt.toFixed(3)} s`)
          }
        }
      }
    expect(walked).toBeGreaterThan(0)
    expect(stopped).toEqual([])
  })
})

describe('a stair that passes over itself (v55 rules 7 and 13)', () => {

  it.each([
    ['1 m wide, three quarter turns, "auto"', { width: 1, handrail: 'auto', bends: [right(6), right(5), right(2)] }],
    ['0.7 m wide, a quarter and a half turn, "auto"', { width: 0.7, handrail: 'auto', bends: [left(3), half(left(7))] }],
    ['0.6 m wide, a quarter and a half turn, "both"', { width: 0.6, handrail: 'both', bends: [left(7), half(left(6))] }],
  ] as const)('the handrail of the flight overhead stops nobody: %s', (_, { width, handrail, bends }) => {
    const { doc, stair, top } = hall(4, { width, handrail, bends: [...bends] })
    expect(stairProblem(doc, stair)).toBeNull()
    expect(climb(doc, stair, top)).toBeGreaterThanOrEqual(top - 0.02)
  })

  it.each(['auto', 'both', undefined] as const)('down under a flight that climbs the same way, 2.36 m over its steps: handrail %s', (handrail) => {
    const { doc, stair, top } = hall(4.2, { width: 1.8, going: 0.23, handrail, bends: [half(left(8)), half(left(6)), half(right(6))] })
    expect(stairProblem(doc, stair)).toBeNull()
    expect(climb(doc, stair, top)).toBeGreaterThanOrEqual(top - 0.02)
    expect(descend(doc, stair, top)).toBeLessThanOrEqual(0.2)
  })

  it('stops a head all the same where it hangs too low over a raised floor, and lets the walker out again', () => {
    // A landing 1.89 m over the ground, x 3.08 to 4.08 and z -0.5 to 0.5.
    const under = (raised: boolean) => {
      const { doc } = hall(3, { bends: [right(12)] })
      if (raised) doc.floors.f = { id: 'f', levelId: 'ground', nodes: rect(2, 0, 5, 3), height: 0.3, finish: { kind: 'concrete', color: '#c8c4bc' }, sideFinish: { kind: 'plaster', color: '#e9e4da' } }
      const world = walkWorld(doc)
      const go = (from: WalkState, yaw: number) => {
        let state = { ...from, yaw }
        for (let i = 0; i < 120; i++) state = walkStep(world, state, { ...still, forward: true }, 1 / 60)
        return state
      }
      const there = go(standAt(world, at(3.58, -1.5), STEP_UP)!, Math.PI)
      return [there.position.z, go(there, 0).position.z]
    }
    expect(under(false)[0]).toBeGreaterThan(1)
    const [stopped, back] = under(true)
    expect(stopped).toBeLessThan(0)
    expect(back).toBeLessThan(-2)
  })

  it.each([{ bends: undefined }, { bends: [] }])('comes down in a storey of 2.4 m, where the slab hangs exactly its height over the third step (%o)', ({ bends }) => {
    const { doc, stair, top } = hall(2.4, { going: 0.23, bends })
    expect(climb(doc, stair, top)).toBeGreaterThanOrEqual(top - 0.02)
    expect(descend(doc, stair, top)).toBeLessThanOrEqual(0.2)
  })

  it('off its head and back on where a landing below reaches 1 cm past it: no railing stands across', () => {
    const { doc, stair, top } = hall(3.75, { width: 0.7, going: 0.23, railing: true, bends: [left(3), left(2), half(left(6))] })
    expect(stairProblem(doc, stair)).toBeNull()
    expect(climb(doc, stair, top)).toBeGreaterThanOrEqual(top - 0.02)
    expect(descend(doc, stair, top)).toBeLessThanOrEqual(0.2)
  })

  it('the walker climbs every one of 300 random stairs of 2 to 4 landings and comes down again, handrail "auto" and "both"', () => {
    let seed = 55
    const next = (count: number) => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
      return Math.floor((seed / 2 ** 32) * count)
    }
    const stopped: string[] = []
    let walked = 0
    while (walked < 300) {
      const bends = Array.from({ length: 2 + next(3) }, (): StairBend => {
        const bend = next(2) ? right(2 + next(7)) : left(2 + next(7))
        return next(3) === 0 ? half(bend) : bend
      })
      const height = 3 + next(5) * 0.25
      const patch = { width: 0.6 + next(13) * 0.05, going: [undefined, 0.23, 0.3][next(3)], bends }
      const { doc, stair, top } = hall(height, patch)
      if (stairProblem(doc, stair)) continue
      walked++
      for (const handrail of ['auto', 'both'] as const) {
        const railed = hall(height, { ...patch, handrail, railing: true })
        const reached = climb(railed.doc, railed.stair, top, 1 / 30)
        if (reached < top - 0.02) stopped.push(`${JSON.stringify({ height, ...patch, handrail })} at ${reached.toFixed(2)} m`)
        const back = descend(railed.doc, railed.stair, top, 1 / 30)
        if (back > 0.2) stopped.push(`${JSON.stringify({ height, ...patch, handrail })} at ${back.toFixed(2)} m on the way down`)
      }
    }
    expect(stopped).toEqual([])
  })
})
