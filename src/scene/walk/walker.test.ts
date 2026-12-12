import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { emptyDoc } from '../../core/doc'
import { RUN_SPEED, STEP_UP, WALK_SPEED, WALKER_RADIUS } from '../../core/constants'
import type { FreeShape, HouseDoc, ShapeMode, Wall } from '../../core/types'
import { referenceHouses } from '../../dev/referenceHouses'
import { heightAt, MAX_PITCH, standAt, walkStep, walkWorld, type WalkInput, type WalkState, type WalkWorld } from './walker'
import { LOT_DEFAULT } from '../../core/constants'

const LOT_HALF = LOT_DEFAULT / 2

const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }
const houses = referenceHouses()

/** The yaw that walks forward along (dx, dz): yaw 0 looks towards -z. */
const towards = (dx: number, dz: number) => Math.atan2(-dx, -dz)

const at = (x: number, y: number, z: number, yaw = 0): WalkState => ({ position: { x, y, z }, yaw, pitch: 0, falling: 0 })

/** Steps the walker at 60 frames a second with the same input throughout. */
function walk(world: WalkWorld, state: WalkState, input: Partial<WalkInput>, seconds: number): WalkState {
  let s = state
  for (let i = 0; i < Math.round(seconds * 60); i++) s = walkStep(world, s, { ...still, ...input }, 1 / 60)
  return s
}
const forward = { forward: true }

/** Stands the walker on the ground floor at the point (the highest surface within a step of the ground). */
function onGround(world: WalkWorld, x: number, z: number, yaw: number): WalkState {
  const state = standAt(world, { x, z }, STEP_UP)
  expect(state).not.toBeNull()
  return { ...state!, yaw }
}

/** The house with these walls changed. */
function withWalls(doc: HouseDoc, change: (wall: Wall) => Wall | null): HouseDoc {
  const walls: HouseDoc['walls'] = {}
  for (const wall of Object.values(doc.walls)) {
    const changed = change(wall)
    if (changed) walls[wall.id] = changed
  }
  return { ...doc, walls }
}

const along = (wall: Wall, a: [number, number], b: [number, number]) =>
  [wall.a, wall.b].every((p) => [a, b].some(([x, z]) => Math.abs(p.x - x) < 1e-6 && Math.abs(p.z - z) < 1e-6))

function shape(mode: ShapeMode): FreeShape {
  return {
    id: 'box',
    levelId: 'ground',
    kind: 'box',
    mode,
    at: { x: -1.5, z: -1.5 },
    lift: 0,
    size: { x: 1, y: 1, z: 1 },
    rotation: { yaw: 0, pitch: 0, roll: 0 },
    finish: DEFAULT_FINISH.wall(),
  }
}

