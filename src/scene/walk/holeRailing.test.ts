// v25 (SPEC V1-V3): the railings round a void's and a stair hole's open edges stop the walker, as they are drawn.
import { describe, expect, it } from 'vitest'
import { RAILING_HEIGHT, SLAB_THICKNESS, STEP_UP, WALKER_RADIUS } from '../../core/constants'
import { stairArrival } from '../../core/stairs'
import { levelBase, stairRise } from '../../core/levels'
import type { HouseDoc, Repeat, Stair, Void } from '../../core/types'
import { RAIL_WIDTH, stairRuns, voidRuns } from '../../features/voids/railing'
import { at, house, rect } from '../../features/voids/testDocs'
import { meetings } from './meets'
import { standAt, walkStep, walkWorld, type WalkInput, type WalkState, type WalkWorld } from './walker'

const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }

/** yaw 0 looks towards -z; the yaw that walks along (dx, dz). */
const yaw = (dx: number, dz: number) => Math.atan2(-dx, -dz)

function walk(world: WalkWorld, state: WalkState, seconds: number): WalkState {
  let s = state
  for (let i = 0; i < Math.round(seconds * 60); i++) s = walkStep(world, s, { ...still, forward: true }, 1 / 60)
  return s
}

/** The bodies a railing puts from the floor of a level to RAILING_HEIGHT above it: the railing's own runs, and no others. */
const railingBodies = (doc: HouseDoc, floor: number) =>
  meetings(doc).blockers.filter((b) => Math.abs(b.bottom - floor) < 1e-9 && Math.abs(b.top - floor - RAILING_HEIGHT) < 1e-9)

const hole: Void = {
  id: 'v',
  levelId: 'l1',
  nodes: rect(-1, -1, 1, 1),
  railing: true,
  railingFinish: { kind: 'metal', color: '#6e757d' },
}

/** house(): a 6 x 4 room on the ground and on 'l1', 3 m each. */
function withVoid(change: Partial<Void> = {}, repeat?: Repeat): HouseDoc {
  const doc = house()
  doc.voids.v = { ...hole, ...change }
  if (repeat) doc.repeats[repeat.id] = repeat
  return doc
}

/** A straight stair on the ground, climbing +x to 'l1', 0.9 m wide along z = 0, with its railing as given. */
const straight: Stair = {
  id: 's',
  levelId: 'ground',
  at: at(-2.4, 0),
  dir: 0,
  width: 0.9,
  finish: { kind: 'wood', color: '#be9060' },
  kind: 'straight',
  railing: true,
}

function withStair(change: Partial<Stair> = {}, repeat?: Repeat): HouseDoc {
  const doc = house()
  doc.stairs.s = { ...straight, ...change }
  if (repeat) doc.repeats[repeat.id] = repeat
  return doc
}

