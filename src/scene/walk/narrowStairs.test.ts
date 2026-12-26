// v26: an L or U stair climbs from its foot to the floor above at every width from 0.6 m, with any handrail. The outer
// handrail used to be drawn straight across the landing from the first flight's head to the next flight's foot, so it
// stood in the walker's way on the landing at every width (and on screen it crossed the landing at hand height).
// v55 (SPEC v55 rule 13): so does a stair of several landings.
import { describe, expect, it } from 'vitest'
import { STEP_UP } from '../../core/constants'
import { levelBase, stairRise } from '../../core/levels'
import { stairPlan, stairPoint } from '../../core/stairs'
import type { HouseDoc, Stair, StairBend, Vec2 } from '../../core/types'
import { stairRails } from '../../features/stairs/handrails'
import { openSides } from '../../features/stairs/openSides'
import { stairProblem } from '../../features/stairs/stairRules'
import { at, house } from '../../features/voids/testDocs'
import { stairParts } from './meets'
import { standAt, walkStep, walkWorld, type WalkInput, type WalkState } from './walker'

const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }

/** The stair's route: along the middle of each flight, the landing's middle between them, and on past the arrival. */
function routeOf(doc: HouseDoc, stair: Stair): Vec2[] {
  const plan = stairPlan(stair, stairRise(doc, stair))
  const route: Vec2[] = []
  plan.flights.forEach((flight, i) => {
    const length = (flight.risers - 1) * flight.going
    const last = i === plan.flights.length - 1
    for (let t = 0; t <= length + (last ? 0.8 : 0) + 1e-9; t += 0.1) {
      route.push(stairPoint(stair, { f: flight.at.f + flight.along.f * t, s: flight.at.s + flight.along.s * t }))
    }
    if (plan.landings[i]) {
      const { from, to } = plan.landings[i]
      route.push(stairPoint(stair, { f: (from.f + to.f) / 2, s: (from.s + to.s) / 2 }))
    }
  })
  return route
}

/** Walks the route, heading for its first point at least 0.4 m off; the feet it ends on, at most 25 s later. */
function climb(doc: HouseDoc, stair: Stair, top: number): number {
  const world = walkWorld(doc)
  const foot = stairPoint(stair, { f: -0.4, s: 0 })
  let state: WalkState = standAt(world, foot, STEP_UP)!
  const route = routeOf(doc, stair)
  let k = 0
  const near = (j: number) => Math.hypot(route[j].x - state.position.x, route[j].z - state.position.z)
  for (let i = 0; i < 25 * 60 && state.position.y < top - 0.02; i++) {
    while (k < route.length - 1 && near(k + 1) <= near(k)) k++
    const target = route.slice(k).find((_, j) => near(k + j) >= 0.4) ?? route[route.length - 1]
    state = { ...state, yaw: Math.atan2(-(target.x - state.position.x), -(target.z - state.position.z)) }
    state = walkStep(world, state, { ...still, forward: true }, 1 / 60)
  }
  return state.position.y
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