describe('the cottage', () => {
  const world = walkWorld(houses.cottage)

  it('stands in the big room on the ground', () => {
    expect(onGround(world, -1.5, 0, 0).position).toEqual({ x: -1.5, y: 0, z: 0 })
  })

  it('stops a body 0.25 m from the face of a wall it walks at', () => {
    // The back wall's inner face is at z = -3 + 0.075.
    const end = walk(world, onGround(world, -1.5, 0, towards(0, -1)), forward, 4)
    expect(end.position.z).toBeCloseTo(-2.925 + WALKER_RADIUS, 4)
    expect(end.position.x).toBeCloseTo(-1.5, 6)
  })

  it('walks out through the front door to the garden', () => {
    const end = walk(world, onGround(world, -1.5, 0, towards(0, 1)), forward, 5)
    expect(end.position.z).toBeGreaterThan(5)
    expect(end.position.y).toBe(0)
  })

  it('is stopped by a window', () => {
    const end = walk(world, onGround(world, 2.5, 0, towards(0, 1)), forward, 5)
    expect(end.position.z).toBeCloseTo(3 - 0.075 - WALKER_RADIUS, 4)
  })

  it('slides along a wall it walks into at a slant', () => {
    const start = onGround(world, -2.5, -2, towards(1, -1))
    const end = walk(world, start, forward, 1.5)
    expect(end.position.z).toBeCloseTo(-2.925 + WALKER_RADIUS, 4)
    // Along the wall, the part of the move that runs along it is kept.
    expect(end.position.x - start.position.x).toBeGreaterThan(1)
  })

  it('is stopped by a column', () => {
    // The porch's left post: 0.2 m square at (-3, 5).
    const end = walk(world, onGround(world, -3, 8, towards(0, -1)), forward, 4)
    expect(end.position.z).toBeCloseTo(5.1 + WALKER_RADIUS, 4)
  })

  it('walks through a cut shape and is stopped by a solid one', () => {
    for (const mode of ['cut', 'solid'] as const) {
      const world = walkWorld({ ...houses.cottage, shapes: { box: shape(mode) } })
      const end = walk(world, onGround(world, -1.5, 0, towards(0, -1)), forward, 4)
      // The box spans z -2..-1.
      expect(end.position.z).toBeCloseTo(mode === 'cut' ? -2.925 + WALKER_RADIUS : -1 + WALKER_RADIUS, 4)
    }
  })

  it('walks through a hidden wall', () => {
    const doc = withWalls(houses.cottage, (wall) => (wall.levelId === 'ground' && along(wall, [-4, -3], [1, -3]) ? { ...wall, hidden: true } : wall))
    const world = walkWorld(doc)
    expect(walk(world, onGround(world, -1.5, 0, towards(0, -1)), forward, 4).position.z).toBeLessThan(-3.5)
  })

  it('stands next to a wall when put inside its body', () => {
    const state = standAt(world, { x: -1.5, z: -3 })
    expect(state).not.toBeNull()
    const { x, z } = state!.position
    // Clear of the 0.15 m body, and no further than the grid's next point.
    expect(Math.abs(z + 3)).toBeGreaterThanOrEqual(0.075 + WALKER_RADIUS)
    expect(Math.hypot(x + 1.5, z + 3)).toBeLessThanOrEqual(0.075 + WALKER_RADIUS + 0.05 + 1e-9)
  })

  it('stands on the highest surface at a point unless told how high to look', () => {
    expect(standAt(world, { x: -1.5, z: 0 })!.position.y).toBeCloseTo(3.2, 6)
    expect(standAt(world, { x: -1.5, z: 0 }, STEP_UP)!.position.y).toBe(0)
  })
})

describe('glass at floor height (SPEC v14 rule 10, changed 2026-12-12)', () => {
  /** The cottage with its small front window (x = 2.5, z = 3) made into this glass. */
  function glazed(sill: number) {
    const openings = Object.fromEntries(
      Object.values(houses.cottage.openings).map((o) => [o.id, o.sill === 1.2 && o.height === 0.8 ? { ...o, sill, height: 2.4, width: 1.8, fill: 'glass' as const } : o]),
    )
    return walkWorld({ ...houses.cottage, openings })
  }

  it('walks through glass at sill 0, 2.4 high and 1.8 wide: a sliding door', () => {
    const world = glazed(0)
    const end = walk(world, onGround(world, 2.5, 0, towards(0, 1)), forward, 5)
    expect(end.position.z).toBeGreaterThan(5)
  })

  it('is stopped by the same glass at sill 0.9: a window', () => {
    const world = glazed(0.9)
    const end = walk(world, onGround(world, 2.5, 0, towards(0, 1)), forward, 5)
    expect(end.position.z).toBeCloseTo(3 - 0.075 - WALKER_RADIUS, 4)
  })

  it('walks through a wall of full-height glass across the whole wall: a sliding wall', () => {
    const doc = houses['glass-box']
    // The glass box's south wall (z = -3, 8 m long) glazed from end to end, floor to top.
    const south = Object.values(doc.walls).find((w) => along(w, [-4, -3], [4, -3]))!
    const openings = Object.fromEntries(
      Object.values(doc.openings).map((o) => [o.id, o.wallId === south.id ? { ...o, sill: 0, offset: 4, width: 8 } : o]),
    )
    const world = walkWorld({ ...doc, openings })
    const end = walk(world, onGround(world, 0, 0, towards(0, -1)), forward, 5)
    expect(end.position.z).toBeLessThan(-4)
  })
})