describe('a void railing on level 1 (SPEC V1, V2)', () => {
  it("stops the walker at the open edges of a void with its railing on, from the level's floor to 1 m", () => {
    const doc = withVoid()
    const bodies = railingBodies(doc, levelBase(doc, 'l1'))
    expect(bodies.length).toBe(voidRuns(doc, doc.voids.v).length)
    expect(bodies.length).toBe(4)
    const world = walkWorld(doc)
    const start = standAt(world, at(-2, 0), levelBase(doc, 'l1') + STEP_UP)!
    expect(start.position.y).toBeCloseTo(3 + SLAB_THICKNESS, 6)
    // The run on the void's west edge (x = -1) is RAIL_WIDTH thick, centred on the edge.
    const end = walk(world, { ...start, yaw: yaw(1, 0) }, 3)
    expect(end.position.x).toBeCloseTo(-1 - RAIL_WIDTH / 2 - WALKER_RADIUS, 4)
  })

  it('walks into the void with its railing off, and falls past where the railing stood', () => {
    const doc = withVoid({ railing: false })
    expect(railingBodies(doc, levelBase(doc, 'l1'))).toEqual([])
    const world = walkWorld(doc)
    const start = standAt(world, at(-2, 0), levelBase(doc, 'l1') + STEP_UP)!
    expect(walk(world, { ...start, yaw: yaw(1, 0) }, 3).position.x).toBeGreaterThan(-0.9)
  })

  it('adds no body for a hidden void, and the walker walks in', () => {
    const doc = withVoid({ hidden: true })
    expect(railingBodies(doc, levelBase(doc, 'l1'))).toEqual([])
    const world = walkWorld(doc)
    const start = standAt(world, at(-2, 0), levelBase(doc, 'l1') + STEP_UP)!
    expect(walk(world, { ...start, yaw: yaw(1, 0) }, 3).position.x).toBeGreaterThan(-0.9)
  })

  it('stops a walker on the level above the void\'s by its railing, but never one on the level below', () => {
    const doc = withVoid()
    const world = walkWorld(doc)
    // On the ground, under the void: the railing stands from 3 m, above a walker's head (WALKER_HEIGHT on the ground).
    const start = standAt(world, at(-2, 0), STEP_UP)!
    expect(start.position.y).toBeCloseTo(0, 6)
    expect(walk(world, { ...start, yaw: yaw(1, 0) }, 4).position.x).toBeGreaterThan(1.5)
  })

  it('a repeat copy of a void stops the walker too', () => {
    // The stored void at x -2.5 … -1.5; repeated 3 m along +x, its copy at x 0.5 … 1.5.
    const doc = withVoid({ nodes: rect(-2.5, -1, -1.5, 1) }, { id: 'r', members: [{ kind: 'void', id: 'v' }], along: { x: 3, y: 0, z: 0 }, count: 2 })
    expect(railingBodies(doc, levelBase(doc, 'l1'))).toHaveLength(8)
    const world = walkWorld(doc)
    const start = standAt(world, at(-0.2, 0), levelBase(doc, 'l1') + STEP_UP)!
    const end = walk(world, { ...start, yaw: yaw(1, 0) }, 3)
    expect(end.position.x).toBeCloseTo(0.5 - RAIL_WIDTH / 2 - WALKER_RADIUS, 4)
  })
})

describe('a stair hole railing upstairs (SPEC V1, V2, V3)', () => {
  it('has a railing body on each run of the hole, from the level above, and none for a stair with railing off', () => {
    const doc = withStair()
    const runs = stairRuns(doc, doc.stairs.s)
    expect(runs.length).toBeGreaterThan(0)
    expect(railingBodies(doc, levelBase(doc, 'l1'))).toHaveLength(runs.length)
    expect(railingBodies(withStair({ railing: false }), levelBase(doc, 'l1'))).toEqual([])
  })

  it('stops the walker at the hole\'s side upstairs', () => {
    const doc = withStair()
    const world = walkWorld(doc)
    const x = straight.at.x + 0.5
    // The hole's side edge on z = +0.45; the walker stands north of it on level 1 and walks south into it.
    const start = standAt(world, at(x, 1.2), levelBase(doc, 'l1') + STEP_UP)!
    expect(start.position.y).toBeCloseTo(3 + SLAB_THICKNESS, 6)
    const end = walk(world, { ...start, yaw: yaw(0, -1) }, 3)
    expect(end.position.z).toBeCloseTo(0.45 + RAIL_WIDTH / 2 + WALKER_RADIUS, 4)
  })

  it('leaves the hole by its arrival edge: the walker steps off the top and goes down the stair', () => {
    const doc = withStair()
    const [[p]] = stairArrival(straight, stairRise(doc, straight))
    const world = walkWorld(doc)
    const start = standAt(world, at(p.x + 0.4, 0), levelBase(doc, 'l1') + STEP_UP)!
    expect(start.position.y).toBeCloseTo(3 + SLAB_THICKNESS, 6)
    const end = walk(world, { ...start, yaw: yaw(-1, 0) }, 3)
    expect(end.position.x).toBeLessThan(p.x - 0.2)
  })

  it('has no body for a hidden stair, and the walker goes into its hole', () => {
    const doc = withStair({ hidden: true })
    expect(railingBodies(doc, levelBase(doc, 'l1'))).toEqual([])
    const world = walkWorld(doc)
    const start = standAt(world, at(straight.at.x + 0.5, 1.2), levelBase(doc, 'l1') + STEP_UP)!
    expect(walk(world, { ...start, yaw: yaw(0, -1) }, 3).position.z).toBeLessThan(0.45 - 0.3)
  })

  it('has no railing for a repeat copy of a stair: the copy adds no railing body', () => {
    const plain = railingBodies(withStair(), levelBase(house(), 'l1')).length
    const repeated = railingBodies(withStair({}, { id: 'r', members: [{ kind: 'stair', id: 's' }], along: { x: 4, y: 0, z: 0 }, count: 2 }), levelBase(house(), 'l1')).length
    expect(repeated).toBe(plain)
  })
})
