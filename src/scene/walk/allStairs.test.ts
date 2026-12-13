// v25 (SPEC V4): every stair of every reference house climbs from the floor at its foot to the floor above, with its railings
// standing. The walker starts on the floor in front of the first step, or, where that floor is no good, on the nearest
// floor at the foot's level; it then walks the stair's route, turning as the flights and the landing turn it.
import { describe, expect, it } from 'vitest'
import { STAIR_TREAD, STEP_UP } from '../../core/constants'
import { levelAbove, levelBase, stairRise } from '../../core/levels'
import { stairPlan, stairPoint } from '../../core/stairs'
import type { HouseDoc, Stair, Vec2 } from '../../core/types'
import { referenceHouses } from '../../dev/referenceHouses'
import { standAt, walkStep, walkWorld, type WalkInput, type WalkState, type WalkWorld } from './walker'

const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }

/** Metres in front of the first step where the walker would stand. */
const IN_FRONT = 0.4

/** The stair's route: the middle of each flight, the landing's middle between them, and a step past the arrival. */
function routeOf(doc: HouseDoc, stair: Stair): Vec2[] {
  const plan = stairPlan(stair, stairRise(doc, stair))
  const route: Vec2[] = []
  plan.flights.forEach((flight, i) => {
    const len = Math.max(0, flight.risers - 1) * STAIR_TREAD
    const last = i === plan.flights.length - 1
    for (let t = 0; t <= len + (last ? 1.2 : 0) + 1e-9; t += 0.1) {
      route.push(stairPoint(stair, { f: flight.at.f + flight.along.f * t, s: flight.at.s + flight.along.s * t }))
    }
    if (i === 0 && plan.landing) {
      const { from, to } = plan.landing
      route.push(stairPoint(stair, { f: (from.f + to.f) / 2, s: (from.s + to.s) / 2 }))
    }
  })
  return route
}

/** Places to start from, in order: the floor in front of the first step, then the floor round the foot at the foot's level. */
function startsOf(world: WalkWorld, doc: HouseDoc, stair: Stair): WalkState[] {
  const plan = stairPlan(stair, stairRise(doc, stair))
  const first = plan.flights[0]
  const base = levelBase(doc, stair.levelId)
  const starts: WalkState[] = []
  const onBase = (p: Vec2) => {
    const state = standAt(world, p, base + STEP_UP)
    if (state && Math.abs(state.position.y - base) < 1e-6) starts.push(state)
  }
  const foot = stairPoint(stair, first.at)
  onBase(stairPoint(stair, { f: first.at.f - first.along.f * IN_FRONT, s: first.at.s - first.along.s * IN_FRONT }))
  for (const r of [0.5, 0.75, 1]) {
    for (let a = 0; a < 360; a += 30) onBase({ x: foot.x + r * Math.cos((a * Math.PI) / 180), z: foot.z + r * Math.sin((a * Math.PI) / 180) })
  }
  return starts
}

/** Walks the route, turning towards the first point of it at least LOOK metres off, until it stands at the floor above or the time runs out. */
function climb(world: WalkWorld, start: WalkState, route: Vec2[], top: number, seconds = 25): WalkState | null {
  const LOOK = 0.4
  let state = start
  let k = 0
  const near = (j: number) => Math.hypot(route[j].x - state.position.x, route[j].z - state.position.z)
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    while (k < route.length - 1 && near(k + 1) <= near(k)) k++
    let target = route[route.length - 1]
    for (let j = k; j < route.length; j++) {
      if (near(j) >= LOOK) {
        target = route[j]
        break
      }
    }
    state = { ...state, yaw: Math.atan2(-(target.x - state.position.x), -(target.z - state.position.z)) }
    state = walkStep(world, state, { ...still, forward: true }, 1 / 60)
    if (state.position.y >= top - 0.02) return state
  }
  return null
}

const houses = referenceHouses()
const cases = Object.entries(houses).flatMap(([name, doc]) => Object.values(doc.stairs).map((stair) => ({ name, doc, stair })))

describe('every stair of every reference house', () => {
  it('has stairs to walk (the reference houses hold at least five)', () => {
    expect(cases.length).toBeGreaterThanOrEqual(5)
  })

  it.each(cases.map((c) => [`${c.name} ${c.stair.id}`, c] as const))('%s climbs to the floor above, railings and all', (_, { doc, stair }) => {
    const above = levelAbove(doc, stair.levelId)
    expect(above).not.toBeNull()
    const top = levelBase(doc, above!.id)
    const world = walkWorld(doc)
    const starts = startsOf(world, doc, stair)
    expect(starts.length).toBeGreaterThan(0)
    const route = routeOf(doc, stair)
    const reached = starts.some((start) => {
      const state = climb(world, start, route, top)
      return state !== null
    })
    expect(reached).toBe(true)
  })
})