describe('the split house', () => {
  const doc = houses['split-house']
  const world = walkWorld(doc)

  it('climbs its stair from the ground and arrives on the wing at +1.5', () => {
    // On the ground beside the stair's foot (the lounge's pit is just behind it), then up the stair towards +x.
    let state = walk(world, at(-2.6, 0, -2.4, towards(0, 1)), forward, 0.85)
    expect(state.position.y).toBeCloseTo(1.5 / 9, 6)
    state = walk(world, { ...state, yaw: towards(1, 0) }, forward, 4)
    expect(state.position.x).toBeGreaterThan(1)
    expect(Math.abs(state.position.y - 1.5)).toBeLessThan(0.05)
  })

  it('walks off the lounge edge into the pit and lands on -0.4', () => {
    const end = walk(world, onGround(world, -4, 0.6, towards(0, -1)), forward, 2)
    expect(end.position.y).toBeCloseTo(-0.4, 6)
    expect(end.falling).toBe(0)
  })

  it('cannot climb out of the pit (0.4 m is more than a step)', () => {
    // As a click on the pit floor puts it there (the block's flat roof is the highest surface over it).
    const start = standAt(world, { x: -4, z: -1.75 }, -0.4 + STEP_UP)!
    expect(start.position.y).toBeCloseTo(-0.4, 6)
    const end = walk(world, { ...start, yaw: towards(0, 1) }, forward, 3)
    expect(end.position.y).toBeCloseTo(-0.4, 6)
    expect(end.position.z).toBeLessThan(0)
  })

  it("falls from the wing's open edge to the ground", () => {
    // The wing's east wall hidden: its edge is open.
    const open = walkWorld(withWalls(doc, (wall) => (along(wall, [6, -4], [6, 4]) ? { ...wall, hidden: true } : wall)))
    // As a click on the wing's floor puts it there, under the wing's flat roof.
    const start = standAt(open, { x: 4, z: 0 }, 1.5 + STEP_UP)!
    expect(start.position.y).toBeCloseTo(1.5, 6)
    let state = { ...start, yaw: towards(1, 0) }
    let fell = false
    for (let i = 0; i < 180; i++) {
      state = walkStep(open, state, { ...still, forward: true }, 1 / 60)
      if (state.falling > 0) fell = true
    }
    expect(fell).toBe(true)
    expect(state.position.y).toBe(0)
    expect(state.position.x).toBeGreaterThan(6.1)
  })

  it('cannot step onto a 0.45 platform, but takes a 0.3 one', () => {
    const end = walk(world, onGround(world, -4, 0.8, towards(0, 1)), forward, 3)
    expect(end.position.y).toBe(0)
    expect(end.position.z).toBeCloseTo(1.5 - WALKER_RADIUS, 4)
    const floors = Object.fromEntries(Object.values(doc.floors).map((f) => [f.id, f.height === 0.45 ? { ...f, height: STEP_UP } : f]))
    const low = walkWorld({ ...doc, floors })
    expect(walk(low, onGround(low, -4, 0.8, towards(0, 1)), forward, 2).position.y).toBeCloseTo(STEP_UP, 6)
  })

  it('stops at the carport under the wing (1.3 m is too low for the body)', () => {
    const end = walk(world, onGround(world, 9, 0, towards(-1, 0)), forward, 4)
    expect(end.position.x).toBeGreaterThan(6)
  })
})

describe('the walker', () => {
  const world = walkWorld(emptyDoc())

  it('is built once per doc', () => {
    const doc = emptyDoc()
    expect(walkWorld(doc)).toBe(walkWorld(doc))
  })

  it("is stopped by the lot's edge", () => {
    const end = walk(world, at(0, 0, 10, towards(0, 1)), forward, 5)
    expect(end.position.z).toBeCloseTo(LOT_HALF - WALKER_RADIUS, 9)
  })

  it('cannot stand off the lot', () => {
    expect(standAt(world, { x: LOT_HALF + 1, z: 0 })).toBeNull()
    expect(standAt(world, { x: 0, z: -LOT_HALF - 0.01 })).toBeNull()
  })

  it('walks at its speed, runs with Shift, and goes no faster on a diagonal', () => {
    expect(walk(world, at(0, 0, 0), forward, 1).position.z).toBeCloseTo(-WALK_SPEED, 6)
    expect(walk(world, at(0, 0, 0), { forward: true, run: true }, 1).position.z).toBeCloseTo(-RUN_SPEED, 6)
    const { x, z } = walk(world, at(0, 0, 0), { forward: true, right: true }, 1).position
    expect(Math.hypot(x, z)).toBeCloseTo(WALK_SPEED, 6)
    expect(x).toBeGreaterThan(0)
  })

  it('turns by the pointer and keeps its pitch within 80°', () => {
    const turned = walkStep(world, at(0, 0, 0), { ...still, look: { dx: 100, dy: -100000 } }, 1 / 60)
    expect(turned.yaw).toBeCloseTo(-0.25, 9)
    expect(turned.pitch).toBeCloseTo(MAX_PITCH, 9)
  })

  it('takes a long frame as 0.1 s', () => {
    expect(walkStep(world, at(0, 0, 0), { ...still, forward: true }, 5).position.z).toBeCloseTo(-WALK_SPEED * 0.1, 9)
  })

  it('has the lot under it everywhere on the lot', () => {
    expect(heightAt(world, 3, 3, Infinity)).toBe(0)
  })
})

describe('review fixes', () => {
  /** An empty lot with one 10 m wall along x at z 0, this thick. */
  function thinWall(thickness: number): WalkWorld {
    const doc = emptyDoc()
    const finish = DEFAULT_FINISH.wall()
    doc.walls.w = { id: 'w', levelId: 'ground', a: { x: -5, z: 0 }, b: { x: 5, z: 0 }, bulge: 0, finish: { left: finish, right: finish }, thickness }
    return walkWorld(doc)
  }

  it.each([0.05, 0.08])('does not run through a %s m wall in 0.1 s frames', (thickness) => {
    const world = thinWall(thickness)
    let state = at(0, 0, 2, towards(0, -1))
    for (let i = 0; i < 30; i++) state = walkStep(world, state, { ...still, forward: true, run: true }, 0.1)
    expect(state.position.z).toBeCloseTo(thickness / 2 + WALKER_RADIUS, 4)
  })

  it('stands clear of a wall when put exactly on its face', () => {
    const world = thinWall(0.4)
    const state = standAt(world, { x: 0, z: 0.2 }, STEP_UP)!
    expect(Math.abs(state.position.z)).toBeGreaterThanOrEqual(0.2 + WALKER_RADIUS - 1e-9)
  })

  it('stands clear of a wall when put on its middle line', () => {
    const world = thinWall(0.4)
    const state = standAt(world, { x: 0, z: 0 }, STEP_UP)!
    expect(Math.abs(state.position.z)).toBeGreaterThanOrEqual(0.2 + WALKER_RADIUS - 1e-9)
  })

  it('takes a frame of no known length as no time at all', () => {
    const world = thinWall(0.15)
    const state = at(1, 0, 2)
    for (const dt of [Number.NaN, Infinity, -Infinity]) {
      const next = walkStep(world, { ...state, falling: 1 }, { ...still, forward: true }, dt)
      expect(next.position).toEqual(state.position)
    }
  })
})
